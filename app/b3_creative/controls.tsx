"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useT } from "@/app/language/client";
import type { Format, Platform } from "@/builds/b3_creative/config";
import { filesToLoad, importResults, loadAdsFrom, newAngle, plan, simulate, unfinished } from "./actions";
import css from "./creative.module.css";

type Option = { key: string; label: string };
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
const Select = ({ label, name, options, any, onChange }: { label: string; name: string; options: Option[]; any?: string; onChange?: (value: string) => void }) => (
  <label>{label}<select name={name} onChange={onChange && ((e) => onChange(e.target.value))}>{any && <option value="">{any}</option>}{options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</select></label>
);

const PLATFORMS: Option[] = [{ key: "meta", label: "Meta" }, { key: "linkedin", label: "LinkedIn" }];
const EACH = "each"; // the reader choice that opens one number per reader

export function Maker({ campaignId, personas, angles, formats, open, hasWinners }: {
  campaignId: string; personas: Option[]; angles: Option[]; formats: Option[]; open: number; hasWinners: boolean;
}) {
  const t = useT();
  const personaOptions = personas.map((p) => ({ key: p.key, label: t.stored(p.label) }));
  const angleOptions = angles.map((a) => ({ key: a.key, label: t.stored(a.label) }));
  const { make, busy, status, errors } = useMaker();
  const [perReader, setPerReader] = useState<Record<string, number> | null>(null);
  const sum = perReader && Object.values(perReader).reduce((a, b) => a + b, 0);
  const batch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    make(() => plan(campaignId, {
      count: sum ?? Number(data.get("count")), readers: perReader ?? undefined, persona: perReader ? undefined : String(data.get("persona")) || undefined,
      format: (String(data.get("format")) || undefined) as Format | undefined, platform: (String(data.get("platform")) || undefined) as Platform | undefined,
    }));
  };
  const single = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    make(() => plan(campaignId, {
      count: 1, persona: String(data.get("persona")), angle: String(data.get("angle")), format: String(data.get("format")) as Format,
      platform: String(data.get("platform")) as Platform, hook: String(data.get("hook")).trim() || undefined,
    }));
  };
  return (
    <div className={css.makers}>
      <form onSubmit={batch} className={css.panel}>
        <h2>{t("Make a batch")}</h2>
        <p>{hasWinners ? t("Varies the winners below and tries new ideas with the rest.") : t("Spreads the ads over all angles, readers and formats.")}</p>
        <div className={css.fields}>
          {!perReader && <label>{t("How many")}<input name="count" type="number" min={1} max={60} defaultValue={30} required /></label>}
          <Select label={t("Reader")} name="persona" options={[{ key: EACH, label: t("Choose how many each") }, ...personaOptions]} any={t("All")}
            onChange={(value) => setPerReader(value === EACH ? Object.fromEntries(personas.map((p) => [p.key, Math.max(1, Math.floor(30 / personas.length))])) : null)} />
          <Select label={t("Format")} name="format" options={formats} any={t("All, mixed")} />
          <Select label={t("Platform")} name="platform" options={PLATFORMS} any={t("Both")} />
        </div>
        {perReader && <fieldset className={css.readers}>
          <legend>{t("Ads per reader")}</legend>
          <div className={css.fields}>{personaOptions.map((p) => (
            <label key={p.key}>{p.label}<input type="number" min={0} max={60} required value={perReader[p.key]}
              onChange={(e) => setPerReader({ ...perReader, [p.key]: Math.trunc(Number(e.target.value)) })} /></label>
          ))}</div>
          <p role="status" className={sum! < 1 || sum! > 60 ? css.error : undefined}>{t("{n} ads in total. A batch has 1 to 60.", { n: sum! })}</p>
        </fieldset>}
        <button className={css.primary} disabled={busy || (sum !== null && (sum < 1 || sum > 60))}>{t("Make batch")}</button>
        {open > 0 && !busy && <button type="button" onClick={() => make(() => unfinished(campaignId))}>{open === 1 ? t("Finish 1 open brief") : t("Finish {n} open briefs", { n: open })}</button>}
      </form>
      <form onSubmit={single} className={css.panel}>
        <h2>{t("Make one from a brief")}</h2>
        <div className={css.fields}>
          <Select label={t("Reader")} name="persona" options={personaOptions} />
          <Select label={t("Angle")} name="angle" options={angleOptions} />
          <Select label={t("Format")} name="format" options={formats} />
          <Select label={t("Platform")} name="platform" options={PLATFORMS} />
          <label className={css.wide}>{t("Hook")}<input name="hook" maxLength={80} placeholder={t("Leave empty and the writer finds one")} /></label>
        </div>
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
    const result = await work().catch((e) => ({ value: undefined, error: String(e) }));
    setBusy(false);
    setMessage(result.error !== undefined ? { text: result.error, bad: true } : { text: done(result.value), bad: false });
    router.refresh();
    return result.error === undefined;
  }
  const note = message && <p role={message.bad ? "alert" : "status"} className={message.bad ? css.error : css.status}>{message.bad ? t.stored(message.text) : message.text}</p>;
  return { busy, run, note };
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

export function AddAngle({ layouts }: { layouts: string[] }) {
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
        <Select label={t("Design")} name="layout" options={layouts.map((l) => ({ key: l, label: t.stored(l) }))} />
        <label className={css.wide}>{t("Idea")}<textarea name="idea" required rows={2} placeholder={t("The story or joke, in two sentences")} /></label>
        <label className={css.wide}>{t("Look of photos")}<textarea name="look" required rows={2} placeholder={t("Subject, light, mood")} /></label>
      </div>
      <button disabled={busy}>{t("Add angle")}</button>
      {note}
    </form>
  );
}

/** Loads a folder made by "export", so that finished ads need not be paid for twice. */
export function LoadFolder({ campaignId, city }: { campaignId: string; city: string }) {
  const t = useT();
  const { busy, run, note } = useAction();
  const [done, setDone] = useState("");
  async function load(all: File[]): Promise<{ value?: number; error?: string }> {
    const byName = new Map(all.map((f) => [f.name, f]));
    const list = byName.get("creatives.json");
    if (!list) return { error: t("This folder has no creatives.json. Choose the unzipped folder with the ads.") };
    const rows = JSON.parse(await list.text());
    const wanted = await filesToLoad(campaignId, rows);
    if (!wanted.value) return { error: wanted.error };
    const absent = wanted.value.find((n) => !byName.has(n));
    if (absent) return { error: t("The file {name} is missing in this folder", { name: absent }) };
    const waiting = [...wanted.value];
    let saved = 0;
    const worker = async () => {
      for (let name = waiting.shift(); name; name = waiting.shift()) {
        const response = await fetch(`/b3_creative/load/${city}/${encodeURIComponent(name)}`, { method: "PUT", body: byName.get(name) });
        if (response.status === 413) throw new Error(t("{name} is too large. A file can have up to 4.5 MB here.", { name }));
        if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? `${name}: error ${response.status}`);
        setDone(t("{done} of {total} files…", { done: ++saved, total: wanted.value!.length }));
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    return loadAdsFrom(campaignId, rows);
  }
  return (
    <div className={css.bar}>
      <label className={css.file}>{t("Load a folder of finished ads")}
        <input type="file" multiple disabled={busy} ref={(input) => input?.setAttribute("webkitdirectory", "")} onChange={async (e) => {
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
