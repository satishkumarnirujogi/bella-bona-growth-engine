"use client";
import { useState } from "react";
import { useT } from "@/app/language/client";
import type { Text } from "@/app/language";
import { changeNote, tickNote, writeConnectionNotes } from "../actions";
import { useAction } from "../use-action";
import css from "../outreach.module.css";

export function WriteNotes({ campaignId, count }: { campaignId: string; count: number }) {
  const t = useT();
  const { busy, error, run } = useAction();
  return (
    <>
      <button className={css.primary} disabled={busy} onClick={() => run(() => writeConnectionNotes(campaignId))}>{busy ? t("Writing…") : t("Write the next {n} notes", { n: count })}</button>
      {error && <p role="alert" className={css.error}>{t.stored(error)}</p>}
    </>
  );
}

export function NoteTools({ leadId, body, text, search, done, approved, locked }: { leadId: string; body: string; text: string; search: string; done: boolean; approved: boolean; locked: boolean }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState<Text>();
  const problem = error && <p role="alert" className={css.error}>{t.stored(error)}</p>;
  if (done) return <><button className={css.quiet} disabled={busy} onClick={() => run(() => tickNote(leadId, false))}>{t("Put back")}</button>{problem}</>;
  if (editing) return (
    <form className={css.edit} onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      run(() => changeNote(leadId, String(data.get("body"))), () => setEditing(false));
    }}>
      <label>{t("Text")} <textarea name="body" rows={4} defaultValue={body} required /></label>
      <p>{t("Keep {token} where the name belongs.", { token: "{{name}}" })}</p>
      <div className={css.bar}><button disabled={busy}>{t("Save")}</button><button type="button" className={css.quiet} onClick={() => setEditing(false)}>{t("Cancel")}</button></div>
      {problem}
    </form>
  );
  return (
    <>
      <div className={css.bar}>
        {approved && <><button onClick={() => navigator.clipboard.writeText(text).then(() => setCopied("Copied."), () => setCopied("The browser did not allow copying."))}>{t("Copy text")}</button>
        <a className="button" target="_blank" rel="noreferrer" href={`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(search)}`}>{t("Find on LinkedIn")}</a>
        <button disabled={busy || locked} onClick={() => run(() => tickNote(leadId, true))}>{t("Mark as done (practice)")}</button></>}
        <button className={css.quiet} onClick={() => setEditing(true)}>{t("Edit")}</button>
        <span role="status">{copied && t(copied)}</span>
        {locked && <span>{t("After today's limit")}</span>}
      </div>
      {problem}
    </>
  );
}
