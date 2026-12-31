"use client";
import { startTransition as startSave, useActionState, useState } from "react";
import Link from "next/link";
import { useT } from "@/app/language/client";
import type { Text } from "@/app/language";
import type { Settings } from "@/builds/b0_console/settings";
import { MAX_INSTRUCTIONS } from "@/builds/b0_console/document-limits";
import type { CallDocument } from "@/builds/b0_console/documents";
import { save } from "../actions";
import { Box } from "./box";
import { Documents } from "./documents";
import css from "./settings.module.css";

export function SettingsForm({ settings: { prices, facts, call, calendar, linkedin }, documents }: { settings: Settings; documents: CallDocument[] }) {
  const t = useT();
  const [result, action, busy] = useActionState(save, {});
  const [rows, setRows] = useState(() => facts.map((fact, id) => ({ ...fact, id })));
  const field = (label: Text, name: string, value: string | number, extra: React.InputHTMLAttributes<HTMLInputElement> = {}, hint?: Text) => (
    <label>{t(label)}<input name={name} defaultValue={value} {...extra} />{hint && <small>{t(hint)}</small>}</label>
  );
  return (
    // The form is sent by hand, because React empties the fields of a form action after every save.
    <form className={css.form} onSubmit={(e) => { e.preventDefault(); const data = new FormData(e.currentTarget); startSave(() => action(data)); }}>
      <section>
        <h2>{t("Prices and offer")}</h2>
        <p>{t("Every build uses these: drafts, ads and calls.")}</p>
        <div className={css.fields}>
          {field("Lowest meal price in euros", "meal_price_min_eur", prices.meal_price_min_eur, { inputMode: "decimal" })}
          {field("Highest meal price in euros", "meal_price_max_eur", prices.meal_price_max_eur, { inputMode: "decimal" })}
          {field("Dishes per week", "dishes_per_week", prices.dishes_per_week, { inputMode: "numeric" })}
          {field("Customers we may mention", "customer_claim", prices.customer_claim)}
        </div>
      </section>

      <section>
        <h2>{t("Company facts and policies")}</h2>
        <p>{t("Besides the prices and offer above, the call agent may only say what stands here or in the policy documents below. If an answer is empty, it says that a colleague will follow up.")}</p>
        {rows.map((fact) => (
          <div key={fact.id} className={css.fact} data-unknown={!fact.answer || undefined}>
            <Box label="Topic" name="topic" defaultValue={fact.topic} />
            <Box label="Answer" name="answer" defaultValue={fact.answer} placeholder={t("Not published. A colleague will follow up.")} />
            <Box label="Source" name="source_url" defaultValue={fact.source_url} placeholder="https://" link />
            <button type="button" onClick={() => setRows(rows.filter((r) => r !== fact))}>{t("Remove")}</button>
          </div>
        ))}
        <button type="button" onClick={() => setRows([...rows, { topic: "", answer: "", source_url: "", id: Math.max(0, ...rows.map((r) => r.id)) + 1 }])}>{t("Add a fact")}</button>
      </section>

      <section>
        <h2>{t("What the call agent should know and do")}</h2>
        <Box label="Instructions for the agent" name="instructions" tall maxLength={MAX_INSTRUCTIONS} defaultValue={call.instructions}
          placeholder={t("For example: Ask about allergies before you book a tasting. Mention the reusable packaging.")} />
        <p>{t("The agent follows these in every call, in any language you write them. Some rules always stay: it says that it is an AI and that the call is recorded, invents nothing and accepts a no.")}</p>
        <Documents documents={documents} />
      </section>

      <section>
        <h2>{t("Calls")}</h2>
        <p>{t("Calls are simulated in the browser. No phone rings, whatever you set here.")}</p>
        <label className={css.tick}><input type="checkbox" name="requests" defaultChecked={call.requests} />{t("List people who asked for a call in the lunch calculator")}</label>
        <label className={css.tick}><input type="checkbox" name="native_voice" defaultChecked={call.native_voice} />{t("Start with the native voice (about 4 cents per call) instead of the free one")}</label>
        <div className={css.fields}>
          <label>{t("First language")}
            <select name="language" defaultValue={call.languages[0]}><option value="de-DE">Deutsch</option><option value="en-GB">English</option></select>
          </label>
          {field("Minutes after the form", "wait_minutes", call.wait_minutes, { inputMode: "numeric" })}
          {field("Calls from", "from", call.from, { type: "time" })}
          {field("Calls until", "to", call.to, { type: "time" })}
        </div>
      </section>

      <section id="appointments">
        <h2>{t("Appointments")}</h2>
        <p>{t("Our rules for the times the agent may offer for a demo or tasting. Weekends and public holidays are left out by themselves. The calendar then takes out the times when we are busy.")}</p>
        <p><Link className="button small" href="/b2_outreach/calendar">{t("See the free times")}</Link></p>
        <div className={css.fields}>
          {field("Notice in working days", "lead_days", calendar.lead_days, { inputMode: "numeric" }, "With 2, a call on Monday offers Wednesday first.")}
          {field("Days to choose from", "working_days", calendar.working_days, { inputMode: "numeric" }, "Working days, counted from the first appointment.")}
          {field("Length in minutes", "minutes", calendar.minutes, { inputMode: "numeric" })}
          {field("Start times", "times", calendar.times.join(", "), {}, "Separate them with commas, for example 09:00, 10:00.")}
          {field("Days without appointments", "closed", calendar.closed.join(", "), { placeholder: "12-24, 12-31" }, "12-24 is 24 December every year. 2027-05-07 is that day only.")}
        </div>
      </section>

      <section id="linkedin">
        <h2>LinkedIn</h2>
        <p>{t("LinkedIn has no connection that lets an app or a company page write to people first. A colleague sends the text from their own profile.")}</p>
        <div className={css.fields}>
          {field("Colleague who sends on LinkedIn", "linkedin_sender", linkedin.sender, {}, "The name is enough. It shows in the LinkedIn preview.")}
          {field("Company page on LinkedIn", "linkedin_page", linkedin.page_url, { placeholder: "https://www.linkedin.com/company/" }, "Every email ends with the words Bella&Bona on LinkedIn, linked to this page. Leave it empty for no link. LinkedIn texts get none.")}
          {field("Connection requests per day", "linkedin_daily_limit", linkedin.daily_limit, { inputMode: "numeric" }, "After this many, connection notes can only be ticked off again tomorrow.")}
        </div>
      </section>

      <p className={css.save}>
        <button className={css.primary} disabled={busy}>{busy ? t("Saving…") : t("Save settings")}</button>
        <span role="status">{!busy && (result.error ? t.stored(result.error) : result.saved && t("Saved."))}</span>
      </p>
    </form>
  );
}
