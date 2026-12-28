import "server-only";
import { db } from "@/shared/db";
import { BLOCKED, blocked } from "@/shared/do-not-contact";

/** Why a draft was written, taken from the facts it says it used. "gone" means that our data no longer holds it. */
export type Reason = { kind: "news" | "fact" | "basic" | "gone"; label: string; value: string | number | boolean | null; is_estimate: boolean; source_url: string | null; seen: string | null };
export type Pending = { id: string; subject_type: string; subject_id: string; title: string; preview: Record<string, unknown>; reasons: Reason[] };
export type Group = { key: string; title: string; items: Pending[]; lead_id: string | null; email: string | null; linkedin: string | null };

type Known = {
  industry: string | null; city: string | null; facts: Record<string, { value: unknown; is_estimate: boolean; source_url: string | null }> | null;
  signals: { type: string; title: string; source_url: string; seen: string }[];
};
type Row = Omit<Pending, "reasons"> & Known & { lead_id: string | null; company: string | null };

/** Waiting drafts, grouped by company, best first. Only the newest version of a draft counts: an edited draft asks again. */
export async function listPending(): Promise<{ groups: Group[]; hidden: number }> {
  const sql = db("b0_console");
  const rows = await sql<(Row & { blocked: boolean })[]>`
    select a.id, a.title, a.preview, a.lead_id, a.subject_type, a.subject_id, v.company_name as company, v.industry, v.city, v.facts, b.company_id is not null as blocked,
           coalesce((select jsonb_agg(jsonb_build_object('type', s.type, 'title', s.title, 'source_url', s.source_url, 'seen', s.observed_at) order by s.observed_at desc)
              from core.signal s where s.company_id = v.company_id and coalesce(s.data->>'undated', 'false') <> 'true' and s.observed_at >= current_date
                - coalesce((core.get_setting(v.campaign_id, 'icp')->>'signal_max_age_days')::int, 540)), '[]') as signals
      from (select distinct on (subject_type, subject_id) * from core.approval order by subject_type, subject_id, created_at desc) a
      left join core.v_lead v on v.lead_id = a.lead_id
      left join ${blocked(sql)} b on b.company_id = v.company_id
     where a.status = 'pending' order by v.score desc nulls last, a.lead_id, a.title`;
  const labels = new Map((await sql<{ ref: string; label: string }[]>`
    select case kind when 'fact_key' then 'fact:' else 'signal:' end || key as ref, label from core.vocab where kind in ('fact_key', 'signal_type')`).map((r) => [r.ref, r.label]));
  const groups = new Map<string, Group>();
  for (const row of rows) {
    if (row.blocked) continue;
    const { id, title, preview, lead_id, company, subject_type, subject_id } = row;
    const key = lead_id ?? subject_type;
    const text = (name: string) => { const value = row.facts?.[name]?.value; return typeof value === "string" ? value : null; };
    if (!groups.has(key)) groups.set(key, { key, title: company ?? `Drafts of type ${subject_type}`, items: [], lead_id, email: text("general_email"), linkedin: text("linkedin_page") });
    groups.get(key)!.items.push({ id, subject_type, subject_id, title, preview, reasons: Array.isArray(preview.based_on) ? reasonsFor(preview.based_on.map(String), row, labels) : [] });
  }
  return { groups: [...groups.values()], hidden: rows.filter((r) => r.blocked).length };
}

const ORDER = { news: 0, fact: 1, basic: 2, gone: 3 };

/** Turns "signal:office_move" into the headline and the page it came from. News first, because that is the reason to write today. */
function reasonsFor(refs: string[], known: Known, labels: Map<string, string>): Reason[] {
  return refs.flatMap((ref): Reason[] => {
    const none = { value: null, is_estimate: false, source_url: null, seen: null };
    if (ref === "industry") return [{ ...none, kind: known.industry ? "basic" : "gone", label: "Industry", value: known.industry }];
    if (ref === "city") return [{ ...none, kind: known.city ? "basic" : "gone", label: "Location", value: known.city }];
    const label = labels.get(ref) ?? ref;
    const [kind, key] = [ref.slice(0, ref.indexOf(":")), ref.slice(ref.indexOf(":") + 1)];
    if (kind === "signal") {
      const found = known.signals.filter((s) => s.type === key);
      return found.length ? found.map((s) => ({ kind: "news", label, value: s.title, is_estimate: false, source_url: s.source_url, seen: s.seen })) : [{ ...none, kind: "gone", label }];
    }
    const fact = known.facts?.[key];
    const value = fact?.value ?? null;
    if (value === null) return [{ ...none, kind: "gone", label }];
    return [{ ...none, kind: "fact", label, value: ["string", "number", "boolean"].includes(typeof value) ? (value as Reason["value"]) : JSON.stringify(value), is_estimate: fact?.is_estimate ?? false, source_url: fact?.source_url ?? null }];
  }).sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
}

/** Records the decision and tells the other builds, together or not at all. */
export async function decide(ids: string[], status: "approved" | "rejected", decidedBy: string, note: string | null): Promise<void> {
  const sql = db("b0_console");
  await sql.begin(async (tx) => {
    if (status === "approved") {
      const [found] = await tx`select 1 from core.approval a join core.lead l on l.id = a.lead_id join ${blocked(sql)} b on b.company_id = l.company_id where a.id in ${tx(ids)} limit 1`;
      if (found) throw new Error(BLOCKED);
    }
    const decided = await tx<{ id: string; lead_id: string | null; campaign_id: string | null }[]>`
      update core.approval a set status = ${status}, decided_by = ${decidedBy}, decided_at = now(), note = ${note}
       where a.id in ${tx(ids)} and a.status = 'pending'
      returning a.id, a.lead_id, (select campaign_id from core.lead where id = a.lead_id) as campaign_id`;
    for (const row of decided) {
      await tx`insert into core.event (type, campaign_id, lead_id, summary, data) values ('approval.decided', ${row.campaign_id}, ${row.lead_id},
        ${status === "approved" ? "Draft approved" : "Draft rejected"}, ${tx.json({ approval_id: row.id, status })})`;
    }
  });
}
