import Link from "next/link";
import { getT } from "@/app/language/server";
import { loadSettings, sql } from "@/builds/b2_outreach/context";
import { loadQueue, NOTE_LIMIT } from "@/builds/b2_outreach/notes";
import { CompanyLink } from "../company-link";
import css from "../outreach.module.css";
import { NoteTools, WriteNotes } from "./controls";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export default async function Page({ searchParams }: { searchParams: Promise<{ campaign?: string }> }) {
  const t = await getT();
  const wanted = (await searchParams).campaign;
  const [campaign] = await sql()<{ id: string; key: string; city: string }[]>`
    select id, key, city from core.campaign c where active order by key = ${wanted ?? null} desc nulls last,
      exists (select 1 from core.lead where campaign_id = c.id) desc, coalesce(config->>'is_sample', 'false'), created_at desc limit 1`;
  if (!campaign) return <main><h1>{t("Connection notes")}</h1><p>{t("There is no active campaign yet.")}</p></main>;
  const { outreach: { linkedin }, timeZone } = await loadSettings(campaign.id);
  const { notes, toWrite, noPerson, doneToday } = await loadQueue(campaign.id, timeZone);
  const open = notes.filter((n) => !n.done_at), done = notes.filter((n) => n.done_at);
  const ready = open.filter((n) => n.status === "approved").length, waiting = open.filter((n) => n.status === "pending").length;
  const left = Math.max(0, linkedin.daily_limit - doneToday);

  return (
    <main className={css.page}>
      <p><Link className="button small back" href={`/b2_outreach?campaign=${campaign.key}`}>{t("All companies")}</Link></p>
      <p className={css.notice}>{t("Practice only. This page sends nothing, and until the case study is over nobody should be contacted.")}</p>
      <h1>{t("Connection notes for {city}", { city: campaign.city })}</h1>
      <p>{t("LinkedIn forbids tools that send connection requests by themselves. So the app writes the notes, and a colleague sends them one by one from their own profile.")}</p>
      <ol>
        <li>{t("Approve the note on the Messages page.")}</li>
        <li>{t("Copy the note.")}</li>
        <li>{t("Find the person on LinkedIn, press Connect and paste the note.")}</li>
        <li>{t("Mark it as done here.")}</li>
      </ol>
      <p><strong>{t("Done today: {done} of {limit}", { done: doneToday, limit: linkedin.daily_limit })}</strong> · {linkedin.sender || t("No colleague is chosen yet.")} <Link className="button small" href="/b0_console/settings#linkedin">{t("Settings")}</Link></p>
      <p><small>{t("Free LinkedIn accounts can add a note to only a few requests a month. For more, the colleague needs a paid account.")}</small></p>
      <div className={css.bar}>
        {toWrite > 0 && <WriteNotes campaignId={campaign.id} count={Math.min(10, toWrite)} />}
        <span>{t("{n} companies still need a note.", { n: toWrite })} {noPerson > 0 && t("{n} have no named person, so there is nobody to connect with.", { n: noPerson })}</span>
      </div>
      {waiting > 0 && <p>{t("Notes waiting for approval: {n}", { n: waiting })} <Link className="button small" href="/messages">{t("Messages")}</Link></p>}
      {open.map((n, i) => {
        const text = n.body.replaceAll("{{name}}", n.contact_name);
        return (
          <article key={n.lead_id} className={css.card}>
            <h3>{n.contact_name}{n.role_title && `, ${n.role_title}`} <span className={css[n.status]}>{t.stored(n.status)}</span></h3>
            <p>#{n.rank} <Link href={`/b2_outreach/lead/${n.lead_id}`}>{n.company_name}</Link> <CompanyLink page={n.linkedin_page} name={n.company_name} /></p>
            <p className={css.body}>{text}</p>
            <small>{t("{n} of {limit} characters", { n: text.length, limit: NOTE_LIMIT })}</small>
            {n.status === "rejected" && <p>{t("What should change")}: {n.review}</p>}
            <NoteTools leadId={n.lead_id} body={n.body} text={text} search={`${n.contact_name} ${n.company_name}`} done={false} approved={n.status === "approved"} locked={i >= left && i < ready} />
          </article>
        );
      })}
      {done.length > 0 && (
        <details>
          <summary className="button small">{t("Done: {n}", { n: done.length })}</summary>
          {done.map((n) => (
            <div key={n.lead_id} className={css.bar}>
              <span>{n.contact_name}, {n.company_name} · {t.date(n.done_at!, { timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
              <NoteTools leadId={n.lead_id} body={n.body} text="" search="" done approved locked={false} />
            </div>
          ))}
        </details>
      )}
    </main>
  );
}
