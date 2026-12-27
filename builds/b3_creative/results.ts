import type { Past } from "./slots";

export type Numbers = { impressions: number; clicks: number; leads: number; spend: number };
export type Result = Past & Numbers;
export type Verdict = "winner" | "stop" | "wait";
export type Judged = Result & { ctr: number; chance: number; verdict: Verdict };

const MIN_IMPRESSIONS = 1000;
const PRIOR = 1000; // every ad starts as an average one with this many impressions

/** Chance, 0 to 1, that a normal value lies below z. */
const normal = (z: number) => {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = 0.3989423 * Math.exp((-z * z) / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - tail : tail;
};

/**
 * Compares each ad with the average of all others by click rate, because clicks arrive in days and leads in weeks.
 * An ad is a winner only if it is better with at least 90% certainty, so a lucky first day does not win.
 */
export function judge(results: Result[]): Judged[] {
  const all = results.reduce((sum, r) => ({ impressions: sum.impressions + r.impressions, clicks: sum.clicks + r.clicks }), { impressions: 0, clicks: 0 });
  return results.map((r) => {
    const others = { n: all.impressions - r.impressions, clicks: all.clicks - r.clicks };
    const average = others.n > 0 ? others.clicks / others.n : 0;
    const n = r.impressions + PRIOR;
    const rate = (r.clicks + average * PRIOR) / n;
    const spread = Math.sqrt((rate * (1 - rate)) / n + (average * (1 - average)) / Math.max(others.n, 1));
    const chance = others.n > 0 && spread > 0 ? normal((rate - average) / spread) : 0.5;
    const verdict: Verdict = r.impressions < MIN_IMPRESSIONS ? "wait" : chance >= 0.9 ? "winner" : chance <= 0.1 ? "stop" : "wait";
    return { ...r, ctr: r.impressions ? r.clicks / r.impressions : 0, chance, verdict };
  }).sort((a, b) => b.chance - a.chance);
}

/** The same numbers added up by angle, persona or format. */
export function groupBy(results: Result[], by: "angle" | "persona" | "format"): (Numbers & { name: string; ads: number })[] {
  const groups = new Map<string, Numbers & { name: string; ads: number }>();
  for (const r of results) {
    const g = groups.get(r[by]) ?? { name: r[by], ads: 0, impressions: 0, clicks: 0, leads: 0, spend: 0 };
    g.ads++; g.impressions += r.impressions; g.clicks += r.clicks; g.leads += r.leads; g.spend += r.spend;
    groups.set(r[by], g);
  }
  return [...groups.values()].sort((a, b) => b.clicks / (b.impressions || 1) - a.clicks / (a.impressions || 1));
}

/** Reads a results file: creative_key, day, impressions, clicks, spend_eur, leads. The ad platforms export the first as utm_content. */
export function readResults(csv: string): { key: string; day: string; metric: string; value: number }[] {
  const [head, ...rows] = csv.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const separator = head.includes(";") ? ";" : head.includes("\t") ? "\t" : ",";
  const cells = (row: string) => row.split(separator).map((c) => c.trim().replace(/^"|"$/g, ""));
  const names = cells(head).map((n) => (n === "utm_content" ? "creative_key" : n));
  for (const needed of ["creative_key", "day", "impressions", "clicks"]) if (!names.includes(needed)) throw new Error(`The column "${needed}" is missing`);
  return rows.filter((r) => r.trim()).flatMap((row, i) => {
    const line = Object.fromEntries(cells(row).map((c, n) => [names[n], c]));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(line.day)) throw new Error(`Line ${i + 2}: the day must look like 2027-01-31`);
    return ["impressions", "clicks", "spend_eur", "leads"].filter((m) => line[m]).map((metric) => {
      const value = Number(separator === ";" ? line[metric].replace(",", ".") : line[metric]);
      if (!Number.isFinite(value) || value < 0) throw new Error(`Line ${i + 2}: "${line[metric]}" is not a number`);
      return { key: line.creative_key, day: line.day, metric, value };
    });
  });
}
