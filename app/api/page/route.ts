import { AiError, errorResponse } from "@/lib/gemini";
import { fetchPage } from "@/lib/fetch-page";
import { spend } from "@/lib/quota";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (typeof body?.url !== "string" || !body.url.trim() || body.url.length > 2000) {
      throw new AiError("Enter a web address.", 400);
    }
    await spend("page");
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]);
    const page = await fetchPage(body.url.trim(), signal);
    return new Response(new Uint8Array(page.data), {
      headers: {
        // Never served as HTML, so another site's markup can't run on this origin.
        "Content-Type": "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "X-Source-Type": page.type,
        "X-Source-Url": encodeURIComponent(page.url),
      },
    });
  } catch (error) {
    if (error instanceof Error && !(error instanceof AiError)) {
      console.error(error);
      return Response.json({ error: "That page couldn't be read. Try again, or save it as a PDF and add that." }, { status: 502 });
    }
    return errorResponse(error);
  }
}
