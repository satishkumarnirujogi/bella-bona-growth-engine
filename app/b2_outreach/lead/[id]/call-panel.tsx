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
  const audio = useRef<CallAudio>(null);
  const live = useRef<{ id: string; lines: number; over: boolean }>(null);

  useEffect(() => () => { if (live.current) live.current.over = true; audio.current?.close(); }, []);

  async function start() {
    setError(undefined); setLines([]); setDownload(undefined); setState("connecting");
    try {
      const sound = (audio.current = new CallAudio());
      await sound.open(microphone); // must follow the click directly, or browsers keep sound blocked
      const { callId, error } = await startCall(props.leadId, { language, persona, voice, requested: props.request !== null });
      if (!callId) throw new Error(error);
      live.current = { id: callId, lines: 0, over: false };
      await turn(null);
    } catch (e) {
      const denied = e instanceof DOMException && e.name === "NotAllowedError";
      setError(denied ? "The browser blocked the microphone. Allow it, or untick the microphone and type instead." : message(e));
      audio.current?.close();
      setState("idle");
    }
  }

  /** Sends what the prospect said and plays the answer. Then it listens again. */
  async function turn(input: Blob | string | null) {
    const call = live.current;
    if (!call || call.over) return;
    setState("thinking");
    let hangUp = false;
    try {
      const response = await fetch(`/b2_outreach/call/${call.id}/turn?lines=${call.lines}`, {
        method: "POST",
        headers: { "Content-Type": input instanceof Blob ? input.type : "text/plain; charset=utf-8" },
        body: input ?? "",
      });
      if (!response.ok || !response.body) throw new Error((await response.text()) || `Error ${response.status}`);
      let playing = Promise.resolve();
      for await (const part of readParts(response.body)) {
        if (call.over) return;
        if (part.type === "error") throw new Error(part.message);
        if (part.type === "heard" && part.text) setLines((all) => [...all, { who: "You", text: part.text }]);
        if (part.type === "say" && part.text) setLines((all) => [...all, { who: "Agent", text: part.text }]);
        if (part.type === "audio") {
          setState("speaking");
          const clip = Uint8Array.from(atob(part.data), (c) => c.charCodeAt(0));
          playing = playing.then(() => audio.current!.play(clip.buffer));
        }
        if (part.type === "done") { call.lines = part.lines; hangUp = part.hangUp; }
      }
      await playing;
    } catch (e) {
      setError(message(e)); // the call stays open, so the prospect can simply repeat the sentence
    }
    if (call.over) return;
    if (hangUp) return finish();
    setState("listening");
    if (!audio.current?.hasMicrophone) return;
    const spoken = await audio.current.listen();
    if (spoken && !call.over) await turn(spoken);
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
          if (text) void turn(text);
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
