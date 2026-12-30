"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Account } from "./Account";
import { ACCEPT, importFile, importUrl } from "@/lib/ingest";
import { describeError } from "@/lib/search";
import { deleteDoc, deleteSet, listLibrary, openSet } from "@/lib/store";
import type { DocMeta } from "@/lib/types";

const MAX_SET = 10;
type Contents = Awaited<ReturnType<typeof listLibrary>>;
type Job = (progress: { onStatus: (s: string) => void; signal: AbortSignal }) => Promise<string>;

export function Library() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const [library, setLibrary] = useState<Contents | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [address, setAddress] = useState("");
  const [picked, setPicked] = useState<string[] | null>(null);

  useEffect(() => {
    if (new URLSearchParams(location.search).get("signin") === "failed") {
      history.replaceState(null, "", "/");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only known in the browser
      setErrors(["Google sign-in didn't finish. Try again."]);
    }
    listLibrary().then(setLibrary, () => {
      setLibrary({ docs: [], sets: [] });
      setErrors(["This browser is blocking storage, so documents can't be kept. Try a normal, non-private window."]);
    });
    return () => request.current?.abort();
  }, []);

  /** Imports one after another. A single document opens; several stay listed here. */
  async function run(jobs: Job[]) {
    if (jobs.length === 0 || status) return;
    const abort = new AbortController();
    request.current = abort;
    setErrors([]);
    setStatus("Opening");
    const added: string[] = [];
    const failed: string[] = [];
    for (const [i, job] of jobs.entries()) {
      const prefix = jobs.length > 1 ? `${i + 1} of ${jobs.length}: ` : "";
      try {
        added.push(await job({ onStatus: (s) => setStatus(prefix + s), signal: abort.signal }));
      } catch (e) {
        if (abort.signal.aborted) break;
        failed.push(
          e instanceof DOMException && e.name === "QuotaExceededError"
            ? "This browser is out of storage space. Delete a document, then try again."
            : describeError(e),
        );
      }
    }
    if (jobs.length === 1 && added.length === 1) {
      setAddress("");
      return router.push(`/doc/${added[0]}`);
    }
    setErrors(failed);
    setStatus(null);
    setLibrary(await listLibrary());
  }

  const addFiles = (files: Iterable<File>) => {
    const list = [...files];
    return run(list.map((file): Job => async (progress) => {
      try {
        return await importFile(file, progress);
      } catch (e) {
        if (list.length === 1 || !(e instanceof Error) || e instanceof DOMException) throw e;
        throw new Error(`${file.name}: ${e.message}`);
      }
    }));
  };

  async function addSample() {
    const res = await fetch("/sample.pdf").catch(() => null);
    if (!res?.ok) return setErrors(["The sample couldn't be loaded. Check your connection."]);
    await addFiles([new File([await res.blob()], "Harbour Street Library handbook.pdf")]);
  }

  async function remove(work: Promise<void>) {
    await work;
    setLibrary(await listLibrary());
  }

  const docs = library?.docs ?? [];
  const names = new Map(docs.map((d) => [d.id, d.name]));
  const link = "underline decoration-desk-line decoration-2 underline-offset-4 hover:decoration-white";

  return (
    <main
      className="on-desk relative min-h-dvh bg-desk text-desk-text"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragging(false);
        addFiles(e.dataTransfer.files);
      }}
    >
      <div className="mx-auto max-w-6xl px-5 pb-28 sm:px-10">
        <header className="flex min-h-21 items-center justify-between gap-4 py-4">
          <p className="font-serif text-xl font-semibold text-white">DocLLM</p>
          <Account />
        </header>

        <section className="grid items-center gap-12 py-6 lg:grid-cols-[1.1fr_1fr] lg:gap-20 lg:py-10">
          <div>
            <h1 className="max-w-[14ch] font-serif text-[2.6rem] leading-[1.08] font-medium tracking-[-0.02em] text-balance text-white sm:text-6xl">
              Ask a document, then check its answer
            </h1>
            <p className="mt-6 max-w-[46ch] text-lg leading-relaxed">
              Every answer links to the lines it came from. Follow a link and the page opens with those lines highlighted.
            </p>
            {status ? (
              <div className="mt-9 flex min-h-13 flex-wrap items-center gap-x-6 gap-y-3">
                <p role="status" className="text-lg font-semibold text-white">{status}…</p>
                <button onClick={() => { request.current?.abort(); setStatus(null); }} className={link}>Cancel</button>
              </div>
            ) : (
              <>
                <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-4">
                  <button onClick={() => input.current?.click()} className="rounded-md bg-white px-6 py-3.5 font-semibold text-ink hover:bg-desk-text">
                    Choose files
                  </button>
                  <button onClick={addSample} className={link}>Try the sample handbook</button>
                </div>
                <p className="mt-3 text-sm">PDF, scanned PDF, Word (.docx), text or Markdown</p>
                <form
                  onSubmit={(e) => { e.preventDefault(); if (address.trim()) run([(progress) => importUrl(address.trim(), progress)]); }}
                  className="mt-6 flex max-w-md gap-2"
                >
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    inputMode="url"
                    autoComplete="off"
                    aria-label="Web page address"
                    placeholder="Or paste a web page address"
                    className="min-w-0 flex-1 rounded-md border border-desk-line bg-desk-deep px-4 py-3 text-white placeholder:text-desk-text"
                  />
                  <button disabled={!address.trim()} className="rounded-md border border-desk-text px-5 font-semibold text-white enabled:hover:bg-desk-deep disabled:opacity-60">Add page</button>
                </form>
              </>
            )}
            <input
              ref={input}
              type="file"
              multiple
              accept={ACCEPT}
              aria-label="Choose files"
              className="hidden"
              onChange={(e) => { addFiles([...e.target.files!]); e.target.value = ""; }}
            />
            {errors.length > 0 && (
              <div role="alert" className="mt-6 max-w-[52ch] space-y-2 rounded-md bg-white px-4 py-3 text-danger">
                {errors.map((e, i) => <p key={i}>{e}</p>)}
              </div>
            )}
            <p className="mt-8 max-w-[56ch] text-sm leading-relaxed">
              Your documents and chats stay in this browser. When you ask a question or make a quiz or podcast, text from the document is sent to Google Gemini.{" "}
              <Link href="/privacy" className="underline underline-offset-4">Privacy</Link>
            </p>
          </div>
          <Demo />
        </section>

        {docs.length > 0 && (
          <section className="mt-10 border-t border-desk-line pt-10">
            <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
              <h2 className="font-serif text-2xl font-medium text-white">Your documents</h2>
              {docs.length > 1 && (
                <button onClick={() => setPicked(picked ? null : [])} className={link}>
                  {picked ? "Stop choosing" : "Ask several together"}
                </button>
              )}
            </div>
            <ul className="mt-7 grid grid-cols-2 gap-x-7 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
              {docs.map((doc) => (
                <DocItem
                  key={doc.id}
                  doc={doc}
                  onRemove={() => remove(deleteDoc(doc.id))}
                  picked={picked?.includes(doc.id)}
                  onPick={picked ? () => setPicked(picked.includes(doc.id) ? picked.filter((p) => p !== doc.id) : [...picked, doc.id]) : undefined}
                />
              ))}
            </ul>
          </section>
        )}

        {library && library.sets.length > 0 && (
          <section className="mt-14 border-t border-desk-line pt-10">
            <h2 className="font-serif text-2xl font-medium text-white">Asked together</h2>
            <ul className="mt-4">
              {library.sets.map((set) => (
                <li key={set.id} className="flex items-baseline justify-between gap-6 border-b border-desk-line py-4">
                  <Link href={`/doc/${set.id}`} className="font-semibold text-white [overflow-wrap:anywhere] hover:underline">
                    {set.members.map((m) => names.get(m.doc)).filter(Boolean).join(", ")}
                  </Link>
                  <Delete label="this group" confirm="Delete group and chat" onDelete={() => remove(deleteSet(set.id))} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {picked && (
        <div className="fixed inset-x-0 bottom-0 z-10 bg-desk-deep px-5 py-4 sm:px-10">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <p role="status">
              {picked.length > MAX_SET ? `Choose up to ${MAX_SET} documents.` : picked.length < 2 ? "Choose two or more documents." : `${picked.length} documents chosen`}
            </p>
            <button
              disabled={picked.length < 2 || picked.length > MAX_SET}
              onClick={async () => router.push(`/doc/${await openSet(picked)}`)}
              className="rounded-md bg-white px-6 py-3 font-semibold text-ink hover:bg-desk-text disabled:opacity-50"
            >
              Ask them together
            </button>
          </div>
        </div>
      )}

      {dragging && (
        <div className="pointer-events-none fixed inset-3 z-20 grid place-items-center rounded-xl border-2 border-dashed border-white bg-desk-deep/90 font-serif text-3xl text-white">
          Drop files to add them
        </div>
      )}
    </main>
  );
}

/** What the app does, shown with lines from the sample handbook. */
function Demo() {
  return (
    <div aria-hidden className="relative mx-auto w-full max-w-md pb-14 font-serif text-ink">
      <div className="bg-white px-8 pt-9 pb-24 text-[0.95rem] leading-[1.75] shadow-[0_18px_40px_-12px_rgb(6_24_18/0.65)] sm:px-10">
        <p className="mb-3 text-xl font-semibold">Late returns</p>
        <p>
          There is a grace period of two days.{" "}
          <span className="hero-mark">After that, a late book costs 20 pence a day</span> and a late film or game costs 50 pence a day. Charges stop at 6 pounds per item.
        </p>
      </div>
      <div className="absolute right-0 bottom-0 left-8 rounded-lg bg-panel p-5 shadow-[0_10px_24px_-8px_rgb(6_24_18/0.6)] sm:-right-6 sm:left-16">
        <p className="font-sans font-semibold">What does a late book cost?</p>
        <p className="mt-1.5">
          20 pence a day, after two free days. <span className="rounded-sm bg-marker px-1.5 py-0.5 font-sans text-[0.8rem] font-semibold">p. 3</span>
        </p>
      </div>
    </div>
  );
}

function Delete({ label, confirm, onDelete }: { label: string; confirm: string; onDelete: () => void }) {
  const [asking, setAsking] = useState(false);
  const style = "underline decoration-desk-line underline-offset-2 hover:decoration-white";
  return asking ? (
    <span className="flex flex-wrap gap-x-3 text-sm">
      <button autoFocus onClick={onDelete} className="font-semibold text-white underline underline-offset-2">{confirm}</button>
      <button onClick={() => setAsking(false)} className={style}>Keep</button>
    </span>
  ) : (
    <button onClick={() => setAsking(true)} aria-label={`Delete ${label}`} className={`text-sm ${style}`}>Delete</button>
  );
}

function DocItem({ doc, onRemove, picked, onPick }: {
  doc: DocMeta;
  onRemove: () => void;
  picked?: boolean;
  onPick?: () => void;
}) {
  const face = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser */}
      <img
        src={doc.thumbnail}
        alt=""
        className={`aspect-[1/1.3] w-full bg-white object-cover object-top shadow-[0_8px_18px_-6px_rgb(6_24_18/0.6)] transition-transform duration-150 group-hover:-translate-y-1 ${picked ? "outline-4 outline-marker" : ""}`}
      />
      <span className="mt-3.5 line-clamp-2 font-semibold text-white [overflow-wrap:anywhere] group-hover:underline">{doc.name}</span>
    </>
  );
  const pages = doc.pages.length;
  const about = doc.url ? "Web page" : doc.kind === "text" ? "Text" : `${pages} ${pages === 1 ? "page" : "pages"}`;
  return (
    <li>
      {onPick ? (
        <button onClick={onPick} aria-pressed={!!picked} className="group block w-full text-left">{face}</button>
      ) : (
        <Link href={`/doc/${doc.id}`} className="group block">{face}</Link>
      )}
      <div className="mt-1 flex flex-wrap gap-x-3 text-sm">
        <span>{about}</span>
        {!onPick && <Delete label={doc.name} confirm="Delete with its chat" onDelete={onRemove} />}
      </div>
    </li>
  );
}
