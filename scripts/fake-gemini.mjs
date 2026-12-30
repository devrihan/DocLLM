// A stand-in for the Gemini API, for working on the app without a key.
// It is not a model: it quotes the passages that share the most words with the question.
//   npm run fake-ai
//   GEMINI_BASE_URL=http://127.0.0.1:8791 GEMINI_API_KEY=fake npm run dev
import { createServer } from "node:http";

const words = (s) => s.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];

function embed(text) {
  const v = new Array(768).fill(0);
  for (const w of words(text)) {
    let h = 7;
    for (const c of w) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    v[h % 768] += 1;
  }
  const norm = Math.hypot(...v) || 1;
  return v.map((x) => x / norm);
}

createServer(async (req, res) => {
  if (req.method !== "POST") return res.writeHead(404).end();
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw || "{}");
  console.log(req.url, `${raw.length} chars`, body.model ?? "");

  if (req.url.includes("batchEmbedContents")) {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({
      embeddings: body.requests.map((r) => ({ values: embed(r.content.parts[0].text) })),
    }));
    return;
  }

  const stream = async (deltas, pause) => {
    res.setHeader("Content-Type", "text/event-stream");
    const send = (event) => res.write(`event: ${event.event_type}\ndata: ${JSON.stringify(event)}\n\n`);
    for (const delta of deltas) {
      if (res.destroyed) return;
      send({ event_type: "step.delta", index: 0, delta });
      if (raw.includes("FAILMID")) {
        send({ event_type: "error" });
        return res.end();
      }
      await new Promise((r) => setTimeout(r, pause));
    }
    send({ event_type: "interaction.completed", interaction: { status: "completed" } });
    res.end("event: done\ndata: [DONE]\n\n");
  };

  if (body.response_format?.type === "audio") {
    if (raw.includes("FAILVOICE")) return res.writeHead(429).end("{}");
    // Half a second of a quiet tone for each line.
    const pcm = Buffer.alloc(24000);
    for (let i = 0; i < 12000; i++) pcm.writeInt16LE(Math.sin(i / 9) * 1500, i * 2);
    return stream(body.input[0].content.map(() => ({ type: "audio", data: pcm.toString("base64") })), 5);
  }

  const passages = [...body.input.matchAll(/^\[(\d+)\] (.+)$/gm)].map(([, id, text]) => ({ id: Number(id), text }));
  const wanted = Object.keys(body.response_format?.schema?.properties ?? {});
  if (wanted.length) {
    const some = passages.filter((p) => p.text.length > 40).slice(0, 4);
    const data = {
      title: "Test episode",
      cards: some.map((p) => ({ front: `Test card about "${p.text.slice(0, 30)}"?`, back: p.text, source: p.id })),
      quiz: some.map((p, i) => ({
        question: `Test question ${i + 1}?`, options: ["Option A", "Option B", "Option C", "Option D"],
        answer: i % 4, why: p.text, source: p.id,
      })),
      lines: some.map((p, i) => ({ speaker: i % 2 ? "Sam" : "Mira", text: p.text, source: i ? p.id : -1 })),
    };
    return stream([{ type: "text", text: JSON.stringify(Object.fromEntries(wanted.map((k) => [k, data[k]]))) }], 5);
  }

  const question = body.input.split("Question: ").pop();
  if (question.includes("FAIL429")) return res.writeHead(429).end("{}");
  const asked = new Set(words(question));
  const best = passages
    .map((p) => ({ ...p, score: words(p.text).filter((w) => asked.has(w)).length }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  const answer = `**Test answer.** The closest matches are:\n\n${best.map((b) => `- ${b.text} [${b.id}]`).join("\n")}\n`;
  await stream(answer.match(/[\s\S]{1,14}/g).map((text) => ({ type: "text", text })), 25);
}).listen(8791, "127.0.0.1", () => console.log("Fake Gemini on http://127.0.0.1:8791"));
