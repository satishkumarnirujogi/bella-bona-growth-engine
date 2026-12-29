"use client";
import { useRef, useState, useTransition } from "react";
import type { Text } from "@/app/language";
import { useT } from "@/app/language/client";
import css from "../companies/companies.module.css";
import { add, addLead, remove } from "./actions";

type Reasons = { key: string; label: string }[];

function useSave() {
  const t = useT();
  const [busy, start] = useTransition();
  const [problem, setProblem] = useState<Text | null>(null);
  const run = (change: () => Promise<Text | null | void>, then?: () => void) => start(async () => {
    try { const wrong = (await change()) ?? null; setProblem(wrong); if (!wrong) then?.(); } catch { setProblem("That did not work. Reload the page and try again."); }
  });
  return { busy, run, problem: problem && <span role="alert">{t(problem)}</span> };
}

const Pick = ({ reasons }: { reasons: Reasons }) => {
  const t = useT();
  return <select name="reason" aria-label={t("Reason")}>{reasons.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select>;
};

export function AddEntry({ reasons }: { reasons: Reasons }) {
  const t = useT();
  const { busy, run, problem } = useSave();
  const ref = useRef<HTMLFormElement>(null);
  return (
    <form ref={ref} className={css.form} onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); run(() => add(form), () => ref.current?.reset()); }}>
      <input name="name" required maxLength={200} placeholder={t("Company")} aria-label={t("Company")} />
      <input name="site" maxLength={300} placeholder={t("Web address, for example company.de")} aria-label={t("Web address, for example company.de")} />
      <Pick reasons={reasons} />
      <button disabled={busy}>{t("Add to the list")}</button>
      {problem}
    </form>
  );
}

export function AddCompany({ leadId, reasons }: { leadId: string; reasons: Reasons }) {
  const t = useT();
  const { busy, run, problem } = useSave();
  return (
    <details>
      <summary className="button">{t("Do not contact this company")}</summary>
      <form className={css.form} onSubmit={(e) => { e.preventDefault(); const form = new FormData(e.currentTarget); run(() => addLead(leadId, form)); }}>
        <Pick reasons={reasons} />
        <button disabled={busy}>{t("Add to the list")}</button>
        {problem}
      </form>
    </details>
  );
}

export function RemoveEntry({ id }: { id: string }) {
  const t = useT();
  const { busy, run, problem } = useSave();
  return <form className={css.form} onSubmit={(e) => { e.preventDefault(); run(() => remove(id)); }}><button disabled={busy}>{t("Take off the list")}</button>{problem}</form>;
}
