import { AiError, callGemini, errorResponse } from "@/lib/gemini";
import { spend } from "@/lib/quota";

const MODEL = "models/gemini-embedding-2";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const texts: unknown = body?.texts;
    if (
      !Array.isArray(texts) || texts.length === 0 || texts.length > 50 ||
      !texts.every((t) => typeof t === "string" && t.length <= 4000)
    ) {
      throw new AiError("That request isn't valid.", 400);
    }
    await spend("embed");
    const res = await callGemini(
      `${MODEL}:batchEmbedContents`,
      {
        requests: texts.map((text) => ({
          model: MODEL,
          content: { parts: [{ text }] },
          outputDimensionality: 768,
        })),
      },
      request.signal,
    );
    const { embeddings } = (await res.json()) as { embeddings: { values: number[] }[] };
    return Response.json({ vectors: embeddings.map((e) => e.values) });
  } catch (error) {
    return errorResponse(error);
  }
}
