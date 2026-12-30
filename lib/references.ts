import type { Passage } from "./types";

const HEADING = /^(?:\d+\.?\s*)?(?:references|bibliography|works cited|literature cited|citations|footnotes|further reading|external links)\s*:?$/i;
const RESUMES = /^(?:appendix|appendices|annex|supplementa\w+)\b/i;
const ASKED_FOR = /\b(?:references?|bibliograph\w*|citations?|cite[sd]?|footnotes?|further reading|external links?)\b/i;

export const asksForReferences = (question: string) => ASKED_FOR.test(question);

/** Ids of passages in reference lists. They match many questions but rarely answer them. */
export function referenceIds(passages: Passage[], sections?: string[]) {
  const ids = new Set<number>();
  if (sections) {
    for (const p of passages) if (HEADING.test(sections[p.page - 1])) ids.add(p.id);
    return ids;
  }
  // PDFs have no marked headings, so look for one as a line of its own, past any table of contents.
  let inside = false;
  passages.forEach((p, i) => {
    if (i > passages.length / 3 && HEADING.test(p.text)) inside = true;
    else if (inside && p.text.length < 80 && RESUMES.test(p.text)) inside = false;
    if (inside) ids.add(p.id);
  });
  return ids;
}
