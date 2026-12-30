"use client";

import type { Message } from "@/lib/types";
import { SourceLink, useSources } from "./SourceLink";

/** The chunks retrieval picked for an answer, best match first. */
export function Retrieval({ search, cited }: { search: NonNullable<Message["search"]>; cited: number[] }) {
  const { find } = useSources();
  const { chunks, total } = search;
  return (
    <div className="mt-4 border-t border-line pt-4">
      <p className="text-sm text-muted">
        {chunks.length === total
          ? `There were only ${total} chunks of text, so the model got all of them. They are ranked by similarity to your question.`
          : `Your question was compared with ${total} chunks of text. These ${chunks.length} were sent to the model.`}{" "}
        A higher score is closer in meaning.
      </p>
      <ol className="mt-3">
        {chunks.map(({ from, to, score }) => {
          const ids = Array.from({ length: to - from + 1 }, (_, i) => from + i);
          const text = ids.map((id) => find(id)?.passage.text).filter(Boolean).join(" ");
          if (!text) return null;
          return (
            <li key={from} className="border-b border-line py-3">
              <div className="flex items-center gap-2 text-sm">
                <span className="w-10 font-semibold tabular-nums">{score.toFixed(2)}</span>
                <SourceLink id={from} related={ids} />
                {cited.some((id) => id >= from && id <= to) && <span className="ml-auto text-muted">Cited in the answer</span>}
              </div>
              <p className="mt-1.5 line-clamp-3 font-serif text-[0.95rem] leading-normal [overflow-wrap:anywhere]">{text}</p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
