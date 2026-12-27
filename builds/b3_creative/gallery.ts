import "server-only";
import type { Check } from "./check";
import { sql } from "./config";
import type { Brief, Copy } from "./write";

export type Ad = Pick<Brief, "batch" | "persona" | "angle" | "hook" | "format" | "platform" | "inspired_by"> & {
  key: string; brief_id: string; campaign_id: string; copy: Copy; asset_paths: string[]; qc_status: string; qc_report: Check[]; made_by: string; cost_usd: number;
  persona_label: string; angle_label: string; approval: "pending" | "approved" | "rejected" | null; note: string | null; is_latest: boolean;
};

export async function listAds(where: { campaignId: string } | { key: string }): Promise<Ad[]> {
  const db = sql();
  return db<Ad[]>`
    select c.key, c.brief_id, c.copy, c.asset_paths, c.qc_status, c.qc_report, c.made_by, c.cost_usd::float as cost_usd,
           b.campaign_id, b.batch, b.persona, b.angle, b.hook, b.format, b.platform, b.inspired_by,
           coalesce(p.label, b.persona) as persona_label, coalesce(g.label, b.angle) as angle_label, a.status as approval, a.note,
           c.id = (select id from b3_creative.creative where brief_id = b.id order by created_at desc limit 1) as is_latest
      from b3_creative.creative c join b3_creative.brief b on b.id = c.brief_id
      left join core.vocab p on p.kind = 'persona' and p.key = b.persona
      left join b3_creative.angle g on g.key = b.angle
      left join core.approval a on a.subject_type = 'creative' and a.subject_id = c.id and a.content_hash = c.content_hash
     where ${"key" in where ? db`c.key = ${where.key}` : db`b.campaign_id = ${where.campaignId}`}
     order by b.batch desc, c.created_at desc`;
}

export async function totals(campaignId: string): Promise<{ cost: number; open: number }> {
  const [row] = await sql()<{ cost: number; open: number }[]>`
    select greatest( -- runs include failed attempts, but an imported ad brings only its own cost
             (select coalesce(sum(cost_usd), 0)::float from core.v_build_cost where build = 'b3_creative' and campaign_id = ${campaignId}),
             (select coalesce(sum(c.cost_usd), 0)::float from b3_creative.creative c join b3_creative.brief b on b.id = c.brief_id where b.campaign_id = ${campaignId})) as cost,
           (select count(*)::int from b3_creative.brief b where b.campaign_id = ${campaignId} and not exists (select 1 from b3_creative.creative c where c.brief_id = b.id)) as open`;
  return row;
}
