import "server-only";
import { createHash } from "node:crypto";
import { checkText, overlap } from "./check";
import { brandFacts, loadContext, sql, type Format, type Platform } from "./config";
import { groupBy, judge, readResults, type Judged, type Result } from "./results";
import { pickSlots, type Past } from "./slots";
import { writeHooks, type Slot } from "./write";

/** Everything made so far with its ad results. Real results replace simulated ones as soon as there are any. */
export async function loadResults(campaignId: string): Promise<{ simulated: boolean; ads: Judged[]; byAngle: ReturnType<typeof groupBy>; byPersona: ReturnType<typeof groupBy> } | null> {
  const db = sql();
  const [{ real, any }] = await db<{ real: boolean; any: boolean }[]>`
    select coalesce(bool_or(not is_simulated), false) as real, count(*) > 0 as any from core.metric
     where campaign_id = ${campaignId} and subject_type = 'creative' and metric = 'impressions'`;
  if (!any) return null;
  const rows = await db<Result[]>`
    select c.key, b.angle, b.persona, b.format, b.platform, b.hook,
           coalesce(sum(m.value) filter (where m.metric = 'impressions'), 0)::float as impressions,
           coalesce(sum(m.value) filter (where m.metric = 'clicks'), 0)::float as clicks,
           coalesce(sum(m.value) filter (where m.metric = 'leads'), 0)::float as leads,
           coalesce(sum(m.value) filter (where m.metric = 'spend_eur'), 0)::float as spend
      from b3_creative.creative c join b3_creative.brief b on b.id = c.brief_id
      join core.metric m on m.subject_type = 'creative' and m.subject_key = c.key and m.campaign_id = b.campaign_id and m.is_simulated = ${!real}
     where b.campaign_id = ${campaignId} group by c.key, b.id`;
  return { simulated: !real, ads: judge(rows), byAngle: groupBy(rows, "angle"), byPersona: groupBy(rows, "persona") };
}

export type Wish = { count: number; persona?: string; format?: Format; angle?: string; platform?: Platform; hook?: string; /** Ads per reader. Must add up to count. */ readers?: Record<string, number> };

