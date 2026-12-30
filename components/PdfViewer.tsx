"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { loadPdfJs, openPdf } from "@/lib/pdf";
import type { Passage, ScannedLine } from "@/lib/types";
import { ViewerHeader } from "./ViewerHeader";

export type Target = { id: number; related: number[]; nonce: number };

const GAP = 20;
const NONE: never[] = [];
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

export function PdfViewer({ title, file, pages, lines, marks, target }: {
  title: React.ReactNode;
  file: ArrayBuffer;
  pages: [number, number][];
  lines: ScannedLine[];
  marks: Passage[];
  target: Target | null;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [current, setCurrent] = useState(1);

  useEffect(() => {
    let live = true;
    const task = openPdf(file);
    task.then((t) => t.promise).then((p) => live && setPdf(p), () => live && setFailed(true));
    return () => {
      live = false;
      task.then((t) => t.destroy());
    };
  }, [file]);

  useEffect(() => {
    const el = scroller.current!;
    // Width is 0 while the phone layout hides this panel; keep the last real one.
    const observer = new ResizeObserver(() => el.clientWidth && setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const pageWidth = Math.round(Math.min(Math.max(width - 48, 240), 900) * zoom);

  // Keep the same spot in view when the pages change size.
  const lastWidth = useRef(pageWidth);
  useLayoutEffect(() => {
    const el = scroller.current!;
    if (lastWidth.current && lastWidth.current !== pageWidth) el.scrollTop *= pageWidth / lastWidth.current;
    lastWidth.current = pageWidth;
  }, [pageWidth]);

  useEffect(() => {
    const el = scroller.current!;
    const passage = target && marks.find((m) => m.id === target.id);
    if (!passage || !width) return;
    const page = el.querySelector<HTMLElement>(`[data-page="${passage.page}"]`);
    if (!page) return;
    const [x, y] = passage.rects[0] ?? [0, 0];
    el.scrollTo({
      top: page.offsetTop + y * page.offsetHeight - el.clientHeight * 0.3,
      left: page.offsetLeft + x * page.offsetWidth - 40,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
    // Only a new citation click should move the page, not a resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, width > 0]);

  function onScroll() {
    const el = scroller.current!;
    const middle = el.scrollTop + el.clientHeight / 2;
    let page = 1;
    for (const node of el.querySelectorAll<HTMLElement>("[data-page]")) {
      if (node.offsetTop > middle) break;
      page = Number(node.dataset.page);
    }
    setCurrent(page);
  }

  const byPage = useMemo(() => ({
    marks: Map.groupBy(marks, (m) => m.page),
    lines: Map.groupBy(lines, (l) => l.page),
  }), [marks, lines]);

  const step = (by: number) => setZoom(ZOOMS[ZOOMS.indexOf(zoom) + by]);
  const zoomButton = "grid size-9 place-items-center rounded-md text-xl leading-none hover:bg-desk disabled:opacity-40";

  return (
    <div className="on-desk flex h-full flex-col text-desk-text">
      <ViewerHeader title={title}>
        <p className="shrink-0 text-sm tabular-nums max-sm:hidden">Page {current} of {pages.length}</p>
        <div className="flex shrink-0">
          <button aria-label="Zoom out" disabled={zoom === ZOOMS[0]} onClick={() => step(-1)} className={zoomButton}>−</button>
          <button aria-label="Zoom in" disabled={zoom === ZOOMS.at(-1)} onClick={() => step(1)} className={zoomButton}>+</button>
        </div>
      </ViewerHeader>
      <div ref={scroller} onScroll={onScroll} tabIndex={0} aria-label="Pages" className="relative min-h-0 flex-1 overflow-auto">
        {failed && <p role="alert" className="p-8 text-lg">The PDF couldn&apos;t be displayed. Delete it from your documents and add it again.</p>}
        {width > 0 && !failed && (
          <div className="mx-auto flex w-max min-w-full flex-col items-center px-6 py-6" style={{ gap: GAP }}>
            {pages.map(([w, h], i) => (
              <Page
                key={i}
                pdf={pdf}
                number={i + 1}
                scale={pageWidth / w}
                width={pageWidth}
                height={Math.round((pageWidth * h) / w)}
                marks={byPage.marks.get(i + 1) ?? NONE}
                lines={byPage.lines.get(i + 1) ?? NONE}
                activeId={target?.id}
                nonce={target?.nonce}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const Page = memo(function Page({ pdf, number, scale, width, height, marks, lines, activeId, nonce }: {
  pdf: PDFDocumentProxy | null;
  number: number;
  scale: number;
  width: number;
  height: number;
  marks: Passage[];
  lines: ScannedLine[];
  activeId?: number;
  nonce?: number;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: "1000px 0px" });
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={frame} data-page={number} className="relative bg-white shadow-[0_10px_26px_-10px_rgb(6_24_18/0.7)]" style={{ width, height }}>
      {near && pdf && <PageContent pdf={pdf} number={number} scale={scale} />}
      {near && lines.map(({ text, rect: [x, y, w, h] }, i) => (
        // Scans have no text of their own to select, so the recognised lines stand in.
        <span
          key={i}
          className="absolute cursor-text overflow-hidden text-justify leading-none whitespace-nowrap text-transparent [text-align-last:justify] selection:bg-desk/30"
          style={{ left: x * width, top: y * height, width: w * width, height: h * height, fontSize: h * height * 0.75 }}
        >
          {text}{" "}
        </span>
      ))}
      <div className="pointer-events-none absolute inset-0">
        {marks.flatMap((m) =>
          m.rects.map(([x, y, w, h], i) => (
            <div
              key={m.id === activeId ? `${m.id}-${i}-${nonce}` : `${m.id}-${i}`}
              data-mark={m.id === activeId ? "active" : "related"}
              className={`absolute ${m.id === activeId ? "stroke" : "stroke-faint"}`}
              style={{
                left: `calc(${x * 100}% - 2px)`,
                top: `${y * 100}%`,
                width: `calc(${w * 100}% + 4px)`,
                height: `${h * 100}%`,
                animationDelay: `${250 + i * 120}ms`,
              }}
            />
          )),
        )}
      </div>
    </div>
  );
});

function PageContent({ pdf, number, scale }: { pdf: PDFDocumentProxy; number: number; scale: number }) {
  const canvasHost = useRef<HTMLDivElement>(null);
  const textHost = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    let stop = () => {};
    (async () => {
      const [{ TextLayer }, page] = await Promise.all([loadPdfJs(), pdf.getPage(number)]);
      if (!live) return;
      const viewport = page.getViewport({ scale });
      const density = Math.min(window.devicePixelRatio || 1, 2);
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width * density);
      canvas.height = Math.floor(viewport.height * density);
      canvas.className = "size-full";
      const render = page.render({ canvas, viewport: page.getViewport({ scale: scale * density }) });
      stop = () => render.cancel();
      await render.promise;
      if (!live) return;
      // Swapped in when finished, so zooming never flashes a blank page.
      canvasHost.current?.replaceChildren(canvas);

      const container = document.createElement("div");
      container.className = "textLayer";
      container.style.setProperty("--total-scale-factor", String(scale));
      const layer = new TextLayer({ textContentSource: page.streamTextContent(), container, viewport });
      stop = () => layer.cancel();
      await layer.render();
      if (live) textHost.current?.replaceChildren(container);
    })().catch((e: Error) => {
      if (live) console.error(`Page ${number} failed to render`, e);
    });
    return () => {
      live = false;
      stop();
    };
  }, [pdf, number, scale]);

  return (
    <>
      <div ref={canvasHost} className="absolute inset-0" />
      <div ref={textHost} className="absolute inset-0" />
    </>
  );
}
