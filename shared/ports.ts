// Interfaces to outside services. Builds depend on these, never on a vendor.
// The "providers" setting picks the adapter, e.g. {"speech": {"adapter": "fish", "model": "..."}}.

/** Every call reports its cost, so the build can add it to core.run.cost_usd. */
export type Costed<T> = { value: T; costUsd: number; model: string };

export type FileData = { bytes: Uint8Array; mimeType: string };
export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export interface TextProvider {
  /** Pass a JSON Schema to get JSON text that matches it. */
  complete(messages: ChatMessage[], jsonSchema?: object): Promise<Costed<string>>;
}
export interface ImageProvider {
  image(prompt: string, size: { width: number; height: number }): Promise<Costed<FileData>>;
}
export interface VideoProvider {
  video(input: { prompt: string; image?: FileData; seconds: number }): Promise<Costed<FileData>>;
}
export interface SpeechProvider {
  speak(text: string, language: string): Promise<Costed<FileData>>;
}
export interface TranscriptionProvider {
  transcribe(audio: FileData, language: string): Promise<Costed<string>>;
}
export interface SearchProvider {
  search(query: string, limit: number): Promise<Costed<{ url: string; title: string; snippet: string }[]>>;
}
/** Only b4_inbound may use this, and only to answer the person who submitted the form. */
export interface EmailProvider {
  send(mail: { to: string; subject: string; text: string }): Promise<Costed<{ messageId: string }>>;
}
