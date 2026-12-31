"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useT } from "@/app/language/client";
import { CAPTION } from "@/builds/b3_creative/check";
import type { Format, Platform } from "@/builds/b3_creative/config";
import { MAX_FILE, openFiles, PART_SIZE } from "@/builds/b3_creative/zip";
import { deleteAd, filesToLoad, importResults, loadAdsFrom, newAngle, plan, restoreAd, saveCaption, simulate, unfinished } from "./actions";
import css from "./creative.module.css";

type Option = { key: string; label: string };
type Angle = Option & { idea: string; picture?: string };
type Progress = { done: number; total: number; passed: number };

/** Makes ads from briefs, three at a time. One request per ad keeps each within the hosting time limit. */
function useMaker() {
  const t = useT();
  const router = useRouter();
  const [progress, setProgress] = useState<Progress | null>(null);
  const [planning, setPlanning] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const fail = (message: string) => setErrors((all) => [...all, message]);

  async function make(getBriefs: () => Promise<{ value?: string[]; error?: string }>) {
    setErrors([]);
    setPlanning(true);
    const answer = await getBriefs().catch((e) => ({ value: undefined, error: String(e) }));
    setPlanning(false);
    if (!answer.value) return fail(answer.error ?? "Something went wrong");
    const waiting = [...answer.value];
    setProgress({ done: 0, total: waiting.length, passed: 0 });
    const worker = async () => {
      for (let id = waiting.shift(); id; id = waiting.shift()) {
        const result: { passed?: boolean; error?: string } = await fetch(`/b3_creative/make/${id}`, { method: "POST" })
          .then((r) => r.json()).catch((e) => ({ error: String(e) }));
        if (result.error) fail(result.error);
        setProgress((p) => p && { ...p, done: p.done + 1, passed: p.passed + (result.passed ? 1 : 0) });
        router.refresh();
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    setProgress(null);
    router.refresh();
  }
  const status = planning ? t("Writing hooks…") : progress ? t("{done} of {total} made, {passed} passed the check…", progress) : null;
  return { make, busy: planning || progress !== null, status, errors };
}

function Errors({ errors }: { errors: string[] }) {
  const t = useT();
  return errors.map((e, i) => <p key={i} role="alert" className={css.error}>{t.stored(e)}</p>);
}
const Select = ({ label, name, options, any, value, onChange }: { label: string; name?: string; options: Option[]; any?: string; value?: string; onChange?: (value: string) => void }) => (
  <label>{label}<select name={name} value={value} onChange={onChange && ((e) => onChange(e.target.value))}>{any && <option value="">{any}</option>}{options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</select></label>
);

const PLATFORMS: Option[] = [{ key: "meta", label: "Meta" }, { key: "linkedin", label: "LinkedIn" }];
type AdType = { id: number; count: string; persona: string; format: Format | ""; platform: Platform | "" };

export function Maker({ campaignId, personas, angles, formats, open, hasWinners, limits, mix, costs }: {
  campaignId: string; personas: Option[]; angles: Angle[]; formats: Option[]; open: number; hasWinners: boolean;
  limits: { max: number; limit: number; types: number }; mix: Record<Format, number>; costs: Record<Format, number>;
}) {
  const t = useT();
  const personaOptions = personas.map((p) => ({ key: p.key, label: t.stored(p.label) }));
  const angleOptions = angles.map((a) => ({ key: a.key, label: t.stored(a.label) }));
  const { make, busy, status, errors } = useMaker();
  const [angleKey, setAngleKey] = useState(angles[0]?.key);
  const angle = angles.find((a) => a.key === angleKey);
  const [max, setMax] = useState(String(limits.max));
  const [types, setTypes] = useState<AdType[]>([{ id: 0, count: String(limits.max), persona: "", format: "", platform: "" }]);
  const change = (id: number, part: Partial<AdType>) => setTypes((all) => all.map((a) => (a.id === id ? { ...a, ...part } : a)));
  const total = types.reduce((sum, a) => sum + Number(a.count), 0);
  const tooMany = total > Number(max);
  const all = Object.keys(mix) as Format[];
  const mixedCost = all.reduce((sum, f) => sum + mix[f] * costs[f], 0) / all.reduce((sum, f) => sum + mix[f], 0);
  const cost = types.reduce((sum, a) => sum + Number(a.count) * (a.format ? costs[a.format] : mixedCost), 0);
  const batch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    make(() => plan(campaignId, types.map((a) => ({ count: Number(a.count), persona: a.persona || undefined, format: a.format || undefined, platform: a.platform || undefined }))));
  };
  const single = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    make(() => plan(campaignId, [{
      count: 1, persona: String(data.get("persona")), angle: String(data.get("angle")), format: String(data.get("format")) as Format,
      platform: String(data.get("platform")) as Platform, hook: String(data.get("hook")).trim() || undefined,
    }]));
  };
  return (
    <div className={css.makers}>
      <form onSubmit={batch} className={css.panel}>
        <div className={css.top}>
          <h2>{t("Make a batch")}</h2>
          <label>{t("Maximum ads")}<input type="number" min={1} max={limits.limit} required value={max} onChange={(e) => setMax(e.target.value)} /></label>
        </div>
        <p>{hasWinners ? t("Varies the winners below and tries new ideas with the rest.") : t("Spreads the ads over all angles, readers and formats.")}</p>
        {types.map((a, i) => (
          <fieldset key={a.id} className={css.type}>
            <legend>{t("Type {n}", { n: i + 1 })}</legend>
            <div className={css.fields}>
              <label>{t("How many")}<input type="number" min={1} max={limits.limit} required value={a.count} onChange={(e) => change(a.id, { count: e.target.value })} /></label>
              <Select label={t("Reader")} value={a.persona} onChange={(v) => change(a.id, { persona: v })} options={personaOptions} any={t("All")} />
              <Select label={t("Format")} value={a.format} onChange={(v) => change(a.id, { format: v as AdType["format"] })} options={formats} any={t("All, mixed")} />
              <Select label={t("Platform")} value={a.platform} onChange={(v) => change(a.id, { platform: v as AdType["platform"] })} options={PLATFORMS} any={t("Both")} />
            </div>
            {types.length > 1 && <button type="button" aria-label={t("Remove type {n}", { n: i + 1 })} onClick={() => setTypes(types.filter((x) => x.id !== a.id))}>{t("Remove")}</button>}
          </fieldset>
        ))}
        {types.length < limits.types && <button type="button" onClick={() => setTypes([...types, { id: Math.max(...types.map((a) => a.id)) + 1, count: "", persona: "", format: "", platform: "" }])}>{t("Add another type")}</button>}
        <p role="status" className={tooMany ? css.error : css.total}>
          {tooMany ? t("{n} ads are more than your maximum of {max}. Lower a number or raise the maximum.", { n: total, max }) : t("{n} of {max} ads, about {cost}", { n: total, max, cost: t.usd(cost, 2) })}
        </p>
        <button className={css.primary} disabled={busy || tooMany}>{t("Make batch")}</button>
        {open > 0 && !busy && <button type="button" onClick={() => make(() => unfinished(campaignId))}>{open === 1 ? t("Finish 1 open brief") : t("Finish {n} open briefs", { n: open })}</button>}
      </form>
      <form onSubmit={single} className={css.panel}>
        <h2>{t("Make one from a brief")}</h2>
        <div className={css.fields}>
          <Select label={t("Reader")} name="persona" options={personaOptions} />
          <Select label={t("Angle")} name="angle" options={angleOptions} value={angleKey} onChange={setAngleKey} />
          <Select label={t("Format")} name="format" options={formats} />
          <Select label={t("Platform")} name="platform" options={PLATFORMS} />
          <label className={css.wide}>{t("Hook")}<input name="hook" maxLength={80} placeholder={t("Leave empty and the writer finds one")} /></label>
        </div>
        {angle && <div className={css.chosen}>{angle.picture && <img src={angle.picture} alt="" />}<p>{t.stored(angle.idea)}</p></div>}
        <button className={css.primary} disabled={busy}>{t("Make ad")}</button>
      </form>
      {status && <p role="status" className={css.status}>{status} {t("Keep this tab open.")}</p>}
      <Errors errors={errors} />
    </div>
  );
}

export function Again({ briefId }: { briefId: string }) {
  const t = useT();
  const { make, busy, status, errors } = useMaker();
  return <><button disabled={busy} onClick={() => make(async () => ({ value: [briefId] }))}>{status ? t("Making it again…") : t("Make it again")}</button><Errors errors={errors} /></>;
}

function useAction() {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  async function run(work: () => Promise<{ value?: unknown; error?: string }>, done: (value: unknown) => string) {
    setBusy(true);
    setMessage(null);
    const result = await work().catch((e) => ({ value: undefined, error: String(e) }));
    setBusy(false);
    setMessage(result.error !== undefined ? { text: result.error, bad: true } : { text: done(result.value), bad: false });
    router.refresh();
    return result.error === undefined;
  }
  const note = message && <p role={message.bad ? "alert" : "status"} className={message.bad ? css.error : css.status}>{message.bad ? t.stored(message.text) : message.text}</p>;
  return { busy, run, note };
}

/** The text above and below an ad. The three dots beside it open a menu to rewrite the text or delete the ad.
    Deleting asks once. A deleted ad waits under "Deleted ads" and can be brought back. */
export function Caption({ adKey, name, text, headline, button, approved, hidden }: { adKey: string; name: string; text: string; headline: string; button: string; approved: boolean; hidden: boolean }) {
  const t = useT();
  const { busy, run, note } = useAction();
  const [mode, setMode] = useState<"read" | "menu" | "edit" | "delete">("read");
  const [draft, setDraft] = useState({ text, headline });
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mode !== "menu") return;
    const outside = (e: PointerEvent) => { if (!menu.current?.contains(e.target as Node)) setMode("read"); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [mode]);
  const escape = (e: KeyboardEvent) => { if (e.key === "Escape") setMode("read"); };
  if (mode === "edit") return (
    <form className={css.caption} onKeyDown={escape} onSubmit={async (e) => {
      e.preventDefault();
      if (await run(() => saveCaption(adKey, draft.text, draft.headline), () => t("Saved."))) setMode("read");
    }}>
      <label>{t("Text")} <small>{draft.text.length}/{CAPTION.text}</small><textarea autoFocus required rows={6} maxLength={CAPTION.text} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} /></label>
      <label>{t("Headline")} <small>{draft.headline.length}/{CAPTION.headline}</small><input required maxLength={CAPTION.headline} value={draft.headline} onChange={(e) => setDraft({ ...draft, headline: e.target.value })} /></label>
      {approved && <p>{t("Saving cancels the approval of this text.")}</p>}
      <div className={css.ask}>
        <button disabled={busy}>{t("Save")}</button>
        <button type="button" className={css.quiet} disabled={busy} onClick={() => setMode("read")}>{t("Cancel")}</button>
      </div>
      {note}
    </form>
  );
  return (
    <div className={css.caption} onKeyDown={escape}>
      <div className={css.beside}>
        <div>
          <p>{text}</p>
          <p><strong>{headline}</strong> · {t("button: {text}", { text: button })}</p>
        </div>
        {!hidden && <div className={css.menu} ref={menu}>
          <button type="button" className={css.dots} aria-label={t("Edit or delete {name}", { name })} aria-expanded={mode === "menu"} onClick={() => setMode(mode === "menu" ? "read" : "menu")}>⋮</button>
          {mode === "menu" && <div>
            <button type="button" autoFocus onClick={() => { setDraft({ text, headline }); setMode("edit"); }}>{t("Edit")}</button>
            <button type="button" onClick={() => setMode("delete")}>{t("Delete")}</button>
          </div>}
        </div>}
      </div>
      {mode === "delete" && <div role="group" className={css.ask}>
        <span>{t("Delete this ad?")}</span>
        <button type="button" disabled={busy} onClick={async () => { if (await run(() => deleteAd(adKey), () => t("Deleted"))) setMode("read"); }}>{t("Yes, delete")}</button>
        <button type="button" autoFocus className={css.quiet} disabled={busy} onClick={() => setMode("read")}>{t("Cancel")}</button>
      </div>}
      {note}
    </div>
  );
}

