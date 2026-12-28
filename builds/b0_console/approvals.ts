import "server-only";
import { db } from "@/shared/db";

export type Pending = { id: string; subject_type: string; title: string; preview: Record<string, unknown> };
export type Group = { key: string; title: string; items: Pending[]; lead_id: string | null; email: string | null; linkedin: string | null };

/** Waiting drafts, grouped by company. Only the newest version of a draft counts: an edited draft asks again. */
export async function listPending(): Promise<Group[]> {
  const rows = await db("b0_console")<(Pending & { lead_id: string | null; company: string | null; email: string | null; linkedin: string | null })[]>`
    select a.id, a.title, a.preview, a.lead_id, a.subject_type, v.company_name as company, v.facts->'general_email'->>'value' as email, v.facts->'linkedin_page'->>'value' as linkedin
      from (select distinct on (subject_type, subject_id) * from core.approval order by subject_type, subject_id, created_at desc) a
      left join core.v_lead v on v.lead_id = a.lead_id
     where a.status = 'pending' order by v.score desc nulls last, a.lead_id, a.title`;
  const groups = new Map<string, Group>();
  for (const { id, title, preview, lead_id, company, email, linkedin, subject_type } of rows) {
    const key = lead_id ?? subject_type;
    if (!groups.has(key)) groups.set(key, { key, title: company ?? `Drafts of type ${subject_type}`, items: [], lead_id, email, linkedin });
    groups.get(key)!.items.push({ id, subject_type, title, preview });
  }
  return [...groups.values()];
}

/** Records the decision and tells the other builds, together or not at all. */
export async function decide(ids: string[], status: "approved" | "rejected", decidedBy: string, note: string | null): Promise<void> {
  await db("b0_console").begin(async (tx) => {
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
