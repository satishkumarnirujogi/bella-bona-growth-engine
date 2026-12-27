"use client";
import { useState, useTransition } from "react";
import { useT } from "@/app/language/client";
import { review } from "./actions";
import css from "./console.module.css";

export function Review({ ids, label, approveOnly = false }: { ids: string[]; label: string; approveOnly?: boolean }) {
  const t = useT();
  const [busy, start] = useTransition();
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const decide = (approve: boolean) => start(async () => {
    try { await review(ids, approve, note); setFailed(false); } catch { setFailed(true); }
  });
  return (
    <div className={css.bar}>
      <button className={css.approve} disabled={busy} onClick={() => decide(true)}>{label}</button>
      {!approveOnly && (
        <>
          <input aria-label={t("What should change")} placeholder={t("What should change?")} value={note} onChange={(e) => setNote(e.target.value)} />
          <button disabled={busy || !note.trim()} onClick={() => decide(false)}>{t("Reject")}</button>
        </>
      )}
      {failed && <span role="alert">{t("That did not work. Reload the page and try again.")}</span>}
    </div>
  );
}
