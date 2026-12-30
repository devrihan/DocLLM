"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sourceLabel } from "@/lib/citations";
import { openSpace } from "@/lib/store";
import { SignInBanner } from "./Account";
import { Chat, type ChatHandle } from "./Chat";
import { PdfViewer, type Target } from "./PdfViewer";
import { Podcast } from "./Podcast";
import { SelectionMenu } from "./SelectionMenu";
import { SourcesContext, type Sources } from "./SourceLink";
import { Study } from "./Study";
import { TextViewer } from "./TextViewer";

type Space = NonNullable<Awaited<ReturnType<typeof openSpace>>>;
type Tab = "document" | "chat" | "study" | "podcast";

export function Workspace() {
  const { id } = useParams<{ id: string }>();
  const [space, setSpace] = useState<Space | null | undefined>();

  useEffect(() => {
    let current = true;
    openSpace(id).then((s) => current && setSpace(s), () => current && setSpace(null));
    return () => { current = false; };
  }, [id]);

  if (space === undefined) return <div className="h-dvh bg-desk" />;
  if (space === null) {
    return (
      <main className="on-desk grid min-h-dvh place-content-center gap-5 bg-desk px-6 text-desk-text">
        <h1 className="font-serif text-4xl font-medium text-white">This document isn&apos;t in this browser</h1>
        <p className="max-w-[50ch] text-lg">Documents are kept only in the browser they were added to. It may have been deleted, or added somewhere else.</p>
        <Link href="/" className="justify-self-start rounded-md bg-white px-5 py-3 font-semibold text-ink">Go to your documents</Link>
      </main>
    );
  }
  return <Desk key={space.id} space={space} />;
}

function Desk({ space }: { space: Space }) {
  const { id, sources } = space;
  const several = sources.length > 1;
  const [openDoc, setOpenDoc] = useState(sources[0].meta.id);
  const [target, setTarget] = useState<Target | null>(null);
  const [tab, setTab] = useState<Tab>("chat");
  // The last panel used, which stays on screen beside the document on wide screens.
  const [panel, setPanel] = useState<Exclude<Tab, "document">>("chat");
  const chat = useRef<ChatHandle>(null);
  const source = sources.find((s) => s.meta.id === openDoc)!;

  useEffect(() => {
    document.title = `${several ? `${sources.length} documents` : sources[0].meta.name} | DocLLM`;
  }, [several, sources]);

  const index = useMemo(
    () => new Map(sources.flatMap(({ meta, passages }) => passages.map((passage) => [passage.id, { passage, meta }] as const))),
    [sources],
  );

  function open(next: Tab) {
    setTab(next);
    if (next !== "document") setPanel(next);
  }

  const show = useCallback((passageId: number, related: number[] = []) => {
    const found = index.get(passageId);
    if (!found) return;
    setTab("document");
    setOpenDoc(found.meta.id);
    setTarget((t) => ({ id: passageId, related, nonce: (t?.nonce ?? 0) + 1 }));
  }, [index]);

  const context = useMemo<Sources>(() => ({
    find(passageId) {
      const found = index.get(passageId);
      return found && { passage: found.passage, label: sourceLabel(found.meta, found.passage, several) };
    },
    show,
    activeId: target?.id,
  }), [index, several, show, target?.id]);

  const marks = useMemo(() => {
    if (!target) return [];
    return [...new Set([...target.related, target.id])]
      .map((passageId) => index.get(passageId))
      .filter((found) => found?.meta.id === openDoc)
      .map((found) => found!.passage);
  }, [target, index, openDoc]);

  const title = several ? (
    <select
      aria-label="Document shown"
      value={openDoc}
      onChange={(e) => { setOpenDoc(e.target.value); setTarget(null); }}
      className="w-full max-w-md truncate rounded-md bg-desk px-3 py-2 text-white"
    >
      {sources.map(({ meta }) => <option key={meta.id} value={meta.id}>{meta.name}</option>)}
    </select>
  ) : (
    <h1 className="truncate text-desk-text" title={source.meta.name}>{source.meta.name}</h1>
  );

  const tabButton = (name: Tab, label: string) => (
    <button
      onClick={() => open(name)}
      // On wide screens the document is always visible, so only the panel tabs count.
      data-panel={panel === name || undefined}
      aria-pressed={name === "document" ? tab === name : undefined}
      className={`flex-1 py-3.5 font-semibold text-desk-text ${
        name === "document" ? "lg:hidden" : "lg:data-panel:bg-panel lg:data-panel:text-ink"
      } ${tab === name ? "max-lg:bg-panel max-lg:text-ink" : ""}`}
    >
      {label}
    </button>
  );
  const panelClass = (name: Tab) => `min-h-0 flex-1 ${panel === name ? "" : "hidden"}`;

  return (
    <SourcesContext value={context}>
      <main className="flex h-dvh flex-col bg-desk lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(24rem,30rem)] lg:grid-rows-[auto_minmax(0,1fr)]">
        <nav aria-label="View" className="on-desk flex bg-desk-deep lg:col-start-2 lg:row-start-1">
          {tabButton("document", "Document")}
          {tabButton("chat", "Chat")}
          {tabButton("study", "Study")}
          {tabButton("podcast", "Podcast")}
        </nav>
        <section
          aria-label="Document"
          className={`min-h-0 flex-1 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:block ${tab === "document" ? "" : "hidden"}`}
        >
          <SelectionMenu
            onAsk={(question, quote) => { open("chat"); chat.current?.ask(question, quote); }}
            onQuote={(quote) => { open("chat"); chat.current?.quote(quote); }}
          >
            {source.meta.kind === "text" ? (
              <TextViewer key={openDoc} title={title} meta={source.meta} passages={source.passages} marks={marks} target={target} />
            ) : (
              <PdfViewer key={openDoc} title={title} file={source.file} pages={source.meta.pages} lines={source.lines} marks={marks} target={target} />
            )}
          </SelectionMenu>
        </section>
        <section
          aria-label="Tools"
          className={`min-h-0 flex-1 flex-col bg-panel lg:col-start-2 lg:row-start-2 lg:flex ${tab === "document" ? "hidden" : "flex"}`}
        >
          <SignInBanner />
          <div className={panelClass("chat")}><Chat ref={chat} id={id} sources={sources} initial={space.messages} /></div>
          <div className={panelClass("study")}><Study id={id} sources={sources} initial={space.study} /></div>
          <div className={panelClass("podcast")}><Podcast id={id} sources={sources} initial={space.episode} /></div>
        </section>
      </main>
    </SourcesContext>
  );
}
