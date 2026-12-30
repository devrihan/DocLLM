import type { DocMeta, Passage } from "./types";

const CITE = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

export function citedIds(text: string) {
  const ids = new Set<number>();
  for (const m of text.matchAll(CITE)) {
    for (const n of m[1].split(",")) ids.add(Number(n));
  }
  return [...ids];
}

/** Turns [12] into a link the renderer shows as a page marker, and drops unknown ids. */
export function linkCitations(text: string, labelOf: (id: number) => string | undefined) {
  return text
    .replace(/\s*\[[\d,\s]*$/, "") // half-arrived marker while streaming
    .replace(CITE, (_, list: string) =>
      list
        .split(",")
        .map(Number)
        .filter((id) => labelOf(id) !== undefined)
        .map((id) => `[${labelOf(id)!.replace(/[[\]\\*_`<>|~]/g, "")}](#cite-${id})`)
        .join(" "),
    );
}

export function plainText(text: string) {
  return text
    .replace(CITE, "")
    .replace(/[*_`#>|]/g, "")
    .replace(/\s+([.,;:])/g, "$1")
    .trim();
}

const shorten = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** What a source link says, such as "p. 3" or "Contract A, p. 3". */
export function sourceLabel(meta: DocMeta, passage: Passage, several: boolean) {
  const place =
    meta.kind === "text"
      ? shorten(meta.sections?.[passage.page - 1] || (several ? "" : "Source"), 24)
      : `p. ${passage.page}`;
  return [several && shorten(meta.name, 18), place].filter(Boolean).join(", ");
}
