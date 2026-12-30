import type { PDFDocumentProxy } from "pdfjs-dist";
import { passagesForPage, type TextRun } from "./passages";
import type { Passage } from "./types";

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
  onPage: (done: number, total: number) => void,
) {
  const pdfjs = await loadPdfJs();
  const pages: [number, number][] = [];
  const passages: Passage[] = [];

  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    pages.push([viewport.width, viewport.height]);

    const content = await page.getTextContent();
    const runs: TextRun[] = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const t = pdfjs.Util.transform(viewport.transform, item.transform);
      runs.push({
        str: item.str,
        x: t[4],
        baseline: t[5],
        w: item.width,
        h: Math.hypot(t[2], t[3]),
      });
    }
    for (const p of passagesForPage(runs, n, viewport.width, viewport.height, passages.length)) {
      passages.push(p);
    }
    page.cleanup();
    onPage(n, pdf.numPages);
  }
  return { pages, passages };
}

export async function renderThumbnail(pdf: PDFDocumentProxy) {
  const page = await pdf.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 440 / base.width });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas.toDataURL("image/jpeg", 0.8);
}
