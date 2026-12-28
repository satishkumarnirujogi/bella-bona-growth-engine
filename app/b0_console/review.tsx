"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useT } from "@/app/language/client";
import { review } from "./actions";
import css from "./console.module.css";

/** "sendPage" is where an approved message can be previewed and sent. */
export function Review({ ids, label, approveOnly = false, sendPage }: { ids: string[]; label: string; approveOnly?: boolean; sendPage?: string }) {
  const t = useT();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const decide = (approve: boolean, next?: string) => start(async () => {
    try { await review(ids, approve, note); setFailed(false); } catch { return setFailed(true); }
    if (next) router.push(next);
  });
  return (
    <div className={css.bar}>
      <button className={css.approve} disabled={busy} onClick={() => decide(true)}>{label}</button>
      {sendPage && <button disabled={busy} onClick={() => decide(true, sendPage)}>{t("Approve, then preview and send")}</button>}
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
