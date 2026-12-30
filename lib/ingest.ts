import { passagesForBlocks, type Block } from "./passages";
import { openPdf, readPdf, renderThumbnail } from "./pdf";
import { errorText } from "./search";
import { addDoc } from "./store";
import type { DocMeta, Passage, ScannedLine } from "./types";

export const ACCEPT = ".pdf,.docx,.txt,.md,application/pdf";
const MAX_BYTES = 50 * 1024 * 1024;

type Progress = { onStatus: (status: string) => void; signal: AbortSignal };

/** Adds a file to this browser's library and returns its id. */
export async function importFile(file: File, progress: Progress) {
  if (file.size > MAX_BYTES) throw new Error(`${file.name} is over 50 MB. Choose a smaller file.`);
  const [, name, ext] = file.name.match(/^(.*)\.([^.]+)$/) ?? [null, file.name, ""];
  const data = await file.arrayBuffer();
  switch (ext!.toLowerCase()) {
    case "pdf":
      return importPdf(name!, data, progress);
    case "docx":
      return importText(name!, data, await readDocx(data, file.name));
    case "txt":
    case "md":
      return importText(name!, data, readPlain(new TextDecoder().decode(data)));
    case "doc":
      throw new Error("Old .doc files aren't supported. Save it as .docx in Word, then add it again.");
    default:
      throw new Error(`${file.name} isn't supported. Add a PDF, Word (.docx), text or Markdown file.`);
  }
}

