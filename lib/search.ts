import { asksForReferences, referenceIds } from "./references";
import { getVectors, saveVectors, type Source } from "./store";
import type { FoundChunk, Passage } from "./types";

/** Study sets and podcasts cover a whole document, so they read up to this much of it. */
export const WHOLE_CHARS = 120_000;
const CHUNK_CHARS = 1100;
const BATCH = 50;
const TOP_CHUNKS = 10;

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

export function wait(ms: number, signal: AbortSignal) {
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

async function indexed(source: Source, signal: AbortSignal, onStatus: (status: string) => void) {
  const { meta, passages } = source;
  const chunks = chunkPassages(passages);
  const vectors = await getVectors(meta.id);
  while (vectors.length < chunks.length) {
    onStatus(`Indexing ${meta.name}, ${Math.round((vectors.length / chunks.length) * 100)}%`);
    const batch = chunks.slice(vectors.length, vectors.length + BATCH).map(({ from, to }) => {
      const text = passages.slice(from, to + 1).map((p) => p.text).join(" ");
      return `title: ${meta.name.slice(0, 200)} | text: ${text}`;
    });
    vectors.push(...(await embed(batch, signal)));
    // Saved after every batch, so an interrupted index picks up where it stopped.
    await saveVectors(meta.id, vectors);
  }
  return chunks.map((chunk, i) => ({ passages: passages.slice(chunk.from, chunk.to + 1), vector: vectors[i] }));
}

function merge(groups: Passage[][]) {
  const byId = new Map(groups.flat().map((p) => [p.id, p]));
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

const fits = (sources: Source[]) => sources.reduce((n, s) => n + s.meta.chars, 0) <= WHOLE_CHARS;

/**
 * Retrieval: embeds the question, compares it with every chunk's embedding and
 * returns the passages of the closest chunks for the model to answer from.
 */
export async function selectPassages(
  sources: Source[],
  query: string,
  signal: AbortSignal,
  onStatus: (status: string) => void,
): Promise<{ passages: Passage[]; search: { chunks: FoundChunk[]; total: number } }> {
  const perSource = [];
  for (const source of sources) {
    const chunks = await indexed(source, signal, onStatus);
    const skip = referenceIds(source.passages, source.meta.sections);
    const useful = chunks.filter((c) => c.passages.filter((p) => skip.has(p.id)).length <= c.passages.length / 2);
    perSource.push(asksForReferences(query) || useful.length === 0 ? chunks : useful);
  }

  onStatus("Finding the relevant parts");
  const [q] = await embed([`task: question answering | query: ${query.slice(0, 3500)}`], signal);
  const scored = perSource.map((chunks) => chunks.map((c) => ({ passages: c.passages, score: dot(q, c.vector) })));
  const best = (chunks: (typeof scored)[number], count: number) =>
    [...chunks].sort((a, b) => b.score - a.score).slice(0, count);

  const picked = new Set([
    ...best(scored.flat(), TOP_CHUNKS),
    // A document's opening usually says what it is, which helps broad questions.
    ...scored.map((chunks) => chunks[0]),
    // Every document gets a say, so questions that compare them can be answered.
    ...scored.flatMap((chunks) => best(chunks, 2)),
  ]);
  return {
    passages: merge([...picked].map((c) => c.passages)),
    search: {
      total: scored.flat().length,
      chunks: best([...picked], picked.size).map(({ passages, score }) => ({
        from: passages[0].id,
        to: passages.at(-1)!.id,
        score,
      })),
    },
  };
}

/** Picks passages spread evenly over everything, for study sets and podcasts. */
export function samplePassages(sources: Source[]): Passage[] {
  if (fits(sources)) return sources.flatMap((s) => s.passages);
  const total = sources.reduce((n, s) => n + s.meta.chars, 0);
  const share = (WHOLE_CHARS * 0.8) / total;
  return merge(
    sources.flatMap(({ passages }) => {
      const chunks = chunkPassages(passages);
      const count = Math.max(1, Math.floor(chunks.length * share));
      return Array.from({ length: count }, (_, i) => {
        const { from, to } = chunks[Math.floor((i * chunks.length) / count)];
        return passages.slice(from, to + 1);
      });
    }),
  );
}

export type ApiPassage = { id: number; place: string; text: string };

/** Labels passages with where they are from, the way the API expects them. */
export function forApi(sources: Source[], passages: Passage[]): ApiPassage[] {
  const places = new Map<number, string>();
  for (const { meta, passages: own } of sources) {
    for (const p of own) {
      const section = meta.sections?.[p.page - 1];
      const where = meta.kind === "text" ? section && `section "${section.slice(0, 100)}"` : `page ${p.page}`;
      const name = sources.length > 1 && `Document "${meta.name}"`;
      places.set(p.id, [name, where].filter(Boolean).join(", "));
    }
  }
  return passages.map(({ id, text }) => ({ id, text, place: places.get(id)! }));
}

export async function postJson<T>(path: string, body: unknown, signal: AbortSignal): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw new Error(await errorText(res));
  return res.json();
}

export function describeError(e: unknown) {
  return e instanceof TypeError
    ? "The server couldn't be reached. Check your connection and try again."
    : (e as Error).message;
}
