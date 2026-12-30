"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { speak, speechPieces } from "@/lib/audio";
import { citedIds, linkCitations, plainText } from "@/lib/citations";
import { Retrieval } from "./Retrieval";
import type { Message } from "@/lib/types";
import { SourceLink, useSources } from "./SourceLink";

const plugins = [remarkGfm];

export const Answer = memo(function Answer({ message, streaming }: { message: Message; streaming: boolean }) {
  const { find } = useSources();
  const components = useMemo<Components>(() => {
    const related = citedIds(message.text);
    return {
      a({ href, children }) {
        const id = href?.match(/^#cite-(\d+)$/)?.[1];
        if (id) return <SourceLink id={Number(id)} related={related} />;
        return <a href={href} target="_blank" rel="noreferrer" className="underline">{children}</a>;
      },
      // Answers come from untrusted documents, so never load remote images.
      img: () => null,
    };
  }, [message.text]);

  return (
    <div>
      <div className="answer">
        <Markdown remarkPlugins={plugins} components={components}>
          {linkCitations(message.text, (id) => find(id)?.label)}
        </Markdown>
      </div>
      {!streaming && <Actions text={plainText(message.text)} message={message} />}
    </div>
  );
});

function Actions({ text, message }: { text: string; message: Message }) {
  const [explained, setExplained] = useState(false);
  const [state, setState] = useState<"idle" | "preparing" | "ready" | "playing">("idle");
  const [basic, setBasic] = useState(false);
  const [copied, setCopied] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => {
    request.current?.abort();
    if (audio.current) {
      audio.current.pause();
      URL.revokeObjectURL(audio.current.src);
    }
  }, []);

  async function play(player: HTMLAudioElement) {
    try {
      await player.play();
      setState("playing");
    } catch {
      // Some browsers only allow sound right after a click. The next one will do.
      setState("ready");
    }
  }

  function speakBasic() {
    const speech = new SpeechSynthesisUtterance(text);
    speech.onend = speech.onerror = () => setState("idle");
    speechSynthesis.cancel();
    speechSynthesis.speak(speech);
    setBasic(true);
    setState("playing");
  }

  async function listen() {
    if (state === "preparing" || state === "playing") {
      request.current?.abort();
      audio.current?.pause();
      if (basic) speechSynthesis.cancel();
      return setState("idle");
    }
    if (audio.current) {
      audio.current.currentTime = 0;
      return play(audio.current);
    }
    const abort = new AbortController();
    request.current = abort;
    setState("preparing");
    try {
      const wav = await speak(speechPieces(text), abort.signal);
      if (abort.signal.aborted) return;
      const player = new Audio(URL.createObjectURL(new Blob([wav], { type: "audio/wav" })));
      player.onended = () => setState("idle");
      audio.current = player;
      await play(player);
    } catch {
      if (!abort.signal.aborted) speakBasic();
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const style = "underline decoration-line underline-offset-4 hover:decoration-ink";
  return (
    <>
    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
      <button onClick={listen} className={style}>
        {{ idle: "Listen", preparing: "Preparing audio…", ready: "Play", playing: "Stop listening" }[state]}
      </button>
      <button onClick={copy} className={style}>{copied ? "Copied" : "Copy"}</button>
      {message.search && (
        <button onClick={() => setExplained(!explained)} aria-expanded={explained} className={style}>How this was found</button>
      )}
      {basic && <span>Using this browser&apos;s voice, because the natural one isn&apos;t available right now.</span>}
    </div>
    {explained && message.search && <Retrieval search={message.search} cited={citedIds(message.text)} />}
    </>
  );
}