export function Restore({ adKey, name }: { adKey: string; name: string }) {
  const t = useT();
  const { busy, run, note } = useAction();
  return <><button type="button" className={css.quiet} disabled={busy} aria-label={t("Bring back {name}", { name })} onClick={() => run(() => restoreAd(adKey), () => t("Brought back"))}>{t("Bring back")}</button>{note}</>;
}

export function Results({ campaignId }: { campaignId: string }) {
  const t = useT();
  const { busy, run, note } = useAction();
  return (
    <div className={css.bar}>
      <button disabled={busy} onClick={() => run(() => simulate(campaignId), (n) => t("Simulated a week for {n} ads", { n: Number(n) }))}>{t("Simulate a week")}</button>
      <label className={css.file}>{t("Load real results (CSV)")}
        <input type="file" accept=".csv,text/csv" disabled={busy} onChange={async (e) => {
          const input = e.currentTarget;
          const file = input.files?.[0];
          if (!file) return;
          await run(async () => importResults(campaignId, await file.text()), (n) => t("Loaded results for {n} ads", { n: Number(n) }));
          input.value = "";
        }} />
      </label>
      {note}
    </div>
  );
}

export function AddAngle({ designs }: { designs: { key: string; name: string; picture?: string }[] }) {
  const t = useT();
  const { busy, run, note } = useAction();
  return (
    <form className={css.panel} onSubmit={async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      const text = (name: string) => String(data.get(name));
      if (await run(() => newAngle({ label: text("label"), idea: text("idea"), look: text("look"), layout: text("layout") }), () => t("Added. The next batch uses it."))) form.reset();
    }}>
      <h3>{t("Add an angle")}</h3>
      <div className={css.fields}>
        <label>{t("Name")}<input name="label" required maxLength={60} /></label>
        <fieldset className={css.designs}>
          <legend>{t("Design")}</legend>
          {designs.map((d, i) => (
            <label key={d.key}><input type="radio" name="layout" value={d.key} defaultChecked={i === 0} />{d.picture && <img src={d.picture} alt="" loading="lazy" />}<span>{t.stored(d.name)}</span></label>
          ))}
        </fieldset>
        <label className={css.wide}>{t("Idea")}<textarea name="idea" required rows={2} placeholder={t("The story or joke, in two sentences")} /></label>
        <label className={css.wide}>{t("Look of photos")}<textarea name="look" required rows={2} placeholder={t("Subject, light, mood")} /></label>
      </div>
      <button disabled={busy}>{t("Add angle")}</button>
      {note}
    </form>
  );
}

