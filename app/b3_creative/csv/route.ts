import { listCampaigns } from "@/builds/b3_creative/config";
import { adsCsv, loadAds } from "@/builds/b3_creative/folder";
import { requireStaff } from "@/shared/require-staff";

/** The list for the bulk upload of the ad platforms: texts, files and the tracking link of every ad that passed. */
export async function GET(request: Request) {
  await requireStaff("creative.csv");
  const url = new URL(request.url);
  const campaign = (await listCampaigns()).find((c) => c.key === url.searchParams.get("city"));
  if (!campaign) return new Response("This city does not exist", { status: 404 });
  const rows = (await loadAds(campaign.id)).filter((r) => r.qc_status === "passed");
  return new Response(adsCsv(rows, campaign.key, url.origin), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="creatives-${campaign.key}.csv"` },
  });
}
