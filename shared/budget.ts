import "server-only";
import { db, type Build } from "./db";
import { DEFAULTS, overLimit } from "./limits";

let checked = 0;

/**
 * Call this before every paid AI request. It adds up core.run over all builds, so one build cannot spend past the others.
 * A job books its cost when it ends, so jobs already running can go slightly over.
 */
export async function assertBudget(build: Build): Promise<void> {
  if (Date.now() - checked < 15_000) return; // one job makes many requests
  const [row] = await db(build)<{ usd: number; jobs: number; limits: Partial<typeof DEFAULTS> | null }[]>`
    select coalesce(sum(cost_usd), 0)::float as usd, count(*) filter (where started_at > now() - interval '1 hour')::int as jobs,
           core.get_setting(null, 'limits') as limits
      from core.run where started_at >= least(date_trunc('month', now()), now() - interval '1 hour')`;
  const problem = overLimit(row, row.limits);
  if (problem) throw new Error(problem);
  checked = Date.now();
}
