import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/shared/db";
import { blocked, type Entry } from "@/shared/do-not-contact";

export const REASONS = { asked: "Asked not to be contacted", customer: "Already a customer", competitor: "Competitor", other: "Other reason", said_no: "Said no or not a fit" } as const;
export const reasonLabel = (key: string) => REASONS[key as keyof typeof REASONS] ?? key;
export const PICKABLE = ["asked", "customer", "competitor", "other"] as const;

export type Block = { reason: string; entry_id: string | null; city: string | null };
type Company = { lead_id: string | null; company_name: string };

const sql = () => db("b0_console");

export async function loadList(): Promise<{ entries: (Entry & { companies: Company[] })[]; saidNo: (Company & { city: string })[] }> {
  const [row] = await sql()<{ value: Entry[] }[]>`select value from core.setting where key = 'do_not_contact' and campaign_id is null`;
  const matches = await sql()<(Company & Block)[]>`
    select b.reason, b.entry_id, b.city, c.name as company_name,
           (select l.id from core.lead l where l.company_id = c.id order by l.stage = 'lost' desc, l.created_at desc limit 1) as lead_id
      from ${blocked(sql())} b join core.company c on c.id = b.company_id order by c.name`;
  return {
    entries: (row?.value ?? []).map((e) => ({ ...e, companies: matches.filter((m) => m.entry_id === e.id) })).reverse(),
    saidNo: matches.filter((m) => !m.entry_id).map((m) => ({ ...m, city: m.city! })),
  };
}

export async function blockOf(companyId: string): Promise<Block | null> {
  const [found] = await sql()<Block[]>`select reason, entry_id, city from ${blocked(sql())} b where company_id = ${companyId}`;
  return found ?? null;
}

/** "https://www.acme.de/kontakt", "info@acme.de" and "acme.de" all mean acme.de. Null if it is none of these. */
export function toDomain(text: string): string | null {
  try {
    const { hostname } = new URL(`http://${text.trim().replace(/^[a-z]+:\/\//i, "").replace(/^[^/]*@/, "")}`);
    const domain = hostname.replace(/^www\./, "").replace(/\.$/, "");
    return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]+$/.test(domain) ? domain : null;
  } catch {
    return null;
  }
}

export async function addEntry({ name, domain, reason }: { name: string; domain: string | null; reason: string }): Promise<void> {
  const db = sql();
  const entry: Entry = { id: randomUUID(), name, domain, reason, added_at: new Date().toISOString() };
  // Added in one statement, so two people can add at the same time. The same company is not listed twice.
  await db`insert into core.setting as s (key, value) values ('do_not_contact', ${db.json([entry])})
    on conflict (campaign_id, key) do update set value = s.value || excluded.value
     where not s.value @> ${db.json([domain ? { domain } : { name }])}`;
}

export async function addCompany(leadId: string, reason: string): Promise<void> {
  const [company] = await sql()<{ name: string; domain: string | null }[]>`
    select c.name, c.domain from core.company c join core.lead l on l.company_id = c.id where l.id = ${leadId}`;
  if (!company) throw new Error("Company not found");
  await addEntry({ ...company, reason });
}

export async function removeEntry(id: string): Promise<void> {
  await sql()`update core.setting set value = coalesce((select jsonb_agg(e order by n) from jsonb_array_elements(value) with ordinality x(e, n) where e->>'id' <> ${id}), '[]')
    where key = 'do_not_contact' and campaign_id is null`;
}
