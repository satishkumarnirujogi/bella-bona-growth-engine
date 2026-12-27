"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useT } from "@/app/language/client";
import { draft, edit, listLeadsToDraft, send, syncEvents } from "./actions";
import css from "./outreach.module.css";

/** Picks up approvals and new inbound leads whenever the page is opened. */
export function SyncEvents() {
  const router = useRouter();
  useEffect(() => {
    syncEvents().then((handled) => { if (handled) router.refresh(); }, console.error);
  }, [router]);
  return null;
}

export function DraftAll({ campaignId, missing, topN }: { campaignId: string; missing: number; topN: number }) {
  const t = useT();
  const router = useRouter();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  async function run() {
    setErrors([]);
    setProgress({ done: 0, total: missing });
    try {
      await syncEvents();
      const leads = await listLeadsToDraft(campaignId);
      setProgress({ done: 0, total: leads.length });
      // One request per lead keeps each within the hosting time limit. Three run side by side.
      const worker = async () => {
        for (let lead = leads.shift(); lead; lead = leads.shift()) {
          const response = await fetch(`/b2_outreach/draft/${lead}`, { method: "POST" });
          const { error } = response.ok ? {} : await response.json().catch(() => ({ error: `Error ${response.status}` }));
          if (error) setErrors((all) => [...all, error]);
          setProgress((p) => p && { ...p, done: p.done + 1 });
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    } catch (error) {
      setErrors((all) => [...all, String(error)]);
    }
    setProgress(null);
    router.refresh();
  }

  if (missing === 0 && !progress && !errors.length) return <span>{t("All top {n} have drafts", { n: topN })}</span>;
  return (
    <>
      <button className={css.primary} onClick={run} disabled={progress !== null}>
        {progress ? t("Written {done} of {total}…", progress) : t("Write drafts for the top {n}", { n: topN })}
      </button>
      {errors.map((e, i) => <p key={i} role="alert" className={css.error}>{t.stored(e)}</p>)}
    </>
  );
}

function useAction() {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string>();
  const run = (work: () => Promise<{ error?: string }>, after?: () => void) =>
    start(async () => {
      setError(undefined);
      const result = await work().catch((e) => ({ error: String(e) }));
      setError(result.error);
      if (!result.error) after?.();
      router.refresh();
    });
  return { busy, error, run };
}

export function DraftOne({ leadId, persona, personas, hasDraft }: { leadId: string; persona: string; personas: { key: string; label: string }[]; hasDraft: boolean }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [chosen, setChosen] = useState(persona);
  return (
    <div className={css.bar}>
      <label>{t("Write for")} <select value={chosen} onChange={(e) => setChosen(e.target.value)} disabled={busy}>
        {personas.map((p) => <option key={p.key} value={p.key}>{t.stored(p.label)}</option>)}
      </select></label>
      <button onClick={() => run(() => draft(leadId, chosen))} disabled={busy}>{busy ? t("Writing…") : hasDraft ? t("Rewrite") : t("Write drafts")}</button>
      {error && <p role="alert" className={css.error}>{t.stored(error)}</p>}
    </div>
  );
}

export function SendButton({ leadId, ready, sent }: { leadId: string; ready: boolean; sent: boolean }) {
  const t = useT();
  const { busy, error, run } = useAction();
  if (sent) return <p className={css.good}>{t("Marked as sent (simulation)")}</p>;
  return (
    <div className={css.bar}>
      <button onClick={() => run(() => send(leadId))} disabled={!ready || busy}>{t("Simulate sending")}</button>
      {!ready && <span>{t("Locked until every message is approved")}</span>}
      {error && <p role="alert" className={css.error}>{t.stored(error)}</p>}
    </div>
  );
}

export function EditMessage({ id, subject, body }: { id: string; subject: string | null; body: string }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [open, setOpen] = useState(false);
  if (!open) return <button className={css.quiet} onClick={() => setOpen(true)}>{t("Edit")}</button>;
  return (
    <form className={css.edit} onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      run(() => edit(id, subject === null ? null : String(data.get("subject")), String(data.get("body"))), () => setOpen(false));
    }}>
      {subject !== null && <label>{t("Subject")} <input name="subject" defaultValue={subject} required /></label>}
      <label>{t("Text")} <textarea name="body" defaultValue={body} rows={9} required /></label>
      <p>{t("Saving cancels the approval of this message. Keep {token} where the name belongs.", { token: "{{name}}" })}</p>
      <div className={css.bar}>
        <button disabled={busy}>{t("Save")}</button>
        <button type="button" className={css.quiet} onClick={() => setOpen(false)}>{t("Cancel")}</button>
      </div>
      {error && <p role="alert" className={css.error}>{t.stored(error)}</p>}
    </form>
  );
}