/** Loads what "export" made, as a zip or as its files, so that finished ads need not be paid for twice. */
export function LoadAds({ campaignId, city }: { campaignId: string; city: string }) {
  const t = useT();
  const { busy, run, note } = useAction();
  const [done, setDone] = useState("");
  async function load(all: File[]): Promise<{ value?: number; error?: string }> {
    const byName = await openFiles(all);
    const list = byName.get("creatives.json");
    if (!list) return { error: t("There is no creatives.json in your choice. Choose the zip file, or all files of the folder.") };
    const rows = JSON.parse(await list.text());
    const wanted = await filesToLoad(campaignId, rows);
    if (!wanted.value) return { error: wanted.error };
    const absent = wanted.value.find((n) => !byName.has(n));
    if (absent) return { error: t("The file {name} is missing in your choice", { name: absent }) };
    const large = wanted.value.find((n) => byName.get(n)!.size > MAX_FILE);
    if (large) return { error: t("{name} is too large. A file can have up to 10 MB.", { name: large }) };
    const waiting = [...wanted.value];
    let saved = 0;
    const worker = async () => {
      for (let name = waiting.shift(); name; name = waiting.shift()) {
        const file = byName.get(name)!;
        const parts = Math.max(1, Math.ceil(file.size / PART_SIZE));
        for (let part = 0; part < parts; part++) {
          const response = await fetch(`/b3_creative/load/${city}/${encodeURIComponent(name)}?part=${part}&parts=${parts}`, { method: "PUT", body: file.slice(part * PART_SIZE, (part + 1) * PART_SIZE) });
          if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? `${name}: error ${response.status}`);
        }
        setDone(t("{done} of {total} files…", { done: ++saved, total: wanted.value!.length }));
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    return loadAdsFrom(campaignId, rows);
  }
  return (
    <div className={css.bar}>
      <label className={css.file}>{t("Load finished ads (zip file)")}
        <input type="file" multiple accept=".zip,.json,.jpg,.mp4,.mp3" disabled={busy} onChange={async (e) => {
          const input = e.currentTarget;
          if (!input.files?.length) return;
          await run(() => load([...input.files!]), (n) => t("Loaded {n} ads", { n: Number(n) }));
          setDone("");
          input.value = "";
        }} />
      </label>
      {busy && <p role="status" className={css.status}>{done || t("Reading…")} {t("Keep this tab open.")}</p>}
      {note}
    </div>
  );
}
