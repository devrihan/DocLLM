import "server-only";
import { AiError } from "./gemini";
import { authEnabled } from "./supabase/config";
import { createClient } from "./supabase/server";

const NAMES = {
  chat: "questions",
  study: "study sets",
  podcast: "podcasts",
  speak: "spoken answers",
  embed: "long-document searches",
  page: "web pages",
};

/** Requires sign-in and counts one use. Call it before anything that costs quota. */
export async function spend(kind: keyof typeof NAMES) {
  if (!authEnabled) {
    if (process.env.NODE_ENV === "development") return;
    throw new AiError("Sign-in isn't set up on this server, so this is turned off.", 503);
  }
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) throw new AiError("Sign in with Google to use this.", 401);

  const { data: result, error } = await supabase.rpc("docllm_use", { p_kind: kind });
  if (error) {
    console.error("Usage check failed", error);
    throw new AiError("Your usage couldn't be checked. Try again.", 503);
  }
  // 403 rather than 429: the app retries a 429, and waiting won't help here.
  if (result === "user") throw new AiError(`You've used all your ${NAMES[kind]} for today. The count resets at midnight UTC.`, 403);
  if (result === "provider") throw new AiError("Sign in with Google to use this.", 401);
  if (result !== "ok") throw new AiError(`DocLLM has reached its shared limit of ${NAMES[kind]} for today. The count resets at midnight UTC.`, 403);
}
