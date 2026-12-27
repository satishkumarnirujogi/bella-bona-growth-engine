import "server-only";
import { position, sql } from "./context";

type Event = { id: string; type: string; lead_id: string; data: Record<string, unknown> };

/** Handles what other builds announced. Returns how many events were handled. */
export async function handleEvents(): Promise<number> {
  const db = sql();
  let handled = 0;
  for (;;) {
    const events = await db<Event[]>`select id, type, lead_id, data from core.claim_events(array['lead.scored', 'inbound.submitted', 'approval.decided'], 50)`;
    if (events.length === 0) return handled;
    for (const event of events) {
      try {
        if (event.type === "inbound.submitted" && event.data.call_consent === true) await callRequested(event.lead_id);
        if (event.type === "approval.decided") await approvalDecided(String(event.data.approval_id));
        // lead.scored needs nothing here: which leads to draft is read from the current ranking (leadsToDraft).
        await db`select core.finish_event(${event.id})`;
        handled++;
      } catch (error) {
        console.error(`event ${event.id} failed`, error);
        await db`select core.finish_event(${event.id}, ${String(error).slice(0, 300)})`;
      }
    }
  }
}

async function callRequested(leadId: string) {
  const title = "Call back: agreed to a phone call in the lead magnet form";
  await sql()`insert into core.task (lead_id, title, due_at) select ${leadId}, ${title}, now() + interval '1 day'
    where not exists (select 1 from core.task where lead_id = ${leadId} and title = ${title} and done_at is null)`;
}

async function approvalDecided(approvalId: string) {
  const db = sql();
  const [state] = await db<{ lead_id: string; approved: boolean; rejected: boolean }[]>`
    select s.lead_id, bool_and(core.is_approved('message', m.id, m.content_hash)) as approved,
           bool_or(exists (select 1 from core.approval x where x.subject_type = 'message' and x.subject_id = m.id
                              and x.content_hash = m.content_hash and x.status = 'rejected')) as rejected
      from core.approval a join b2_outreach.message d on d.id = a.subject_id
      join b2_outreach.sequence s on s.id = d.sequence_id join b2_outreach.message m on m.sequence_id = s.id
     where a.id = ${approvalId} and a.subject_type = 'message' group by s.lead_id`;
  if (!state) return; // a creative, or a message that no longer exists
  const next = state.rejected ? "Redraft: the reviewer rejected a message" : state.approved ? "Approved, ready to send (simulation)" : "Review the drafts";
  await db`update core.lead set next_step = ${next} where id = ${state.lead_id} and stage = 'drafted'`;
}

/** The top leads that have no sequence yet. */
export async function leadsToDraft(campaignId: string, topN: number): Promise<string[]> {
  const rows = await sql()<{ lead_id: string }[]>`
    select v.lead_id from (select v.*, ${position()} as place from core.v_lead v where v.campaign_id = ${campaignId}) v
     where v.score is not null and v.stage <> 'lost' and v.place <= ${topN}
       and not exists (select 1 from b2_outreach.sequence s where s.lead_id = v.lead_id) order by v.place`;
  return rows.map((r) => r.lead_id);
}
