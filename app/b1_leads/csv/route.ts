import { db } from "@/shared/db";
import { requireStaff } from "@/shared/require-staff";
import { leadsCsv } from "@/builds/b1_leads/csv";

export async function GET(request: Request) {
  await requireStaff("leads.csv");
  const campaign = new URL(request.url).searchParams.get("campaign") ?? "";
  return new Response(await leadsCsv(db("b1_leads"), campaign), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="leads.csv"', "Cache-Control": "no-store" },
  });
}
