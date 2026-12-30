"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { openPdf, readPdf, renderThumbnail } from "@/lib/pdf";
import { addDoc, deleteDoc, listDocs } from "@/lib/store";
import type { DocMeta } from "@/lib/types";

const MAX_BYTES = 50 * 1024 * 1024;

async function importPdf(file: File, onStatus: (s: string) => void) {
  if (file.size > MAX_BYTES) throw new Error("That PDF is over 50 MB. Choose a smaller one.");
  const data = await file.arrayBuffer();
  const task = await openPdf(data);
  try {
    const pdf = await task.promise.catch((e: Error) => {
      throw new Error(
        e.name === "PasswordException"
          ? "That PDF is password protected. Remove the password, then add it again."
          : "That file couldn't be opened as a PDF. Check that it opens in another viewer.",
      );
    });
    const { pages, passages } = await readPdf(pdf, (n, total) => onStatus(`Reading page ${n} of ${total}`));
    if (passages.length === 0) {
      throw new Error("No text was found in that PDF. It may be a scan, and scans aren't supported yet.");
    }
    const now = Date.now();
    const meta: DocMeta = {
      id: crypto.randomUUID(),
      name: file.name.replace(/\.pdf$/i, ""),
      pages,
      chars: passages.reduce((n, p) => n + p.text.length, 0),
      addedAt: now,
      openedAt: now,
      thumbnail: await renderThumbnail(pdf),
    };
    await addDoc(meta, data, passages);
    return meta.id;
  } finally {
    await task.destroy();
  }
}

export function Library() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [docs, setDocs] = useState<DocMeta[] | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    listDocs().then(setDocs, () => {
      setDocs([]);
      setError("This browser is blocking storage, so documents can't be kept. Try a normal, non-private window.");
    });
  }, []);

  async function add(file: File | undefined) {
    if (!file || status) return;
    setError(null);
    setStatus("Opening the PDF");
    try {
      router.push(`/doc/${await importPdf(file, setStatus)}`);
    } catch (e) {
      setError(
        e instanceof DOMException && e.name === "QuotaExceededError"
          ? "This browser is out of storage space. Remove a document, then try again."
          : (e as Error).message,
      );
      setStatus(null);
    }
  }

  async function addSample() {
    const res = await fetch("/sample.pdf").catch(() => null);
    if (!res?.ok) return setError("The sample couldn't be loaded. Check your connection.");
    await add(new File([await res.blob()], "Harbour Street Library handbook.pdf"));
  }

  async function remove(id: string) {
    await deleteDoc(id);
    setDocs(await listDocs());
  }

  return (
    <main
      className="on-desk relative min-h-dvh bg-desk text-desk-text"
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); add(e.dataTransfer.files[0]); }}
    >
      <div className="mx-auto max-w-6xl px-5 pb-20 sm:px-10">
        <p className="py-7 font-serif text-xl font-semibold text-white">DocLLM</p>

        <section className="grid items-center gap-12 py-6 lg:grid-cols-[1.1fr_1fr] lg:gap-20 lg:py-12">
          <div>
            <h1 className="max-w-[13ch] font-serif text-[2.6rem] leading-[1.08] font-medium tracking-[-0.02em] text-balance text-white sm:text-6xl">
              Ask a PDF, then check its answer
            </h1>
            <p className="mt-6 max-w-[46ch] text-lg leading-relaxed">
              Every answer links to the lines it came from. Follow a link and the page opens with those lines highlighted.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-4">
              <button
                onClick={() => input.current?.click()}
                disabled={!!status}
                className="rounded-md bg-white px-6 py-3.5 font-semibold text-ink hover:bg-desk-text disabled:opacity-70"
              >
                {status ?? "Choose a PDF"}
              </button>
              {!status && (
                <button onClick={addSample} className="underline decoration-desk-line decoration-2 underline-offset-4 hover:decoration-white">
                  Try the sample handbook
                </button>
              )}
              <input
                ref={input}
                type="file"
                accept="application/pdf,.pdf"
                aria-label="Choose a PDF"
                className="hidden"
                onChange={(e) => { add(e.target.files?.[0]); e.target.value = ""; }}
              />
            </div>
            <p role="status" className="sr-only">{status}</p>
            {error && (
              <p role="alert" className="mt-6 max-w-[52ch] rounded-md bg-white px-4 py-3 text-danger">{error}</p>
            )}
            <p className="mt-9 max-w-[52ch] text-sm leading-relaxed">
              Your PDFs and chats stay in this browser. When you ask a question, text from the document is sent to Google Gemini to write the answer.
            </p>
          </div>
          <Demo />
        </section>

        {docs && docs.length > 0 && (
          <section className="mt-10 border-t border-desk-line pt-10">
            <h2 className="font-serif text-2xl font-medium text-white">Your documents</h2>
            <ul className="mt-7 grid grid-cols-2 gap-x-7 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
              {docs.map((doc) => <DocItem key={doc.id} doc={doc} onRemove={remove} />)}
            </ul>
          </section>
        )}
      </div>

      {dragging && (
        <div className="pointer-events-none fixed inset-3 grid place-items-center rounded-xl border-2 border-dashed border-white bg-desk-deep/90 font-serif text-3xl text-white">
          Drop the PDF to open it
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

function DocItem({ doc, onRemove }: { doc: DocMeta; onRemove: (id: string) => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <li>
      <Link href={`/doc/${doc.id}`} className="group block">
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser */}
        <img
          src={doc.thumbnail}
          alt=""
          className="aspect-[1/1.3] w-full bg-white object-cover object-top shadow-[0_8px_18px_-6px_rgb(6_24_18/0.6)] transition-transform duration-150 group-hover:-translate-y-1"
        />
        <span className="mt-3.5 line-clamp-2 font-semibold text-white [overflow-wrap:anywhere] group-hover:underline">{doc.name}</span>
      </Link>
      <div className="mt-1 flex flex-wrap gap-x-3 text-sm">
        {asking ? (
          <>
            <button autoFocus onClick={() => onRemove(doc.id)} className="font-semibold text-white underline underline-offset-2">Delete with its chat</button>
            <button onClick={() => setAsking(false)} className="underline underline-offset-2">Keep</button>
          </>
        ) : (
          <>
            <span>{doc.pages.length} {doc.pages.length === 1 ? "page" : "pages"}</span>
            <button onClick={() => setAsking(true)} aria-label={`Delete ${doc.name}`} className="underline decoration-desk-line underline-offset-2 hover:decoration-white">Delete</button>
          </>
        )}
      </div>
    </li>
  );
}
