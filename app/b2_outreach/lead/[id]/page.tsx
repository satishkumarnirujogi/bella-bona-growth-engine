import Link from "next/link";
import { notFound } from "next/navigation";
import type { Line } from "@/builds/b2_outreach/call";
import { grounding, listPersonas, loadLead, loadSettings, pickPersona, sql } from "@/builds/b2_outreach/context";
import { VOICES } from "@/builds/b2_outreach/providers";
import { loadMessages } from "@/builds/b2_outreach/sequence";
import { files } from "@/shared/files";
import { DraftOne, EditMessage, SendButton, SyncEvents } from "../../controls";
import css from "../../outreach.module.css";
import { CallPanel } from "./call-panel";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

type CallRow = {
  id: string; outcome: string; summary: string | null; booked_for: Date | null; started_at: Date; recording_path: string | null;
  transcript: Line[]; objections: { type: string; said: string; answer: string; resolved: boolean }[]; cost_usd: number;
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = sql();
  const { lead, contact } = await loadLead(id);
  const [settings, personas, messages, [sequence], calls, events, tasks, [stage]] = await Promise.all([
    loadSettings(lead.campaign_id), listPersonas(), loadMessages(id),
    db<{ persona: string }[]>`select persona from b2_outreach.sequence where lead_id = ${id}`,
    db<CallRow[]>`select c.id, c.outcome, c.summary, c.booked_for, c.started_at, c.recording_path, c.transcript, c.objections, coalesce(r.cost_usd, 0)::float as cost_usd
      from b2_outreach.call c left join core.run r on r.id = c.run_id
      where c.lead_id = ${id} and c.ended_at is not null and jsonb_array_length(c.transcript) > 0 order by c.started_at desc`,
    db<{ id: string; time: Date; label: string; summary: string | null; is_simulated: boolean }[]>`
      select e.id, e.time, v.label, e.summary, e.is_simulated from core.event e join core.vocab v on v.kind = 'event_type' and v.key = e.type
      where e.lead_id = ${id} order by e.time desc, e.id desc limit 30`,
    db<{ id: string; title: string; due_at: Date | null }[]>`select id, title, due_at from core.task where lead_id = ${id} and done_at is null order by due_at`,
    db<{ label: string }[]>`select label from core.vocab where kind = 'stage' and key = ${lead.stage}`,
  ]);
  const persona = await pickPersona(sequence?.persona, contact);
  const known = grounding(lead);
  const show = (date: Date) => date.toLocaleString("en-GB", { timeZone: settings.timeZone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const recordings = new Map<string, string>();
  for (const call of calls) {
    if (!call.recording_path) continue;
    // A missing file or storage key must not take the whole page down.
    try { recordings.set(call.id, await files("b2_outreach").link(call.recording_path)); } catch (error) { console.error("recording link failed", error); }
  }

  return (
    <main className={css.page}>
      <SyncEvents />
      <p><Link href={`/b2_outreach?campaign=${lead.campaign_key}`}>All companies</Link></p>
      <p className={css.notice}>Simulation. Nothing on these pages can send a message or call a real number.</p>
      <h1>{lead.company_name}</h1>
      <p>{[contact && `${contact.full_name}${contact.role_title ? `, ${contact.role_title}` : ""}`, lead.industry, lead.city].filter(Boolean).join(" · ")}</p>

      <section className={css.crm} aria-label="CRM record">
        <dl>
          <div><dt>Status</dt><dd>{stage?.label ?? lead.stage}</dd></div>
          <div><dt>Next step</dt><dd>{lead.next_step ?? "–"}</dd></div>
          <div><dt>When</dt><dd>{lead.next_step_at ? show(lead.next_step_at) : "–"}</dd></div>
          <div><dt>Score</dt><dd>{lead.score ?? "–"}{lead.score !== null && ` (rank ${lead.rank})`}</dd></div>
        </dl>
        {lead.summary && <p>{lead.summary}</p>}
        {tasks.length > 0 && <ul>{tasks.map((t) => <li key={t.id}>To do: {t.title}{t.due_at && ` (${show(t.due_at)})`}</li>)}</ul>}
      </section>

      <section>
        <h2>Practice call</h2>
        <p>You play the prospect. {contact?.consented_channels.includes("phone")
          ? "This person agreed to phone calls, but calls stay simulated in the trial."
          : "A real call would not be allowed: this person has not agreed to phone calls (UWG §7)."}</p>
        <CallPanel leadId={id} persona={persona.key} personas={personas} languages={settings.outreach.call_languages}
          voices={settings.providers.speech?.model ? [{ key: "setting", label: "From the settings" }] : VOICES.map(({ key, label }) => ({ key, label }))}
          fileName={`call-${lead.campaign_key}-${lead.rank}`} />
        {calls.map((call) => (
          <article key={call.id} className={css.card}>
            <h3>{call.outcome.replaceAll("_", " ")}{call.booked_for && `, ${show(call.booked_for)}`}</h3>
            <small>{show(call.started_at)} · cost ${call.cost_usd.toFixed(4)}</small>
            <p>{call.summary}</p>
            {recordings.has(call.id) && <audio controls preload="none" src={recordings.get(call.id)} />}
            {call.objections.length > 0 && (
              <ul>{call.objections.map((o, i) => <li key={i}><strong>{o.type}</strong> ({o.resolved ? "resolved" : "open"}): “{o.said}” Answer: {o.answer}</li>)}</ul>
            )}
            <details><summary>Transcript</summary>
              {call.transcript.map((l, i) => <p key={i}><strong>{l.role === "agent" ? "Agent" : "Prospect"}:</strong> {l.text}</p>)}
            </details>
          </article>
        ))}
      </section>

      <section>
        <h2>Messages</h2>
        <DraftOne key={persona.key} leadId={id} persona={persona.key} personas={personas} hasDraft={messages.length > 0} />
        {messages.map((m) => (
          <article key={m.id} className={css.card}>
            <h3>Step {m.step}: {m.channel === "linkedin" ? "LinkedIn" : "Email"}{m.wait_days > 0 && `, ${m.wait_days} days later`}
              <span className={css[m.status]}>{m.status}</span></h3>
            {m.subject && <p><strong>{m.subject}</strong></p>}
            <p className={css.body}>{m.body.replaceAll("{{name}}", contact?.full_name ?? "")}</p>
            {m.note && <p>Reviewer: {m.note}</p>}
            {m.facts_used.length > 0 && <small className={css.sources}>Based on: {m.facts_used.map((ref, i) => {
              const fact = known.find((k) => k.ref === ref);
              return <span key={ref}>{i > 0 && "; "}{fact?.source_url ? <a href={fact.source_url} rel="noreferrer" target="_blank">{fact.text}</a> : fact?.text ?? ref}</span>;
            })}</small>}
            <EditMessage id={m.id} subject={m.subject} body={m.body} />
          </article>
        ))}
        {messages.length > 0 && <SendButton leadId={id} ready={messages.every((m) => m.status === "approved")} sent={messages.every((m) => m.simulated_sent_at)} />}
      </section>

      <section>
        <h2>Timeline</h2>
        <ul>{events.map((e) => <li key={e.id}>{show(e.time)}: {e.summary ?? e.label}{e.is_simulated && !/simulat/i.test(e.summary ?? "") && " (simulated)"}</li>)}</ul>
      </section>
    </main>
  );
}
