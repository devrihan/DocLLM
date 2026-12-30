"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { citedIds } from "@/lib/citations";
import { openDoc } from "@/lib/store";
import type { Message } from "@/lib/types";
import { Chat } from "./Chat";
import { PdfViewer, type Target } from "./PdfViewer";

type Loaded = NonNullable<Awaited<ReturnType<typeof openDoc>>>;

export function Workspace() {
  const { id } = useParams<{ id: string }>();
  const [doc, setDoc] = useState<Loaded | null | undefined>();

  useEffect(() => {
    let current = true;
    openDoc(id).then((d) => current && setDoc(d), () => current && setDoc(null));
    return () => { current = false; };
  }, [id]);

  if (doc === undefined) return <div className="h-dvh bg-desk" />;
  if (doc === null) {
    return (
      <main className="on-desk grid min-h-dvh place-content-center gap-5 bg-desk px-6 text-desk-text">
        <h1 className="font-serif text-4xl font-medium text-white">This document isn&apos;t in this browser</h1>
        <p className="max-w-[50ch] text-lg">Documents are kept only in the browser they were added to. It may have been deleted, or added somewhere else.</p>
        <Link href="/" className="justify-self-start rounded-md bg-white px-5 py-3 font-semibold text-ink">Go to your documents</Link>
      </main>
    );
  }
  return <Desk key={id} doc={doc} />;
}

function Desk({ doc }: { doc: Loaded }) {
  const { meta, file, passages } = doc;
  const [target, setTarget] = useState<Target | null>(null);
  const [view, setView] = useState<"document" | "chat">("chat");

  useEffect(() => { document.title = `${meta.name} | DocLLM`; }, [meta.name]);

  const cite = useCallback((message: Message, id: number) => {
    setView("document");
    setTarget((t) => ({ id, related: citedIds(message.text), nonce: (t?.nonce ?? 0) + 1 }));
  }, []);

  const marks = useMemo(() => {
    if (!target) return [];
    return [...new Set([...target.related, target.id])]
      .map((id) => passages[id])
      .filter(Boolean);
  }, [target, passages]);

  const tab = (name: typeof view, label: string) => (
    <button
      onClick={() => setView(name)}
      aria-pressed={view === name}
      className="flex-1 py-3 font-semibold text-desk-text aria-pressed:bg-panel aria-pressed:text-ink"
    >
      {label}
    </button>
  );

  return (
    <main className="flex h-dvh flex-col bg-desk lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(24rem,30rem)]">
      <nav aria-label="View" className="on-desk flex bg-desk-deep lg:hidden">
        {tab("document", "Document")}
        {tab("chat", "Chat")}
      </nav>
      <section aria-label="Document" className={`min-h-0 flex-1 lg:block ${view === "document" ? "" : "hidden"}`}>
        <PdfViewer name={meta.name} file={file} pages={meta.pages} marks={marks} target={target} />
      </section>
      <section aria-label="Chat" className={`min-h-0 flex-1 lg:block ${view === "chat" ? "" : "hidden"}`}>
        <Chat doc={meta} passages={passages} initial={doc.messages} activeId={target?.id} onCite={cite} />
      </section>
    </main>
  );
}
