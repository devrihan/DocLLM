"use client";

import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { describeError, errorText, forApi, selectPassages } from "@/lib/search";
import { saveChat, type Source } from "@/lib/store";
import type { Message } from "@/lib/types";
import { Answer } from "./Answer";

const STARTERS = [
  "What is this document about?",
  "What are the most important points?",
  "Which dates, numbers or deadlines matter?",
];
const SET_STARTERS = [
  "What does each document cover?",
  "Where do these documents disagree?",
  "What do they have in common?",
];

export type ChatHandle = {
  ask: (question: string, quote: string) => void;
  quote: (quote: string) => void;
};

const withQuote = (m: Message) => (m.quote ? `Excerpt: """${m.quote}"""\n\n${m.text}` : m.text);

export function Chat({ id, sources, initial, ref }: {
  id: string;
  sources: Source[];
  initial: Message[];
  ref: React.Ref<ChatHandle>;
}) {
  const [messages, setMessages] = useState(initial);
  const [draft, setDraft] = useState("");
  const [quote, setQuote] = useState<string | null>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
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
    saveChat(id, next).catch(() => setError("This chat couldn't be saved. The browser may be out of storage space."));
  }

  /** Answers the last question in `thread`. */
  async function answer(thread: Message[]) {
    const abort = new AbortController();
    request.current = abort;
    follow.current = true;
    setError(null);
    setStatus("Reading the document");

    const question = withQuote(thread.at(-1)!);
    const history = thread.slice(0, -1).slice(-8);
    const reply: Message = { id: crypto.randomUUID(), role: "assistant", text: "" };
    try {
      // The previous question gives a follow-up like "and for films?" its subject.
      const previous = history.findLast((m) => m.role === "user");
      const query = previous ? `${withQuote(previous)} ${question}` : question;
      const { passages: selected, search } = await selectPassages(sources, query, abort.signal, setStatus);
      reply.search = search;
      setStatus("Writing an answer");
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          history: history.map((m) => ({ role: m.role, text: withQuote(m) })),
          passages: forApi(sources, selected),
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
        setError(describeError(e));
      }
    } finally {
      if (request.current === abort) {
        request.current = null;
        setStatus(null);
      }
    }
  }

  function ask(text: string, about = quote) {
    const question = text.trim();
    if (!question || busy) return;
    // A question that never got an answer is replaced rather than left dangling.
    const base = messages.at(-1)?.role === "user" ? messages.slice(0, -1) : messages;
    const next: Message = { id: crypto.randomUUID(), role: "user", text: question };
    if (about) next.quote = about;
    const thread = [...base, next];
    setDraft("");
    setQuote(null);
    commit(thread);
    answer(thread);
  }

  useImperativeHandle(ref, () => ({
    ask(question, about) {
      if (!busy) return ask(question, about);
      // An answer is still being written, so line this one up instead.
      setQuote(about);
      setDraft(question);
    },
    quote(about) {
      setQuote(about);
      setTimeout(() => composer.current?.focus());
    },
  }));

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
              {(sources.length > 1 ? SET_STARTERS : STARTERS).map((s) => (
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
                    <>
                      {m.quote && <Quote text={m.quote} />}
                      <h3 className="text-lg leading-snug font-semibold whitespace-pre-wrap [overflow-wrap:anywhere]">{m.text}</h3>
                    </>
                  ) : (
                    <Answer message={m} streaming={busy && i === messages.length - 1} />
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
        className="m-4 mt-0 rounded-xl border border-line bg-white p-2 focus-within:border-ink sm:m-5 sm:mt-0"
      >
        {quote && (
          <div className="flex items-start gap-3 px-3 pt-2">
            <div className="min-w-0 flex-1"><Quote text={quote} /></div>
            <button type="button" onClick={() => setQuote(null)} className="shrink-0 text-sm text-muted underline underline-offset-2">Remove</button>
          </div>
        )}
        <div className="flex items-end gap-2">
        <textarea
          ref={composer}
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
          placeholder={quote ? "Ask about the selected text" : sources.length > 1 ? "Ask about these documents" : "Ask about this document"}
          className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none px-3 py-2.5 outline-none placeholder:text-muted"
        />
        {busy ? (
          <button type="button" onClick={() => request.current?.abort()} className="h-11 rounded-lg border border-ink px-5 font-semibold">Stop</button>
        ) : (
          <button disabled={!draft.trim()} className="h-11 rounded-lg bg-desk px-5 font-semibold text-white hover:bg-desk-deep disabled:bg-line disabled:text-muted">Ask</button>
        )}
        </div>
      </form>
    </div>
  );
}

function Quote({ text }: { text: string }) {
  return (
    <blockquote title={text} className="mb-1.5 line-clamp-3 font-serif text-[0.95rem] text-muted [overflow-wrap:anywhere]">
      “{text}”
    </blockquote>
  );
}
