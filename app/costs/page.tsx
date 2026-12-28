import type { Metadata } from "next";
import Link from "next/link";
import { getT } from "@/app/language/server";
import { TIME_ZONE } from "@/builds/b0_console/companies";
import { requireStaff } from "@/shared/require-staff";
import { Columns, Print, type Column } from "./chart";
import { AREAS, CREDIT_PLAN, creditPrice, loadCosts, PLAN } from "./load";
import { List, type Cell, type Row } from "./list";
import css from "./costs.module.css";

export const dynamic = "force-dynamic";
export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getT())("Costs") });

const SEARCHES_SHOWN = 40;

export default async function Page({ searchParams }: { searchParams: Promise<{ campaign?: string }> }) {
  await requireStaff();
  const [t, { campaign }] = await Promise.all([getT(), searchParams]);
  const costs = await loadCosts(campaign);
  if (!costs) return <main className={css.page}><h1>{t("Costs")}</h1><p>{t("Nothing here yet.")}</p></main>;
  const { city, batches, companies, searches, areas, days } = costs;
  const usd = (n: number, digits = 2) => t.usd(n, digits);
  const cents = (n: number | null) => (n === null ? "–" : usd(n, 3));
  const date = (d: Date) => t.date(d, { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric" });
  const parts = [t("AI models"), t("Search credits")];
  const format = { lang: t.lang === "de" ? "de-DE" : "en-GB", digits: 2 };
  const split = (ai: number, credits: number, about = false) => [
    `${t("AI models")}: ${usd(ai, 3)}`, `${t("Search credits")}: ${about ? "≈ " : ""}${t.number(credits)} (${usd(creditPrice(credits), 3)})`];
  const link = `campaign=${encodeURIComponent(city.key)}`;

  const batchColumns = batches.map((b): Column => ({
    key: b.run_id, label: t("Batch {n}", { n: b.number }), title: `${t("Batch {n}", { n: b.number })}, ${date(b.started_at)}`, parts: [b.ai, creditPrice(b.credits)], value: usd(b.total),
    notes: [...split(b.ai, b.credits, b.estimated), t("{n} searches", { n: t.number(b.searches) }), t("{n} companies kept", { n: b.kept })],
  }));
  const dayColumns = days.map((d): Column => {
    const day = new Date(`${d.day}T12:00:00Z`);
    return { key: d.day, label: t.date(day, { day: "numeric", month: "short", timeZone: "UTC" }), title: t.date(day, { dateStyle: "long", timeZone: "UTC" }), parts: [d.ai, creditPrice(d.credits)], value: usd(d.total), notes: split(d.ai, d.credits) };
  });
  const recent = searches.slice(-SEARCHES_SHOWN);
  const searchColumns = recent.map((s, i): Column => ({
    key: `${s.batch}-${s.query}`, label: String(searches.length - recent.length + i + 1), title: s.query, parts: [s.ai, creditPrice(s.credits)], value: usd(s.total, 3), notes: [...split(s.ai, s.credits), t("{n} new names", { n: s.found })],
  }));
  const count = (n: number | null): Cell => ({ value: n, text: n === null ? "–" : t.number(n) });
  const money = (n: number | null): Cell => ({ value: n, text: cents(n) });
  const batchName = (n: number | null): Cell => ({ value: n, text: n === null ? "–" : t("Batch {n}", { n }) });
  const batchRows = batches.map((b): Row => ({ key: b.run_id, cells: [
    { ...batchName(b.number), href: `/b1_leads/batches/${encodeURIComponent(city.key)}/${b.number}`, note: b.keywords }, { value: b.started_at.getTime(), text: date(b.started_at) },
    count(b.searches), { value: b.credits, text: `${b.estimated ? "≈ " : ""}${t.number(b.credits)}` }, money(b.ai), money(b.total), count(b.kept), money(b.perCompany)] }));
  const searchRows = searches.map((s, i): Row => ({ key: String(i), cells: [
    count(i + 1), { value: s.query, text: s.query }, batchName(s.batch), count(s.credits), money(s.ai), money(s.total), count(s.found)] }));
  const difference = (n: number | null): Cell => (n === null ? { value: null, text: t("Batch average"), tag: true }
    : { value: n, text: Math.abs(n) < 0.0005 ? cents(0) : `${n > 0 ? "+" : ""}${cents(n)}` });
  const companyRows = companies.map((c): Row => ({ key: `${c.run_id}-${c.name}`, cells: [
    { value: c.name, text: c.name, href: c.lead_id ? `/b0_console/companies/${c.lead_id}` : undefined }, batchName(c.batch), count(c.credits), money(c.own), money(c.total), difference(c.difference)] }));
  const most = Math.max(...areas.map((a) => a.total), 0);

  return (
    <main className={css.page}>
      <div className={css.head}>
        <h1>{t("Costs")}: {city.city}</h1>
        <div className={css.actions}>
          <a className={css.button} href={`/costs/export?${link}`} download>{t("Export to Excel")}</a>
          <Print>{t("Export to PDF")}</Print>
        </div>
      </div>
      {costs.cities.length > 1 && (
        <nav className={css.cities} aria-label={t("City")}>
          {costs.cities.map((c) => <Link key={c.id} href={`/costs?campaign=${encodeURIComponent(c.key)}`} aria-current={c.id === city.id ? "page" : undefined}>{c.city}</Link>)}
        </nav>
      )}

      <dl className={css.tiles}>
        <div className={css.tile}><dt>{t("Paid so far")}</dt><dd>{usd(costs.ai)}<small>{t("AI models. The searches ran on free credits.")}</small></dd></div>
        <div className={css.tile}><dt>{t("Saved by the free credits")}</dt><dd>{usd(costs.saved)}<small>{costs.estimated && "≈ "}{t("{n} credits, at the price of the paid plan", { n: t.number(costs.credits) })}</small></dd></div>
        <div className={css.tile}><dt>{t("Cost per company found")}</dt><dd>{costs.perCompany === null ? "–" : usd(costs.perCompany)}<small>{t("{companies} companies from {searches} searches, credits included", { companies: t.number(companies.length), searches: t.number(costs.searchCount) })}</small></dd></div>
        <div className={css.tile}><dt>{t("Cost per qualified lead")}</dt>{city.key === PLAN.campaign
          ? <dd>≈ {t.number(PLAN.eurPerLead, { style: "currency", currency: "EUR", maximumFractionDigits: 0 })}<small>{t("Plan, not a result: €{total} for {n} leads, with ads, letters and working time.", { total: t.number(PLAN.eur), n: PLAN.leads })}</small></dd>
          : <dd>–<small>{t("There is no plan for this city yet.")}</small></dd>}</div>
      </dl>
      <p className={css.muted}>
        {costs.perQualified === null ? t("No lead is qualified yet, so there is no measured cost per qualified lead.") : t("Tools only, measured so far: {cost} per qualified lead ({n}).", { cost: usd(costs.perQualified), n: costs.qualified })}{" "}
        {t("Credits are priced at ${usd} for {n}, Firecrawl's smallest paid plan. Hosting, ads, letters and working time are not in the charts.", { usd: CREDIT_PLAN.usd, n: t.number(CREDIT_PLAN.credits) })}
      </p>

      <div className={css.two}>
        <section className={css.card}>
          <h2>{t("Cost of each batch")}</h2>
          <p className={css.muted}>{t("What every search for new companies cost")}</p>
          {batches.length ? <Columns name={t("Cost of each batch")} columns={batchColumns} parts={parts} format={format} /> : <p>{t("Nothing here yet.")}</p>}
        </section>
        <section className={css.card}>
          <h2>{t("Cost by day")}</h2>
          <p className={css.muted}>{t("All automated work: searches, drafts, calls and ads")}</p>
          {days.length ? <Columns name={t("Cost by day")} columns={dayColumns} parts={parts} format={format} /> : <p>{t("Nothing here yet.")}</p>}
        </section>
      </div>

      <section className={css.card}>
        <h2>{t("Where the money went")}</h2>
        <dl className={css.bars}>
          {areas.map((a) => (
            <div key={a.build} title={split(a.ai, a.credits).join(", ")}>
              <dt><span>{t(AREAS[a.build])} <span className={css.muted}>{t("Jobs: {n}", { n: t.number(a.jobs) })}</span></span><b>{usd(a.total)}</b></dt>
              <dd>{a.total > 0 && <i style={{ width: `${(a.total / most) * 100}%` }} />}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={css.card}>
        <h2>{t("Batches")}</h2>
        <List title={t("Batches")} search={t("Search by batch or keyword")} rows={batchRows} fields={[
          { label: t("Lead batch"), filter: "search" }, { label: t("Date"), filter: "pick" }, { label: t("Searches"), filter: "number" }, { label: t("Credits"), filter: "number" },
          { label: t("AI cost"), filter: "number" }, { label: t("Total"), filter: "number" }, { label: t("Companies kept"), filter: "number" }, { label: t("Per company"), filter: "number" }]} />
      </section>

      <section className={`${css.card} ${css.long}`}>
        <h2>{t("Each search")}</h2>
        {!searches.length ? <p>{t("Recorded from the next batch on. For earlier batches only the total was saved.")}</p> : <>
          <p className={css.muted}>{searches.length > recent.length ? t("The chart shows the last {n} searches. The list has all of them.", { n: recent.length }) : t("Every search for company names, in the order they ran")}</p>
          <Columns name={t("Each search")} columns={searchColumns} parts={parts} format={{ ...format, digits: 3 }} />
          <List title={t("Each search")} search={t("Search the searches")} rows={searchRows} fields={[
            { label: t("No."), filter: "number" }, { label: t("Search"), filter: "search" }, { label: t("Lead batch"), filter: "pick" }, { label: t("Credits"), filter: "number" },
            { label: t("AI cost"), filter: "number" }, { label: t("Total"), filter: "number" }, { label: t("New names"), filter: "number" }]} />
        </>}
      </section>

      <section className={`${css.card} ${css.long}`}>
        <h2>{t("Each company")}</h2>
        <p className={css.muted}>{t("The cost of checking the company, plus an equal share of the searches and of the companies that were turned down. Where only the total of the batch was saved, the average is shown.")}</p>
        <List title={t("Each company")} search={t("Search by company name")} rows={companyRows} fields={[
          { label: t("Company"), filter: "search" }, { label: t("Lead batch"), filter: "pick" }, { label: t("Credits for the check"), filter: "number" }, { label: t("Cost of the check"), filter: "number" },
          { label: t("Total"), filter: "number" }, { label: t("Against the average"), filter: "number" }]} />
      </section>
    </main>
  );
}
