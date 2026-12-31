import Link from "next/link";
import { notFound } from "next/navigation";
import { getT } from "@/app/language/server";
import { grounding, listPersonas, loadLead, loadSettings, pickPersona, sql } from "@/builds/b2_outreach/context";
import { loadMessages } from "@/builds/b2_outreach/sequence";
import { blocked } from "@/shared/do-not-contact";
import { addressesFor, emailFooter, mailbox, sendsToCompanies } from "@/builds/b2_outreach/mail";
import { CallSection } from "../../call-section";
import { channelName } from "../../channel";
import { CompanyLink } from "../../company-link";
import { DraftOne, EditMessage, PreviewMessage, SendButton, SyncEvents } from "../../controls";
import css from "../../outreach.module.css";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ call?: string }> }) {
  const { id } = await params;
  const requested = (await searchParams).call; // "de", "en" or "asked", set by the list of call requests
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getT();
  const db = sql();
  const { lead, contact } = await loadLead(id, requested ? "consented" : null);
  const [settings, personas, messages, [sequence], events, tasks, [stage], addresses, footer] = await Promise.all([
    loadSettings(lead.campaign_id), listPersonas(), loadMessages(id),
    db<{ persona: string; role: string | null; brief: string | null; reader: string | null }[]>`
      select s.persona, s.role, s.brief, k.full_name as reader from b2_outreach.sequence s left join core.contact k on k.id = s.contact_id where s.lead_id = ${id}`,
    db<{ id: string; time: Date; label: string; summary: string | null; is_simulated: boolean }[]>`
      select e.id, e.time, v.label, e.summary, e.is_simulated from core.event e join core.vocab v on v.kind = 'event_type' and v.key = e.type
      where e.lead_id = ${id} order by e.time desc, e.id desc limit 30`,
    db<{ id: string; title: string; due_at: Date | null }[]>`select id, title, due_at from core.task where lead_id = ${id} and done_at is null order by due_at`,
    db<{ label: string }[]>`select label from core.vocab where kind = 'stage' and key = ${lead.stage}`,
    addressesFor(id), emailFooter(id),
  ]);
  const [block] = await db`select 1 from ${blocked(db)} b where company_id = ${lead.company_id}`;
  const persona = await pickPersona(sequence?.persona, contact);
  const reader = sequence?.reader ?? null; // the person the drafts greet, if any
  const texts = messages.filter((m) => m.channel !== "phone"); // the call step is not sent
  const known = grounding(lead);
  const show = (date: Date) => t.date(date, { timeZone: settings.timeZone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <main className={css.page}>
      <SyncEvents />
      <p><Link className="button small back" href={`/b2_outreach?campaign=${lead.campaign_key}`}>{t("All companies")}</Link></p>
      <p className={css.notice}>{t("Simulation. Nothing on these pages can write to a company or call a real number.")}</p>
      <h1>{lead.company_name}</h1>
      <p>{[contact && `${contact.full_name}${contact.role_title ? `, ${contact.role_title}` : ""}`, lead.industry && t.stored(lead.industry), lead.city].filter(Boolean).join(" · ")} <CompanyLink page={lead.facts.linkedin_page?.value} name={lead.company_name} /></p>
      {block && <p className={css.error} role="note">{t("Do not contact. New drafts, calls and sending are switched off for this company.")} <Link className="button small" href={`/b0_console/companies/${id}`}>{t("See why")}</Link></p>}

      <section className={css.crm} aria-label={t("CRM record")}>
        <dl>
          <div><dt>{t("Status")}</dt><dd>{t.stored(stage?.label ?? lead.stage)}</dd></div>
          <div><dt>{t("Next step")}</dt><dd>{lead.next_step ? t.stored(lead.next_step) : "–"}</dd></div>
          <div><dt>{t("When")}</dt><dd>{lead.next_step_at ? show(lead.next_step_at) : "–"}</dd></div>
          <div><dt>{t("Score")}</dt><dd>{lead.score ?? "–"}{lead.score !== null && ` (${t("rank {n}", { n: lead.rank })})`}</dd></div>
        </dl>
        {lead.summary && <p>{t.stored(lead.summary)}</p>}
        {tasks.length > 0 && <ul>{tasks.map((task) => <li key={task.id}>{t("To do: {task}", { task: t.stored(task.title) })}{task.due_at && ` (${show(task.due_at)})`}</li>)}</ul>}
      </section>

      <CallSection leadId={id} requested={requested} />

      <section>
        <h2>{t("Messages")}</h2>
        {contact && <p>{t("Person we found: {person}.", { person: [contact.full_name, contact.role_title].filter(Boolean).join(", ") })}
          {contact.source_url && <> <a className="button small" href={contact.source_url} target="_blank" rel="noreferrer">{t("Open source")}</a></>}</p>}
        <DraftOne leadId={id} personas={personas} hasDraft={messages.length > 0}
          contact={contact && { name: contact.full_name, role: contact.role_title }}
          now={{ reader: sequence ? (sequence.reader && contact ? "contact" : sequence.role ? "other" : sequence.persona) : contact ? "contact" : persona.key,
            role: sequence?.role ?? "", brief: sequence?.brief ?? "" }} />
        {messages.map((m) => (
          <article key={m.id} className={css.card}>
            <h3>{t("Step {n}: {channel}", { n: m.step, channel: channelName(t, m.channel) })}{m.wait_days > 0 && `, ${t("{n} days later", { n: m.wait_days })}`}
              <span className={css[m.status]}>{t.stored(m.status)}</span></h3>
            {m.facts_used.length > 0 && <small className={css.sources}>{t("Based on:")} {m.facts_used.map((ref, i) => {
              const fact = known.find((k) => k.ref === ref);
              return <span key={ref}>{i > 0 && "; "}{fact?.source_url ? <a href={fact.source_url} rel="noreferrer" target="_blank">{t.stored(fact.text)}</a> : t.stored(fact?.text ?? ref)}</span>;
            })}</small>}
            {m.subject && <p><strong>{m.subject}</strong></p>}
            <p className={css.body}>{m.body.replaceAll("{{name}}", reader ?? "")}</p>
            {t.lang === "en" && m.english_body && (
              <aside className={css.translation} lang="en">
                <h4>{t("English translation, only for reading")}</h4>
                {m.english_subject && <p><strong>{m.english_subject}</strong></p>}
                <p>{m.english_body.replaceAll("{{name}}", reader ?? "")}</p>
              </aside>
            )}
            {m.note && <p>{t("Reviewer: {note}", { note: m.note })}</p>}
            <div className={css.bar}>
              <EditMessage id={m.id} subject={m.subject} body={m.body} />
              {m.channel === "phone" ? <a className="button" href="#call">{t("Go to the call")}</a> : <PreviewMessage leadId={id} contact={reader} company={lead.company_name} mailbox={mailbox()} live={sendsToCompanies()} addresses={addresses} sender={settings.outreach.linkedin.sender} footer={footer}
                message={{ id: m.id, step: m.step, channel: m.channel, subject: m.subject, body: m.body, status: m.status, sent: m.simulated_sent_at !== null }} />}
            </div>
          </article>
        ))}
        {texts.length > 0 && <SendButton leadId={id} ready={texts.every((m) => m.status === "approved")} sent={texts.every((m) => m.simulated_sent_at)} />}
      </section>

      <section>
        <h2>{t("Timeline")}</h2>
        <ul>{events.map((e) => <li key={e.id}>{show(e.time)}: {t.stored(e.summary ?? e.label)}{e.is_simulated && !/simulat/i.test(e.summary ?? "") && ` (${t("simulated")})`}</li>)}</ul>
      </section>
    </main>
  );
}
