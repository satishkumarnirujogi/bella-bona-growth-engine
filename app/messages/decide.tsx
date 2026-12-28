"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { useT } from "@/app/language/client";
import { review } from "../b0_console/actions";
import css from "./messages.module.css";

/** Single keys work anywhere on the page, except while somebody types or a window is open. */
function useKeys(keys: Record<string, (() => void) | undefined>) {
  const latest = useRef(keys);
  useEffect(() => { latest.current = keys; });
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || (e.target as HTMLElement).closest?.("input, textarea, select, dialog, [contenteditable]")) return;
      const act = latest.current[e.key.toLowerCase()];
      if (act) { e.preventDefault(); act(); }
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, []);
}

/** J and K go down and up the list. */
export function Keys({ next, before }: { next?: string; before?: string }) {
  const router = useRouter();
  useKeys({ j: next ? () => router.push(next, { scroll: false }) : undefined, k: before ? () => router.push(before, { scroll: false }) : undefined });
  return null;
}

/** Approve or reject the open draft, then show the next one. */
export function Decide({ id, next, position, company }: { id: string; next: string; position: string; company: { ids: string[]; next: string } | null }) {
  const t = useT();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const decide = (ids: string[], approve: boolean, to: string) => start(async () => {
    try { await review(ids, approve, note); } catch { return setFailed(true); }
    router.push(to, { scroll: false });
  });
  // Approving applies to the saved text, so nothing can be decided while an edit is open (the buttons are hidden then too).
  const unlessEditing = (act: () => void) => () => { if (!document.querySelector("[data-edit] textarea")) act(); };
  useKeys(busy ? {} : {
    a: unlessEditing(() => decide([id], true, next)),
    r: unlessEditing(() => setRejecting(true)),
    e: () => document.querySelector<HTMLButtonElement>("[data-edit] button")?.click(),
  });
  return (
    <div className={css.decide}>
      {rejecting ? (
        <form className={css.bar} onSubmit={(e) => { e.preventDefault(); if (note.trim()) decide([id], false, next); }}>
          <input autoFocus aria-label={t("What should change")} placeholder={t("What should change?")} value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setRejecting(false); }} />
          <button disabled={busy || !note.trim()}>{t("Reject")}</button>
          <button type="button" className={css.quiet} onClick={() => setRejecting(false)}>{t("Cancel")}</button>
        </form>
      ) : (
        <div className={css.bar}>
          <button className={css.primary} disabled={busy} aria-keyshortcuts="a" onClick={() => decide([id], true, next)}>{t("Approve and next")} <kbd>A</kbd></button>
          <button disabled={busy} aria-keyshortcuts="r" onClick={() => setRejecting(true)}>{t("Reject")} <kbd>R</kbd></button>
          <button disabled={busy} aria-keyshortcuts="j" onClick={() => router.push(next, { scroll: false })}>{t("Skip")} <kbd>J</kbd></button>
          <span className={css.position}>{position}</span>
        </div>
      )}
      {company && !rejecting && <button className={css.quiet} disabled={busy} onClick={() => decide(company.ids, true, company.next)}>{t("Approve all {n} for this company", { n: company.ids.length })}</button>}
      {failed && <p role="alert">{t("That did not work. Reload the page and try again.")}</p>}
    </div>
  );
}
