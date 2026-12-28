import Link from "next/link";
import { notFound } from "next/navigation";
import { getT } from "@/app/language/server";
import { loadBookings } from "@/builds/b2_outreach/booking";
import { calendarProvider } from "@/builds/b2_outreach/calendar";
import type { Line } from "@/builds/b2_outreach/call";
import { grounding, listPersonas, loadLead, loadSettings, pickPersona, sql } from "@/builds/b2_outreach/context";
import { voicesFor } from "@/builds/b2_outreach/providers";
import { loadMessages } from "@/builds/b2_outreach/sequence";
import { blocked } from "@/shared/do-not-contact";
import { files } from "@/shared/files";
import { addressesFor, mailbox, sendsToCompanies } from "@/builds/b2_outreach/mail";
import { CompanyLink } from "../../company-link";
import { BookingForm, DraftOne, EditMessage, PreviewMessage, SendButton, SyncEvents } from "../../controls";
import css from "../../outreach.module.css";
import { CallPanel } from "./call-panel";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

type CallRow = {
  id: string; outcome: string; summary: string | null; booked_for: Date | null; started_at: Date; calendar: string; recording_path: string | null;
  transcript: Line[]; objections: { type: string; said: string; answer: string; resolved: boolean }[]; cost_usd: number;
};

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ call?: string }> }) {
  const { id } = await params;
  const requested = (await searchParams).call; // "de", "en" or "asked", set by the list of call requests
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getT();
  const db = sql();
  const { lead, contact } = await loadLead(id, requested ? "consented" : null);
  const [settings, personas, messages, [sequence], calls, events, tasks, [stage], bookings, addresses] = await Promise.all([
    loadSettings(lead.campaign_id), listPersonas(), loadMessages(id),
    db<{ persona: string; role: string | null; brief: string | null; reader: string | null }[]>`
      select s.persona, s.role, s.brief, k.full_name as reader from b2_outreach.sequence s left join core.contact k on k.id = s.contact_id where s.lead_id = ${id}`,
    db<CallRow[]>`select c.id, c.outcome, c.summary, c.booked_for, c.started_at, c.calendar, c.recording_path, c.transcript, c.objections, coalesce(r.cost_usd, 0)::float as cost_usd
      from b2_outreach.call c left join core.run r on r.id = c.run_id
      where c.lead_id = ${id} and c.ended_at is not null and jsonb_array_length(c.transcript) > 0 order by c.started_at desc`,
    db<{ id: string; time: Date; label: string; summary: string | null; is_simulated: boolean }[]>`
      select e.id, e.time, v.label, e.summary, e.is_simulated from core.event e join core.vocab v on v.kind = 'event_type' and v.key = e.type
      where e.lead_id = ${id} order by e.time desc, e.id desc limit 30`,
    db<{ id: string; title: string; due_at: Date | null }[]>`select id, title, due_at from core.task where lead_id = ${id} and done_at is null order by due_at`,
    db<{ label: string }[]>`select label from core.vocab where kind = 'stage' and key = ${lead.stage}`,
    loadBookings(id), addressesFor(id),
  ]);
  const [block] = await db`select 1 from ${blocked(db)} b where company_id = ${lead.company_id}`;
  const persona = await pickPersona(sequence?.persona, contact);
  const connected = calendarProvider(settings.providers, settings.timeZone) !== null;
  const reader = sequence?.reader ?? null; // the person the drafts greet, if any
  const known = grounding(lead);
  const show = (date: Date) => t.date(date, { timeZone: settings.timeZone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const recordings = new Map<string, string>();
  for (const call of calls) {
    if (!call.recording_path) continue;
    // A missing file or storage key must not take the whole page down.
    try { recordings.set(call.id, await files("b2_outreach").link(call.recording_path)); } catch (error) { console.error("recording link failed", error); }
  }

  return (
    <main className={css.page}>
      <SyncEvents />
      <p><Link href={`/b2_outreach?campaign=${lead.campaign_key}`}>{t("All companies")}</Link></p>
      <p className={css.notice}>{t("Simulation. Nothing on these pages can write to a company or call a real number.")}</p>
      <h1>{lead.company_name}</h1>
      <p>{[contact && `${contact.full_name}${contact.role_title ? `, ${contact.role_title}` : ""}`, lead.industry && t.stored(lead.industry), lead.city].filter(Boolean).join(" · ")} · <CompanyLink page={lead.facts.linkedin_page?.value} name={lead.company_name} /></p>
      {block && <p className={css.error} role="note">{t("Do not contact. New drafts, calls and sending are switched off for this company.")} <Link href={`/b0_console/companies/${id}`}>{t("See why")}</Link></p>}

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

      <section id="call">
        <h2>{t("Practice call")}</h2>
        <p>{t("You play the prospect.")} {contact?.consented_channels.includes("phone")
          ? t("This person agreed to phone calls, but calls here are always simulated.")
          : t("A real call would not be allowed: this person has not agreed to phone calls (UWG §7).")}</p>
        <CallPanel leadId={id} persona={persona.key} personas={personas}
          languages={settings.outreach.call_languages.map((key) => ({ key, voices: voicesFor(settings.providers, key, settings.outreach.call.native_voice) }))}
          request={requested ? { language: /^[a-z]{2}$/.test(requested) ? requested : undefined } : null}
          fileName={`call-${lead.campaign_key}-${lead.rank}`} />
        <p>{connected ? t("The agent offers times that are free in our Google Calendar.") : t("No calendar is connected, so the times the agent offers are simulated.")}</p>
        {bookings.length > 0 && <h2>{t("Appointment")}</h2>}
        {bookings.map((b) => <BookingForm key={`${b.id}${b.status}`} campaignId={lead.campaign_id} connected={connected} booking={{
          ...b, when: b.starts_at ? b.starts_at.toLocaleString("sv-SE", { timeZone: settings.timeZone }).slice(0, 16).replace(" ", "T") : "" }} />)}
        {calls.map((call) => (
          <article key={call.id} className={css.card}>
            <h3>{t.stored(call.outcome.replaceAll("_", " "))}{call.booked_for && `, ${show(call.booked_for)}`}</h3>
            <small>{show(call.started_at)} · {call.calendar === "google" ? t("times checked in Google Calendar") : t("simulated times")} · {t("cost {amount}", { amount: t.usd(call.cost_usd, 4) })}</small>
            <p>{call.summary && t.stored(call.summary)}</p>
            {recordings.has(call.id) && <audio controls preload="none" src={recordings.get(call.id)} />}
            {call.objections.length > 0 && (
              <ul>{call.objections.map((o, i) => <li key={i}><strong>{t.stored(o.type)}</strong> ({o.resolved ? t("resolved") : t("open")}): “{o.said}” {t("Answer: {answer}", { answer: o.answer })}</li>)}</ul>
            )}
            <details><summary>{t("Transcript")}</summary>
              {call.transcript.map((l, i) => <p key={i}><strong>{l.role === "agent" ? t("Agent") : t("Prospect")}:</strong> {l.text}</p>)}
            </details>
          </article>
        ))}
      </section>

      <section>
        <h2>{t("Messages")}</h2>
        {contact && <p>{t("Person we found: {person}.", { person: [contact.full_name, contact.role_title].filter(Boolean).join(", ") })}
          {contact.source_url && <> <a href={contact.source_url} target="_blank" rel="noreferrer">{t("Open source")}</a></>}</p>}
        <DraftOne leadId={id} personas={personas} hasDraft={messages.length > 0}
          contact={contact && { name: contact.full_name, role: contact.role_title }}
          now={{ reader: sequence ? (sequence.reader && contact ? "contact" : sequence.role ? "other" : sequence.persona) : contact ? "contact" : persona.key,
            role: sequence?.role ?? "", brief: sequence?.brief ?? "" }} />
        {messages.map((m) => (
          <article key={m.id} className={css.card}>
            <h3>{t("Step {n}: {channel}", { n: m.step, channel: t.stored(m.channel === "linkedin" ? "LinkedIn" : "Email") })}{m.wait_days > 0 && `, ${t("{n} days later", { n: m.wait_days })}`}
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
              <PreviewMessage leadId={id} contact={reader} company={lead.company_name} mailbox={mailbox()} live={sendsToCompanies()} addresses={addresses} sender={settings.outreach.linkedin.sender}
                message={{ id: m.id, step: m.step, channel: m.channel, subject: m.subject, body: m.body, status: m.status, sent: m.simulated_sent_at !== null }} />
            </div>
          </article>
        ))}
        {messages.length > 0 && <SendButton leadId={id} ready={messages.every((m) => m.status === "approved")} sent={messages.every((m) => m.simulated_sent_at)} />}
      </section>

      <section>
        <h2>{t("Timeline")}</h2>
        <ul>{events.map((e) => <li key={e.id}>{show(e.time)}: {t.stored(e.summary ?? e.label)}{e.is_simulated && !/simulat/i.test(e.summary ?? "") && ` (${t("simulated")})`}</li>)}</ul>
      </section>
    </main>
  );
}
