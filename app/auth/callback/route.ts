import { createClient } from "@/lib/supabase/server";

/** Google sends people back here. Swaps the one-time code for a session. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  // Behind a host's proxy, request.url can hold an internal address.
  const host = request.headers.get("x-forwarded-host");
  const origin = host && process.env.NODE_ENV === "production" && process.env.VERCEL ? `https://${host}` : url.origin;

  const code = url.searchParams.get("code");
  const { error } = code
    ? await (await createClient()).auth.exchangeCodeForSession(code)
    : { error: url.searchParams.get("error_description") ?? "no code" };
  if (error) {
    console.error("Sign-in failed", error);
    return Response.redirect(new URL("/?signin=failed", origin));
  }
  // Only ever return to a page of this app.
  let next = new URL("/", origin);
  try {
    const wanted = new URL(url.searchParams.get("next") ?? "/", origin);
    if (wanted.origin === origin) next = wanted;
  } catch {}
  return Response.redirect(next);
}
