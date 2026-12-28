import "server-only";
import { totals } from "@/builds/b3_creative/gallery";
import { costCities, leadsOf, spending } from "@/builds/b0_console/costs";
import { batchCosts, companyCosts, searchCosts } from "@/builds/b1_leads/costs";
import { db } from "@/shared/db";
import type { Text } from "../language";

/** The free plan costs nothing. This is what its credits would cost on the smallest paid plan (firecrawl.dev/pricing, read on 28 December 2026). */
export const CREDIT_PLAN = { usd: 19, credits: 15_000 };
export const creditPrice = (credits: number) => (credits * CREDIT_PLAN.usd) / CREDIT_PLAN.credits;
/** The one-page plan for Nuremberg: ads, letters, tools and working time. An assumption, not a result. */
export const PLAN = { campaign: "nuremberg", eurPerLead: 363, eur: 7250, leads: 20 };

export const AREAS = { b1_leads: "Lead engine", b2_outreach: "Outreach", b3_creative: "Creative engine", b4_inbound: "Lead magnet", b0_console: "Console" } as const satisfies Record<string, Text>;

export async function loadCosts(wanted?: string) {
  const cities = await costCities();
  const city = cities.find((c) => c.key === wanted) ?? cities.find((c) => c.key === PLAN.campaign) ?? cities[0];
  if (!city) return null;
  const sql = db("b1_leads");
  const [runs, leads, batchRows, searches, found, ads] = await Promise.all([
    spending(city.id), leadsOf(city.id), batchCosts(sql, city.id), searchCosts(sql, city.id), companyCosts(sql, city.id), totals(city.id),
  ]);

  const batches = batchRows.map((b) => {
    const total = b.ai + creditPrice(b.credits);
    return { ...b, total, perCompany: b.kept ? total / b.kept : null };
  });
  // A company costs its own check plus an equal share of the rest: the searches, and the companies that were turned down.
  // So the companies of a batch always add up to the batch.
  const rest = new Map(batches.map((b) => {
    const own = found.filter((c) => c.run_id === b.run_id);
    const checks = own.reduce((sum, c) => sum + (c.ai ?? 0) + creditPrice(c.credits ?? 0), 0);
    return [b.run_id, own.length ? (b.total - checks) / own.length : 0];
  }));
  const leadOf = new Map(leads.filter((l) => l.domain).map((l) => [l.domain, l.lead_id]));
  const companies = found.map((c) => {
    const batch = batches.find((b) => b.run_id === c.run_id)!;
    const own = c.ai === null ? null : c.ai + creditPrice(c.credits ?? 0);
    const total = (own ?? 0) + rest.get(c.run_id)!;
    return { ...c, lead_id: leadOf.get(c.domain) ?? null, own, total, difference: own === null ? null : total - batch.perCompany! };
  });

  const areas = (Object.keys(AREAS) as (keyof typeof AREAS)[]).map((build) => {
    const rows = runs.filter((r) => r.build === build);
    const sum = (key: "ai" | "credits" | "jobs") => rows.reduce((n, r) => n + r[key], 0);
    // Ads made outside the app and loaded later bring their cost with them, without a job.
    const ai = build === "b3_creative" ? ads.cost : sum("ai");
    return { build, jobs: sum("jobs"), ai, credits: sum("credits"), total: ai + creditPrice(sum("credits")) };
  }).filter((a) => a.jobs || a.total);
  const days = [...new Set(runs.map((r) => r.day))].map((day) => {
    const rows = runs.filter((r) => r.day === day);
    const ai = rows.reduce((n, r) => n + r.ai, 0), credits = rows.reduce((n, r) => n + r.credits, 0);
    return { day, ai, credits, total: ai + creditPrice(credits) };
  });
  const ai = areas.reduce((n, a) => n + a.ai, 0), credits = areas.reduce((n, a) => n + a.credits, 0);
  const engine = areas.find((a) => a.build === "b1_leads")?.total ?? 0;
  const qualified = leads.filter((l) => ["qualified", "booked"].includes(l.stage)).length;
  return {
    city, cities, batches, companies, areas, days,
    searches: searches.map((s) => ({ ...s, total: s.ai + creditPrice(s.credits) })),
    ai, credits, saved: creditPrice(credits), estimated: batches.some((b) => b.estimated), qualified,
    perCompany: companies.length ? engine / companies.length : null, perQualified: qualified ? (ai + creditPrice(credits)) / qualified : null,
    searchCount: batches.reduce((n, b) => n + b.searches, 0),
  };
}
export type Costs = NonNullable<Awaited<ReturnType<typeof loadCosts>>>;
