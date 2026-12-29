import type { TransactionSql } from "postgres";

const LEGAL = /\b(gmbh|co|kg|kgaa|ag|se|ug|mbh|ohg|gbr|ev|eg|holding|group|gruppe|deutschland|germany|haftungsbeschränkt|inc|ltd)\b/g;
/** Spellings of one company share a key: "DATEV eG" and "Datev". The lead engine compares names the same way. */
export function nameKey(name: string): string {
  const plain = name.replace(/\be\.\s?([GV])\b\.?/g, "e$1").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return plain.replace(LEGAL, " ").replace(/\s+/g, " ").trim() || plain;
}

export type Known = { id: string; name: string; domain: string | null; mail_domain: string | null; own: boolean };
export type Match = { id: string; by: "domain" | "name"; own: boolean };

/** The email domain decides first, also "mail.firma.de" for "firma.de" and the domain of a company's published address. Then the name. */
export function pickCompany(known: Known[], name: string, domain: string | null): Match | null {
  const covers = (site: string | null) => !!site && !!domain && (domain === site || domain.endsWith(`.${site}`));
  const byDomain = known.find((c) => covers(c.domain)) ?? known.find((c) => covers(c.mail_domain));
  if (byDomain) return { id: byDomain.id, by: "domain", own: byDomain.own };
  const key = nameKey(name);
  const byName = key.length > 1 ? known.find((c) => nameKey(c.name) === key) : undefined;
  return byName ? { id: byName.id, by: "name", own: byName.own } : null;
}

/** Looks among the companies of this city, those with a score first. `own` marks a company that this form created. */
export async function findCompany(tx: TransactionSql, campaignId: string, name: string, domain: string | null): Promise<Match | null> {
  const known = await tx<Known[]>`
    select co.id, co.name, co.domain, co.created_by = 'b4_inbound' as own,
           (select split_part(f.value #>> '{}', '@', 2) from core.v_company_fact f where f.company_id = co.id and f.key = 'general_email') as mail_domain
      from core.lead l join core.company co on co.id = l.company_id
     where l.campaign_id = ${campaignId} order by l.score desc nulls last, co.created_at`;
  return pickCompany(known, name, domain);
}
