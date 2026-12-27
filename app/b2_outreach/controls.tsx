"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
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

  if (missing === 0 && !progress && !errors.length) return <span>All top {topN} have drafts</span>;
  return (
    <>
      <button className={css.primary} onClick={run} disabled={progress !== null}>
        {progress ? `Written ${progress.done} of ${progress.total}…` : `Write drafts for the top ${topN}`}
      </button>
      {errors.map((e, i) => <p key={i} role="alert" className={css.error}>{e}</p>)}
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
  const { busy, error, run } = useAction();
  const [chosen, setChosen] = useState(persona);
  return (
    <div className={css.bar}>
      <label>Write for <select value={chosen} onChange={(e) => setChosen(e.target.value)} disabled={busy}>
        {personas.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
      </select></label>
      <button onClick={() => run(() => draft(leadId, chosen))} disabled={busy}>{busy ? "Writing…" : hasDraft ? "Rewrite" : "Write drafts"}</button>
      {error && <p role="alert" className={css.error}>{error}</p>}
    </div>
  );
}

export function SendButton({ leadId, ready, sent }: { leadId: string; ready: boolean; sent: boolean }) {
  const { busy, error, run } = useAction();
  if (sent) return <p className={css.good}>Marked as sent (simulation)</p>;
  return (
    <div className={css.bar}>
      <button onClick={() => run(() => send(leadId))} disabled={!ready || busy}>Simulate sending</button>
      {!ready && <span>Locked until every message is approved</span>}
      {error && <p role="alert" className={css.error}>{error}</p>}
    </div>
  );
}

export function EditMessage({ id, subject, body }: { id: string; subject: string | null; body: string }) {
  const { busy, error, run } = useAction();
  const [open, setOpen] = useState(false);
  if (!open) return <button className={css.quiet} onClick={() => setOpen(true)}>Edit</button>;
  return (
    <form className={css.edit} onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      run(() => edit(id, subject === null ? null : String(data.get("subject")), String(data.get("body"))), () => setOpen(false));
    }}>
      {subject !== null && <label>Subject <input name="subject" defaultValue={subject} required /></label>}
      <label>Text <textarea name="body" defaultValue={body} rows={9} required /></label>
      <p>Saving cancels the approval of this message. Keep {"{{name}}"} where the name belongs.</p>
      <div className={css.bar}>
        <button disabled={busy}>Save</button>
        <button type="button" className={css.quiet} onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {error && <p role="alert" className={css.error}>{error}</p>}
    </form>
  );
}
