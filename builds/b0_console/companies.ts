import "server-only";
import { db } from "@/shared/db";
import { blocked } from "@/shared/do-not-contact";

export type Fact = { value: unknown; is_estimate: boolean; source_url: string | null; note: string | null };
export type Stage = { key: string; label: string };
export type Campaign = { id: string; key: string; city: string };
export type Card = {
  lead_id: string; company_name: string; city: string | null; score: number | null; stage: string; next_step: string | null;
  next_step_at: Date | null; contact: string | null; email: string | null; open_tasks: number; late: boolean; pending: number; blocked: boolean;
};
export type Contact = {
  id: string; full_name: string; role_title: string | null; email: string | null; phone: string | null;
  source_kind: string; source_url: string | null; consented_channels: string[];
};
export type Entry = {
  id: string; kind: "message" | "call" | "note" | "update"; at: Date; title: string; text: string | null; is_simulated: boolean;
  subject?: string | null; english?: { subject: string | null; body: string } | null; status?: "pending" | "approved" | "rejected"; by?: string | null;
};
export type Appointment = { booking_id: string; kind: string; status: string; starts_at: Date | null };
export type Task = { id: string; title: string; due_at: Date | null; done_at: Date | null };

const sql = () => db("b0_console");
export const TIME_ZONE = "Europe/Berlin";

export const listStages = () => sql()<Stage[]>`select key, label from core.vocab where kind = 'stage' and active order by (config->>'order')::int, key`;

/** Real cities first, the sample last. */
export const listCampaigns = () => sql()<Campaign[]>`
  select id, key, city from core.campaign c where active
   order by exists (select 1 from core.lead where campaign_id = c.id) desc, coalesce(config->>'is_sample', 'false'), created_at desc`;

/** Every company of a city that still has a rank, or that came in or was worked on without one. */
export const loadBoard = (campaignId: string) => sql()<Card[]>`
  select v.lead_id, v.company_name, v.city, v.score::float as score, v.stage, v.next_step, v.next_step_at,
         v.facts->'general_email'->>'value' as email, k.full_name as contact,
         t.open as open_tasks, coalesce(t.late, false) as late, a.pending,
         v.company_id in (select company_id from ${blocked(sql())} b) as blocked
    from core.v_lead v
    left join lateral (select full_name from core.contact c where c.company_id = v.company_id
      order by is_decision_maker desc, created_at limit 1) k on true
    left join lateral (select count(*)::int as open, bool_or(due_at < now()) as late from core.task where lead_id = v.lead_id and done_at is null) t on true
    left join lateral (select count(*) filter (where status = 'pending')::int as pending from
      (select distinct on (subject_id) status from core.approval where lead_id = v.lead_id order by subject_id, created_at desc) x) a on true
   where v.campaign_id = ${campaignId} and (v.score is not null or v.stage <> 'new')
   order by v.score desc nulls last, v.company_name`;

