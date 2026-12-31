import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getT } from "@/app/language/server";
import { listStages, loadCompany, TIME_ZONE } from "@/builds/b0_console/companies";
import { blockOf, PICKABLE, reasonLabel } from "@/builds/b0_console/do-not-contact";
import { requireStaff } from "@/shared/require-staff";
import { Copy } from "../../copy";
import css from "../companies.module.css";
import { AddCompany, RemoveEntry } from "../../do-not-contact/forms";
import { Finish, NextStep, NoteForm, StagePicker, TaskForm } from "./forms";
import { Timeline } from "./timeline";

export const dynamic = "force-dynamic";

/** Links come from the web, so only plain web addresses are allowed. */
const Out = ({ url, button, children }: { url?: string | null; button?: boolean; children: ReactNode }) =>
  url && /^https?:\/\//.test(url) ? <a className={button ? "button small" : undefined} href={url} target="_blank" rel="noreferrer">{children}</a> : null;

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [t, stages, company] = await Promise.all([getT(), listStages(), loadCompany(id)]);
  if (!company) notFound();
  const { lead, contacts, tasks, appointments, timeline } = company;
  const block = await blockOf(lead.company_id);
  const reasons = PICKABLE.map((key) => ({ key, label: t(reasonLabel(key)) }));
  const { general_email: email, linkedin_page: linkedin, headcount_onsite: size, has_canteen: canteen, lunch_solution: lunch } = lead.facts;
  const show = (date: Date) => t.date(date, { timeZone: TIME_ZONE, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const isoDay = (date: Date) => date.toLocaleDateString("sv-SE", { timeZone: TIME_ZONE });
  const open = tasks.filter((x) => !x.done_at), done = tasks.filter((x) => x.done_at);
  const linkedinUrl = typeof linkedin?.value === "string" ? linkedin.value : null;

  return (
    <main className={css.page}>
      <p><Link className="button small back" href={`/b0_console/companies?campaign=${encodeURIComponent(lead.campaign_key)}`}>{t("All companies")}</Link></p>
      <header className={css.top}>
        <div>
          <h1>{lead.company_name}</h1>
          <p className={css.muted}>{[lead.industry && t.stored(lead.industry), lead.city, lead.score !== null && `${t("Score")} ${t.number(lead.score)} (${t("rank {n}", { n: lead.rank })})`].filter(Boolean).join(" · ")}</p>
          {lead.origin.batch && lead.origin.batch_at && (
            <p className={css.muted}>{t("Found in batch {n}, {date}", { n: lead.origin.batch, date: t.date(new Date(lead.origin.batch_at), { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric" }) })}</p>
          )}
        </div>
        <StagePicker leadId={id} stage={lead.stage} stages={stages.map((s) => ({ key: s.key, label: t.stored(s.label) }))} />
      </header>
      {block && (
        <div className={css.blocked} role="note">
          <strong>{t("Do not contact, in any city.")}</strong>{" "}
          {block.entry_id ? <>{t(reasonLabel(block.reason))}. <RemoveEntry id={block.entry_id} /></> : t("This company said no or was not a fit in {city}. To allow contact again, change its status there.", { city: block.city ?? "" })}
        </div>
      )}

      <div className={css.record}>
        <div className={css.side}>
          <section className={css.panel}>
            <h2>{t("Contact")}</h2>
            <h3>{t("General email address")}</h3>
            {typeof email?.value === "string" ? (
              <>
                <p><Copy value={email.value} /></p>
                <p className={css.muted}><Out url={email.source_url}>{t("Published here")}</Out>. {t("Advertising by email still needs the recipient's prior consent (UWG §7).")}</p>
              </>
            ) : <p className={css.muted}>{email ? t("Not found on the pages we read. We don't guess addresses.") : t("Not looked up yet.")}</p>}
            <h3>{t("People")}</h3>
            {contacts.length === 0 && <p className={css.muted}>{t("No person known")}</p>}
            {contacts.map((c) => (
              <div key={c.id} className={css.person}>
                <strong>{c.full_name}</strong>
                {c.role_title && <div>{c.role_title}</div>}
                {c.email ? <div><Copy value={c.email} /></div> : <div className={css.muted}>{t("No personal email address known")}</div>}
                {c.phone && <div><Copy value={c.phone} /></div>}
                <div className={css.muted}>
                  {c.source_kind === "public_page" ? <Out url={c.source_url}>{t("Published here")}</Out> : c.source_kind === "inbound_form" ? t("Filled in the lunch calculator") : t("Test entry")}
                  {" · "}{c.consented_channels.length ? t("Agreed to: {list}", { list: c.consented_channels.map((x) => t.stored(x === "linkedin" ? "LinkedIn" : x[0].toUpperCase() + x.slice(1))).join(", ") }) : t("No consent to advertising")}
                </div>
              </div>
            ))}
          </section>
          <section className={css.panel}>
            <h2>{t("About the company")}</h2>
            <dl>
              {lead.website && <div><dt>{t("Website")}</dt><dd><Out url={lead.website}>{lead.website.replace(/^https?:\/\//, "")}</Out></dd></div>}
              <div><dt>LinkedIn</dt><dd>{linkedinUrl ? <Out button url={linkedinUrl}>{t("Company page")}</Out>
                : <Out button url={`https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(lead.company_name)}`}>{t("Search on LinkedIn")}</Out>}</dd></div>
              <div><dt>{t("Address")}</dt><dd>{[lead.street, [lead.postal_code, lead.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "–"}</dd></div>
              <div><dt>{t("People on site")}</dt><dd>{typeof size?.value === "number" ? <>{size.is_estimate && "≈ "}{t.number(size.value)}</> : t("Unknown")} <Out url={size?.source_url}>{t("Source")}</Out></dd></div>
              <div><dt>{t("Canteen")}</dt><dd>{canteen?.value === true ? t("Yes") : canteen?.value === false ? t("No") : t("Not stated")} <Out url={canteen?.source_url}>{t("Source")}</Out></dd></div>
              {typeof lunch?.value === "string" && <div><dt>{t("Lunch today")}</dt><dd>{lunch.value} <Out url={lunch.source_url}>{t("Source")}</Out></dd></div>}
            </dl>
          </section>
          {lead.signals.length > 0 && (
            <section className={css.panel}>
              <h2>{t("Why now")}</h2>
              <ul>{lead.signals.map((s) => <li key={s.type + s.source_url + s.title}><Out url={s.source_url}>{t.stored(s.title)}</Out></li>)}</ul>
            </section>
          )}
        </div>

        <section className={css.middle}>
          <h2>{t("Timeline")}</h2>
          {lead.summary && <p className={css.summary}>{t.stored(lead.summary)}</p>}
          <NoteForm leadId={id} />
          <Timeline leadId={id} entries={timeline.map((e) => ({ ...e, at: show(e.at) }))} />
        </section>

        <div className={css.side}>
          <section className={css.panel}>
            <h2>{t("Next step")}</h2>
            <NextStep key={`${lead.next_step}${lead.next_step_at?.getTime()}`} leadId={id} step={lead.next_step ?? ""} shown={lead.next_step ? t.stored(lead.next_step) : ""} day={lead.next_step_at ? isoDay(lead.next_step_at) : ""} />
          </section>
          {appointments.length > 0 && (
            <section className={css.panel}>
              <h2>{t("Appointments")}</h2>
              {appointments.map((a) => (
                <p key={a.booking_id}>
                  <strong>{a.kind === "demo" ? t("Demo") : t("Tasting")}</strong>, {a.starts_at ? show(a.starts_at) : t("no time yet")}{" "}
                  {a.status === "booked" ? <span className="tag good">{t("Booked")}</span> : <span className="tag wait">{t("Wished, please confirm")}</span>}
                </p>
              ))}
              <div className="actions">
                <Link className="button small" href={`/b2_outreach/lead/${id}#call`}>{t("Check or change")}</Link>
                <Link className="button small" href={`/b2_outreach/calendar?campaign=${encodeURIComponent(lead.campaign_key)}`}>{t("Open the calendar")}</Link>
              </div>
            </section>
          )}
          <section className={css.panel}>
            <h2>{t("Tasks")}</h2>
            {open.length === 0 && <p className={css.muted}>{t("No open tasks")}</p>}
            {open.map((x) => <Finish key={x.id} id={x.id} done={false} title={t.stored(x.title)} when={x.due_at && show(x.due_at)} late={x.due_at !== null && x.due_at < new Date()} />)}
            <TaskForm leadId={id} />
            {done.length > 0 && <details><summary className="button small">{t("Done ({n})", { n: done.length })}</summary>{done.map((x) => <Finish key={x.id} id={x.id} done title={t.stored(x.title)} when={null} late={false} />)}</details>}
          </section>
          <section className={css.panel}>
            <h2>{t("Messages and calls")}</h2>
            <div className="actions">
              <Link className="button" href={`/b2_outreach/lead/${id}`}>{t("Write or edit messages")}</Link>
              <Link className="button" href={`/messages?view=calls&id=${id}`}>{t("Practice call")}</Link>
              <Link className="button" href="/messages">{t("Approve drafts")}</Link>
              {!block?.entry_id && <AddCompany leadId={id} reasons={reasons} />}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
