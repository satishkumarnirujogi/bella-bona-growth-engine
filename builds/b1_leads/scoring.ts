// The whole scoring logic. Weights come from the "scoring" setting, signal points from core.vocab.
export type Weights = { size_fit: number; industry_fit: number; canteen_fit: number; signals: number; decision_maker: number };
export type Icp = {
  headcount_min: number;
  headcount_max: number | null;
  industries: string[];
  /** For companies with several sites: the share of all staff assumed to work at the one here. */
  hq_share?: number;
  /** Above this total, no share is assumed: the number on site stays unknown. */
  group_min?: number;
  signal_max_age_days?: number;
  /** Whom to look for first. Personas not listed come last. */
  persona_order?: string[];
};
/** A contact named on a job ad or a department page may not decide anything. */
export const vague = (role: string) => /ansprechpartner|contact|kontakt/i.test(role);

export type Part = { key: string; points: number; max: number; reason: string };
export type ScoreInput = {
  industry: string | null;
  headcount: { value: number; isEstimate: boolean } | null;
  groupTotal?: number | null;
  hasCanteen: boolean | null;
  lunchSolution: string | null;
  signals: { type: string; label: string; points: number; ageDays: number; undated: boolean }[];
  contact: { role: string; persona: string | null } | null;
};

export function score(input: ScoreInput, weights: Weights, icp: Icp): { total: number; parts: Part[] } {
  const parts: Part[] = [];
  const add = (key: keyof Weights, share: number, reason: string) =>
    parts.push({ key, points: Math.round(weights[key] * share * 10) / 10, max: weights[key], reason });

  const h = input.headcount;
  if (!h && input.groupTotal) add("size_fit", 0.4, `Group of ${input.groupTotal} people, number at this site not found`);
  else if (!h) add("size_fit", 0, "Headcount on site not found");
  else if (h.value < icp.headcount_min || (icp.headcount_max && h.value > icp.headcount_max))
    add("size_fit", 0, `${h.value} people on site is outside the target size`);
  else {
    // Mid-size sites are the sweet spot: enough daily orders, rarely a canteen of their own.
    const band = h.value < 2 * icp.headcount_min ? 0.7 : h.value <= 1000 ? 1 : 0.6;
    const why = band === 1 ? "ideal size" : band === 0.7 ? "at the small end" : "very large, slower to win";
    add("size_fit", band * (h.isEstimate ? 0.8 : 1), `${h.isEstimate ? "About " : ""}${h.value} people on site: ${why}${h.isEstimate ? " (estimate, 20% off)" : ""}`);
  }

  const fits = input.industry !== null && icp.industries.includes(input.industry);
  add("industry_fit", fits ? 1 : 0, fits ? `Target industry: ${input.industry}` : "Not a target industry");

  if (input.hasCanteen === true) add("canteen_fit", 0, "Has a canteen");
  else if (input.hasCanteen === false) add("canteen_fit", 1, "States that it has no canteen");
  else if (input.lunchSolution) add("canteen_fit", 0.8, `No canteen found, and lunch matters here: ${input.lunchSolution}`);
  else add("canteen_fit", 0.5, "No canteen found, but not confirmed");

  // The best proof of each type counts once. Full points up to 90 days, then half; undated also half.
  const maxAge = icp.signal_max_age_days ?? 540;
  const best = new Map<string, { points: number; label: string }>();
  for (const s of input.signals) {
    if (s.ageDays > maxAge) continue;
    const points = s.points * (s.undated || s.ageDays > 90 ? 0.5 : 1);
    if (points > (best.get(s.type)?.points ?? 0)) best.set(s.type, { points, label: s.label });
  }
  const sum = [...best.values()].reduce((n, s) => n + s.points, 0);
  const list = [...best.values()].map((s) => `${s.label} (${s.points})`).join(", ");
  add("signals", weights.signals ? Math.min(1, sum / weights.signals) : 0, list || "No buying signal found");

  const c = input.contact;
  if (!c) add("decision_maker", 0, "No named decision-maker found");
  else if (c.persona === "ceo" && (h?.value ?? input.groupTotal ?? 0) > 250)
    add("decision_maker", 0.5, `${c.role}: named, but rarely decides on lunch at this size`);
  else if (vague(c.role)) add("decision_maker", 0.5, `${c.role}: named, but the role is unclear`);
  else add("decision_maker", 1, `${c.role}: named on a public page`);

  return { total: Math.round(parts.reduce((n, p) => n + p.points, 0) * 10) / 10, parts };
}
