import "server-only";
import { blocked } from "@/shared/do-not-contact";
import { loadSettings, position, sql } from "./context";
import { listCallRequests, type CallRequest } from "./requests";

export type State = "ready" | "changes" | "sent";
/** A message, or a LinkedIn connection note, that a person has decided on. The id of a note is the id of its lead. */
export type Item = {
  id: string; kind: "message" | "note"; lead_id: string; company_name: string; step: number | null; channel: string; state: State; sent_at: Date | null;
  /** For a later step: the step it follows, and the day it is due once that one is sent. */
  after: number | null; due_at: Date | null;
};

/** Everything that no longer waits for approval: approved, sent back for changes, or sent. */
export async function listDecided(): Promise<Item[]> {
  const db = sql();
  return db<Item[]>`
    with messages as (
      select m.id, 'message' as kind, s.lead_id, m.step, m.channel, m.content_hash, m.simulated_sent_at as sent_at,
             lag(m.step) over w as after, lag(m.simulated_sent_at) over w + make_interval(days => m.wait_days) as due_at
        from b2_outreach.message m join b2_outreach.sequence s on s.id = m.sequence_id window w as (partition by m.sequence_id order by m.step)
      union all
      select n.lead_id, 'note', n.lead_id, null, 'linkedin', n.content_hash, n.done_at, null, null from b2_outreach.connection_note n
    )
    select * from (
      select x.id, x.kind, x.lead_id, v.company_name, x.step, x.channel, x.sent_at, x.after, x.due_at, v.score,
             case when x.sent_at is not null then 'sent' when a.status = 'approved' then 'ready' when a.status = 'rejected' then 'changes' end as state
        from messages x join core.v_lead v on v.lead_id = x.lead_id
        left join core.approval a on a.subject_type = case x.kind when 'note' then 'connection_note' else 'message' end and a.subject_id = x.id and a.content_hash = x.content_hash
        left join ${blocked(db)} b on b.company_id = v.company_id
       where x.sent_at is not null or b.company_id is null) y
     where state is not null and (channel <> 'phone' or state = 'changes') -- an approved call plan is a planned call, see listCallers
     order by sent_at desc nulls last, (after is not null and (due_at is null or due_at > now())), score desc nulls last, company_name, step nulls first`;
}

export type Caller = { lead_id: string; company_name: string; outcome: string | null; at: Date | null };
/** An approved call step that has not happened yet. "after" and "due_at" are as in Item. */
export type Planned = { lead_id: string; company_name: string; after: number | null; due_at: Date | null };

/** Who can be called in the browser: people who asked for it, planned calls from the sequences, companies called before, and the best companies for practice. */
export async function listCallers(): Promise<{ requests: CallRequest[]; planned: Planned[]; called: Caller[]; practice: Caller[] }> {
  const db = sql();
  // Fictional companies only count while there are no real ones.
  const campaigns = await db<{ id: string; is_sample: boolean }[]>`
    select id, coalesce(config->>'is_sample', 'false') = 'true' as is_sample from core.campaign c
     where active and exists (select 1 from core.lead where campaign_id = c.id) order by created_at desc`;
  const real = campaigns.filter((c) => !c.is_sample);
  const ids = (real.length ? real : campaigns).map((c) => c.id);
  if (!ids.length) return { requests: [], planned: [], called: [], practice: [] };
  const requests = (await Promise.all(ids.map(async (id) => listCallRequests(id, await loadSettings(id))))).flat().sort((a, b) => a.due_at.getTime() - b.due_at.getTime());
  const rows = await db<Caller[]>`
    select v.lead_id, v.company_name, c.outcome, c.at
      from (select v.lead_id, v.company_id, v.company_name, ${position()} as rank from core.v_lead v where v.campaign_id in ${db(ids)}) v
      left join lateral (select outcome, started_at as at from b2_outreach.call where lead_id = v.lead_id and ended_at is not null
         and jsonb_array_length(transcript) > 0 order by started_at desc limit 1) c on true
     where c.at is not null or v.rank <= 10 and v.company_id not in (select company_id from ${blocked(db)} b)
     order by c.at desc nulls last, v.rank, v.company_name`;
  const plans = await db<Planned[]>`
    select v.lead_id, v.company_name, x.after, x.due_at
      from (select s.lead_id, m.id, m.channel, m.content_hash, m.simulated_sent_at, lag(m.step) over w as after, lag(m.simulated_sent_at) over w + make_interval(days => m.wait_days) as due_at
              from b2_outreach.message m join b2_outreach.sequence s on s.id = m.sequence_id window w as (partition by m.sequence_id order by m.step)) x
      join core.v_lead v on v.lead_id = x.lead_id
     where x.channel = 'phone' and x.simulated_sent_at is null and core.is_approved('message', x.id, x.content_hash)
       and v.campaign_id in ${db(ids)} and v.company_id not in (select company_id from ${blocked(db)} b)
     order by x.due_at nulls last, v.score desc nulls last, v.company_name`;
  const asked = new Set(requests.map((r) => r.lead_id));
  const planned = plans.filter((p) => !asked.has(p.lead_id));
  const waiting = new Set([...asked, ...planned.map((p) => p.lead_id)]);
  const rest = rows.filter((r) => !waiting.has(r.lead_id));
  return { requests, planned, called: rest.filter((r) => r.at), practice: rest.filter((r) => !r.at) };
}

/** The people that the messages and the connection note of a company greet. Drafts hold only the {{name}} token. */
export async function greeted(leadId: string): Promise<{ message: string | null; note: string | null }> {
  const [names] = await sql()<{ message: string | null; note: string | null }[]>`
    select (select k.full_name from b2_outreach.sequence s join core.contact k on k.id = s.contact_id where s.lead_id = ${leadId}) as message,
           (select k.full_name from b2_outreach.connection_note n join core.contact k on k.id = n.contact_id where n.lead_id = ${leadId}) as note`;
  return names;
}

/** One decided text as it was saved, with the reviewer's words. */
export async function loadNote(leadId: string): Promise<{ body: string; review: string | null } | null> {
  const [note] = await sql()<{ body: string; review: string | null }[]>`
    select n.body, a.note as review from b2_outreach.connection_note n
      left join core.approval a on a.subject_type = 'connection_note' and a.subject_id = n.lead_id and a.content_hash = n.content_hash where n.lead_id = ${leadId}`;
  return note ?? null;
}
