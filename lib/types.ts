/** x, y, width, height as fractions of the page. */
export type Rect = [number, number, number, number];

/** A sentence-sized piece of the document. `id` is its index and is what answers cite. */
export type Passage = { id: number; page: number; text: string; rects: Rect[] };

export type DocMeta = {
  id: string;
  name: string;
  /** Width and height of each page in PDF points. */
  pages: [number, number][];
  chars: number;
  addedAt: number;
  openedAt: number;
  thumbnail: string;
};

export type Message = { id: string; role: "user" | "assistant"; text: string };
