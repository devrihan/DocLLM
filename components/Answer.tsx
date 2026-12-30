"use client";

import { memo, useEffect, useMemo, useState } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { linkCitations, plainText } from "@/lib/citations";
import type { Message, Passage } from "@/lib/types";

const plugins = [remarkGfm];

export const Answer = memo(function Answer({ message, passages, streaming, activeId, onCite }: {
  message: Message;
  passages: Passage[];
  streaming: boolean;
  activeId?: number;
  onCite: (message: Message, id: number) => void;
}) {
  const components = useMemo<Components>(() => ({
    a({ href, children }) {
      const id = href?.match(/^#cite-(\d+)$/)?.[1];
      if (!id) return <a href={href} target="_blank" rel="noreferrer" className="underline">{children}</a>;
      const passage = passages[Number(id)];
      return (
        <button
          onClick={() => onCite(message, passage.id)}
          title={passage.text}
          aria-label={`Show source on page ${passage.page}`}
          aria-pressed={activeId === passage.id}
          className="mx-0.5 rounded-sm bg-marker/45 px-1.5 font-sans text-[0.8rem] leading-5 font-semibold whitespace-nowrap hover:bg-marker aria-pressed:bg-marker"
        >
          {children}
        </button>
      );
    },
    // Answers come from untrusted documents, so never load remote images.
    img: () => null,
  }), [message, passages, activeId, onCite]);

  return (
    <div>
      <div className="answer">
        <Markdown remarkPlugins={plugins} components={components}>
          {linkCitations(message.text, (id) => passages[id]?.page)}
        </Markdown>
      </div>
      {!streaming && <Actions text={message.text} />}
    </div>
  );
});

function Actions({ text }: { text: string }) {
  const [speaking, setSpeaking] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!speaking) return;
    return () => speechSynthesis.cancel();
  }, [speaking]);

  function listen() {
    if (speaking) return setSpeaking(false);
    speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(plainText(text));
    speech.onend = speech.onerror = () => setSpeaking(false);
    speechSynthesis.speak(speech);
    setSpeaking(true);
  }

  async function copy() {
    await navigator.clipboard.writeText(plainText(text));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const style = "underline decoration-line underline-offset-4 hover:decoration-ink";
  return (
    <div className="mt-3 flex gap-5 text-sm text-muted">
      <button onClick={listen} className={style}>{speaking ? "Stop listening" : "Listen"}</button>
      <button onClick={copy} className={style}>{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}
