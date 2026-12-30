// Text recognition for scanned pages. It runs in this browser; only the English
// language file is downloaded, once, from the tesseract.js CDN.
import type { TextRun } from "./passages";

export type Ocr = Awaited<ReturnType<typeof startOcr>>;

export async function startOcr() {
  const { createWorker } = await import("tesseract.js");
  const base = `${location.origin}/tesseract`;
  const worker = await createWorker("eng", 1, {
    workerPath: `${base}/worker.min.js`,
    corePath: base,
  }).catch(() => {
    throw new Error("The text reader for scans couldn't be loaded. Check your connection and try again.");
  });

  return {
    /** Reads a page image and returns positions in page units. */
    async read(canvas: HTMLCanvasElement, scale: number) {
      const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
      const runs: TextRun[] = [];
      const lines: { text: string; x: number; y: number; w: number; h: number }[] = [];
      for (const block of data.blocks ?? []) {
        for (const line of block.paragraphs.flatMap((p) => p.lines)) {
          const words = line.words.filter((w) => w.confidence > 30 && w.text.trim());
          if (words.length === 0) continue;
          const { x0, y0, x1, y1 } = line.bbox;
          const h = (y1 - y0) / scale;
          for (const w of words) {
            if (w !== words[0]) runs.push({ str: " ", x: 0, baseline: 0, w: 0, h: 0 });
            runs.push({
              str: w.text,
              x: w.bbox.x0 / scale,
              // One baseline per line, so a tilted scan doesn't split it.
              baseline: y0 / scale + h * 0.85,
              w: (w.bbox.x1 - w.bbox.x0) / scale,
              h,
            });
          }
          lines.push({
            text: words.map((w) => w.text).join(" "),
            x: x0 / scale, y: y0 / scale, w: (x1 - x0) / scale, h,
          });
        }
      }
      return { runs, lines };
    },
    stop: () => worker.terminate(),
  };
}
