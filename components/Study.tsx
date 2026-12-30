"use client";

import { useEffect, useRef, useState } from "react";
import { describeError, forApi, postJson, samplePassages, selectPassages } from "@/lib/search";
import { saveStudy, type Source } from "@/lib/store";
import type { Card, Question, Study as StudySet } from "@/lib/types";
import { SourceLink } from "./SourceLink";

type Kind = "cards" | "quiz";
const primary = "rounded-lg bg-desk px-5 py-3 font-semibold text-white hover:bg-desk-deep disabled:bg-line disabled:text-muted";
const secondary = "rounded-lg border border-ink px-5 py-3 font-semibold hover:bg-white";

export function Study({ id, sources, initial }: { id: string; sources: Source[]; initial: StudySet }) {
  const [study, setStudy] = useState(initial);
  const [open, setOpen] = useState<Kind | null>(null);
  const [topic, setTopic] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function make(kind: Kind) {
    const abort = new AbortController();
    request.current = abort;
    setError(null);
    setStatus("Reading the material");
    try {
      const about = topic.trim();
      const passages = about
        ? (await selectPassages(sources, about, abort.signal, setStatus)).passages
        : samplePassages(sources);
      setStatus(kind === "cards" ? "Writing flashcards" : "Writing questions");
      const made = await postJson<StudySet>("/api/study", { kind, topic: about, passages: forApi(sources, passages) }, abort.signal);
      const next = { ...study, ...made };
      setStudy(next);
      setOpen(kind);
      await saveStudy(id, next);
    } catch (e) {
      if (!abort.signal.aborted) setError(describeError(e));
    } finally {
      setStatus(null);
    }
  }

  if (open === "cards" && study.cards) return <Cards cards={study.cards} onClose={() => setOpen(null)} />;
  if (open === "quiz" && study.quiz) return <Quiz questions={study.quiz} onClose={() => setOpen(null)} />;

  return (
    <div className="h-full overflow-y-auto px-5 py-6 sm:px-7">
      <h2 className="font-serif text-2xl font-medium">Test what you remember</h2>
      <p className="mt-2 text-muted">Every answer links back to where it came from.</p>

      {(study.cards || study.quiz) && (
        <div className="mt-6 flex flex-wrap gap-3">
          {study.cards && <button onClick={() => setOpen("cards")} className={primary}>Study {study.cards.length} flashcards</button>}
          {study.quiz && <button onClick={() => setOpen("quiz")} className={primary}>Take the {study.quiz.length}-question quiz</button>}
        </div>
      )}

      <div className="mt-8 border-t border-line pt-6">
        <label htmlFor="topic" className="font-semibold">Topic</label>
        <p className="mt-0.5 text-sm text-muted">Leave empty to cover everything.</p>
        <input
          id="topic"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          maxLength={300}
          disabled={!!status}
          className="mt-2 w-full rounded-lg border border-line bg-white px-4 py-3 outline-none focus:border-ink"
        />
        <div className="mt-4 flex flex-wrap gap-3">
          {status ? (
            <>
              <p role="status" className="py-3 text-muted">{status}…</p>
              <button onClick={() => request.current?.abort()} className={secondary}>Stop</button>
            </>
          ) : (
            <>
              <button onClick={() => make("cards")} className={study.cards ? secondary : primary}>{study.cards ? "Make new flashcards" : "Make flashcards"}</button>
              <button onClick={() => make("quiz")} className={study.quiz ? secondary : primary}>{study.quiz ? "Make a new quiz" : "Make a quiz"}</button>
            </>
          )}
        </div>
        {error && <p role="alert" className="mt-4 text-danger">{error}</p>}
      </div>
    </div>
  );
}

function Frame({ progress, onClose, children }: { progress: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col overflow-y-auto px-5 py-6 sm:px-7">
      <div className="mb-6 flex justify-between text-sm text-muted">
        <p className="tabular-nums">{progress}</p>
        <button onClick={onClose} className="underline underline-offset-2">Close</button>
      </div>
      {children}
    </div>
  );
}