export async function loadCompany(leadId: string) {
  const [lead] = await sql()<{
    lead_id: string; company_id: string; campaign_key: string; company_name: string; website: string | null; street: string | null; postal_code: string | null;
    city: string | null; industry: string | null; score: number | null; rank: number; stage: string; next_step: string | null; next_step_at: Date | null;
    summary: string | null; origin: { batch?: number; batch_at?: string }; facts: Record<string, Fact>; signals: { type: string; title: string; source_url: string; observed_at: string }[];
  }[]>`
    select v.*, v.rank::int as rank, v.score::float as score, co.street, co.postal_code
      from core.v_lead v join core.company co on co.id = v.company_id where v.lead_id = ${leadId}`;
  if (!lead) return null;
  const contacts = await sql()<Contact[]>`
    select id, full_name, role_title, email, phone, source_kind, source_url, consented_channels
      from core.v_contact where company_id = ${lead.company_id} order by is_decision_maker desc, created_at`;
  const tasks = await sql()<Task[]>`select id, title, due_at, done_at from core.task where lead_id = ${leadId} order by done_at desc nulls first, due_at nulls last, created_at`;
  // Decisions show on the message itself, so their events would only repeat it.
  const events = await sql()<{ id: string; type: string; time: Date; label: string; summary: string | null; is_simulated: boolean }[]>`
    select e.id::text, e.type, e.time, v.label, e.summary, e.is_simulated from core.event e join core.vocab v on v.kind = 'event_type' and v.key = e.type
     where e.lead_id = ${leadId} and e.type <> 'approval.decided' order by e.id desc limit 200`;
  // Outreach reports every change of an appointment, so the newest event is how it stands now.
  const appointments = await sql()<Appointment[]>`
    select * from (select distinct on (data->>'booking_id') data->>'booking_id' as booking_id, data->>'kind' as kind, data->>'status' as status, (data->>'starts_at')::timestamptz as starts_at
      from core.event where lead_id = ${leadId} and type = 'appointment.changed' order by data->>'booking_id', id desc) a where status <> 'cancelled' order by starts_at nulls last`;
  const messages = await sql()<{ id: string; title: string; preview: Record<string, string | null>; status: "pending" | "approved" | "rejected"; decided_by: string | null; note: string | null; created_at: Date }[]>`
    select distinct on (subject_type, subject_id) id, title, preview, status, decided_by, note, created_at from core.approval
     where lead_id = ${leadId} and subject_type in ('message', 'connection_note') order by subject_type, subject_id, created_at desc`;
  const notes = await sql()<{ id: string; body: string; author: string; created_at: Date }[]>`select id, body, author, created_at from b0_console.note where lead_id = ${leadId}`;

  const timeline: Entry[] = [
    ...events.map((e): Entry => ({ id: `e${e.id}`, kind: e.type === "call.completed" ? "call" : "update", at: e.time, title: e.label, text: e.summary, is_simulated: e.is_simulated })),
    ...messages.map((m): Entry => ({
      id: m.id, kind: "message", at: m.created_at, title: m.title, subject: m.preview.subject, text: m.preview.body ?? null, status: m.status, by: m.decided_by, is_simulated: false,
      english: m.preview.english_body ? { subject: m.preview.english_subject ?? null, body: m.preview.english_body } : null,
    })),
    ...notes.map((n): Entry => ({ id: n.id, kind: "note", at: n.created_at, title: n.author, text: n.body, is_simulated: false })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime() || a.title.localeCompare(b.title, "de", { numeric: true }));
  return { lead, contacts, tasks, appointments, timeline };
}

/** Moves a company to another stage and leaves a line on its timeline, together or not at all. */
export async function moveStage(leadId: string, stage: string): Promise<void> {
  await sql().begin(async (tx) => {
    const [lead] = await tx<{ stage: string; campaign_id: string }[]>`select stage, campaign_id from core.lead where id = ${leadId} for update`;
    if (!lead) throw new Error("Company not found");
    if (lead.stage === stage) return;
    const labels = new Map((await tx<Stage[]>`select key, label from core.vocab where kind = 'stage' and active`).map((s) => [s.key, s.label]));
    if (!labels.has(stage)) throw new Error("Unknown stage");
    await tx`update core.lead set stage = ${stage} where id = ${leadId}`;
    await tx`insert into core.event (type, campaign_id, lead_id, summary, data) values ('stage.changed', ${lead.campaign_id}, ${leadId},
      ${`Moved from ${labels.get(lead.stage) ?? lead.stage} to ${labels.get(stage)}`}, ${tx.json({ from: lead.stage, to: stage })})`;
  });
}

const morning = (day: string | null) => sql()`(${day}::date + time '09:00') at time zone ${TIME_ZONE}`;

export async function saveNextStep(leadId: string, step: string | null, day: string | null): Promise<void> {
  await sql()`update core.lead set next_step = ${step},
    next_step_at = case when (next_step_at at time zone ${TIME_ZONE})::date = ${day}::date then next_step_at else ${morning(day)} end where id = ${leadId}`;
}
export async function addTask(leadId: string, title: string, day: string | null): Promise<void> {
  await sql()`insert into core.task (lead_id, title, due_at) values (${leadId}, ${title}, ${morning(day)})`;
}
export async function setTaskDone(taskId: string, done: boolean): Promise<void> {
  await sql()`update core.task set done_at = ${done ? new Date() : null} where id = ${taskId}`;
}
export async function addNote(leadId: string, body: string, author: string): Promise<void> {
  await sql()`insert into b0_console.note (lead_id, body, author) values (${leadId}, ${body}, ${author})`;
}
