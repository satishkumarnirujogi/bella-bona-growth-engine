import Link from "next/link";
import { getT } from "@/app/language/server";
import { db } from "@/shared/db";
import { requireStaff } from "@/shared/require-staff";
import { readLeads } from "@/builds/b1_leads/csv";
import { applyView, firstDir, parseView, type Sort } from "@/builds/b1_leads/view";
import { Controls } from "./controls";
import { Filters } from "./filters";
import styles from "./leads.module.css";

export const dynamic = "force-dynamic";

type Part = { key: string; points: number; max: number; reason: string };
type Signal = { type: string; title: string; source_url: string; observed_at: string };

/** Links come from the web, so only plain web addresses are allowed. */
function Source({ url, children }: { url?: string | null; children: React.ReactNode }) {
  return url && /^https?:\/\//.test(url) ? <a href={url} target="_blank" rel="noreferrer">{children}</a> : <>{children}</>;
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaff();
  const t = await getT();
  const sql = db("b1_leads");
  const campaigns = await sql`select id, key, city from core.campaign where active and not coalesce((config->>'is_sample')::boolean, false) order by created_at`;
  const query = await searchParams;
  const wanted = query.campaign;
  const campaign = campaigns.find((c) => c.key === wanted) ?? campaigns[0];
  if (!campaign) return <main><h1>{t("Lead engine")}</h1><p>{t("There is no active city yet. Add one in the console.")}</p></main>;

  const [all, turnedDown, [run], [weights], vocab] = await Promise.all([
    readLeads(sql, campaign.id),
    sql`select name, domain, status, reason from b1_leads.candidate where campaign_id = ${campaign.id} and status in ('rejected','failed') order by name`,
    sql`select status, stats, cost_usd::float, started_at, error from core.run where campaign_id = ${campaign.id} and build = 'b1_leads' and kind = 'find_leads' order by started_at desc limit 1`,
    sql`select core.get_setting(${campaign.id}, 'scoring') as value`,
    sql`select key, label, config from core.vocab where kind = 'signal_type' and active order by label`,
  ]);
  const label = new Map(vocab.map((v) => [v.key, v.label as string]));
  const view = parseView(query);
  const leads = applyView([...all] as unknown as (Parameters<typeof applyView>[0][number] & Record<string, any>)[], view);

  /** A column title that sorts. A second click turns the order round. */
  const sortable = (sort: Sort, text: string) => {
    const active = view.sort === sort;
    const dir = active ? (view.dir === "asc" ? "desc" : "asc") : firstDir(sort);
    const next = new URLSearchParams({ campaign: campaign.key, sort, dir });
    if (view.canteen) next.set("canteen", view.canteen);
    if (view.size) next.set("size", view.size);
    return (
      <th aria-sort={active ? (view.dir === "asc" ? "ascending" : "descending") : undefined}>
        <Link className={styles.sort} href={`/b1_leads?${next}`} replace scroll={false}>{text} <span aria-hidden="true">{active ? (view.dir === "asc" ? "▲" : "▼") : "↕"}</span></Link>
      </th>
    );
  };

  return (
    <main className={styles.page}>
      <h1>{t("Companies in {city}", { city: campaign.city })}</h1>
      <nav className={styles.cities} aria-label={t("City")}>
        {campaigns.map((c) => (
          <Link key={c.key} href={`/b1_leads?campaign=${encodeURIComponent(c.key)}`} aria-current={c.id === campaign.id ? "page" : undefined}>{c.city}</Link>
        ))}
      </nav>
      <Controls key={campaign.key} campaign={campaign.key} running={run?.status === "running"} />
      <p>
        {t("Companies that fit: {fit}. Turned down: {out}.", { fit: all.length, out: turnedDown.length })}
        {run && " " + t("Last run: {time}, {searches} web searches, {pages} pages, {cost} for AI.", {
          time: t.date(new Date(run.started_at), { timeZone: "Europe/Berlin" }), searches: run.stats.searches ?? 0, pages: run.stats.pages ?? 0, cost: t.usd(run.cost_usd, 3),
        })}
      </p>
      {run?.status === "running" && run.error && <p role="alert">{t("The run stopped at a problem and can be continued: {error}", { error: t.stored(run.error) })}</p>}

      <details className={styles.details}>
        <summary>{t("How the score works")}</summary>
        <p>{t("A company can reach {n} points:", { n: Object.values(weights.value as Record<string, number>).reduce((a, b) => a + b, 0) })}</p>
        <ul>{Object.entries(weights.value as Record<string, number>).map(([key, max]) => <li key={key}>{t("{part}: up to {max}", { part: t.stored(key.replaceAll("_", " ")), max })}</li>)}</ul>
        <p>{t("Points per signal, halved after 90 days or without a date: {list}.", { list: vocab.map((v) => `${t.stored(v.label)} ${v.config.points ?? 0}`).join(", ") })}</p>
      </details>

      <Filters reset={t("Clear filters")} choices={[
        { name: "canteen", label: t("Canteen"), value: view.canteen, options: [
          { value: "", label: t("All") }, { value: "no", label: t("No") }, { value: "unknown", label: t("Not stated") }, { value: "yes", label: t("Yes") }] },
        { name: "size", label: t("People on site"), value: view.size, options: [
          { value: "", label: t("All") }, { value: "50-249", label: "50–249" }, { value: "250-999", label: "250–999" }, { value: "1000", label: t("1,000 or more") }, { value: "unknown", label: t("Unknown") }] },
      ]} />
      <p className={styles.muted} role="status">{t("Showing {n} of {all}. ≈ marks an estimate.", { n: leads.length, all: all.length })}</p>

      <div className={styles.scroll}>
        <table>
          <thead><tr><th>#</th>{sortable("score", t("Score"))}{sortable("company", t("Company"))}{sortable("onsite", t("On site"))}{sortable("canteen", t("Canteen"))}<th>{t("Decision-maker")}</th><th>{t("Signals and reasons")}</th></tr></thead>
          <tbody>
            {leads.map((l) => {
              const size = l.facts.headcount_onsite, canteen = l.facts.has_canteen;
              return (
                <tr key={l.domain ?? l.company_name}>
                  <td className={styles.number}>{l.rank}</td>
                  <td className={`${styles.number} ${styles.score}`}><span>{l.score ?? "–"}</span></td>
                  <td><Source url={l.website}>{l.company_name}</Source><div className={styles.muted}>{l.industry && t.stored(l.industry)}<br />{l.street && `${l.street}, `}{l.postal_code} {l.city}</div></td>
                  <td className={styles.number} title={size?.note ? t.stored(size.note) : undefined}><Source url={size?.source_url}>{size?.is_estimate ? "≈ " : ""}{size?.value ?? "?"}</Source></td>
                  <td><Source url={canteen?.source_url}>{canteen?.value === true ? t("Yes") : canteen?.value === false ? t("No") : t("Not stated")}</Source></td>
                  <td>{l.full_name ? <Source url={l.contact_source}>{l.full_name}</Source> : t("Not found")}<div className={styles.muted}>{l.role_title}</div></td>
                  <td>
                    <details className={styles.details}>
                      <summary>{[...new Set((l.signals as Signal[]).map((s) => t.stored(label.get(s.type) ?? s.type)))].join(", ") || t("No signal")}</summary>
                      <ul>{(l.signals as Signal[]).map((s) => <li key={s.type + s.source_url}><Source url={s.source_url}>{t.stored(s.title)}</Source> <span className={styles.muted}>{s.observed_at}</span></li>)}</ul>
                      <ul>{((l.score_breakdown ?? []) as Part[]).map((p) => <li key={p.key}>{t("{points} of {max}: {reason}", { points: t.number(p.points), max: p.max, reason: p.key === "signals" ? p.reason.split(", ").map(t.stored).join(", ") : t.stored(p.reason) })}</li>)}</ul>
                    </details>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <details className={styles.details}>
        <summary>{t("Turned down ({n})", { n: turnedDown.length })}</summary>
        <ul>{turnedDown.map((c) => <li key={c.name}>{c.name}: {c.reason && t.stored(c.reason)}</li>)}</ul>
      </details>
    </main>
  );
}
