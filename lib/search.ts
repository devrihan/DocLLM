import { getVectors, saveVectors } from "./store";
import type { DocMeta, Passage } from "./types";

/** Documents up to this size are sent whole, which answers better than search. */
export const WHOLE_DOC_CHARS = 120_000;
const CHUNK_CHARS = 1100;
const BATCH = 50;
const TOP_CHUNKS = 14;

export type Chunk = { from: number; to: number };

/** Groups neighbouring passages for embedding, repeating one passage between groups. */
export function chunkPassages(passages: Passage[]): Chunk[] {
  const chunks: Chunk[] = [];
  let from = 0;
  while (from < passages.length) {
    let to = from;
    let size = passages[from].text.length;
    while (to + 1 < passages.length && size + passages[to + 1].text.length <= CHUNK_CHARS) {
      size += passages[++to].text.length;
    }
    chunks.push({ from, to });
    if (to === passages.length - 1) break;
    from = to > from ? to : to + 1;
  }
  return chunks;
}

function dot(a: Float32Array, b: Float32Array) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason);
    }, { once: true });
  });
}

async function embed(texts: string[], signal: AbortSignal): Promise<Float32Array[]> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("/api/embed", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts }),
      signal,
    });
    if (res.ok) {
      const { vectors } = (await res.json()) as { vectors: number[][] };
      return vectors.map((v) => Float32Array.from(v));
    }
    if (res.status === 429 && attempt < 4) {
      await wait(15_000, signal);
      continue;
    }
    throw new Error(await errorText(res));
  }
}

export async function errorText(res: Response) {
  const body = await res.json().catch(() => null);
  return body?.error ?? `The server returned an error (${res.status}). Try again.`;
}

/** Picks the passages the model should read to answer `question`. */
export async function selectPassages(
  doc: DocMeta,
  passages: Passage[],
  question: string,
  previousQuestion: string | undefined,
  signal: AbortSignal,
  onStatus: (status: string) => void,
): Promise<Passage[]> {
  if (doc.chars <= WHOLE_DOC_CHARS) return passages;

  const chunks = chunkPassages(passages);
  const vectors = await getVectors(doc.id);
  while (vectors.length < chunks.length) {
    onStatus(`Indexing this long document, ${Math.round((vectors.length / chunks.length) * 100)}%`);
    const batch = chunks.slice(vectors.length, vectors.length + BATCH).map(({ from, to }) => {
      const text = passages.slice(from, to + 1).map((p) => p.text).join(" ");
      return `title: ${doc.name} | text: ${text}`;
    });
    vectors.push(...(await embed(batch, signal)));
    // Saved after every batch, so an interrupted index picks up where it stopped.
    await saveVectors(doc.id, vectors);
  }

  onStatus("Finding the relevant pages");
  const query = previousQuestion ? `${previousQuestion} ${question}` : question;
  const [q] = await embed([`task: question answering | query: ${query}`], signal);
  const best = chunks
    .map((chunk, i) => ({ chunk, score: dot(q, vectors[i]) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP_CHUNKS)
    .map((r) => r.chunk);

  // The opening usually says what the document is, which helps broad questions.
  const ids = new Set<number>();
  for (const { from, to } of [chunks[0], ...best]) {
    for (let i = from; i <= to; i++) ids.add(i);
  }
  return [...ids].sort((a, b) => a - b).map((i) => passages[i]);
}
