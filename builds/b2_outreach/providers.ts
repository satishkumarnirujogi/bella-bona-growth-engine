import "server-only";
import { assertBudget } from "@/shared/budget";
import type {
  ChatMessage, Costed, FileData, SpeechProvider, TextProvider, TranscriptionProvider,
} from "@/shared/ports";

// Adapter for OpenRouter. The "providers" setting can replace any model or voice without a code change:
// {"speech": {"model": "microsoft/mai-voice-2.1-flash", "voice": "de-DE-Mia:MAI-Voice-2.1-Flash"}}
type Choice = { adapter?: string; model?: string; voice?: string } | null | undefined;
export type ProviderSetting = { text?: Choice; speech?: Choice; transcription?: Choice; calendar?: Choice; call?: Choice };

/**
 * Who carries a call. "browser" is the practice call, where a colleague plays the prospect.
 * A phone service such as Retell AI is one more CallProvider: "dial" hands it the number and the prompt from callPrompt(), and its webhook
 * saves the transcript and ends with finishCall(). startCall() must then demand a recorded consent to calls (UWG §7), and SPEC.md rule 6 has to change first.
 */
export interface CallProvider {
  name: string;
  dial?(call: { callId: string; to: string; language: string; prompt: string }): Promise<void>;
}
const CALL_PROVIDERS: Record<string, CallProvider> = { browser: { name: "browser" } };
export function callProvider(setting: ProviderSetting): CallProvider {
  const provider = CALL_PROVIDERS[setting.call?.adapter ?? "browser"];
  if (!provider) throw new Error(`There is no adapter for calls named "${setting.call!.adapter}"`);
  return provider;
}

const BASE = "https://openrouter.ai/api/v1";
const DEFAULTS = {
  draft: "anthropic/claude-sonnet-5.6",
  talk: "anthropic/claude-haiku-5.5", // answers in under a second, which a phone call needs
  translate: "anthropic/claude-haiku-5.5",
  transcription: "fish-audio/transcribe-2-pro:free",
};

/** Voices offered on the call page, each only for the languages it speaks well. The free Fish voices are left out: they change speaker between sentences. */
export const VOICES = [
  { key: "free", label: "Nadine (free)", model: "heygen/heygen-voice-1-turbo:free", voice: "nadine", languages: ["de", "en"] },
  { key: "german", label: "Mia, native German (about 4 cents per call)", model: "microsoft/mai-voice-2.1-flash", voice: "de-DE-Mia:MAI-Voice-2.1-Flash", languages: ["de"] },
  { key: "british", label: "Emily, native English (about 4 cents per call)", model: "microsoft/mai-voice-2.1-flash", voice: "en-GB-Emily:MAI-Voice-2.1-Flash", languages: ["en"] },
];

/** The voices a call in this language can use. A voice from the "providers" setting replaces the whole list. */
export function voicesFor(setting: ProviderSetting, language: string, nativeFirst = false): { key: string; label: string }[] {
  if (setting.speech?.model) return [{ key: "setting", label: "From the settings" }];
  const fitting = VOICES.filter((v) => v.languages.includes(language.split("-")[0]));
  if (nativeFirst) fitting.sort((a, b) => a.languages.length - b.languages.length); // a native voice speaks one language
  return (fitting.length ? fitting : VOICES.slice(0, 1)).map(({ key, label }) => ({ key, label }));
}

const UNAVAILABLE = "The AI service is not available right now. Please try again in a minute.";

