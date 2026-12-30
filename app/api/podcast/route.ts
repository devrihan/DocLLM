import { AiError, documentText, errorResponse, generateJson, parsePassages, SOURCE_RULES } from "@/lib/gemini";
import { HOSTS } from "@/lib/hosts";
import { spend } from "@/lib/quota";
import type { Line } from "@/lib/types";

const [HOST, GUEST] = HOSTS.map((h) => h.name);

const INSTRUCTIONS = `You write a short two-person podcast episode about the material, for someone who wants to understand it while doing something else.

${SOURCE_RULES}
- ${HOST} hosts and asks what a curious listener would ask. ${GUEST} knows the material and explains it.
- Open with why this is worth a listener's time, cover the few things that matter most, and close with the main takeaway. No greetings to sponsors, no invented names or anecdotes.
- About 450 words in total, 10 to 16 turns, each at most 3 sentences. Natural spoken language, with numbers written the way people say them. No Markdown, sound effects or stage directions.
- \`source\` is the number of the passage a turn relies on, or -1 for a turn that states no facts.
- Never say passage or page numbers out loud. Write in the language of the material.`;

const SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "Episode title of at most 8 words" },
    lines: {
      type: "array",
      items: {
        type: "object",
        properties: {
          speaker: { type: "string", enum: [HOST, GUEST] },
          text: { type: "string" },
          source: { type: "integer" },
        },
        required: ["speaker", "text", "source"],
      },
    },
  },
  required: ["title", "lines"],
};

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const passages = parsePassages(body?.passages);
    await spend("podcast");
    const ids = new Set(passages.map((p) => p.id));
    const data = await generateJson(
      { instructions: INSTRUCTIONS, schema: SCHEMA, input: `${documentText(passages)}\n\nWrite the episode.` },
      request.signal,
    );
    const lines = (Array.isArray(data.lines) ? (data.lines as Line[]) : [])
      .filter((l) => (l.speaker === HOST || l.speaker === GUEST) && typeof l.text === "string" && l.text.trim())
      .slice(0, 24)
      .map((l) => ({ speaker: l.speaker, text: l.text.slice(0, 1000), source: ids.has(l.source!) ? l.source : null }));
    if (lines.length < 2) throw new AiError("Gemini didn't write a usable script. Try again.", 502);
    return Response.json({ title: String(data.title ?? "Episode").slice(0, 120), lines });
  } catch (error) {
    return errorResponse(error);
  }
}
