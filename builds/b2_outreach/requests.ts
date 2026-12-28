import "server-only";
import { blocked } from "@/shared/do-not-contact";
import { sql, type CallRules } from "./context";
import { dueAt, type Calendar } from "./slots";

export type CallRequest = { lead_id: string; company_name: string; contact_name: string; language: string | null; asked_at: Date; due_at: Date; blocked: boolean };

/** People who left a number and agreed to an AI call in the lunch calculator, have not withdrawn that, and have not been called since. A company on the do-not-contact list is marked, not hidden, because the person came to us. */
export async function listCallRequests(campaignId: string, settings: { outreach: { call: CallRules; calendar: Calendar }; timeZone: string; state?: string }): Promise<CallRequest[]> {
  if (!settings.outreach.call.requests) return [];
  const rows = await sql()<Omit<CallRequest, "due_at">[]>`
    select r.*, b.company_id is not null as blocked from (
      select distinct on (e.lead_id) e.lead_id, v.company_id, v.company_name, k.full_name as contact_name, e.data->>'language' as language, e.time as asked_at
        from core.event e join core.v_lead v on v.lead_id = e.lead_id
        join core.v_contact k on k.id::text = e.data->>'contact_id' and 'phone' = any(k.consented_channels)
       where e.campaign_id = ${campaignId} and e.type = 'inbound.submitted' and e.data->>'call_consent' = 'true'
       order by e.lead_id, e.time desc) r
      left join ${blocked(sql())} b on b.company_id = r.company_id
     where not exists (select 1 from b2_outreach.call c where c.lead_id = r.lead_id and c.started_at > r.asked_at
                         and c.ended_at is not null and c.outcome not in ('abandoned', 'no_conversation'))
     order by asked_at`;
  return rows.map((r) => ({ ...r, due_at: dueAt(r.asked_at, settings.outreach.call, settings.timeZone, settings.outreach.calendar, settings.state) }));
}