/** One more try after a short failure. A request that already used up a long time limit is not repeated, because the page would time out. */
async function post(path: string, body: object, timeoutMs: number): Promise<Response> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is not set");
  await assertBudget("b2_outreach");
  for (let attempt = 1; ; attempt++) {
    const started = Date.now();
    let response: Response | null = null;
    let problem: string;
    try {
      response = await fetch(BASE + path, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) return response;
      problem = `${response.status}: ${(await response.text()).slice(0, 300)}`;
    } catch (error) {
      problem = String(error);
    }
    const passing = !response || response.status === 429 || response.status >= 500;
    if (attempt === 2 || !passing || Date.now() - started > 30_000) {
      console.error(`OpenRouter ${path} failed`, problem);
      throw new Error(UNAVAILABLE);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

function checkAdapter(choice: Choice) {
  if (choice?.adapter && choice.adapter !== "openrouter") {
    throw new Error(`Outreach has no adapter named "${choice.adapter}"`);
  }
}

export function textProvider(setting: ProviderSetting, use: "draft" | "talk" | "translate"): TextProvider {
  checkAdapter(setting.text);
  const model = setting.text?.model ?? DEFAULTS[use];
  return {
    async complete(messages: ChatMessage[], jsonSchema?: object): Promise<Costed<string>> {
      const response = await post("/chat/completions", {
        model,
        messages,
        // The rules, facts and documents are the same on every turn of a call, so they are read from the cache.
        ...(use === "talk" && model.startsWith("anthropic/") && { cache_control: { type: "ephemeral" } }),
        max_tokens: use === "talk" ? 400 : 3000,
        reasoning: use === "draft" ? { effort: "low" } : { enabled: false },
        ...(jsonSchema && {
          response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: jsonSchema } },
        }),
      }, use === "draft" ? 90_000 : use === "translate" ? 30_000 : 20_000);
      const data = await response.json();
      const choice = data.choices?.[0];
      if (!choice?.message?.content) throw new Error(`${model} gave no text (${choice?.finish_reason ?? data.error?.message})`);
      if (choice.finish_reason === "length") throw new Error(`${model} was cut off`);
      return { value: choice.message.content, costUsd: data.usage?.cost ?? 0, model };
    },
  };
}

export function transcriptionProvider(setting: ProviderSetting): TranscriptionProvider {
  checkAdapter(setting.transcription);
  const model = setting.transcription?.model ?? DEFAULTS.transcription;
  return {
    async transcribe(audio: FileData, language: string): Promise<Costed<string>> {
      const format = audio.mimeType.split(";")[0].split("/")[1].replace("x-", "").replace("mpeg", "mp3");
      const response = await post("/audio/transcriptions", {
        model,
        input_audio: { data: Buffer.from(audio.bytes).toString("base64"), format },
        language: language.split("-")[0],
      }, 30_000);
      const data = await response.json();
      // The model marks sounds such as [inhale] or <|speaker|>, which nobody said.
      const text = String(data.text ?? "").replace(/<\|[^|]*\|>|\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
      return { value: text, costUsd: data.usage?.cost ?? 0, model };
    },
  };
}

export function speechProvider(setting: ProviderSetting, voiceKey?: string | null): SpeechProvider {
  checkAdapter(setting.speech);
  const listed = VOICES.find((v) => v.key === voiceKey) ?? VOICES[0];
  const { model, voice } = setting.speech?.model
    ? { model: setting.speech.model, voice: setting.speech.voice }
    : listed;
  const pcm = model.startsWith("heygen/");
  // Speech answers carry no cost, so it is worked out from the list price per character (2026-12-27).
  const perCharacter = model.endsWith(":free") ? 0 : 0.000015;
  return {
    async speak(text: string): Promise<Costed<FileData>> {
      const response = await post("/audio/speech", {
        model, input: text, response_format: pcm ? "pcm" : "mp3", ...(voice && { voice }),
      }, 30_000);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const rate = Number(/rate=(\d+)/.exec(response.headers.get("content-type") ?? "")?.[1] ?? 44_100);
      return {
        value: pcm ? { bytes: wav(bytes, rate), mimeType: "audio/wav" } : { bytes, mimeType: "audio/mpeg" },
        costUsd: text.length * perCharacter,
        model,
      };
    },
  };
}

/** Puts a WAV header in front of 16-bit mono samples, so that browsers can play them. */
function wav(pcm: Uint8Array, rate: number): Uint8Array {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0); header.writeUInt32LE(36 + pcm.length, 4); header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write("data", 36); header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
