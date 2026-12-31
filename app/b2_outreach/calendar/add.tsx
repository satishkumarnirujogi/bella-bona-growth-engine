"use client";
import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { useT } from "@/app/language/client";
import { addAppointment } from "../actions";
import { useAction } from "../use-action";
import css from "./calendar.module.css";

type Company = { lead_id: string; name: string };
type Props = { campaignId: string; companies: Company[]; connected: boolean };
const Open = createContext<(at: string) => void>(() => {});

/** One window for adding an appointment by hand, opened by every <AddButton> inside. A click beside it or Esc closes it. */
export function AddAppointment({ children, ...props }: Props & { children: ReactNode }) {
  const t = useT();
  const box = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState<string | null>(null); // null: closed, so that every opening starts with an empty form
  return (
    <Open.Provider value={(time) => { setAt(time); box.current?.showModal(); }}>
      {children}
      <dialog ref={box} className={css.window} aria-label={t("Add an appointment")} onClose={() => setAt(null)} onMouseDown={(e) => { if (e.target === box.current) box.current.close(); }}>
        {at !== null && <Form {...props} at={at} close={() => box.current?.close()} />}
      </dialog>
    </Open.Provider>
  );
}

/** `at` is a local time such as 2027-01-07T10:00. Without it, the form asks for one. */
export function AddButton({ at = "", label, className = "primary", children }: { at?: string; label?: string; className?: string; children: ReactNode }) {
  const open = useContext(Open);
  return <button type="button" className={className} aria-label={label} onClick={() => open(at)}>{children}</button>;
}

function Form({ campaignId, companies, connected, at, close }: Props & { at: string; close: () => void }) {
  const t = useT();
  const { busy, error, run } = useAction();
  return (
    <form className={css.form} onSubmit={(e) => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      run(() => addAppointment(campaignId, data), close);
    }}>
      <h2>{t("Add an appointment")}</h2>
      <label>{t("Company")}
        <select name="lead" required defaultValue="" autoFocus>
          <option value="" disabled>{t("Choose a company")}</option>
          {companies.map((c) => <option key={c.lead_id} value={c.lead_id}>{c.name}</option>)}
        </select>
      </label>
      <label>{t("Kind")} <select name="kind"><option value="tasting">{t("Tasting")}</option><option value="demo">{t("Demo")}</option></select></label>
      <label>{t("Date and time")} <input type="datetime-local" name="starts_at" defaultValue={at} required /></label>
      <label>{t("People")} <input name="people" inputMode="numeric" /></label>
      <label>{t("Food wishes")} <input name="food_wishes" /></label>
      <label>{t("Notes")} <textarea name="notes" rows={2} /></label>
      <p><small>{connected ? t("This is saved on the company's page and in our own Google Calendar. The company gets no invitation.") : t("No calendar is connected, so this appointment is only saved here.")}</small></p>
      {error && <p role="alert" className={css.problem}>{t.stored(error)}</p>}
      <div className="actions">
        <button className="primary" disabled={busy}>{busy ? t("Saving…") : t("Book")}</button>
        <button type="button" onClick={close}>{t("Cancel")}</button>
      </div>
    </form>
  );
}
