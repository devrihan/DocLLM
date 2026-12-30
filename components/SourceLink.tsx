"use client";

import { createContext, useContext } from "react";
import type { Passage } from "@/lib/types";

export type Sources = {
  find: (id: number) => { passage: Passage; label: string } | undefined;
  /** Opens a passage and highlights it, with others from the same answer marked faintly. */
  show: (id: number, related?: number[]) => void;
  activeId?: number;
};

export const SourcesContext = createContext<Sources | null>(null);
export const useSources = () => useContext(SourcesContext)!;

export function SourceLink({ id, related }: { id: number; related?: number[] }) {
  const { find, show, activeId } = useSources();
  const source = find(id);
  if (!source) return null;
  return (
    <button
      type="button"
      onClick={() => show(id, related)}
      title={source.passage.text}
      aria-label={`Show source, ${source.label}`}
      aria-pressed={activeId === id}
      className="mx-0.5 rounded-sm bg-marker/45 px-1.5 text-left font-sans text-[0.8rem] leading-5 font-semibold hover:bg-marker aria-pressed:bg-marker"
    >
      {source.label}
    </button>
  );
}
