export const DEFAULTS = { ai_usd_per_month: 15, ai_jobs_per_hour: 200 };

/** What to say when the limits in the "limits" setting are used up, or null. */
export function overLimit(used: { usd: number; jobs: number }, limits: Partial<typeof DEFAULTS> | null): string | null {
  const max = { ...DEFAULTS, ...limits };
  if (used.usd >= max.ai_usd_per_month) return "The monthly AI budget is used up. Raise it in the limits setting, or wait until next month.";
  if (used.jobs >= max.ai_jobs_per_hour) return "Too many AI jobs in the last hour. Please try again later.";
  return null;
}
