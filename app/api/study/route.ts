import { AiError, documentText, errorResponse, generateJson, parsePassages, SOURCE_RULES } from "@/lib/gemini";
import { spend } from "@/lib/quota";
import type { Card, Question } from "@/lib/types";

const text = { type: "string" };
const source = { type: "integer", description: "Number of the passage that proves the answer" };

const KINDS = {
  cards: {
    instructions: `You write flashcards that help someone learn the material.

${SOURCE_RULES}
- Write 12 cards, or fewer if the material is too short for 12 good ones.
- Each card tests one fact or idea worth remembering. Cover the whole material, not just the start.
- The front is a clear question that makes sense on its own. The back answers it in at most two short sentences.
- Never mention passage numbers in the text. Write in the language of the material.`,
    schema: {
      type: "object",
      properties: {
        cards: {
          type: "array",
          items: { type: "object", properties: { front: text, back: text, source }, required: ["front", "back", "source"] },
        },
      },
      required: ["cards"],
    },
    clean: (data: { cards?: Card[] }) =>
      data.cards?.filter((c) => isText(c.front) && isText(c.back)),
  },
  quiz: {
    instructions: `You write multiple-choice quizzes that check whether someone understood the material.

${SOURCE_RULES}
- Write 8 questions, or fewer if the material is too short for 8 good ones. Cover the whole material.
- Give 4 options each. Exactly one is right. The others are plausible, similar in length and clearly wrong according to the material.
- Vary which option is right. \`answer\` is its position, starting at 0.
- \`why\` explains the right answer in one or two sentences.
- Never mention passage numbers in the text. Write in the language of the material.`,
    schema: {
      type: "object",
      properties: {
        quiz: {
          type: "array",
          items: {
            type: "object",
            properties: {
              question: text,
              options: { type: "array", items: text },
              answer: { type: "integer", description: "Position of the right option, starting at 0" },
              why: text,
              source,
            },
            required: ["question", "options", "answer", "why", "source"],
          },
        },
      },
      required: ["quiz"],
    },
    clean: (data: { quiz?: Question[] }) =>
      data.quiz?.filter(
        (q) =>
          isText(q.question) && isText(q.why) && Array.isArray(q.options) && q.options.length >= 2 &&
          q.options.every(isText) && new Set(q.options).size === q.options.length && q.options[q.answer] !== undefined,
      ),
  },
};

const isText = (v: unknown) => typeof v === "string" && v.trim() !== "";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const passages = parsePassages(body?.passages);
    const kind = body.kind === "cards" || body.kind === "quiz" ? (body.kind as keyof typeof KINDS) : null;
    const topic = typeof body.topic === "string" ? body.topic.slice(0, 300).trim() : "";
    if (!kind) throw new AiError("That request isn't valid.", 400);

    await spend("study");
    const { instructions, schema, clean } = KINDS[kind];
    const input = `${documentText(passages)}\n\n${topic ? `Only cover this topic: ${topic}` : "Cover the most important content."}`;
    const ids = new Set(passages.map((p) => p.id));
    const items = clean(await generateJson({ instructions, schema, input }, request.signal))
      ?.filter((item) => ids.has(item.source));
    if (!items?.length) {
      throw new AiError(topic ? "Nothing about that topic was found. Try another one." : "Nothing useful could be made from this document.", 422);
    }
    return Response.json({ [kind]: items });
  } catch (error) {
    return errorResponse(error);
  }
}
