const CITE = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

export function citedIds(text: string) {
  const ids = new Set<number>();
  for (const m of text.matchAll(CITE)) {
    for (const n of m[1].split(",")) ids.add(Number(n));
  }
  return [...ids];
}

/** Turns [12] into a link the renderer shows as a page marker, and drops unknown ids. */
export function linkCitations(text: string, pageOf: (id: number) => number | undefined) {
  return text
    .replace(/\s*\[[\d,\s]*$/, "") // half-arrived marker while streaming
    .replace(CITE, (_, list: string) =>
      list
        .split(",")
        .map(Number)
        .filter((id) => pageOf(id) !== undefined)
        .map((id) => `[p. ${pageOf(id)}](#cite-${id})`)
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
