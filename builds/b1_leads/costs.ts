import type { Sql } from "postgres";

export type BatchCost = { run_id: string; number: number; started_at: Date; keywords: string; status: string; ai: number; credits: number; estimated: boolean; searches: number; kept: number; exact: boolean };
export type SearchCost = { batch: number | null; query: string; at: Date; ai: number; credits: number; found: number };
/** `ai` and `credits` are what checking this company took, or null when the batch ran before that was recorded. */
export type CompanyCost = { name: string; domain: string | null; run_id: string; batch: number; ai: number | null; credits: number | null };

export const batchCosts = (sql: Sql, campaign: string) => sql<BatchCost[]>`
  select b.run_id, b.number, r.started_at, b.keywords, r.status, r.cost_usd::float as ai, coalesce((r.stats->>'credits')::float, 0) as credits,
    coalesce((r.stats->>'credits_estimated')::boolean, false) as estimated, coalesce((r.stats->>'searches')::int, 0) as searches,
    (select count(*)::int from b1_leads.candidate c where c.checked_run_id = b.run_id and c.status = 'qualified') as kept,
    exists (select 1 from b1_leads.cost_entry e where e.run_id = b.run_id) as exact
  from b1_leads.batch b join core.run r on r.id = b.run_id where b.campaign_id = ${campaign} order by b.number`;

export const searchCosts = (sql: Sql, campaign: string) => sql<SearchCost[]>`
  select b.number as batch, e.item as query, e.created_at as at, e.cost_usd::float as ai, e.credits::float, e.found
  from b1_leads.cost_entry e join core.run r on r.id = e.run_id left join b1_leads.batch b on b.run_id = e.run_id
  where r.campaign_id = ${campaign} and e.kind = 'search' order by e.created_at, e.item`;

/** Every company on the list, in the batch that found it good enough. */
export const companyCosts = (sql: Sql, campaign: string) => sql<CompanyCost[]>`
  select c.name, c.domain, b.run_id, b.number as batch, e.cost_usd::float as ai, e.credits::float
  from b1_leads.candidate c join b1_leads.batch b on b.run_id = c.checked_run_id
    left join b1_leads.cost_entry e on e.run_id = b.run_id and e.kind = 'company' and e.item = c.id::text
  where c.campaign_id = ${campaign} and c.status = 'qualified' order by b.number desc, lower(c.name)`;