function Cards({ cards, onClose }: { cards: Card[]; onClose: () => void }) {
  // Cards still to learn. One marked "Again" goes to the back.
  const [queue, setQueue] = useState(cards);
  const [shown, setShown] = useState(false);
  const known = cards.length - queue.length;
  const card = queue[0];

  if (!card) {
    return (
      <Frame progress={`${known} of ${cards.length} known`} onClose={onClose}>
        <h2 className="font-serif text-2xl font-medium">You know all {cards.length} cards</h2>
        <button onClick={() => setQueue(cards)} className={`${primary} mt-6 self-start`}>Go again</button>
      </Frame>
    );
  }
  const next = (again: boolean) => {
    setQueue(again ? [...queue.slice(1), card] : queue.slice(1));
    setShown(false);
  };
  return (
    <Frame progress={`${known} of ${cards.length} known`} onClose={onClose}>
      <div className="flex min-h-72 flex-col justify-center bg-white px-7 py-9 font-serif shadow-[0_8px_20px_-10px_rgb(6_24_18/0.5)]">
        <p className="text-xl leading-snug font-medium">{card.front}</p>
        {shown && (
          <div className="mt-6 border-t border-line pt-6 text-lg leading-relaxed">
            {card.back} <SourceLink id={card.source} />
          </div>
        )}
      </div>
      <div className="mt-6 flex gap-3">
        {shown ? (
          <>
            <button autoFocus onClick={() => next(false)} className={`${primary} flex-1`}>Got it</button>
            <button onClick={() => next(true)} className={`${secondary} flex-1`}>Again</button>
          </>
        ) : (
          <button autoFocus onClick={() => setShown(true)} className={`${primary} flex-1`}>Show answer</button>
        )}
      </div>
    </Frame>
  );
}

function Quiz({ questions, onClose }: { questions: Question[]; onClose: () => void }) {
  const [round, setRound] = useState(questions);
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [missed, setMissed] = useState<Question[]>([]);
  const q = round[at];

  const start = (next: Question[]) => {
    setRound(next);
    setAt(0);
    setPicked(null);
    setMissed([]);
  };

  if (!q) {
    return (
      <Frame progress="Finished" onClose={onClose}>
        <h2 className="font-serif text-2xl font-medium">{round.length - missed.length} of {round.length} right</h2>
        {missed.length > 0 && (
          <>
            <p className="mt-6 font-semibold">Worth another look</p>
            <ul className="mt-2 space-y-4">
              {missed.map((m) => (
                <li key={m.question} className="font-serif leading-relaxed">
                  {m.question} <strong>{m.options[m.answer]}</strong> <SourceLink id={m.source} />
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="mt-8 flex flex-wrap gap-3">
          {missed.length > 0 && <button onClick={() => start(missed)} className={primary}>Retry the ones you missed</button>}
          <button onClick={() => start(questions)} className={missed.length ? secondary : primary}>Start over</button>
        </div>
      </Frame>
    );
  }

  const answered = picked !== null;
  return (
    <Frame progress={`Question ${at + 1} of ${round.length}`} onClose={onClose}>
      <h2 className="font-serif text-xl leading-snug font-medium">{q.question}</h2>
      <ul className="mt-5 space-y-2.5">
        {q.options.map((option, i) => {
          const right = answered && i === q.answer;
          const wrong = answered && i === picked && !right;
          return (
            <li key={option}>
              <button
                disabled={answered}
                onClick={() => {
                  setPicked(i);
                  if (i !== q.answer) setMissed([...missed, q]);
                }}
                className={`flex w-full items-baseline justify-between gap-3 rounded-lg border px-4 py-3 text-left ${
                  right ? "border-desk bg-desk text-white" : wrong ? "border-danger text-danger" : "border-line bg-white enabled:hover:border-ink"
                }`}
              >
                {option}
                {(right || wrong) && <span className="shrink-0 text-sm font-semibold">{right ? "Right" : "Your answer"}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {answered && (
        <>
          <p role="status" className="mt-5 font-serif leading-relaxed">{q.why} <SourceLink id={q.source} /></p>
          <button autoFocus onClick={() => { setAt(at + 1); setPicked(null); }} className={`${primary} mt-6`}>
            {at + 1 < round.length ? "Next question" : "See your score"}
          </button>
        </>
      )}
    </Frame>
  );
}
