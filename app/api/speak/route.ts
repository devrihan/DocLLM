import { AiError, deltas, errorResponse, interact, SPEECH_MODELS } from "@/lib/gemini";
import { HOSTS } from "@/lib/hosts";
import { spend } from "@/lib/quota";

type Line = { speaker?: string; text: string };

/** Streams 24 kHz mono 16-bit PCM. Streaming keeps long audio under hosts' response size limits. */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const lines: Line[] = body?.lines;
    if (
      !Array.isArray(lines) || lines.length === 0 || lines.length > 40 ||
      !lines.every((l) => typeof l?.text === "string" && l.text.trim()) ||
      lines.reduce((n, l) => n + l.text.length, 0) > 4000
    ) {
      throw new AiError("That request isn't valid.", 400);
    }
    await spend("speak");
    const dialogue = lines.every((l) => HOSTS.some((h) => h.name === l.speaker));
    const res = await interact(
      {
        input: [{
          type: "user_input",
          content: lines.map((l) => ({
            type: "text",
            text: l.text,
            annotations: [{
              type: "speech_metadata",
              ...(dialogue ? { speaker: l.speaker, style: "relaxed, curious conversation" } : { style: "clear and friendly" }),
            }],
          })),
        }],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: dialogue
            ? { speakers: HOSTS.map((h) => ({ speaker: h.name, voice: h.voice })) }
            : [{ voice: HOSTS[0].voice }],
        },
      },
      request.signal,
      SPEECH_MODELS,
    );
    const pcm = deltas(res, "audio").pipeThrough(
      new TransformStream<string, Uint8Array>({
        transform: (data, controller) => controller.enqueue(new Uint8Array(Buffer.from(data, "base64"))),
      }),
    );
    return new Response(pcm, { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
