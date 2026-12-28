import Link from "next/link";
import { getT } from "@/app/language/server";
import { db } from "@/shared/db";
import { requireStaff } from "@/shared/require-staff";
import { readLeads } from "@/builds/b1_leads/csv";
import { cityLabels, listBatches, listSources, standardTerms } from "@/builds/b1_leads/batches";
import { CREDITS_PER_COMPANY } from "@/builds/b1_leads/engine";
import { creditsLeft } from "@/builds/b1_leads/providers";
import { applyView, firstDir, parseView, SCORES, type Sort } from "@/builds/b1_leads/view";
import { Controls } from "./controls";
import { Filters } from "./filters";
import { NewBatch, RunAgain } from "./new-batch";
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

  const [all, checked, [run], [weights], vocab, batches, sources, terms, credits, [icp]] = await Promise.all([
    readLeads(sql, campaign.id),
    sql`select c.name, c.status, c.reason, coalesce(done.number, found.number) as batch from b1_leads.candidate c
      left join b1_leads.batch done on done.run_id = c.checked_run_id left join b1_leads.batch found on found.run_id = c.found_run_id
      where c.campaign_id = ${campaign.id} and c.status <> 'qualified' order by c.priority nulls last, c.name`,
    sql`select kind, status, error from core.run where campaign_id = ${campaign.id} and build = 'b1_leads' and kind in ('find_leads','check_again') order by status = 'running' desc, started_at desc limit 1`,
    sql`select core.get_setting(${campaign.id}, 'scoring') as value`,
    sql`select key, label, config from core.vocab where kind = 'signal_type' and active order by label`,
    listBatches(sql, campaign.id), listSources(sql), standardTerms(sql), creditsLeft(),
    sql`select core.get_setting(${campaign.id}, 'icp') as value`,
  ]);
  const running = run?.status === "running";
  const turnedDown = checked.filter((c) => c.status === "rejected"), waiting = checked.filter((c) => c.status !== "rejected");
  const day = (date: Date) => t.date(date, { timeZone: "Europe/Berlin", day: "numeric", month: "short" });
  const label = new Map(vocab.map((v) => [v.key, v.label as string]));
  const view = parseView(query);
  const leads = applyView([...all] as unknown as (Parameters<typeof applyView>[0][number] & Record<string, any>)[], view);

  /** A column title that sorts. A second click turns the order round. */
  const sortable = (sort: Sort, text: string) => {
    const active = view.sort === sort;
    const dir = active ? (view.dir === "asc" ? "desc" : "asc") : firstDir(sort);
    const next = new URLSearchParams({ campaign: campaign.key, sort, dir });
    if (view.canteen) next.set("canteen", view.canteen);
    for (const key of ["size", "min", "batch"] as const) if (view[key]) next.set(key, view[key]);
    return (
      <th aria-sort={active ? (view.dir === "asc" ? "ascending" : "descending") : undefined}>
        <Link className={styles.sort} href={`/b1_leads?${next}`} replace scroll={false}>{text} <span aria-hidden="true">{active ? (view.dir === "asc" ? "▲" : "▼") : "↕"}</span></Link>
      </th>
    );
  };

  return (
    <main className={styles.page}>
      <h1>{t("Companies in {city}", { city: campaign.city })}</h1>
      <p><Link href="/b1_leads/connections">{t("Connections")}</Link></p>
      <nav className={styles.cities} aria-label={t("City")}>
        {campaigns.map((c) => (
          <Link key={c.key} href={`/b1_leads?campaign=${encodeURIComponent(c.key)}`} aria-current={c.id === campaign.id ? "page" : undefined}>{c.city}</Link>
        ))}
      </nav>
      {!running && (
        <details className={styles.panel} open={batches.length === 0}>
          <summary>{t("New batch")}</summary>
          <NewBatch key={campaign.key} campaign={campaign.key} city={campaign.city} cities={cityLabels} sources={sources} terms={terms} industries={icp.value.industries.length}
            perCompany={CREDITS_PER_COMPANY} credits={credits} waiting={waiting.length} onList={all.length} />
        </details>
      )}
      <Controls key={campaign.key} campaign={campaign.key} running={running} go={query.go === "1"} />
      {running && run.error && <p role="alert">{t("The run stopped at a problem and can be continued: {error}", { error: t.stored(run.error) })}</p>}
      <p>{t("Companies that fit: {fit}. Turned down: {out}. Waiting to be checked: {waiting}.", { fit: all.length, out: turnedDown.length, waiting: waiting.length })}</p>

      {batches.length > 0 && (
        <details className={styles.panel}>
          <summary>{t("Batches ({n})", { n: batches.length })}</summary>
          <div className={styles.scroll}>
            <table>
              <thead><tr><th>{t("Batch number")}</th><th>{t("Date")}</th><th>{t("Search")}</th><th>{t("New names")}</th><th>{t("Already known")}</th><th>{t("On the list")}</th><th>{t("Turned down")}</th><th>{t("Waiting")}</th><th>{t("Credits")}</th></tr></thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.number}>
                    <td className={styles.number}><Link href={`/b1_leads?campaign=${encodeURIComponent(campaign.key)}&batch=${b.number}`}>{b.number}</Link></td>
                    <td>{t.date(b.started_at, { timeZone: "Europe/Berlin", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}{b.status === "running" && <div className={styles.muted}>{t("open")}</div>}</td>
                    <td>{b.label}{b.keywords && `: ${b.keywords}`}
                      {b.queries.length > 0 && <details><summary className={styles.muted}>{t("{n} searches for names", { n: b.queries.length })}</summary><ul>{b.queries.map((q) => <li key={q}>{q}</li>)}</ul></details>}
                      {!running && b.kind !== "file" && <RunAgain city={campaign.city} source={b.source} keywords={b.keywords} terms={b.settings.terms} companies={b.settings.companies ?? 5} credits={b.settings.credits ?? 100} />}
                    </td>
                    <td className={styles.number}>{t.number(b.found)}</td>
                    <td className={styles.number}>{b.stats.known === undefined && b.stats.loaded ? "–" : t.number(b.stats.known ?? 0)}</td>
                    <td className={styles.number}>{t.number(b.kept)}</td>
                    <td className={styles.number}>{t.number(b.rejected)}</td>
                    <td className={styles.number}>{t.number(b.waiting)}</td>
                    <td className={styles.number}>{b.stats.credits === undefined ? "–" : `${b.stats.credits_estimated ? "≈ " : ""}${t.number(b.stats.credits)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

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
        { name: "min", label: t("Score"), value: view.min, options: [{ value: "", label: t("All") }, ...SCORES.map((n) => ({ value: n, label: t("from {n}", { n }) }))] },
        { name: "batch", label: t("Batch number"), value: view.batch, options: [{ value: "", label: t("All") }, ...batches.map((b) => ({ value: String(b.number), label: `${b.number} (${day(b.started_at)})` }))] },
      ]} />
      <p className={styles.muted} role="status">{t("Showing {n} of {all}. ≈ marks an estimate.", { n: leads.length, all: all.length })}</p>

      <div className={styles.scroll}>
        <table>
          <thead><tr><th>#</th>{sortable("score", t("Score"))}{sortable("company", t("Company"))}{sortable("onsite", t("On site"))}{sortable("canteen", t("Canteen"))}<th>{t("Batch number")}</th><th>{t("Decision-maker")}</th><th>{t("Signals and reasons")}</th></tr></thead>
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
                  <td>{l.batch ? <>{l.batch}<div className={styles.muted}>{day(l.batch_at)}</div></> : "–"}</td>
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
        <ul>{turnedDown.map((c) => <li key={c.name}>{c.name}: {c.reason && t.stored(c.reason)}{c.batch && <span className={styles.muted}> {t("Batch {n}", { n: c.batch })}</span>}</li>)}</ul>
      </details>
      <details className={styles.details}>
        <summary>{t("Waiting to be checked ({n})", { n: waiting.length })}</summary>
        <ul>{waiting.map((c) => <li key={c.name}>{c.name}{c.batch && <span className={styles.muted}> {t("Batch {n}", { n: c.batch })}</span>}</li>)}</ul>
      </details>
    </main>
  );
}
