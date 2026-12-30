"use client";

import { useEffect, useRef, useState } from "react";
import { speak } from "@/lib/audio";
import { describeError, forApi, postJson, samplePassages } from "@/lib/search";
import { saveEpisode, type Source } from "@/lib/store";
import type { Episode } from "@/lib/types";
import { SourceLink } from "./SourceLink";

export function Podcast({ id, sources, initial }: { id: string; sources: Source[]; initial: Episode | null }) {
  const [episode, setEpisode] = useState(initial);
  const [script, setScript] = useState<Omit<Episode, "audio"> | null>(initial);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const player = useRef<HTMLAudioElement>(null);
  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!episode) return;
    const url = URL.createObjectURL(new Blob([episode.audio], { type: "audio/wav" }));
    player.current!.src = url;
    return () => URL.revokeObjectURL(url);
  }, [episode]);

  async function make(reuse: Omit<Episode, "audio"> | null) {
    const abort = new AbortController();
    request.current = abort;
    setError(null);
    setEpisode(null);
    setScript(reuse);
    try {
      let next = reuse;
      if (!next) {
        setStatus("Writing the script");
        next = await postJson<Omit<Episode, "audio">>("/api/podcast", { passages: forApi(sources, samplePassages(sources)) }, abort.signal);
        setScript(next);
      }
      setStatus("Recording");
      const audio = await speak(next.lines, abort.signal, (done) => setStatus(done ? `Recording, ${Math.round(done * 100)}%` : "Recording"));
      const made = { ...next, audio };
      setEpisode(made);
      await saveEpisode(id, made);
    } catch (e) {
      if (!abort.signal.aborted) setError(describeError(e));
    } finally {
      setStatus(null);
    }
  }

  const button = "rounded-lg px-5 py-3 font-semibold";
  return (
    <div className="h-full overflow-y-auto px-5 py-6 sm:px-7">
      <h2 className="font-serif text-2xl leading-snug font-medium">{script?.title ?? "Listen to a short podcast"}</h2>
      {!script && <p className="mt-2 text-muted">Two hosts talk through the main points in a minute or two. The transcript links to the source of each point.</p>}

      {episode && <audio ref={player} controls className="mt-5 w-full" />}
      {status ? (
        <div className="mt-5 flex items-center gap-4">
          <p role="status" className="text-muted">{status}… This can take a minute.</p>
          <button onClick={() => request.current?.abort()} className={`${button} border border-ink hover:bg-white`}>Stop</button>
        </div>
      ) : !episode && (
        <button onClick={() => make(script)} className={`${button} mt-6 bg-desk text-white hover:bg-desk-deep`}>
          {script ? "Record it again" : "Make the podcast"}
        </button>
      )}
      {error && <p role="alert" className="mt-4 text-danger">{error}</p>}

      {script && (
        <ol className="mt-7 space-y-4 border-t border-line pt-6">
          {script.lines.map((line, i) => (
            <li key={i}>
              <p className="text-sm font-semibold text-muted">{line.speaker}</p>
              <p className="font-serif leading-relaxed">{line.text} {line.source !== null && <SourceLink id={line.source} />}</p>
            </li>
          ))}
        </ol>
      )}
      {episode && !status && (
        <button onClick={() => make(null)} className="mt-7 text-sm text-muted underline underline-offset-4">Make a different episode</button>
      )}
    </div>
  );
}
