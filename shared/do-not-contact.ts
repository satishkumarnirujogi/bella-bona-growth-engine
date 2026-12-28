import "server-only";
import type { Sql } from "postgres";

/** One line of the "do_not_contact" setting. It names companies, never people, because every build can read settings. */
export type Entry = { id: string; name: string; domain: string | null; reason: string; added_at: string };

/**
 * The companies nobody may contact, for `join ${blocked(sql)} b on b.company_id = ...`:
 * everything on the list, and every company that said no in any city.
 * A web address also covers its subdomains. The name only decides when one side has no web address.
 */
export const blocked = (sql: Sql) => sql`(
  select distinct on (company_id) company_id, reason, entry_id, city from (
    select c.id as company_id, e->>'reason' as reason, e->>'id' as entry_id, null::text as city
      from core.setting s cross join lateral jsonb_array_elements(s.value) e
      join core.company c on case when e->>'domain' is null or c.domain is null then lower(btrim(c.name)) = lower(btrim(e->>'name'))
        else c.domain = e->>'domain' or right(c.domain, length(e->>'domain') + 1) = '.' || (e->>'domain') end
     where s.key = 'do_not_contact' and s.campaign_id is null
    union all
    select l.company_id, 'said_no', null, ca.city from core.lead l join core.campaign ca on ca.id = l.campaign_id where l.stage = 'lost'
  ) x order by company_id, entry_id nulls last, city)`;

export const BLOCKED = "This company is on the do-not-contact list";

/** Call this before anything is written to, or said to, a company. */
export async function assertMayContact(sql: Sql, leadId: string): Promise<void> {
  const [found] = await sql`select 1 from core.lead l join ${blocked(sql)} b on b.company_id = l.company_id where l.id = ${leadId}`;
  if (found) throw new Error(BLOCKED);
}
