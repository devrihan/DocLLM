"use client";

import { useEffect, useMemo, useRef } from "react";
import type { DocMeta, Passage } from "@/lib/types";
import type { Target } from "./PdfViewer";
import { ViewerHeader } from "./ViewerHeader";

/** Shows Word files, web pages and plain text as one long sheet. */
export function TextViewer({ title, meta, passages, marks, target }: {
  title: React.ReactNode;
  meta: DocMeta;
  passages: Passage[];
  marks: Passage[];
  target: Target | null;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const blocks = useMemo(() => [...Map.groupBy(passages, (p) => p.block).values()], [passages]);
  const marked = useMemo(() => new Set(marks.map((m) => m.id)), [marks]);

  useEffect(() => {
    if (!target) return;
    // On phones this panel is shown by the same click, so wait for it to have a size.
    const frame = requestAnimationFrame(() => {
      scroller.current!.querySelector(`[data-passage="${target.id}"]`)?.scrollIntoView({
        block: "center",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return (
    <div className="on-desk flex h-full flex-col">
      <ViewerHeader title={title}>
        {meta.url && (
          <a href={meta.url} target="_blank" rel="noreferrer" className="shrink-0 text-sm text-desk-text underline underline-offset-4">Original page</a>
        )}
      </ViewerHeader>
      <div ref={scroller} tabIndex={0} aria-label="Text" className="min-h-0 flex-1 overflow-auto px-4 py-6 sm:px-8">
        <article className="mx-auto max-w-[46rem] bg-white px-6 py-10 font-serif text-[1.05rem] leading-[1.7] text-ink shadow-[0_10px_26px_-10px_rgb(6_24_18/0.7)] [overflow-wrap:anywhere] sm:px-14 sm:py-16">
          <h2 className="mb-8 text-3xl leading-tight font-semibold">{meta.name}</h2>
          {blocks.map((block) => {
            const { tag, id } = block[0];
            const text = block.map((p) => (
              <span
                key={p.id === target?.id ? `${p.id}-${target.nonce}` : p.id}
                data-passage={p.id}
                data-mark={p.id === target?.id ? "active" : marked.has(p.id) ? "related" : undefined}
                className={p.id === target?.id ? "text-mark" : marked.has(p.id) ? "bg-marker/35" : undefined}
              >
                {p.text}{" "}
              </span>
            ));
            if (tag === "heading") return <h3 key={id} className="mt-9 mb-3 text-xl leading-snug font-semibold">{text}</h3>;
            if (tag === "item") return <p key={id} className="mb-2 ml-5 list-item list-disc">{text}</p>;
            return <p key={id} className="mb-4">{text}</p>;
          })}
        </article>
      </div>
    </div>
  );
}
