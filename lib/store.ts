// Everything lives in this browser's IndexedDB. Components only use the
// functions below, so a hosted database can replace this file later.
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { DocMeta, DocSet, Episode, Message, Passage, ScannedLine, Study } from "./types";

interface Schema extends DBSchema {
  docs: { key: string; value: DocMeta };
  files: { key: string; value: ArrayBuffer };
  passages: { key: string; value: Passage[] };
  vectors: { key: string; value: Float32Array[] };
  lines: { key: string; value: ScannedLine[] };
  sets: { key: string; value: DocSet };
  // Kept per document or per set, under its id.
  chats: { key: string; value: Message[] };
  study: { key: string; value: Study };
  episodes: { key: string; value: Episode };
}

const PER_DOC = ["docs", "files", "passages", "vectors", "lines"] as const;
const PER_SPACE = ["chats", "study", "episodes"] as const;
const STORES = [...PER_DOC, "sets", ...PER_SPACE] as const;
let connection: Promise<IDBPDatabase<Schema>> | undefined;

function db() {
  connection ??= openDB<Schema>("docllm", 2, {
    upgrade(database) {
      for (const name of STORES) {
        if (!database.objectStoreNames.contains(name)) database.createObjectStore(name);
      }
    },
    // Let a newer version of the app in another tab upgrade the database.
    blocking(_old, _new, event) {
      (event.target as IDBDatabase).close();
      connection = undefined;
    },
  });
  return connection;
}

const newest = (a: { openedAt: number }, b: { openedAt: number }) => b.openedAt - a.openedAt;

export async function listLibrary() {
  const d = await db();
  const [docs, sets] = await Promise.all([d.getAll("docs"), d.getAll("sets")]);
  return { docs: docs.sort(newest), sets: sets.sort(newest) };
}

export async function addDoc(meta: DocMeta, file: ArrayBuffer, passages: Passage[], lines: ScannedLine[]) {
  const tx = (await db()).transaction(["docs", "files", "passages", "lines"], "readwrite");
  await Promise.all([
    tx.objectStore("docs").put(meta, meta.id),
    tx.objectStore("files").put(file, meta.id),
    tx.objectStore("passages").put(passages, meta.id),
    tx.objectStore("lines").put(lines, meta.id),
    tx.done,
  ]);
}

/** Groups documents into a set, reusing one that already holds exactly these. */
export async function openSet(docIds: string[]) {
  const d = await db();
  const key = [...docIds].sort().join();
  const same = (await d.getAll("sets")).find((s) => s.members.map((m) => m.doc).sort().join() === key);
  if (same) return same.id;

  const members: DocSet["members"] = [];
  let offset = 0;
  for (const doc of docIds) {
    members.push({ doc, offset });
    offset += (await d.get("passages", doc))?.length ?? 0;
  }
  const set: DocSet = { id: crypto.randomUUID(), members, openedAt: Date.now() };
  await d.put("sets", set, set.id);
  return set.id;
}

/** One open document, with passage ids shifted so they are unique in its space. */
export type Source = { meta: DocMeta; file: ArrayBuffer; passages: Passage[]; lines: ScannedLine[] };

/** Loads what an id refers to: a single document, or a set of them. */
export async function openSpace(id: string) {
  const d = await db();
  const [doc, set] = await Promise.all([d.get("docs", id), d.get("sets", id)]);
  const members = doc ? [{ doc: id, offset: 0 }] : (set?.members ?? []);

  const sources: Source[] = [];
  for (const { doc: docId, offset } of members) {
    const [meta, file, passages, lines] = await Promise.all([
      d.get("docs", docId), d.get("files", docId), d.get("passages", docId), d.get("lines", docId),
    ]);
    if (!meta || !file || !passages) continue;
    sources.push({
      meta, file, lines: lines ?? [],
      passages: offset ? passages.map((p) => ({ ...p, id: p.id + offset })) : passages,
    });
  }
  if (sources.length === 0) return null;

  const openedAt = Date.now();
  if (doc) await d.put("docs", { ...doc, openedAt }, id);
  else await d.put("sets", { ...set!, openedAt }, id);
  const [messages, study, episode] = await Promise.all([d.get("chats", id), d.get("study", id), d.get("episodes", id)]);
  return { id, sources, messages: messages ?? [], study: study ?? {}, episode: episode ?? null };
}

export async function deleteSet(id: string) {
  const tx = (await db()).transaction(["sets", ...PER_SPACE], "readwrite");
  await Promise.all([
    tx.objectStore("sets").delete(id),
    ...PER_SPACE.map((name) => tx.objectStore(name).delete(id)),
    tx.done,
  ]);
}

export async function deleteDoc(id: string) {
  const d = await db();
  const sets = await d.getAll("sets");
  const tx = d.transaction([...PER_DOC, ...PER_SPACE], "readwrite");
  await Promise.all([...[...PER_DOC, ...PER_SPACE].map((name) => tx.objectStore(name).delete(id)), tx.done]);
  // Sets keep their other documents. One document alone is no longer a set.
  for (const set of sets) {
    const members = set.members.filter((m) => m.doc !== id);
    if (members.length === set.members.length) continue;
    if (members.length < 2) await deleteSet(set.id);
    else await d.put("sets", { ...set, members }, set.id);
  }
}

export async function saveChat(id: string, messages: Message[]) {
  await (await db()).put("chats", messages, id);
}

export async function saveStudy(id: string, study: Study) {
  await (await db()).put("study", study, id);
}

export async function saveEpisode(id: string, episode: Episode) {
  await (await db()).put("episodes", episode, id);
}

export async function getVectors(id: string) {
  return (await (await db()).get("vectors", id)) ?? [];
}

export async function saveVectors(id: string, vectors: Float32Array[]) {
  await (await db()).put("vectors", vectors, id);
}