export async function importUrl(address: string, progress: Progress) {
  progress.onStatus("Fetching the page");
  const res = await fetch("/api/page", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: address }),
    signal: progress.signal,
  });
  if (!res.ok) throw new Error(await errorText(res));
  const url = decodeURIComponent(res.headers.get("X-Source-Url")!);
  const type = res.headers.get("X-Source-Type")!;
  const data = await res.arrayBuffer();

  if (type.includes("pdf")) {
    const name = decodeURIComponent(new URL(url).pathname.split("/").pop() || "PDF").replace(/\.pdf$/i, "");
    return importPdf(name, data, progress, url);
  }
  const charset = type.match(/charset=["']?([\w-]+)/i)?.[1] ?? "utf-8";
  let text: string;
  try {
    text = new TextDecoder(charset).decode(data);
  } catch {
    text = new TextDecoder().decode(data);
  }
  if (type.startsWith("text/plain")) return importText(new URL(url).hostname, data, readPlain(text), url);

  // A parsed document never runs scripts or loads images.
  const page = new DOMParser().parseFromString(text, "text/html");
  const { Readability } = await import("@mozilla/readability");
  const article = new Readability(page).parse();
  const blocks = article?.content
    ? readHtml(new DOMParser().parseFromString(article.content, "text/html").body)
    : [];
  if (blocks.reduce((n, b) => n + b.text.length, 0) < 200) {
    throw new Error("No article text was found on that page. It may need a login, or load its text with scripts.");
  }
  return importText(article?.title?.trim() || new URL(url).hostname, data, blocks, url);
}

async function importPdf(name: string, data: ArrayBuffer, { onStatus, signal }: Progress, url?: string) {
  const task = await openPdf(data);
  try {
    const pdf = await task.promise.catch((e: Error) => {
      throw new Error(
        e.name === "PasswordException"
          ? "That PDF is password protected. Remove the password, then add it again."
          : "That file couldn't be opened as a PDF. Check that it opens in another viewer.",
      );
    });
    const { pages, passages, lines } = await readPdf(pdf, onStatus, signal);
    if (passages.length === 0) throw new Error("No readable text was found in that PDF.");
    return await save({ name, kind: "pdf", pages, url, thumbnail: await renderThumbnail(pdf) }, data, passages, lines);
  } finally {
    await task.destroy();
  }
}

async function importText(name: string, data: ArrayBuffer, blocks: Block[], url?: string) {
  const { passages, sections } = passagesForBlocks(blocks);
  if (passages.length === 0) throw new Error("No readable text was found in that file.");
  return save({ name, kind: "text", pages: [], sections, url, thumbnail: drawThumbnail(name, blocks) }, data, passages, []);
}

async function save(
  about: Pick<DocMeta, "name" | "kind" | "pages" | "sections" | "url" | "thumbnail">,
  data: ArrayBuffer,
  passages: Passage[],
  lines: ScannedLine[],
) {
  const now = Date.now();
  const meta: DocMeta = {
    ...about,
    id: crypto.randomUUID(),
    chars: passages.reduce((n, p) => n + p.text.length, 0),
    addedAt: now,
    openedAt: now,
  };
  await addDoc(meta, data, passages, lines);
  return meta.id;
}

async function readDocx(data: ArrayBuffer, fileName: string) {
  const { default: mammoth } = await import("mammoth");
  const { value } = await mammoth.convertToHtml({ arrayBuffer: data }).catch(() => {
    throw new Error(`${fileName} couldn't be opened as a Word document.`);
  });
  return readHtml(new DOMParser().parseFromString(value, "text/html").body);
}

function readPlain(text: string): Block[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n|\n(?=\s*(?:#{1,6}|[-*•]|\d+[.)])\s)|(?<=^#{1,6} .*)\n/m)
    .map((raw): Block => {
      const block = raw.trim();
      const heading = block.match(/^#{1,6}\s+(.*)/);
      if (heading) return { tag: "heading", text: heading[1] };
      const item = block.match(/^[-*•]\s+([\s\S]*)/);
      return { tag: item ? "item" : "text", text: (item ? item[1] : block).replace(/\s+/g, " ") };
    })
    .filter((b) => b.text);
}

const BLOCKS = new Set(
  "ADDRESS ARTICLE ASIDE BLOCKQUOTE BODY DD DIV DL DT FIGCAPTION FIGURE FOOTER H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN OL P PRE SECTION TABLE TBODY TD TFOOT TH THEAD TR UL".split(" "),
);
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "BUTTON"]);

/** Flattens HTML to headings, list items and paragraphs. Only text is kept. */
export function readHtml(root: Element): Block[] {
  const blocks: Block[] = [];
  let inline = "";
  const flush = (tag: Block["tag"]) => {
    const text = inline.replace(/\s+/g, " ").trim();
    if (text) blocks.push({ tag, text });
    inline = "";
  };
  const walk = (el: Element, tag: Block["tag"]) => {
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) inline += node.textContent;
      if (!(node instanceof Element)) continue;
      const name = node.tagName.toUpperCase();
      if (SKIP.has(name)) continue;
      // Footnote markers such as [1] are clutter once the links are gone.
      if (name === "SUP" && /^\s*\[[\w\s]+\]\s*$/.test(node.textContent!)) continue;
      if (name === "BR") inline += " ";
      else if (name === "TR") {
        flush(tag);
        inline = [...node.children].map((c) => c.textContent!.trim()).filter(Boolean).join(" | ");
        flush("text");
      } else if (BLOCKS.has(name)) {
        flush(tag);
        const own = /^H[1-6]$/.test(name) ? "heading" : name === "LI" ? "item" : tag;
        walk(node, own);
        flush(own);
      } else walk(node, tag);
    }
  };
  walk(root, "text");
  flush("text");
  return blocks;
}

function drawThumbnail(name: string, blocks: Block[]) {
  const canvas = document.createElement("canvas");
  canvas.width = 440;
  canvas.height = 572;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, 440, 572);
  c.fillStyle = "#12241d";
  let y = 70;
  const write = (text: string, font: string, step: number, maxLines: number) => {
    c.font = font;
    let line = "";
    let lines = 0;
    for (const word of [...text.split(" "), null]) {
      if (word === null || c.measureText(`${line} ${word}`).width > 350) {
        if (y > 540 || lines++ >= maxLines) return;
        c.fillText(line, 45, y, 350);
        y += step;
        line = word ?? "";
      } else line = line ? `${line} ${word}` : word;
    }
  };
  write(name, "600 28px Georgia", 34, 3);
  y += 12;
  for (const b of blocks.slice(0, 30)) {
    if (y > 540) break;
    write(b.text.slice(0, 600), b.tag === "heading" ? "600 17px Georgia" : "14px Georgia", 20, 12);
    y += 8;
  }
  return canvas.toDataURL("image/jpeg", 0.8);
}
