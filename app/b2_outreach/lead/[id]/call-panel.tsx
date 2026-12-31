"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/app/language/client";
import type { Text } from "@/app/language";
import type { CallPart } from "@/builds/b2_outreach/call";
import { call as startCall } from "../../actions";
import css from "../../outreach.module.css";
import { CallAudio } from "./call-audio";

type State = "idle" | "connecting" | "thinking" | "speaking" | "listening" | "filing";
const LABEL: Record<Exclude<State, "idle">, Text> = {
  connecting: "Connecting…", thinking: "Agent is thinking…", speaking: "Agent is speaking", listening: "Your turn, just speak", filing: "Writing the result to the CRM…",
};

export function CallPanel(props: {
  leadId: string; persona: string; personas: { key: string; label: string }[]; languages: { key: string; voices: { key: string; label: string }[] }[]; fileName: string;
  /** The person asked for this call in the lunch calculator, in this language if they said so. */
  request: { language?: string } | null;
}) {
  const t = useT();
  const router = useRouter();
  const [state, setState] = useState<State>("idle");
  const [lines, setLines] = useState<{ who: "Agent" | "You"; text: string }[]>([]);
  const [error, setError] = useState<string>();
  const [download, setDownload] = useState<{ url: string; name: string }>();
  const [language, setLanguage] = useState((props.languages.find((l) => props.request?.language && l.key.startsWith(props.request.language)) ?? props.languages[0]).key);
  const [persona, setPersona] = useState(props.persona);
  const [picked, setVoice] = useState<string>();
  const { voices } = props.languages.find((l) => l.key === language)!;
  const voice = (voices.find((v) => v.key === picked) ?? voices[0]).key; // a voice that does not speak the language drops out
  const [microphone, setMicrophone] = useState(true);
  const [interrupt, setInterrupt] = useState(true);
  const audio = useRef<CallAudio>(null);
  const live = useRef<{ id: string; lines: number; over: boolean }>(null);

  useEffect(() => () => { if (live.current) live.current.over = true; audio.current?.close(); }, []);

  async function start() {
    setError(undefined); setLines([]); setDownload(undefined); setState("connecting");
    try {
      const sound = (audio.current = new CallAudio(() => setState("speaking")));
      await sound.open(microphone); // must follow the click directly, or browsers keep sound blocked
      const { callId, error } = await startCall(props.leadId, { language, persona, voice, requested: props.request !== null });
      if (!callId) throw new Error(error);
      live.current = { id: callId, lines: 0, over: false };
      await converse(null);
    } catch (e) {
      const denied = e instanceof DOMException && e.name === "NotAllowedError";
      setError(denied ? "The browser blocked the microphone. Allow it, or untick the microphone and type instead." : message(e));
      audio.current?.close();
      setState("idle");
    }
  }

  /** The conversation from one thing the prospect says to the end. Without a microphone it stops after the answer and waits for the next typed text. */
  async function converse(input: Blob | string | null) {
    const call = live.current, sound = audio.current;
    if (!call || !sound) return;
    let cut: number | undefined; // how much of the last answer was heard before the prospect spoke over it
    let before = ""; // the first part of a sentence that the prospect has not finished
    let hangUp = false;
    while (!call.over) {
      setState("thinking");
      // The opening can't be interrupted: everybody has to hear that this is an AI and that the call is recorded.
      const interruption = sound.expectAnswer(interrupt && input !== null);
      const answer = exchange(input, cut, before);
      const played = answer.then(async (a) => {
        if (a.type === "wait" && a.resume) sound.resume();
        if (a.type === "said" || (a.type === "wait" && a.resume)) await sound.playedOut();
      });
      const interrupted = await Promise.race([played.then(() => false), interruption.then(() => true)]);
      if (interrupted) setState("listening");
      const spoken = interrupted ? await sound.listen() : null;
      const a = await answer;
      if (call.over) return;

      if (a.type === "said") { hangUp = a.hangUp; before = ""; cut = undefined; }
      if (a.type === "wait") { before = a.text; if (a.resume) cut = undefined; }
      if (interrupted) {
        if (!(spoken instanceof Blob)) return;
        if (a.type === "said" || (a.type === "wait" && a.resume)) cut = sound.heard();
        input = spoken;
        continue;
      }
      if (hangUp && a.type !== "error" && !before) return finish();
      setState("listening");
      if (!sound.hasMicrophone) return;
      const next = await sound.listen(before ? 2500 : undefined);
      if (!next) return;
      input = next === "timeout" ? before : next; // they paused and said no more, so that was all
      if (next === "timeout") before = "";
    }
  }

  /** Sends what the prospect said and queues the sound of the answer. */
  async function exchange(input: Blob | string | null, cut: number | undefined, before: string): Promise<Answer> {
    const call = live.current!, sound = audio.current!;
    let answer: Answer = { type: "error" };
    try {
      const query = new URLSearchParams({ lines: String(call.lines), ...(cut !== undefined && { cut: String(cut) }), ...(before && { before }) });
      const response = await fetch(`/b2_outreach/call/${call.id}/turn?${query}`, {
        method: "POST",
        headers: { "Content-Type": input instanceof Blob ? input.type : "text/plain; charset=utf-8" },
        body: input ?? "",
      });
      if (!response.ok || !response.body) throw new Error((await response.text()) || `Error ${response.status}`);
      for await (const part of readParts(response.body)) {
        if (call.over) return answer;
        if (part.type === "error") throw new Error(part.message);
        if (part.type === "wait") answer = part;
        if (part.type === "heard") setLines(part.lines.map((l) => ({ who: l.role === "agent" ? "Agent" : "You", text: l.text })));
        if (part.type === "say") {
          call.lines = part.lines;
          answer = { type: "said", hangUp: false };
          sound.newAnswer();
          if (part.text) setLines((all) => [...all, { who: "Agent", text: part.text }]);
        }
        if (part.type === "audio") sound.add(Uint8Array.from(atob(part.data), (c) => c.charCodeAt(0)).buffer, part.text.length + 1);
        if (part.type === "done" && answer.type === "said") answer.hangUp = part.hangUp;
      }
    } catch (e) {
      setError(message(e)); // the call stays open, so the prospect can simply repeat the sentence
    }
    return answer;
  }

  async function finish() {
    const call = live.current;
    if (!call || call.over) return;
    call.over = true;
    setState("filing");
    try {
      const recording = await audio.current!.close();
      if (recording) {
        const name = `${props.fileName}.${recording.type.includes("mp4") ? "m4a" : "webm"}`;
        setDownload({ url: URL.createObjectURL(recording), name });
      }
      const response = await fetch(`/b2_outreach/call/${call.id}/finish`, {
        method: "POST", headers: { "Content-Type": recording?.type ?? "text/plain" }, body: recording ?? "",
      });
      if (!response.ok) throw new Error(await response.text());
      const { warning, refused } = await response.json();
      setError(warning);
      if (refused) setDownload(undefined); // the prospect did not want to be recorded
    } catch (e) {
      setError(message(e));
    }
    setState("idle");
    router.refresh();
  }

  return (
    <div className={css.call}>
      {state === "idle" && (
        <div className={css.bar}>
          <label>{t("Call language")} <select value={language} onChange={(e) => setLanguage(e.target.value)}>
            {props.languages.map(({ key }) => <option key={key} value={key}>{new Intl.DisplayNames(t.lang, { type: "language" }).of(key.split("-")[0])}</option>)}
          </select></label>
          <label>{t("You are")} <select value={persona} onChange={(e) => setPersona(e.target.value)}>
            {props.personas.map((p) => <option key={p.key} value={p.key}>{t.stored(p.label)}</option>)}
          </select></label>
          <label>{t("Voice")} <select value={voice} onChange={(e) => setVoice(e.target.value)}>
            {voices.map((v) => <option key={v.key} value={v.key}>{t.stored(v.label)}</option>)}
          </select></label>
          <label><input type="checkbox" checked={microphone} onChange={(e) => setMicrophone(e.target.checked)} /> {t("Use my microphone")}</label>
          {microphone && <label><input type="checkbox" checked={interrupt} onChange={(e) => setInterrupt(e.target.checked)} /> {t("Stop the agent when I speak")}</label>}
          <button className={css.primary} onClick={start}>{t("Start call")}</button>
        </div>
      )}
      {state !== "idle" && (
        <div className={css.bar}>
          <span className={css.state} data-state={state} role="status">{t(LABEL[state])}</span>
          {state === "listening" && microphone && <button onClick={() => audio.current?.stopListening()}>{t("I am done speaking")}</button>}
          <button onClick={finish} disabled={state === "connecting" || state === "filing"}>{t("Hang up")}</button>
        </div>
      )}
      <div aria-live="polite">{lines.map((l, i) => <p key={i} className={l.who === "You" ? css.you : css.agent}><strong>{t(l.who)}</strong> {l.text}</p>)}</div>
      {state === "listening" && !microphone && (
        <form className={css.bar} onSubmit={(e) => {
          e.preventDefault();
          const text = String(new FormData(e.currentTarget).get("text")).trim();
          if (text) void converse(text);
        }}>
          <input name="text" aria-label={t("Your answer")} placeholder={t("Type what the prospect says")} autoFocus autoComplete="off" />
          <button>{t("Say it")}</button>
        </form>
      )}
      {error && <p role="alert" className={css.error}>{t.stored(error)}</p>}
      {download && <p><a className="button" href={download.url} download={download.name}>{t("Download the recording")}</a></p>}
    </div>
  );
}

type Answer = { type: "error" } | { type: "said"; hangUp: boolean } | { type: "wait"; text: string; resume: boolean };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function* readParts(body: ReadableStream<Uint8Array>): AsyncGenerator<CallPart | { type: "error"; message: string }> {
  const reader = body.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>).getReader();
  let rest = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    const parts = (rest + value).split("\n");
    rest = parts.pop()!;
    for (const part of parts) if (part) yield JSON.parse(part);
  }
}
