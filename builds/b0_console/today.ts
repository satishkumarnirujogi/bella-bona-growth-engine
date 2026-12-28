import "server-only";
import { db } from "@/shared/db";
import { blocked } from "@/shared/do-not-contact";
import { TIME_ZONE } from "./companies";

export type CallRequest = { lead_id: string; company_name: string; contact_name: string; language: string | null; asked_at: Date; is_test: boolean; blocked: boolean };
export type Due = { lead_id: string; company_name: string; task_id: string | null; title: string; due_at: Date | null; late: boolean; blocked: boolean };

/** Fictional leads only count while there are no real ones. */
const campaigns = () => db("b0_console")`(
  select id from core.campaign c where active and (coalesce(config->>'is_sample', 'false') <> 'true' or not exists (
    select 1 from core.campaign r join core.lead l on l.campaign_id = r.id where r.active and coalesce(r.config->>'is_sample', 'false') <> 'true')))`;

/** People who agreed to an AI call in the lunch calculator and have not had a real conversation since. The outreach build decides the exact time. */
export async function listCalls(): Promise<CallRequest[]> {
  const sql = db("b0_console");
  return sql<CallRequest[]>`
    select r.*, b.company_id is not null as blocked from (
      select distinct on (e.lead_id) e.lead_id, v.company_id, v.company_name, k.full_name as contact_name, e.data->>'language' as language, e.time as asked_at, e.is_simulated as is_test
        from core.event e join core.v_lead v on v.lead_id = e.lead_id
        join core.v_contact k on k.id::text = e.data->>'contact_id' and 'phone' = any(k.consented_channels)
       where v.campaign_id in ${campaigns()} and e.type = 'inbound.submitted' and e.data->>'call_consent' = 'true'
         and coalesce((core.get_setting(v.campaign_id, 'outreach')->'call'->>'requests')::boolean, true)
       order by e.lead_id, e.time desc) r
      left join ${blocked(sql)} b on b.company_id = r.company_id
     where not exists (select 1 from core.event d where d.lead_id = r.lead_id and d.type = 'call.completed' and d.time > r.asked_at
                         and d.data->>'outcome' not in ('abandoned', 'no_conversation'))
     order by r.asked_at`;
}

/** Tasks and next steps that are late, due today or have no date. A next step that is also a task shows once. */
export async function listDue(): Promise<Due[]> {
  const sql = db("b0_console");
  return sql<Due[]>`
    select x.*, coalesce(x.due_at < now(), false) as late, b.company_id is not null as blocked from (
      select l.id as lead_id, l.company_id, c.name as company_name, t.id as task_id, t.title, t.due_at
        from core.task t join core.lead l on l.id = t.lead_id join core.company c on c.id = l.company_id
       where t.done_at is null and l.campaign_id in ${campaigns()}
      union all
      select l.id, l.company_id, c.name, null, l.next_step, l.next_step_at from core.lead l join core.company c on c.id = l.company_id
       where l.next_step is not null and l.next_step_at is not null and l.stage <> 'lost' and l.campaign_id in ${campaigns()}
         and not exists (select 1 from core.task t where t.lead_id = l.id and t.title = l.next_step)) x
      left join ${blocked(sql)} b on b.company_id = x.company_id
     where x.due_at is null or x.due_at < (date_trunc('day', now() at time zone ${TIME_ZONE}) + interval '1 day') at time zone ${TIME_ZONE}
     order by x.due_at nulls last, x.company_name`;
}
