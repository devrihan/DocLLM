"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { authEnabled } from "@/lib/supabase/config";

type User = { name: string };
type Usage = { kind: string; used: number; per_user: number };

const LABELS: Record<string, string> = {
  chat: "Questions",
  study: "Flashcard sets and quizzes",
  podcast: "Podcasts",
  speak: "Spoken answers and recordings",
  page: "Web pages",
};

/** The signed-in person, null when signed out, undefined until known. */
export function useUser() {
  const [user, setUser] = useState<User | null | undefined>();
  useEffect(() => {
    if (!authEnabled) return;
    const { data } = createClient().auth.onAuthStateChange((_event, session) => {
      const u = session?.user;
      setUser(u ? { name: u.user_metadata?.full_name || u.email || "Signed in" } : null);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return user;
}

export function SignIn() {
  const [state, setState] = useState<"idle" | "going" | "failed">("idle");
  async function go() {
    setState("going");
    const back = encodeURIComponent(location.pathname);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback?next=${back}`, queryParams: { prompt: "select_account" } },
    });
    if (error) setState("failed");
  }
  return (
    <>
      <button
        onClick={go}
        disabled={state === "going"}
        className="flex items-center gap-2.5 rounded-md border border-line bg-white px-4 py-2 font-semibold text-ink hover:bg-panel disabled:opacity-70"
      >
        <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
          <path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
          <path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 32 47 24.6z" />
          <path fill="#FBBC05" d="M10.5 28.6a14.500 14.500 0 0 1 0-9.200l-8-6.200a24 24 0 0 0 0 21.600l8-6.200z" />
          <path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z" />
        </svg>
        Sign in with Google
      </button>
      {state === "failed" && <p role="alert" className="text-sm">Google sign-in couldn&apos;t start. Try again.</p>}
    </>
  );
}

/** Sign-in button, or the account menu with today's usage. */
export function Account() {
  const user = useUser();
  const [open, setOpen] = useState(false);
  const [usage, setUsage] = useState<Usage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!authEnabled || user === undefined) return null;
  if (user === null) return <SignIn />;

  async function toggle() {
    setOpen(!open);
    if (open) return;
    const { data, error } = await createClient().rpc("docllm_usage");
    setFailed(!!error);
    if (data) setUsage(data);
  }

  return (
    <div ref={box} className="relative">
      <button onClick={toggle} aria-expanded={open} className="max-w-56 truncate rounded-md px-3 py-2 font-semibold text-white hover:bg-desk-deep">
        {user.name}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-2 w-80 max-w-[calc(100vw-2.5rem)] rounded-lg bg-white p-5 text-ink shadow-[0_8px_28px_-4px_rgb(6_24_18/0.55)]">
          <h2 className="font-semibold">Used today</h2>
          {failed && <p role="alert" className="mt-2 text-sm text-danger">Usage couldn&apos;t be loaded.</p>}
          <dl className="mt-2 space-y-1.5 text-[0.95rem]">
            {Object.keys(LABELS).map((kind) => {
              const row = usage?.find((u) => u.kind === kind);
              return row && (
                <div key={kind} className="flex justify-between gap-4">
                  <dt>{LABELS[kind]}</dt>
                  <dd className="shrink-0 tabular-nums">{row.used} of {row.per_user}</dd>
                </div>
              );
            })}
          </dl>
          <p className="mt-3 text-sm text-muted">Resets at midnight UTC.</p>
          <button onClick={() => createClient().auth.signOut({ scope: "local" })} className="mt-4 rounded-md border border-ink px-4 py-2 font-semibold hover:bg-panel">Sign out</button>
        </div>
      )}
    </div>
  );
}

/** Shown above the tools while signed out. Saved chats stay readable below it. */
export function SignInBanner() {
  if (useUser() !== null) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-line px-5 py-4 sm:px-7">
      <p className="min-w-48 flex-1">Sign in to ask questions and make quizzes or podcasts.</p>
      <SignIn />
    </div>
  );
}
