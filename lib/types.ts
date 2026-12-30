/** x, y, width, height as fractions of the page. */
export type Rect = [number, number, number, number];

/** A sentence-sized piece of a document. `id` is what answers cite. */
export type Passage = {
  id: number;
  /** Page number in a PDF, section number in anything else. Starts at 1. */
  page: number;
  text: string;
  rects: Rect[];
  /** Text documents only: which block this belongs to, and how to show it. */
  block?: number;
  tag?: BlockTag;
};
export type BlockTag = "heading" | "item" | "text";

export type DocMeta = {
  id: string;
  name: string;
  /** Missing on documents added before other file types were supported. */
  kind?: "pdf" | "text";
  /** Width and height of each page in PDF points. Empty for text documents. */
  pages: [number, number][];
  /** Section headings of a text document. */
  sections?: string[];
  /** Where a web page came from. */
  url?: string;
  chars: number;
  addedAt: number;
  openedAt: number;
  thumbnail: string;
};

/** Text found on a scanned page, so it can still be selected. */
export type ScannedLine = { page: number; text: string; rect: Rect };

/** A chunk the search picked: its first and last passage, and its similarity to the question. */
export type FoundChunk = { from: number; to: number; score: number };

export type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  quote?: string;
  /** Answers only: what retrieval picked, best first, out of how many chunks. */
  search?: { chunks: FoundChunk[]; total: number };
};

/** Several documents asked together. `offset` keeps passage ids unique across them. */
export type DocSet = { id: string; members: { doc: string; offset: number }[]; openedAt: number };

export type Card = { front: string; back: string; source: number };
export type Question = { question: string; options: string[]; answer: number; why: string; source: number };
export type Study = { cards?: Card[]; quiz?: Question[] };

export type Line = { speaker: string; text: string; source: number | null };
export type Episode = { title: string; lines: Line[]; audio: ArrayBuffer };
