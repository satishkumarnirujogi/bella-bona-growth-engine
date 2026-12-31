import { getT } from "@/app/language/server";
import { TIME_ZONE } from "@/builds/b0_console/companies";
import { xlsx, type Cell } from "@/builds/b0_console/xlsx";
import { requireStaff } from "@/shared/require-staff";
import { AREAS, CREDIT_PLAN, creditPrice, loadCosts } from "../load";

/** The numbers of the Costs page as an Excel file. Companies only, no names of people. */
export async function GET(request: Request) {
  await requireStaff("costs.export");
  const [t, costs] = await Promise.all([getT(), loadCosts(new URL(request.url).searchParams.get("campaign") ?? undefined)]);
  if (!costs) return new Response("Not found", { status: 404 });
  const day = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: TIME_ZONE });
  const round = (n: number | null): Cell => (n === null ? null : Math.round(n * 1e6) / 1e6);
  const money = [`${t("AI cost")} (USD)`, t("Credits"), `${t("Search credits")} (USD)`, `${t("Total")} (USD)`];
  const amounts = (r: { ai: number; credits: number }): Cell[] => [round(r.ai), r.credits, round(creditPrice(r.credits)), round(r.ai + creditPrice(r.credits))];
  const file = xlsx([
    { name: t("Batches"), widths: [10, 12, 30, 12, 14, 12, 20, 14, 16, 20, 18], rows: [
      [t("Lead batch"), t("Date"), t("Keywords"), t("Searches"), ...money, t("Companies kept"), `${t("Per company")} (USD)`, t("Credits are an estimate")],
      ...costs.batches.map((b): Cell[] => [b.number, day(b.started_at), b.keywords, b.searches, ...amounts(b), b.kept, round(b.perCompany), t(b.estimated ? "Yes" : "No")])] },
    { name: t("Each search"), widths: [60, 12, 12, 14, 12, 20, 14, 12], rows: [
      [t("Search"), t("Lead batch"), t("Date"), ...money, t("New names")],
      ...costs.searches.map((s): Cell[] => [s.query, s.batch, day(s.at), ...amounts(s), s.found])] },
    { name: t("Each company"), widths: [40, 12, 20, 22, 14, 24], rows: [
      [t("Company"), t("Lead batch"), t("Credits for the check"), `${t("Cost of the check")} (USD)`, `${t("Total")} (USD)`, `${t("Against the average")} (USD)`],
      ...costs.companies.map((c): Cell[] => [c.name, c.batch, c.credits, round(c.own), round(c.total), round(c.difference)])] },
    { name: t("Cost by day"), widths: [12, 14, 12, 20, 14], rows: [[t("Date"), ...money], ...costs.days.map((d): Cell[] => [d.day, ...amounts(d)])] },
    { name: t("Where the money went"), widths: [24, 10, 14, 12, 20, 14], rows: [[t("Area"), t("Jobs"), ...money], ...costs.areas.map((a): Cell[] => [t(AREAS[a.build]), a.jobs, ...amounts(a)]),
      [], [t("Credits are priced at ${usd} for {n}, Firecrawl's smallest paid plan. Hosting, ads, letters and working time are not in the charts.", { usd: CREDIT_PLAN.usd, n: t.number(CREDIT_PLAN.credits) })]] },
  ]);
  return new Response(new Uint8Array(file), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="costs-${costs.city.key.replace(/[^\w-]/g, "")}.xlsx"`, "Cache-Control": "no-store",
  } });
}
