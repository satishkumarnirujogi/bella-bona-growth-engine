import "server-only";
import { assertBudget } from "@/shared/budget";
import type { ChatMessage, Costed, FileData, ImageProvider, SpeechProvider, TranscriptionProvider, VideoProvider } from "@/shared/ports";

// Adapter for OpenRouter. The "providers" setting can replace any model without a code change:
// {"image": {"model": "openai/gpt-image-2.6-sunburst", "resolution": "2K"}}
type Choice = { adapter?: string; model?: string; resolution?: string } | null | undefined;
export type ProviderSetting = Partial<Record<"text" | "review" | "photo_check" | "image" | "video" | "speech" | "transcription", Choice>>;

const BASE = "https://openrouter.ai/api/v1";
const DEFAULTS = {
  text: "anthropic/claude-sonnet-5.6",
  review: "anthropic/claude-haiku-5.5",
  photo_check: "anthropic/claude-sonnet-5.6", // looks at every photo before it is used
  image: "google/gemini-nano-banana-3",
  video: "tbc/mischief-2", // 2 cents per second
  speech: "microsoft/mai-voice-2.1-flash",
  transcription: "fish-audio/transcribe-2-pro:free",
};
// Speech answers carry no cost, so it is worked out from the list price per character (2026-12-27).
const SPEECH_USD_PER_CHARACTER = 0.000015;

async function call(path: string, body: object | null, timeoutMs: number): Promise<Response> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is not set");
  if (body) await assertBudget("b3_creative");
  for (let attempt = 1; ; attempt++) {
    let problem: string;
    let retry = true;
    try {
      const response = await fetch(BASE + path, {
        method: body ? "POST" : "GET",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        ...(body && { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) return response;
      problem = `${response.status}: ${(await response.text()).slice(0, 600)}`;
      // 402 also means that other requests running right now have set the remaining credit aside.
      retry = response.status === 429 || response.status >= 500 || problem.includes("in_flight");
    } catch (error) {
      problem = String(error);
    }
    if (attempt === 3 || !retry) throw new Error(`OpenRouter ${path} failed, ${problem}`);
    await new Promise((resolve) => setTimeout(resolve, (problem.includes("in_flight") ? 8000 : 1000) * attempt));
  }
}

function modelFor(setting: ProviderSetting, use: keyof typeof DEFAULTS): string {
  const choice = setting[use];
  if (choice?.adapter && choice.adapter !== "openrouter") throw new Error(`The creative engine has no adapter named "${choice.adapter}"`);
  return choice?.model ?? DEFAULTS[use];
}

const dataUrl = (file: FileData) => `data:${file.mimeType};base64,${Buffer.from(file.bytes).toString("base64")}`;
const costOf = (data: { usage?: { cost?: number } }) => data.usage?.cost ?? 0;

/** Asks for JSON that matches the schema. Pictures go to the reviewer together with the last message. */
export async function askJson<T>(
  setting: ProviderSetting, use: "text" | "review" | "photo_check", messages: ChatMessage[], schema: object, pictures: FileData[] = [],
): Promise<Costed<T>> {
  const model = modelFor(setting, use);
  const last = messages.length - 1;
  const response = await call("/chat/completions", {
    model,
    messages: messages.map((m, i) => i === last && pictures.length
      ? { role: m.role, content: [{ type: "text", text: m.content }, ...pictures.map((p) => ({ type: "image_url", image_url: { url: dataUrl(p) } }))] }
      : m),
    max_tokens: 6000, // the provider sets this much credit aside while it answers
    reasoning: { effort: "low" },
    response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema } },
  }, 150_000);
  const data = await response.json();
  const choice = data.choices?.[0];
  if (!choice?.message?.content) throw new Error(`${model} gave no text (${choice?.finish_reason ?? data.error?.message})`);
  if (choice.finish_reason === "length") throw new Error(`${model} was cut off`);
  return { value: JSON.parse(choice.message.content) as T, costUsd: costOf(data), model };
}

const ASPECTS = ["9:16", "2:3", "3:4", "4:5", "1:1", "5:4", "4:3", "3:2", "16:9", "21:9"];
/** The shape the model can make that loses least when it is cropped. */
export function nearestAspect(ratio: number): string {
  const off = (aspect: string) => { const [w, h] = aspect.split(":").map(Number); return Math.abs(Math.log(w / h / ratio)); };
  return ASPECTS.reduce((best, a) => (off(a) < off(best) ? a : best));
}

export function imageProvider(setting: ProviderSetting): ImageProvider {
  const model = modelFor(setting, "image");
  return {
    async image(prompt, { width, height }): Promise<Costed<FileData>> {
      const aspect = nearestAspect(width / height);
      const response = await call("/images", { model, prompt, aspect_ratio: aspect, resolution: setting.image?.resolution ?? "1K", output_format: "jpeg" }, 90_000);
      const data = await response.json();
      const picture = data.data?.[0];
      if (!picture?.b64_json) throw new Error(`${model} gave no picture`);
      return { value: { bytes: Buffer.from(picture.b64_json, "base64"), mimeType: picture.media_type ?? "image/jpeg" }, costUsd: costOf(data), model };
    },
  };
}

export function videoProvider(setting: ProviderSetting): VideoProvider {
  const model = modelFor(setting, "video");
  return {
    async video({ prompt, image, seconds }): Promise<Costed<FileData>> {
      let job = await (await call("/videos", {
        model, prompt, duration: seconds, aspect_ratio: "9:16", generate_audio: false,
        ...(image && { frame_images: [{ type: "image_url", frame_type: "first_frame", image_url: { url: dataUrl(image) } }] }),
      }, 60_000)).json();
      const until = Date.now() + 150_000;
      while (job.status !== "completed") {
        if (["failed", "cancelled", "expired"].includes(job.status)) throw new Error(`${model}: ${job.error ?? job.status}`);
        if (Date.now() > until) throw new Error(`${model} took too long`);
        await new Promise((resolve) => setTimeout(resolve, 3000));
        job = await (await call(`/videos/${job.id}`, null, 20_000)).json();
      }
      const bytes = new Uint8Array(await (await call(`/videos/${job.id}/content?index=0`, null, 60_000)).arrayBuffer());
      return { value: { bytes, mimeType: "video/mp4" }, costUsd: costOf(job), model };
    },
  };
}

export function speechProvider(setting: ProviderSetting, voice: string): SpeechProvider {
  const model = modelFor(setting, "speech");
  return {
    async speak(text): Promise<Costed<FileData>> {
      const response = await call("/audio/speech", { model, voice, input: text, response_format: "mp3" }, 45_000);
      return {
        value: { bytes: new Uint8Array(await response.arrayBuffer()), mimeType: "audio/mpeg" },
        costUsd: text.length * SPEECH_USD_PER_CHARACTER,
        model,
      };
    },
  };
}

export function transcriptionProvider(setting: ProviderSetting): TranscriptionProvider {
  const model = modelFor(setting, "transcription");
  return {
    async transcribe(audio, language): Promise<Costed<string>> {
      const response = await call("/audio/transcriptions", {
        model, language: language.split("-")[0], input_audio: { data: Buffer.from(audio.bytes).toString("base64"), format: "mp3" },
      }, 60_000);
      const data = await response.json();
      return { value: String(data.text ?? "").replace(/<\|[^|]*\|>/g, " ").replace(/\s+/g, " ").trim(), costUsd: costOf(data), model };
    },
  };
}
