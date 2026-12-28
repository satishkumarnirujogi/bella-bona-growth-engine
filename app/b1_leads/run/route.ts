import { db } from "@/shared/db";
import { requireStaff } from "@/shared/require-staff";
import { rescore, startRun, step } from "@/builds/b1_leads/engine";
import { pickProviders } from "@/builds/b1_leads/providers";

export const maxDuration = 300;

// POST ?campaign=nuremberg                   does the next step of the open run
// POST ?campaign=nuremberg&every_days=7      for a scheduler: starts a batch if the last one is that old, then does a step.
//                                            &companies=8&credits=100 limit it; these are the defaults
// POST ?campaign=nuremberg&action=rescore    scores again from saved data
export async function POST(request: Request) {
  await requireStaff();
  // Browsers send the password by themselves, so refuse calls made by other websites.
  if (!["same-origin", "none", null].includes(request.headers.get("sec-fetch-site"))) return new Response("Forbidden", { status: 403 });
  const params = new URL(request.url).searchParams;
  const campaign = params.get("campaign") ?? "";
  const sql = db("b1_leads");
  try {
    if (params.get("action") === "rescore") return Response.json({ done: true, message: `${await rescore(sql, campaign)} companies scored` });
    const [last] = await sql`select r.status, extract(epoch from now() - r.started_at)::float / 86400 as days
      from core.run r join core.campaign c on c.id = r.campaign_id
      where c.key = ${campaign} and r.build = 'b1_leads' and r.kind in ('find_leads','check_again') order by r.status = 'running' desc, r.started_at desc limit 1`;
    const everyDays = Number(params.get("every_days")) || Infinity;
    if (last?.status !== "running" && !(everyDays < Infinity && (!last || last.days >= everyDays)))
      return Response.json({ done: true, message: "Nothing to do" });
    const limits = { companies: Number(params.get("companies")) || 8, credits: Number(params.get("credits")) || 100 };
    return Response.json(await step(sql, await startRun(sql, campaign, limits), pickProviders));
  } catch (error) {
    console.error("b1_leads: step failed", error);
    return Response.json({ error: error instanceof Error ? error.message : "Step failed" }, { status: 500 });
  }
}
