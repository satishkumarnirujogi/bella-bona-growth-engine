"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { useT } from "@/app/language/client";
import type { Text } from "@/app/language";
import { cancelAppointment, draft, edit, listLeadsToDraft, saveAppointment, send, sendTest, syncEvents } from "./actions";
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

export function DraftOne({ leadId, contact, personas, now, hasDraft }: {
  leadId: string; contact: { name: string; role: string | null } | null; personas: { key: string; label: string }[];
  /** What the current drafts were written for. */
  now: { reader: string; role: string; brief: string }; hasDraft: boolean;
}) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [reader, setReader] = useState(now.reader);
  return (
    <form className={css.edit} onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      run(() => draft(leadId, { reader, role: String(data.get("role") ?? ""), brief: String(data.get("brief") ?? "") }));
    }}>
      <div className={css.bar}>
        <label>{t("Write for")} <select value={reader} onChange={(e) => setReader(e.target.value)} disabled={busy}>
          {contact && <optgroup label={t("Person we found at this company")}><option value="contact">{[contact.name, contact.role].filter(Boolean).join(", ")}</option></optgroup>}
          <optgroup label={t("General roles, no person known")}>
            {personas.map((p) => <option key={p.key} value={p.key}>{t.stored(p.label)}</option>)}
            <option value="other">{t("Another role…")}</option>
          </optgroup>
        </select></label>
        {reader === "other" && <label>{t("Role")} <input name="role" defaultValue={now.role} required maxLength={100} placeholder={t("For example Head of IT")} /></label>}
      </div>
      {!contact && <p>{t("We found no person at this company yet, so the texts greet nobody by name.")}</p>}
      <label>{t("Your brief for the AI (optional)")}
        <textarea name="brief" rows={3} maxLength={1500} defaultValue={now.brief} disabled={busy}
          placeholder={t("For example: shorter, more relaxed, focus on the new office, ask for a tasting")} />
      </label>
      <p>{t("The brief decides about tone, focus and length. Facts that we can't prove stay out, even if the brief names them.")} {hasDraft && t("Rewriting replaces all messages, and they need approval again.")}</p>
      <div className={css.bar}>
        <button disabled={busy}>{busy ? t("Writing…") : hasDraft ? t("Rewrite with AI") : t("Write with AI")}</button>
      </div>
      {error && <p role="alert" className={css.error}>{t.stored(error)}</p>}
    </form>
  );
}

type Shown = { id: string; step: number; channel: string; subject: string | null; body: string; status: string; sent: boolean };

