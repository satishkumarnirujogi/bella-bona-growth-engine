import Link from "next/link";
import { db } from "@/shared/db";
import { requireStaff } from "@/shared/require-staff";
import { readLeads } from "@/builds/b1_leads/csv";
import { Controls } from "./controls";
import styles from "./leads.module.css";

export const dynamic = "force-dynamic";

type Part = { key: string; points: number; max: number; reason: string };
type Signal = { type: string; title: string; source_url: string; observed_at: string };

/** Links come from the web, so only plain web addresses are allowed. */
function Source({ url, children }: { url?: string | null; children: React.ReactNode }) {
  return url && /^https?:\/\//.test(url) ? <a href={url} target="_blank" rel="noreferrer">{children}</a> : <>{children}</>;
}

export default async function Page({ searchParams }: { searchParams: Promise<{ campaign?: string }> }) {
  await requireStaff();
  const sql = db("b1_leads");
  const campaigns = await sql`select id, key, city from core.campaign where active and not coalesce((config->>'is_sample')::boolean, false) order by created_at`;
  const wanted = (await searchParams).campaign;
  const campaign = campaigns.find((c) => c.key === wanted) ?? campaigns[0];
  if (!campaign) return <main><h1>Lead engine</h1><p>There is no active city yet. Add one in the console.</p></main>;

  const [leads, turnedDown, [run], [weights], vocab] = await Promise.all([
    readLeads(sql, campaign.id),
    sql`select name, domain, status, reason from b1_leads.candidate where campaign_id = ${campaign.id} and status in ('rejected','failed') order by name`,
    sql`select status, stats, cost_usd::float, started_at, error from core.run where campaign_id = ${campaign.id} and build = 'b1_leads' and kind = 'find_leads' order by started_at desc limit 1`,
    sql`select core.get_setting(${campaign.id}, 'scoring') as value`,
    sql`select key, label, config from core.vocab where kind = 'signal_type' and active order by label`,
  ]);
  const label = new Map(vocab.map((v) => [v.key, v.label as string]));

  return (
    <main className={styles.page}>
      <h1>Companies in {campaign.city}</h1>
      <nav className={styles.cities} aria-label="City">
        {campaigns.map((c) => (
          <Link key={c.key} href={`/b1_leads?campaign=${encodeURIComponent(c.key)}`} aria-current={c.id === campaign.id ? "page" : undefined}>{c.city}</Link>
        ))}
      </nav>
      <Controls key={campaign.key} campaign={campaign.key} running={run?.status === "running"} />
      <p>
        Companies that fit: {leads.length}. Turned down: {turnedDown.length}.
        {run && <> Last run: {new Date(run.started_at).toLocaleString("en-GB", { timeZone: "Europe/Berlin" })}, {run.stats.searches ?? 0} web searches, {run.stats.pages ?? 0} pages, ${run.cost_usd.toFixed(3)} for AI.</>}
      </p>
      {run?.status === "running" && run.error && <p role="alert">The run stopped at a problem and can be continued: {run.error}</p>}

      <details className={styles.details}>
        <summary>How the score works</summary>
        <p>A company can reach {Object.values(weights.value as Record<string, number>).reduce((a, b) => a + b, 0)} points:</p>
        <ul>{Object.entries(weights.value as Record<string, number>).map(([key, max]) => <li key={key}>{key.replaceAll("_", " ")}: up to {max}</li>)}</ul>
        <p>Points per signal, halved after 90 days or without a date: {vocab.map((v) => `${v.label} ${v.config.points ?? 0}`).join(", ")}.</p>
      </details>

      <div className={styles.scroll}>
        <table>
          <thead><tr><th>#</th><th>Score</th><th>Company</th><th>On site</th><th>Canteen</th><th>Decision-maker</th><th>Signals and reasons</th></tr></thead>
          <tbody>
            {leads.map((l) => {
              const size = l.facts.headcount_onsite, canteen = l.facts.has_canteen;
              return (
                <tr key={l.domain ?? l.company_name}>
                  <td className={styles.number}>{l.rank}</td>
                  <td className={`${styles.number} ${styles.score}`}>{l.score ?? "–"}</td>
                  <td><Source url={l.website}>{l.company_name}</Source><div className={styles.muted}>{l.industry}<br />{l.street}, {l.postal_code} {l.city}</div></td>
                  <td className={styles.number} title={size?.note ?? undefined}><Source url={size?.source_url}>{size?.is_estimate ? "≈ " : ""}{size?.value ?? "?"}</Source></td>
                  <td><Source url={canteen?.source_url}>{canteen?.value === true ? "Yes" : canteen?.value === false ? "No" : "Not stated"}</Source></td>
                  <td>{l.full_name ? <Source url={l.contact_source}>{l.full_name}</Source> : "Not found"}<div className={styles.muted}>{l.role_title}</div></td>
                  <td>
                    <details className={styles.details}>
                      <summary>{[...new Set((l.signals as Signal[]).map((s) => label.get(s.type) ?? s.type))].join(", ") || "No signal"}</summary>
                      <ul>{(l.signals as Signal[]).map((s) => <li key={s.type + s.source_url}><Source url={s.source_url}>{s.title}</Source> <span className={styles.muted}>{s.observed_at}</span></li>)}</ul>
                      <ul>{((l.score_breakdown ?? []) as Part[]).map((p) => <li key={p.key}>{p.points} of {p.max}: {p.reason}</li>)}</ul>
                    </details>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <details className={styles.details}>
        <summary>Turned down ({turnedDown.length})</summary>
        <ul>{turnedDown.map((c) => <li key={c.name}>{c.name}: {c.reason}</li>)}</ul>
      </details>
    </main>
  );
}
