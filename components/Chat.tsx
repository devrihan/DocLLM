"use client";

import { useEffect, useRef, useState } from "react";
import { errorText, selectPassages } from "@/lib/search";
import { saveChat } from "@/lib/store";
import type { DocMeta, Message, Passage } from "@/lib/types";
import { Answer } from "./Answer";

const STARTERS = [
  "What is this document about?",
  "What are the most important points?",
  "Which dates, numbers or deadlines matter?",
];

export function Chat({ doc, passages, initial, activeId, onCite }: {
  doc: DocMeta;
  passages: Passage[];
  initial: Message[];
  activeId?: number;
  onCite: (message: Message, id: number) => void;
}) {
  const [messages, setMessages] = useState(initial);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const request = useRef<AbortController | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const busy = status !== null;

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const el = list.current!;
    if (follow.current) el.scrollTop = el.scrollHeight;
  }, [messages, status, error]);

  function commit(next: Message[]) {
    setMessages(next);
    saveChat(doc.id, next).catch(() => setError("This chat couldn't be saved. The browser may be out of storage space."));
  }

  /** Answers the last question in `thread`. */
  async function answer(thread: Message[]) {
    const abort = new AbortController();
    request.current = abort;
    follow.current = true;
    setError(null);
    setStatus("Reading the document");

    const question = thread.at(-1)!.text;
    const history = thread.slice(0, -1).slice(-8);
    const reply: Message = { id: crypto.randomUUID(), role: "assistant", text: "" };
    try {
      const previous = history.findLast((m) => m.role === "user")?.text;
      const selected = await selectPassages(doc, passages, question, previous, abort.signal, setStatus);
      setStatus("Writing an answer");
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: doc.name,
          question,
          history: history.map(({ role, text }) => ({ role, text })),
          passages: selected.map(({ id, page, text }) => ({ id, page, text })),
        }),
        signal: abort.signal,
      });
      if (!res.ok) throw new Error(await errorText(res));

      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
      for (;;) {
        const { done, value } = await reader.read().catch((e) => {
          if (abort.signal.aborted) throw e;
          throw new Error("The answer was cut off. Try again.");
        });
        if (done) break;
        reply.text += value;
        setMessages([...thread, { ...reply }]);
      }
      commit([...thread, reply]);
    } catch (e) {
      if (abort.signal.aborted) {
        // Stopped by the reader: keep whatever had arrived.
        if (reply.text) commit([...thread, reply]);
      } else {
        setMessages(thread);
        setError(e instanceof TypeError ? "The server couldn't be reached. Check your connection and try again." : (e as Error).message);
      }
    } finally {
      if (request.current === abort) {
        request.current = null;
        setStatus(null);
      }
    }
  }

  function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    // A question that never got an answer is replaced rather than left dangling.
    const base = messages.at(-1)?.role === "user" ? messages.slice(0, -1) : messages;
    const thread: Message[] = [...base, { id: crypto.randomUUID(), role: "user", text: question }];
    setDraft("");
    commit(thread);
    answer(thread);
  }

  const unanswered = !busy && messages.at(-1)?.role === "user";

  return (
    <div className="flex h-full flex-col bg-panel">
      <div
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
        className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-7"
      >
        {messages.length === 0 ? (
          <div className="flex min-h-full flex-col justify-end">
            <h2 className="font-serif text-2xl font-medium">What do you want to know?</h2>
            <ul className="mt-4 border-t border-line">
              {STARTERS.map((s) => (
                <li key={s} className="border-b border-line">
                  <button onClick={() => ask(s)} className="w-full py-3.5 text-left hover:underline hover:underline-offset-4">{s}</button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <>
            <div className="mb-5 flex justify-end gap-4 text-sm text-muted">
              {clearing ? (
                <>
                  <button autoFocus className="font-semibold text-danger underline underline-offset-2" onClick={() => { commit([]); setError(null); setClearing(false); }}>Clear this chat</button>
                  <button className="underline underline-offset-2" onClick={() => setClearing(false)}>Keep</button>
                </>
              ) : (
                <button disabled={busy} className="underline underline-offset-2 disabled:invisible" onClick={() => setClearing(true)}>Clear chat</button>
              )}
            </div>
            <ol className="space-y-7">
              {messages.map((m, i) => (
                <li key={m.id}>
                  {m.role === "user" ? (
                    <h3 className="text-lg leading-snug font-semibold whitespace-pre-wrap [overflow-wrap:anywhere]">{m.text}</h3>
                  ) : (
                    <Answer
                      message={m}
                      passages={passages}
                      streaming={busy && i === messages.length - 1}
                      activeId={activeId}
                      onCite={onCite}
                    />
                  )}
                </li>
              ))}
            </ol>
          </>
        )}
        <p role="status" className="mt-4 text-muted empty:hidden">
          {busy && messages.at(-1)?.role === "user" ? `${status}…` : null}
        </p>
        {error && <p role="alert" className="mt-4 text-danger">{error}</p>}
        {unanswered && (
          <button onClick={() => answer(messages)} className="mt-3 rounded-md border border-ink px-4 py-2 font-semibold hover:bg-white">Try again</button>
        )}
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); ask(draft); }}
        className="m-4 mt-0 flex items-end gap-2 rounded-xl border border-line bg-white p-2 focus-within:border-ink sm:m-5 sm:mt-0"
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              ask(draft);
            }
          }}
          maxLength={4000}
          rows={1}
          aria-label="Your question"
          placeholder="Ask about this document"
          className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none px-3 py-2.5 outline-none placeholder:text-muted"
        />
        {busy ? (
          <button type="button" onClick={() => request.current?.abort()} className="h-11 rounded-lg border border-ink px-5 font-semibold">Stop</button>
        ) : (
          <button disabled={!draft.trim()} className="h-11 rounded-lg bg-desk px-5 font-semibold text-white hover:bg-desk-deep disabled:bg-line disabled:text-muted">Ask</button>
        )}
      </form>
    </div>
  );
}