/** Writes the briefs of a new batch. Making the ads is a separate step per brief, because it takes minutes. */
export async function planBatch(campaignId: string, wish: Wish): Promise<{ batch: string; briefs: string[] }> {
  if (!Number.isInteger(wish.count) || wish.count < 1 || wish.count > 60) throw new Error("A batch has 1 to 60 ads");
  const shares = Object.values(wish.readers ?? {});
  if (wish.readers && (shares.some((n) => !Number.isInteger(n) || n < 0) || shares.reduce((a, b) => a + b, 0) !== wish.count)) {
    throw new Error("The ads per reader must add up to the size of the batch");
  }
  const db = sql();
  const ctx = await loadContext(campaignId);
  const [past, results] = await Promise.all([
    db<Past[]>`select '' as key, angle, persona, format, platform, hook from b3_creative.brief where campaign_id = ${campaignId} order by created_at desc limit 200`,
    loadResults(campaignId),
  ]);
  const wanted = <T extends { key: string }>(all: T[], key: string | undefined, what: string) => {
    const found = key ? all.filter((x) => x.key === key) : all;
    if (!found.length) throw new Error(`This ${what} does not exist`);
    return found;
  };
  for (const key of Object.keys(wish.readers ?? {})) wanted(ctx.personas, key, "persona");
  const slots: Slot[] = pickSlots({
    count: wish.count, kit: ctx.kit, past,
    angles: wanted(ctx.angles, wish.angle, "angle"), personas: wanted(ctx.personas, wish.persona, "persona"),
    formats: wish.format && [wish.format], readers: wish.readers,
    // A specific wish is not a test of winners.
    winners: wish.angle || wish.persona || wish.format ? [] : (results?.ads.filter((a) => a.verdict === "winner" && (!wish.platform || a.platform === wish.platform)) ?? []),
  });
  if (wish.platform) for (const slot of slots) slot.platform = wish.platform;

  const [run] = await db<{ id: string }[]>`insert into core.run (campaign_id, kind) values (${campaignId}, 'plan') returning id`;
  let cost = 0;
  try {
    let hooks: string[];
    if (wish.hook && wish.count === 1) hooks = [wish.hook];
    else {
      const used = past.map((p) => p.hook);
      const answer = await writeHooks(ctx, slots, used.slice(0, 60));
      cost = answer.costUsd;
      hooks = answer.value;
      // Two hooks with mostly the same words are one idea, and a hook must keep the same rules as the ad. Ask again for those only.
      const redo = hooks.map((_, i) => i).filter((i) => [...hooks.slice(0, i), ...used].some((other) => overlap(hooks[i], other) > 0.8)
        || checkText([hooks[i]], brandFacts(ctx), ctx.kit.allowed_numbers).some((c) => !c.passed));
      if (redo.length) {
        const again = await writeHooks(ctx, redo.map((i) => slots[i]), [...hooks, ...used].slice(0, 90));
        cost += again.costUsd;
        redo.forEach((i, n) => { hooks[i] = again.value[n]; });
      }
    }
    return await db.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext(${campaignId}))`; // two batches started together get two numbers
      const [{ batch }] = await tx<{ batch: string }[]>`select 'batch-' || lpad((count(distinct batch) + 1)::text, 2, '0') as batch from b3_creative.brief where campaign_id = ${campaignId}`;
      const briefs: string[] = [];
      for (const [i, s] of slots.entries()) {
        const [row] = await tx<{ id: string }[]>`
          insert into b3_creative.brief (campaign_id, batch, persona, angle, hook, format, platform, inspired_by)
          values (${campaignId}, ${batch}, ${s.persona.key}, ${s.angle.key}, ${hooks[i]}, ${s.format}, ${s.platform}, ${s.winner?.key ?? null}) returning id`;
        briefs.push(row.id);
      }
      await tx`update core.run set status = 'done', finished_at = now(), cost_usd = ${cost}, stats = ${tx.json({ batch, briefs: briefs.length })} where id = ${run.id}`;
      return { batch, briefs };
    });
  } catch (error) {
    await db`update core.run set status = 'failed', finished_at = now(), cost_usd = ${cost}, error = ${String(error).slice(0, 500)} where id = ${run.id}`;
    throw error;
  }
}

/** Briefs without a finished ad, for example because a browser tab was closed halfway. */
export async function openBriefs(campaignId: string): Promise<string[]> {
  const rows = await sql()<{ id: string }[]>`
    select b.id from b3_creative.brief b where b.campaign_id = ${campaignId}
       and not exists (select 1 from b3_creative.creative c where c.brief_id = b.id) order by b.created_at, b.id`;
  return rows.map((r) => r.id);
}

export async function saveResults(campaignId: string, csv: string): Promise<number> {
  const rows = readResults(csv);
  const db = sql();
  const known = new Set((await db<{ key: string }[]>`select c.key from b3_creative.creative c join b3_creative.brief b on b.id = c.brief_id where b.campaign_id = ${campaignId}`).map((r) => r.key));
  const strange = rows.find((r) => !known.has(r.key));
  if (strange) throw new Error(`There is no ad called "${strange.key}" in this city`);
  await db.begin(async (tx) => {
    for (const r of rows) await saveMetric(tx, campaignId, r.key, r.metric, r.value, r.day, false);
  });
  return new Set(rows.map((r) => r.key)).size;
}

type Tx = Parameters<Parameters<ReturnType<typeof sql>["begin"]>[1]>[0];
const saveMetric = (tx: Tx, campaignId: string, key: string, metric: string, value: number, day: string, simulated: boolean) => tx`
  insert into core.metric (campaign_id, subject_type, subject_key, metric, value, day, is_simulated)
  values (${campaignId}, 'creative', ${key}, ${metric}, ${value}, ${day}, ${simulated})
  on conflict (campaign_id, subject_type, subject_key, metric, day, is_simulated) do update set value = excluded.value`;

/** Invented numbers for one week, marked as simulated. They show how the engine learns, not how the ads would do. */
export async function simulateWeek(campaignId: string): Promise<number> {
  const db = sql();
  const ads = await db<{ key: string; angle: string; persona: string; format: Format }[]>`
    select c.key, b.angle, b.persona, b.format from b3_creative.creative c join b3_creative.brief b on b.id = c.brief_id
     where b.campaign_id = ${campaignId} and c.qc_status = 'passed'`;
  // Steady pseudo-random numbers: the same ad always gets the same luck.
  const luck = (seed: string) => createHash("sha256").update(seed).digest().readUInt32BE(0) / 2 ** 32;
  const day = new Date().toISOString().slice(0, 10);
  await db.begin(async (tx) => {
    for (const ad of ads) {
      const rate = 0.008 * (0.5 + 1.1 * luck(`angle:${ad.angle}`)) * (0.8 + 0.4 * luck(`persona:${ad.persona}`)) * (0.75 + 0.5 * luck(ad.key));
      const impressions = Math.round(2500 + 3500 * luck(`reach:${ad.key}`));
      const clicks = Math.round(impressions * rate);
      const numbers = { impressions, clicks, spend_eur: Math.round(impressions * 1.8) / 100, leads: Math.round(clicks * 0.06 * (0.5 + luck(`lead:${ad.key}`))) };
      for (const [metric, value] of Object.entries(numbers)) await saveMetric(tx, campaignId, ad.key, metric, value, day, true);
    }
  });
  return ads.length;
}
