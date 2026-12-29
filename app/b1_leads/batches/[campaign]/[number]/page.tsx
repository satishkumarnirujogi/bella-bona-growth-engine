import Link from "next/link";
import { notFound } from "next/navigation";
import { getT } from "@/app/language/server";
import { batchNames, batchSearches, listBatches, type Named } from "@/builds/b1_leads/batches";
import { readLeads } from "@/builds/b1_leads/csv";
import { db } from "@/shared/db";
import { requireStaff } from "@/shared/require-staff";
import { LeadRow, Source } from "../../../lead-row";
import { RunAgain } from "../../../new-batch";
import styles from "../../../leads.module.css";

export const dynamic = "force-dynamic";

const TABS = ["list", "out", "waiting", "new", "known"] as const;
type Tab = (typeof TABS)[number];

export default async function Page({ params, searchParams }: { params: Promise<{ campaign: string; number: string }>; searchParams: Promise<{ show?: string }> }) {
  await requireStaff();
  const [t, { campaign: key, number }, { show }] = await Promise.all([getT(), params, searchParams]);
  const sql = db("b1_leads");
  const [campaign] = await sql`select id, key, city from core.campaign where key = ${decodeURIComponent(key)} and active`;
  if (!campaign) notFound();
  const batches = await listBatches(sql, campaign.id);
  const batch = batches.find((b) => String(b.number) === number);
  if (!batch) notFound();

  const [all, names, searches, vocab] = await Promise.all([
    readLeads(sql, campaign.id), batchNames(sql, batch.run_id), batchSearches(sql, batch),
    sql`select kind, key, label from core.vocab where kind in ('signal_type','fact_key')`,
  ]);
  const labels = (kind: string) => new Map(vocab.filter((v) => v.kind === kind).map((v) => [v.key as string, v.label as string]));
  const signalTypes = labels("signal_type"), facts = labels("fact_key");
  const leads = all.filter((l) => l.batch === batch.number);
  const { stats } = batch;
  const loaded = stats.loaded === true;   // put in afterwards from an earlier run, so some details are missing
  const lists: Record<Exclude<Tab, "list">, Named[]> = {
    out: names.filter((c) => c.status === "rejected" && c.checked_in === batch.number),
    waiting: names.filter((c) => c.is_new && ["new", "working", "failed"].includes(c.status)),
    new: names.filter((c) => c.is_new),
    known: loaded ? [] : names.filter((c) => !c.is_new && c.checked_in !== batch.number),
  };
  const tab = TABS.find((x) => x === show) ?? "list";
  const tabs: [Tab, string, string][] = [
    ["list", t("On the list"), t.number(leads.length)], ["out", t("Turned down"), t.number(lists.out.length)], ["waiting", t("Waiting"), t.number(lists.waiting.length)],
    ["new", t("New names"), t.number(lists.new.length)], ["known", t("Already known"), loaded && stats.known === undefined ? "–" : t.number(stats.known ?? 0)],
  ];
  const minutes = batch.finished_at && Math.max(1, Math.round((batch.finished_at.getTime() - batch.started_at.getTime()) / 60000));
  const count = (n: unknown) => (n === undefined ? "–" : t.number(Number(n)));
  const outcome = (c: Named) => c.status === "qualified" ? t("On the list") : c.status === "rejected" ? t("Turned down") : t("Waiting");
  const foundAt = (at: string | null) => {
    if (!at) return "–";
    if (at.startsWith("file:")) return at.slice(5);
    return <Source url={at}>{URL.canParse(at) ? new URL(at).hostname.replace(/^www\./, "") : at}</Source>;
  };
  const here = `/b1_leads/batches/${encodeURIComponent(campaign.key)}/${batch.number}`;
  const running = batches.some((b) => b.status === "running");

  return (
    <main className={styles.page}>
      <p><Link className="button small back" href={`/b1_leads?campaign=${encodeURIComponent(campaign.key)}`}>{t("Back to the companies")}</Link></p>
      <h1>{t("Batch {n}", { n: batch.number })}: {campaign.city}</h1>
      <p>{t.date(batch.started_at, { timeZone: "Europe/Berlin", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}{batch.status === "running" && ` (${t("open")})`}</p>

      <dl className={styles.numbers}>
        <div className={styles.tile}><dt>{t("Source")}</dt><dd>{batch.label}{batch.keywords && <small>{batch.keywords}</small>}</dd></div>
        <div className={styles.tile}><dt>{t("Credits used")}</dt><dd>{stats.credits_estimated && "≈ "}{count(stats.credits)}{batch.settings.credits && <small>{t("Limit {n}", { n: t.number(batch.settings.credits) })}</small>}</dd></div>
        <div className={styles.tile}><dt>{t("AI cost")}</dt><dd>${t.number(Math.round(batch.cost_usd * 100) / 100)}</dd></div>
        <div className={styles.tile}><dt>{t("Searches sent")}</dt><dd>{count(stats.searches)}</dd></div>
        <div className={styles.tile}><dt>{t("Pages read")}</dt><dd>{count(stats.pages)}</dd></div>
        <div className={styles.tile}><dt>{t("Time taken")}</dt><dd>{minutes ? t("{n} min", { n: minutes }) : "–"}</dd></div>
      </dl>
      {loaded && <p className={styles.muted}>{t("This search ran before batches existed and was added later. Its credits are an estimate, and the pages each search returned were not kept.")}</p>}
      {!running && batch.kind !== "file" && (
        <div className={styles.actions}><RunAgain city={campaign.city} source={batch.source} keywords={batch.keywords} terms={batch.settings.terms} companies={batch.settings.companies ?? 5} credits={batch.settings.credits ?? 100} /></div>
      )}

      {([[t("Searches for company names ({n})", { n: searches.names.length }), searches.names], [t("Searches about single companies ({n})", { n: searches.companies.length }), searches.companies]] as const).map(([title, list], i) => list.length > 0 && (
        <details key={i} className={styles.panel}>
          <summary>{title}</summary>
          <ul>{list.map((s) => (
            <li key={s.query}>{s.query}{s.pages && (
              <details><summary className={styles.muted}>{t("{n} pages found", { n: s.pages.length })}</summary><ul>{s.pages.map((p) => <li key={p.url}><Source url={p.url}>{p.title || p.url}</Source></li>)}</ul></details>
            )}</li>
          ))}</ul>
        </details>
      ))}

      <h2 id="companies">{t("Companies")}</h2>
      <nav className={styles.cities} aria-label={t("Companies")}>
        {tabs.map(([id, title, n]) => <Link key={id} href={`${here}?show=${id}`} scroll={false} aria-current={id === tab ? "page" : undefined}>{title}: {n}</Link>)}
      </nav>
      {tab === "known" && loaded && <p className={styles.muted}>{t("Not counted for this batch.")}</p>}
      {tab === "known" && lists.known.length < (stats.known ?? 0) && <p className={styles.muted}>{t("Names that a later batch found again are listed there.")}</p>}

      {(tab === "list" ? leads : lists[tab]).length === 0 ? <p>{t("None")}</p> : (
        <div className={styles.scroll}>
          {tab === "list" ? (
            <table>
              <thead><tr><th>#</th><th>{t("Score")}</th><th>{t("Company")}</th><th>{t("On site")}</th><th>{t("Canteen")}</th><th>{t("Decision-maker")}</th><th>{t("Signals and reasons")}</th></tr></thead>
              <tbody>{leads.map((l) => <LeadRow key={l.company_id} lead={l} labels={signalTypes} facts={facts} t={t} />)}</tbody>
            </table>
          ) : (
            <table>
              <thead><tr><th>{t("Company")}</th>{(tab === "new" || tab === "known") && <th>{t("Result")}</th>}{tab !== "waiting" && <th>{t("Reason")}</th>}<th>{t("Found on")}</th></tr></thead>
              <tbody>
                {lists[tab].map((c) => (
                  <tr key={c.name}>
                    <td>{c.domain ? <Source url={`https://${c.domain}`}>{c.name}</Source> : c.name}</td>
                    {(tab === "new" || tab === "known") && <td>{outcome(c)}{c.checked_in && c.checked_in !== batch.number && <div className={styles.muted}>{t("Batch {n}", { n: c.checked_in })}</div>}</td>}
                    {tab !== "waiting" && <td>{c.reason ? t.stored(c.reason) : "–"}</td>}
                    <td>{foundAt(c.found_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </main>
  );
}
