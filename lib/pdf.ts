import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { passagesForPage, type TextRun } from "./passages";
import type { Passage, ScannedLine } from "./types";
import type { Ocr } from "./ocr";

export async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  return pdfjs;
}

export async function openPdf(data: ArrayBuffer) {
  const pdfjs = await loadPdfJs();
  return pdfjs.getDocument({
    // pdf.js transfers the buffer to its worker, which would empty the caller's copy.
    data: new Uint8Array(data.slice(0)),
    cMapUrl: "/pdfjs/cmaps/",
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
    iccUrl: "/pdfjs/iccs/",
  });
}

export async function readPdf(
  pdf: PDFDocumentProxy,
  onStatus: (status: string) => void,
  signal: AbortSignal,
) {
  const pdfjs = await loadPdfJs();
  const pages: [number, number][] = [];
  const passages: Passage[] = [];
  const lines: ScannedLine[] = [];
  let ocr: Ocr | undefined;

  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      signal.throwIfAborted();
      onStatus(`Reading page ${n} of ${pdf.numPages}`);
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: 1 });
      const { width, height } = viewport;
      pages.push([width, height]);

      const content = await page.getTextContent();
      const runs: TextRun[] = [];
      for (const item of content.items) {
        if (!("str" in item)) continue;
        const t = pdfjs.Util.transform(viewport.transform, item.transform);
        runs.push({ str: item.str, x: t[4], baseline: t[5], w: item.width, h: Math.hypot(t[2], t[3]) });
      }
      let found = passagesForPage(runs, n, width, height, passages.length);

      if (found.length === 0 && (await hasImage(page, pdfjs.OPS))) {
        onStatus(`Reading scanned page ${n} of ${pdf.numPages}`);
        ocr ??= await (await import("./ocr")).startOcr();
        const scale = 1800 / width;
        const scan = await ocr.read(await renderPage(page, scale), scale);
        found = passagesForPage(scan.runs, n, width, height, passages.length, 0.35);
        for (const { text, x, y, w, h } of scan.lines) {
          lines.push({ page: n, text, rect: [x / width, y / height, w / width, h / height] });
        }
      }
      for (const p of found) passages.push(p);
      page.cleanup();
    }
  } finally {
    await ocr?.stop();
  }
  return { pages, passages, lines };
}

async function hasImage(page: PDFPageProxy, OPS: Record<string, number>) {
  const { fnArray } = await page.getOperatorList();
  const images = [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject];
  return fnArray.some((fn: number) => images.includes(fn));
}

async function renderPage(page: PDFPageProxy, scale: number) {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}

export async function renderThumbnail(pdf: PDFDocumentProxy) {
  const page = await pdf.getPage(1);
  const canvas = await renderPage(page, 440 / page.getViewport({ scale: 1 }).width);
  return canvas.toDataURL("image/jpeg", 0.8);
}
