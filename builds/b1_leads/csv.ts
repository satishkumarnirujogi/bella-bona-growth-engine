import type { Sql } from "postgres";
import { loadCampaign } from "./engine";

export async function readLeads(sql: Sql, campaignId: string) {
  return sql`select l.company_id, l.rank::int, l.score::float, l.company_name, l.domain, l.website, co.street, co.postal_code, l.city, l.industry,
      l.facts, l.signals, l.score_breakdown, p.full_name, p.role_title, p.source_url as contact_source, b.number as batch, b.started_at as batch_at
    from core.v_lead l join core.company co on co.id = l.company_id
    left join lateral (select full_name, role_title, source_url from core.contact c
      where c.company_id = l.company_id and c.is_decision_maker order by c.created_at limit 1) p on true
    left join lateral (select b.number, r.started_at from b1_leads.candidate c join b1_leads.batch b on b.run_id = c.checked_run_id join core.run r on r.id = b.run_id
      where c.campaign_id = l.campaign_id and c.domain = l.domain order by c.status = 'qualified' desc, r.started_at limit 1) b on true
    where l.campaign_id = ${campaignId} and l.score is not null order by l.rank, l.company_name`;
}

export async function leadsCsv(sql: Sql, key: string): Promise<string> {
  const labels = new Map((await sql`select key, label from core.vocab where kind = 'signal_type'`).map((v) => [v.key, v.label]));
  const leads = await readLeads(sql, (await loadCampaign(sql, key)).id);
  const canteen = (v: unknown) => (v === true ? "yes" : v === false ? "no" : "not stated");
  const rows = leads.map((l) => ({
    rank: l.rank, score: l.score, company: l.company_name, website: l.website,
    address: [l.street, [l.postal_code, l.city].filter(Boolean).join(" ")].filter(Boolean).join(", "),
    industry: l.industry,
    headcount_onsite: l.facts.headcount_onsite?.value, headcount_is_estimate: l.facts.headcount_onsite?.is_estimate ? "yes" : "no",
    headcount_basis: l.facts.headcount_onsite?.note, headcount_source: l.facts.headcount_onsite?.source_url,
    canteen: canteen(l.facts.has_canteen?.value), lunch_solution: l.facts.lunch_solution?.value,
    decision_maker: l.full_name, decision_maker_role: l.role_title, decision_maker_source: l.contact_source,
    general_email: l.facts.general_email?.value, general_email_source: l.facts.general_email?.source_url,
    signal_types: [...new Set(l.signals.map((s: any) => labels.get(s.type) ?? s.type))].join("; "),
    signals: l.signals.map((s: any) => `${s.observed_at}: ${s.title} <${s.source_url}>`).join("\n"),
    batch: l.batch, found_on: l.batch_at?.toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" }),
    why: (l.score_breakdown ?? []).map((p: any) => `${p.key} ${p.points}/${p.max}: ${p.reason}`).join("\n"),
  }));
  if (!rows.length) return "";
  // Web text could start with "=" and run as a formula in a spreadsheet; the quote mark stops that.
  const cell = (v: unknown) => `"${String(v ?? "").replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
  return "\ufeff" + [Object.keys(rows[0]), ...rows.map((r) => Object.values(r))].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
