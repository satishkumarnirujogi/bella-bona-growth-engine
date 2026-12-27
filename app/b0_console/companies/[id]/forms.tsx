"use client";
import { useRef, useState, useTransition } from "react";
import { useT } from "@/app/language/client";
import type { Stage } from "@/builds/b0_console/companies";
import { finish, move, nextStep, note, task } from "../actions";
import css from "../companies.module.css";

/** Runs a change and says so when it fails, instead of losing what was typed. */
function useSave() {
  const t = useT();
  const [busy, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const run = (change: () => Promise<void>, then?: () => void) => start(async () => {
    try { await change(); setFailed(false); then?.(); } catch { setFailed(true); }
  });
  return { busy, run, problem: failed && <p role="alert">{t("That did not work. Reload the page and try again.")}</p> };
}

export function StagePicker({ leadId, stage, stages }: { leadId: string; stage: string; stages: Stage[] }) {
  const t = useT();
  const { busy, run, problem } = useSave();
  return (
    <div>
      <label className={css.stage}>{t("Status")}
        <select value={stage} disabled={busy} onChange={(e) => { const next = e.target.value; run(() => move(leadId, next)); }}>
          {stages.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </label>
      {problem}
    </div>
  );
}

/** `step` is what is saved, `shown` its translation. An untouched text is saved back as it was. */
export function NextStep({ leadId, step, shown, day }: { leadId: string; step: string; shown: string; day: string }) {
  const t = useT();
  const { busy, run, problem } = useSave();
  const [changed, setChanged] = useState(false);
  return (
    <form className={css.form} onChange={() => setChanged(true)} onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); if (form.get("step") === shown) form.set("step", step); run(() => nextStep(leadId, form), () => setChanged(false)); }}>
      <textarea name="step" rows={2} maxLength={300} defaultValue={shown} aria-label={t("Next step")} />
      <input type="date" name="day" defaultValue={day} aria-label={t("Date")} />
      {changed && <button disabled={busy}>{t("Save")}</button>}
      {problem}
    </form>
  );
}

export function TaskForm({ leadId }: { leadId: string }) {
  const t = useT();
  const { busy, run, problem } = useSave();
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form ref={ref} className={css.form} onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); run(() => task(leadId, form), () => ref.current?.reset()); }}>
      <input name="title" required maxLength={300} placeholder={t("New task")} aria-label={t("New task")} />
      <input type="date" name="day" aria-label={t("Date")} />
      <button disabled={busy}>{t("Add task")}</button>
      {problem}
    </form>
  );
}

export function Finish({ id, done, title, when, late }: { id: string; done: boolean; title: string; when: string | null; late: boolean }) {
  const { busy, run, problem } = useSave();
  return (
    <div>
      <label className={css.task}>
        <input type="checkbox" checked={done} disabled={busy} onChange={() => run(() => finish(id, !done))} />
        <span>{title}{when && <small className={late ? css.late : css.muted}>{when}</small>}</span>
      </label>
      {problem}
    </div>
  );
}

export function NoteForm({ leadId }: { leadId: string }) {
  const t = useT();
  const { busy, run, problem } = useSave();
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form ref={ref} className={css.form} onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); run(() => note(leadId, form), () => ref.current?.reset()); }}>
      <textarea name="body" rows={2} required maxLength={4000} placeholder={t("Write a note for your colleagues")} aria-label={t("Write a note for your colleagues")} />
      <button disabled={busy}>{t("Add note")}</button>
      {problem}
    </form>
  );
}
