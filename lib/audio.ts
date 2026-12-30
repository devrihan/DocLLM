import { errorText, wait } from "./search";

const RATE = 24_000;
const BATCH_CHARS = 2200;

/** Reads lines aloud with Gemini's voices and returns a WAV file. */
export async function speak(
  lines: { speaker?: string; text: string }[],
  signal: AbortSignal,
  onProgress?: (fraction: number) => void,
): Promise<ArrayBuffer> {
  const batches: (typeof lines)[] = [];
  let size = Infinity;
  for (const line of lines) {
    if (size + line.text.length > BATCH_CHARS) {
      batches.push([]);
      size = 0;
    }
    batches.at(-1)!.push(line);
    size += line.text.length;
  }

  const parts: ArrayBuffer[] = [];
  for (const [i, batch] of batches.entries()) {
    onProgress?.(i / batches.length);
    parts.push(await fetchSpeech(batch, signal));
  }
  return toWav(parts);
}

async function fetchSpeech(lines: { speaker?: string; text: string }[], signal: AbortSignal) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("/api/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lines }),
      signal,
    });
    if (res.ok) return res.arrayBuffer();
    // A podcast needs a few requests in a row, which can brush the per-minute limit.
    if (res.status === 429 && attempt < 2 && lines.length > 1) {
      await wait(25_000, signal);
      continue;
    }
    throw new Error(await errorText(res));
  }
}

/** Splits long text at sentence ends so each piece fits in one request. */
export function speechPieces(text: string) {
  const pieces: string[] = [""];
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(text)) {
    if (pieces.at(-1)!.length + segment.length > BATCH_CHARS) pieces.push("");
    pieces[pieces.length - 1] += segment.slice(0, BATCH_CHARS);
  }
  return pieces.filter((p) => p.trim()).map((p) => ({ text: p.trim() }));
}

function toWav(parts: ArrayBuffer[]) {
  const length = parts.reduce((n, p) => n + p.byteLength, 0);
  const wav = new Uint8Array(44 + length);
  const view = new DataView(wav.buffer);
  const ascii = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, "RIFF");
  view.setUint32(4, 36 + length, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, length, true);
  let at = 44;
  for (const part of parts) {
    wav.set(new Uint8Array(part), at);
    at += part.byteLength;
  }
  return wav.buffer;
}
