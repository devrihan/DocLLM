import { AiError, deltas, documentText, errorResponse, interact, parsePassages, SOURCE_RULES } from "@/lib/gemini";
import { spend } from "@/lib/quota";

const INSTRUCTIONS = `You answer questions about one or more documents for the person reading them.

${SOURCE_RULES}
- If the passages don't contain the answer, say so plainly and mention what the material does cover that is closest.
- After every claim, cite the passage that supports it by number, like [12]. Cite the most specific passage, and separate several with their own brackets: [12][15].
- Never write page numbers yourself and never mention "passages": the app turns the numbers into links.
- When there are several documents, name the one you mean, and compare them when the question calls for it.
- When the reader gives an excerpt, work on that excerpt and use the rest only as context. If they ask for a translation, reply with the translation alone and no citations.
- Lead with the answer. Keep it short unless asked for detail. Use Markdown lists or tables only when they help.
- Reply in the language of the question.`;

type Body = { question: string; history: { role: string; text: string }[] };

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const passages = parsePassages(body?.passages);
    const { question, history } = body as Body;
    if (
      typeof question !== "string" || !question.trim() || question.length > 8000 ||
      !Array.isArray(history) || history.length > 8 || !history.every((m) => typeof m?.text === "string")
    ) {
      throw new AiError("That request isn't valid.", 400);
    }
    await spend("chat");
    const earlier = history
      .map((m) => `${m.role === "user" ? "Reader" : "You"}: ${m.text.slice(0, 4000)}`)
      .join("\n\n");
    const input = [
      documentText(passages),
      earlier && `<conversation_so_far>\n${earlier}\n</conversation_so_far>`,
      `Question: ${question}`,
    ].filter(Boolean).join("\n\n");

    const res = await interact(
      { input, system_instruction: INSTRUCTIONS, generation_config: { thinking_level: "low" } },
      request.signal,
    );
    return new Response(deltas(res, "text").pipeThrough(new TextEncoderStream()), {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
