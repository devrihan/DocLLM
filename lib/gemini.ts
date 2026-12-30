import "server-only";

const BASE = process.env.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com";

export class AiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function callGemini(path: string, body: unknown, signal: AbortSignal) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new AiError("No Gemini API key is set. Add GEMINI_API_KEY to .env.local, then restart the server.", 503);
  }
  const res = await fetch(`${BASE}/v1beta/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": key,
      "Api-Revision": "2026-05-20",
    },
    body: JSON.stringify(body),
    signal,
  });
  if (res.ok) return res;

  console.error("Gemini", path, res.status, (await res.text()).slice(0, 500));
  if (res.status === 429) {
    throw new AiError("Gemini's usage limit has been reached. Wait a minute, then try again.", 429);
  }
  if (res.status === 401 || res.status === 403) {
    throw new AiError("Gemini rejected the API key. Check GEMINI_API_KEY.", 502);
  }
  throw new AiError(`Gemini couldn't handle the request (${res.status}). Try again.`, res.status >= 500 ? 503 : 502);
}

export function errorResponse(error: unknown) {
  if (error instanceof AiError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error(error);
  return Response.json({ error: "Couldn't reach Gemini. Check the connection and try again." }, { status: 502 });
}
