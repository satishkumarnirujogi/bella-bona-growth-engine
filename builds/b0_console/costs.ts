import "server-only";
import { db } from "@/shared/db";
import { TIME_ZONE } from "./companies";

export type City = { id: string; key: string; city: string; is_sample: boolean };
/** Real cities first. The sample city only shows while there is no other. */
export async function costCities(): Promise<City[]> {
  const all = await db("b0_console")<City[]>`
    select id, key, city, coalesce(config->>'is_sample', 'false') = 'true' as is_sample from core.campaign where active order by city`;
  const real = all.filter((c) => !c.is_sample);
  return real.length ? real : all;
}

/** What every automated job cost, by day. A draft that was loaded by hand carries no build name, but it is outreach. */
export const spending = (campaign: string) => db("b0_console")<{ day: string; build: string; kind: string; jobs: number; ai: number; credits: number }[]>`
  select to_char(started_at at time zone ${TIME_ZONE}, 'YYYY-MM-DD') as day, case when build like 'b_\\_%' then build else 'b2_outreach' end as build, kind,
    count(*)::int as jobs, sum(cost_usd)::float as ai, coalesce(sum((stats->>'credits')::numeric), 0)::float as credits
  from core.run where campaign_id = ${campaign} group by 1, 2, 3 order by 1, 2, 3`;

export const leadsOf = (campaign: string) => db("b0_console")<{ lead_id: string; domain: string | null; stage: string }[]>`
  select lead_id, domain, stage from core.v_lead where campaign_id = ${campaign}`;
