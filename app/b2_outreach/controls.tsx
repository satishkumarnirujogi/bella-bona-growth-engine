"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "@/app/language/client";
import type { Text } from "@/app/language";
import { cancelAppointment, draft, edit, listLeadsToDraft, saveAppointment, send, sendMail, sendTest, syncEvents } from "./actions";
import { useAction } from "./use-action";
import type { Address, Footer } from "@/builds/b2_outreach/mail";
import css from "./outreach.module.css";

/** Picks up approvals and new inbound leads whenever the page is opened. */
export function SyncEvents() {
  const router = useRouter();
  useEffect(() => {
    syncEvents().then((handled) => { if (handled) router.refresh(); }, console.error);
  }, [router]);
  return null;
}

/** Writes drafts for the top companies. With "addSteps" it adds the steps that existing sequences lack, such as the AI call. */
export function DraftAll({ campaignId, missing, topN, addSteps = false }: { campaignId: string; missing: number; topN: number; addSteps?: boolean }) {
  const t = useT();
  const router = useRouter();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  async function run() {
    setErrors([]);
    setProgress({ done: 0, total: missing });
    try {
      await syncEvents();
      const leads = await listLeadsToDraft(campaignId, addSteps);
      setProgress({ done: 0, total: leads.length });
      // One request per lead keeps each within the hosting time limit. Three run side by side.
      const worker = async () => {
        for (let lead = leads.shift(); lead; lead = leads.shift()) {
          const response = await fetch(`/b2_outreach/draft/${lead}${addSteps ? "?missing=1" : ""}`, { method: "POST" });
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

  if (missing === 0 && !progress && !errors.length) return addSteps ? null : <span>{t("All top {n} have drafts", { n: topN })}</span>;
  return (
    <>
      <button className={addSteps ? undefined : css.primary} onClick={run} disabled={progress !== null}>
        {progress ? t("Written {done} of {total}…", progress) : addSteps ? t("Plan the AI call for {n} companies", { n: missing }) : t("Write drafts for the top {n}", { n: topN })}
      </button>
      {errors.map((e, i) => <p key={i} role="alert" className={css.error}>{t.stored(e)}</p>)}
    </>
  );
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
type Preview = {
  leadId: string; message: Shown; contact: string | null; company: string; sender: string; addresses: Address[]; footer: Footer | null;
  /** The mailbox that sends, if one is connected, and whether it may write to companies. */
  mailbox: string | null; live: boolean;
};

/** Shows a message the way its reader would see it, and sends it. */
export function SendMessage({ leadId, message: m, contact, company, mailbox, live, sender, addresses, footer, children }: Preview & { children?: ReactNode }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [done, setDone] = useState<Text>();
  const [choice, setChoice] = useState(addresses[0]?.email ?? "other");
  const [typed, setTyped] = useState("");
  const to = choice === "other" ? typed.trim() : choice;
  const text = m.body.replaceAll("{{name}}", contact ?? "");
  const approved = m.status === "approved";
  const email = m.channel === "email";
  return (
    <>
      {email ? (
        <div className={css.mail}>
          <h3>{m.subject}</h3>
          <p><strong>Bella&amp;Bona</strong>{mailbox && ` <${mailbox}>`}<br />{t("To: {name}", { name: to ? `${contact ?? company} <${to}>` : [contact, company].filter(Boolean).join(", ") })}</p>
          <p className={css.body}>{text}</p>
          {footer && <p><a href={footer.url} target="_blank" rel="noreferrer">{footer.text}</a></p>}
        </div>
      ) : (
        <div className={css.chat}>
          <p><strong>{contact ?? company}</strong></p>
          <div><span aria-hidden>{sender ? sender.split(/\s+/).map((w) => w[0]).join("").slice(0, 2) : "B&B"}</span><p><strong>{sender || t("Colleague at Bella&Bona")}</strong><br />{text}</p></div>
        </div>
      )}
      {email && !m.sent && (
        <div className={css.bar}>
          <label>{t("Send to")} <select value={choice} onChange={(e) => setChoice(e.target.value)} disabled={busy}>
            {addresses.map((a) => <option key={a.email} value={a.email}>{a.email} ({a.kind === "person" ? contact : t("general address")})</option>)}
            <option value="other">{t("Another address…")}</option>
          </select></label>
          {choice === "other" && <label>{t("Email address")} <input type="email" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={200} /></label>}
        </div>
      )}
      <div className={css.bar}>
        {m.sent ? <span className={css.good}>{live ? t("Sent") : t("Sent (trial)")}</span>
          : email && mailbox ? <button className={css.primary} disabled={!approved || busy || !to} onClick={() => run(() => sendMail(m.id, to), () => setDone(live ? "Sent." : "Sent to our own mailbox."))}>{busy ? t("Sending…") : t("Send")}</button>
          : <button className={css.primary} disabled={!approved || busy} onClick={() => run(() => send(leadId, m.id))}>{t("Mark as sent (simulated)")}</button>}
        {email && mailbox && !approved && <button disabled={busy} onClick={() => run(() => sendTest(m.id), () => setDone("Test sent to our own mailbox."))}>{t("Send a test to our mailbox")}</button>}
        {!email && <button onClick={() => navigator.clipboard.writeText(text).then(() => setDone("Copied."), () => setDone("The browser did not allow copying."))}>{t("Copy text")}</button>}
        {!email && <a className="button" target="_blank" rel="noreferrer"
          href={`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent([contact, company].filter(Boolean).join(" "))}`}>{t("Find on LinkedIn")}</a>}
        {children}
      </div>
      <p role="status">{done && t(done)}</p>
      {!approved && !m.sent && <p>{t("Sending unlocks once this message is approved.")}</p>}
      <p><small>{!email ? t("Practice only: please do not send this text to anyone until the case study is over.")
        : !mailbox ? t("No mailbox is connected, so this only marks the message.")
        : live ? t("The email goes to the address above, if somebody there has agreed to emails.")
        : t("Trial mode: the email goes to {mailbox}, not to the address above.", { mailbox })}</small></p>
      {error && <p role="alert" className={css.error}>{t.stored(error)}</p>}
    </>
  );
}

export function PreviewMessage(props: Preview) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button onClick={() => dialog.current?.showModal()}>{t("Preview and send")}</button>
      <dialog ref={dialog} className={css.preview} aria-label={t("Preview and send")}>
        <SendMessage {...props}><button className={css.quiet} onClick={() => dialog.current?.close()}>{t("Close")}</button></SendMessage>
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
        {b.calendar_url && <a className="button" href={b.calendar_url} target="_blank" rel="noreferrer">{t("Open in Google Calendar")}</a>}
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
      <p>{body.includes("{{name}}") ? t("Saving cancels the approval of this message. Keep {token} where the name belongs.", { token: "{{name}}" }) : t("Saving cancels the approval of this text.")}</p>
      <div className={css.bar}>
        <button disabled={busy}>{t("Save")}</button>
        <button type="button" className={css.quiet} onClick={() => setOpen(false)}>{t("Cancel")}</button>
      </div>
      {error && <p role="alert" className={css.error}>{t.stored(error)}</p>}
    </form>
  );
}