/** Shows a message the way its reader would see it. From here it can only be marked as sent, or go to our own mailbox as a test. */
export function PreviewMessage({ leadId, message: m, contact, company, mailbox, sender }: {
  leadId: string; message: Shown; contact: string | null; company: string; mailbox: boolean; sender: string;
}) {
  const t = useT();
  const { busy, error, run } = useAction();
  const dialog = useRef<HTMLDialogElement>(null);
  const [done, setDone] = useState<Text>();
  const text = m.body.replaceAll("{{name}}", contact ?? "");
  const approved = m.status === "approved";
  return (
    <>
      <button onClick={() => { setDone(undefined); dialog.current?.showModal(); }}>{t("Preview and send")}</button>
      <dialog ref={dialog} className={css.preview} aria-label={t("Preview and send")}>
        {m.channel === "email" ? (
          <div className={css.mail}>
            <h3>{m.subject}</h3>
            <p><strong>Bella&amp;Bona</strong><br />{t("To: {name}", { name: [contact, company].filter(Boolean).join(", ") })}</p>
            <p className={css.body}>{text}</p>
          </div>
        ) : (
          <div className={css.chat}>
            <p><strong>{contact ?? company}</strong></p>
            <div><span aria-hidden>{sender ? sender.split(/\s+/).map((w) => w[0]).join("").slice(0, 2) : "B&B"}</span><p><strong>{sender || t("Colleague at Bella&Bona")}</strong><br />{text}</p></div>
          </div>
        )}
        <div className={css.bar}>
          {m.sent ? <span className={css.good}>{t("Marked as sent (simulation)")}</span>
            : <button className={css.primary} disabled={!approved || busy} onClick={() => run(() => send(leadId, m.id))}>{t("Send (simulated)")}</button>}
          {m.channel === "email" && mailbox && <button disabled={busy} onClick={() => run(() => sendTest(m.id), () => setDone("Test sent to our own mailbox."))}>{t("Send a test to our mailbox")}</button>}
          {m.channel === "linkedin" && <button onClick={() => navigator.clipboard.writeText(text).then(() => setDone("Copied."), () => setDone("The browser did not allow copying."))}>{t("Copy text")}</button>}
          {m.channel === "linkedin" && <a target="_blank" rel="noreferrer"
            href={`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent([contact, company].filter(Boolean).join(" "))}`}>{t("Find on LinkedIn")}</a>}
          <button className={css.quiet} onClick={() => dialog.current?.close()}>{t("Close")}</button>
        </div>
        <p role="status">{done && t(done)}</p>
        {!approved && !m.sent && <p>{t("Sending unlocks once this message is approved.")}</p>}
        <p><small>{m.channel === "email" ? t("Nothing goes to the company. The simulated send only marks the message.")
          : t("This page sends nothing. After the case study, a colleague would paste the text from their own profile, because a company page cannot write to people first. Until then, please send nothing.")}</small></p>
        {error && <p role="alert" className={css.error}>{t.stored(error)}</p>}
      </dialog>
    </>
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

export function BookingForm({ booking: b, campaignId, connected }: {
  booking: { id: string; kind: string; when: string; people: number | null; food_wishes: string | null; notes: string | null; status: string; calendar_url: string | null };
  campaignId: string; connected: boolean;
}) {
  const t = useT();
  const { busy, error, run } = useAction();
  return (
    <form className={`${css.card} ${css.edit}`} onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      run(() => saveAppointment(b.id, campaignId, data));
    }}>
      <h3>{b.status === "booked" ? t("Booked") : t("Please check: this time is a wish and not confirmed yet")}</h3>
      <div className={css.fields}>
        <label>{t("Kind")} <select name="kind" defaultValue={b.kind}><option value="tasting">{t("Tasting")}</option><option value="demo">{t("Demo")}</option></select></label>
        <label>{t("Date and time")} <input type="datetime-local" name="starts_at" defaultValue={b.when} required /></label>
        <label>{t("People")} <input name="people" inputMode="numeric" defaultValue={b.people ?? ""} /></label>
      </div>
      <label>{t("Food wishes")} <input name="food_wishes" defaultValue={b.food_wishes ?? ""} /></label>
      <label>{t("Notes")} <textarea name="notes" rows={2} defaultValue={b.notes ?? ""} /></label>
      <div className={css.bar}>
        <button className={css.primary} disabled={busy}>{b.status === "booked" ? t("Save changes") : t("Confirm appointment")}</button>
        <button type="button" className={css.quiet} disabled={busy} onClick={() => run(() => cancelAppointment(b.id))}>{t("Cancel appointment")}</button>
        {b.calendar_url && <a href={b.calendar_url} target="_blank" rel="noreferrer">{t("Open in Google Calendar")}</a>}
      </div>
      <p><small>{connected ? t("Saving also updates our own Google Calendar. The company gets no invitation.") : t("No calendar is connected, so this appointment is only saved here.")}</small></p>
      {error && <p role="alert" className={css.error}>{t.stored(error)}</p>}
    </form>
  );
}

export function EditMessage({ id, subject, body }: { id: string; subject: string | null; body: string }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [open, setOpen] = useState(false);
  if (!open) return <button onClick={() => setOpen(true)}>{t("Edit")}</button>;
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
