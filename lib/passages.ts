import type { BlockTag, Passage, Rect } from "./types";

type Span = { start: number; end: number; x: number; y: number; w: number; h: number };
export type TextRun = { str: string; x: number; baseline: number; w: number; h: number };

const MAX_PASSAGE = 450;

/** Joins positioned text runs into page text, keeping where each run came from. */
export function layoutText(runs: TextRun[], sizeJump: number) {
  let text = "";
  const spans: Span[] = [];
  let prev: TextRun | null = null;

  for (const run of runs) {
    if (!run.str.trim()) {
      if (text && !/\s$/.test(text)) text += " ";
      continue;
    }
    if (prev) {
      const drop = Math.abs(run.baseline - prev.baseline);
      const tallest = Math.max(run.h, prev.h);
      if (drop > tallest * 0.5) {
        const newBlock =
          drop > tallest * 1.75 || Math.abs(run.h - prev.h) / tallest > sizeJump;
        text = text.trimEnd() + (newBlock ? "\n" : " ");
      }
    }
    const start = text.length;
    text += run.str;
    spans.push({
      start,
      end: text.length,
      x: run.x,
      y: run.baseline - run.h * 0.85,
      w: run.w,
      h: run.h * 1.12,
    });
    prev = run;
  }
  return { text, spans };
}

function* sentences(text: string): Generator<[number, number]> {
  const segmenter = new Intl.Segmenter(undefined, { granularity: "sentence" });
  let blockStart = 0;
  for (const block of text.split("\n")) {
    let pending: number | null = null;
    for (const { segment, index } of segmenter.segment(block)) {
      const start: number = pending ?? index;
      const end = index + segment.length;
      // Keep list markers such as "1." with the sentence they introduce.
      if (end - start < 6 && end < block.length) {
        pending = start;
        continue;
      }
      pending = null;
      yield* split(block, blockStart, start, end);
    }
    blockStart += block.length + 1;
  }
}

function* split(block: string, offset: number, start: number, end: number): Generator<[number, number]> {
  while (end - start > MAX_PASSAGE) {
    const space = block.lastIndexOf(" ", start + MAX_PASSAGE);
    const cut = space > start ? space : start + MAX_PASSAGE;
    yield [offset + start, offset + cut];
    start = cut;
  }
  yield [offset + start, offset + end];
}

function rectsFor(spans: Span[], start: number, end: number, width: number, height: number): Rect[] {
  const lines: { x: number; y: number; r: number; b: number }[] = [];
  for (const s of spans) {
    const from = Math.max(start, s.start);
    const to = Math.min(end, s.end);
    if (from >= to) continue;
    const perChar = s.w / (s.end - s.start);
    const box = {
      x: s.x + (from - s.start) * perChar,
      y: s.y,
      r: s.x + (to - s.start) * perChar,
      b: s.y + s.h,
    };
    const last = lines.at(-1);
    if (last && Math.abs(last.y - box.y) < s.h * 0.4 && box.x >= last.x) {
      last.r = Math.max(last.r, box.r);
      last.y = Math.min(last.y, box.y);
      last.b = Math.max(last.b, box.b);
    } else {
      lines.push(box);
    }
  }
  const round = (n: number) => Math.round(n * 1e4) / 1e4;
  return lines.map((l) => [
    round(l.x / width),
    round(l.y / height),
    round((l.r - l.x) / width),
    round((l.b - l.y) / height),
  ]);
}

export function passagesForPage(
  runs: TextRun[],
  page: number,
  width: number,
  height: number,
  firstId: number,
  /** How different two lines' text sizes must be to count as heading and body. */
  sizeJump = 0.08,
): Passage[] {
  const { text, spans } = layoutText(runs, sizeJump);
  const out: Passage[] = [];
  for (let [start, end] of sentences(text)) {
    while (start < end && /\s/.test(text[start])) start++;
    while (end > start && /\s/.test(text[end - 1])) end--;
    const piece = text.slice(start, end);
    if (!/[\p{L}\p{N}]/u.test(piece)) continue;
    out.push({
      id: firstId + out.length,
      page,
      text: piece,
      rects: rectsFor(spans, start, end, width, height),
    });
  }
  return out;
}

export type Block = { tag: BlockTag; text: string };

/** Splits text blocks into passages. Every heading starts a new section. */
export function passagesForBlocks(blocks: Block[]) {
  const passages: Passage[] = [];
  const sections: string[] = [];
  blocks.forEach(({ tag, text }, block) => {
    if (tag === "heading" || sections.length === 0) sections.push(tag === "heading" ? text : "");
    for (const [start, end] of sentences(text.replace(/\n/g, " "))) {
      const piece = text.slice(start, end).trim();
      if (!piece) continue;
      passages.push({ id: passages.length, page: sections.length, text: piece, rects: [], block, tag });
    }
  });
  return { passages, sections };
}
