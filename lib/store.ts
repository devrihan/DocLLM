// Everything lives in this browser's IndexedDB. Components only use the
// functions below, so a hosted database can replace this file later.
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { DocMeta, Message, Passage } from "./types";

interface Schema extends DBSchema {
  docs: { key: string; value: DocMeta };
  files: { key: string; value: ArrayBuffer };
  passages: { key: string; value: Passage[] };
  vectors: { key: string; value: Float32Array[] };
  chats: { key: string; value: Message[] };
}

const STORES = ["docs", "files", "passages", "vectors", "chats"] as const;
let connection: Promise<IDBPDatabase<Schema>> | undefined;

function db() {
  connection ??= openDB<Schema>("docllm", 1, {
    upgrade(database) {
      for (const name of STORES) database.createObjectStore(name);
    },
  });
  return connection;
}

export async function listDocs() {
  const docs = await (await db()).getAll("docs");
  return docs.sort((a, b) => b.openedAt - a.openedAt);
}

export async function addDoc(meta: DocMeta, file: ArrayBuffer, passages: Passage[]) {
  const tx = (await db()).transaction(["docs", "files", "passages"], "readwrite");
  await Promise.all([
    tx.objectStore("docs").put(meta, meta.id),
    tx.objectStore("files").put(file, meta.id),
    tx.objectStore("passages").put(passages, meta.id),
    tx.done,
  ]);
}

export async function openDoc(id: string) {
  const d = await db();
  const [meta, file, passages, messages] = await Promise.all([
    d.get("docs", id),
    d.get("files", id),
    d.get("passages", id),
    d.get("chats", id),
  ]);
  if (!meta || !file || !passages) return null;
  await d.put("docs", { ...meta, openedAt: Date.now() }, id);
  return { meta, file, passages, messages: messages ?? [] };
}

export async function deleteDoc(id: string) {
  const tx = (await db()).transaction(STORES, "readwrite");
  await Promise.all([...STORES.map((name) => tx.objectStore(name).delete(id)), tx.done]);
}

export async function saveChat(id: string, messages: Message[]) {
  await (await db()).put("chats", messages, id);
}

export async function getVectors(id: string) {
  return (await (await db()).get("vectors", id)) ?? [];
}

export async function saveVectors(id: string, vectors: Float32Array[]) {
  await (await db()).put("vectors", vectors, id);
}
