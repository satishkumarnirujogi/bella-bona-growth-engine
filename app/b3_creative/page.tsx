import Link from "next/link";
import { loadResults } from "@/builds/b3_creative/batch";
import { FORMATS, listCampaigns, loadContext } from "@/builds/b3_creative/config";
import { listAds, totals } from "@/builds/b3_creative/gallery";
import { LAYOUTS } from "@/builds/b3_creative/layouts";
import { AddAngle, LoadFolder, Maker, Results } from "./controls";
import { Media } from "./media";
import css from "./creative.module.css";

export const dynamic = "force-dynamic";

const FORMAT_LABEL = { static: "Image", carousel: "Carousel", video: "Video", audio: "Audio" } as const;
const VERDICT = { winner: "Winner: vary it", stop: "Stop it", wait: "Needs more data" } as const;
const percent = (n: number) => `${(n * 100).toFixed(2)}%`;
const whole = (n: number) => n.toLocaleString("en");

export default async function Page({ searchParams }: PageProps<"/b3_creative">) {
  const query = await searchParams;
  const campaigns = await listCampaigns();
  const campaign = campaigns.find((c) => c.key === query.city) ?? campaigns[0];
  if (!campaign) return <main><h1>Creative engine</h1><p>Add a city in core.campaign first.</p></main>;
  const [ctx, ads, sum, results] = await Promise.all([loadContext(campaign.id), listAds({ campaignId: campaign.id }), totals(campaign.id), loadResults(campaign.id)]);
  const shown = ads.filter((a) => a.is_latest && (!query.format || a.format === query.format) && (!query.batch || a.batch === query.batch));
  const passed = ads.filter((a) => a.is_latest && a.qc_status === "passed");
  const batches = [...new Set(ads.map((a) => a.batch))];
  const name = new Map(ctx.angles.map((a) => [a.key, a.label]));
  const reader = new Map(ctx.personas.map((p) => [p.key, p.label]));
  const winners = results?.ads.filter((a) => a.verdict === "winner") ?? [];
  const link = (change: Record<string, string>) => {
    const now = { city: campaign.key, format: String(query.format ?? ""), batch: String(query.batch ?? ""), ...change };
    return `/b3_creative?${new URLSearchParams(Object.entries(now).filter(([, v]) => v))}#ads`;
  };
  return (
    <main className={css.page}>
      <header className={css.head}>
        <h1>Creative engine</h1>
        <nav aria-label="City">{campaigns.map((c) => <Link key={c.id} href={`/b3_creative?city=${c.key}`} aria-current={c.id === campaign.id ? "page" : undefined}>{c.city}</Link>)}</nav>
      </header>
      <p>{passed.length} ads passed the check, from {new Set(passed.map((a) => a.angle)).size} angles in {new Set(passed.map((a) => a.format)).size} formats. Spent so far: ${sum.cost.toFixed(2)}. Nothing is published from here.</p>

      <Maker campaignId={campaign.id} personas={ctx.personas} angles={ctx.angles} open={sum.open} hasWinners={winners.length > 0}
        formats={FORMATS.map((f) => ({ key: f, label: FORMAT_LABEL[f] }))} />

      <section id="ads">
        <div className={css.head}>
          <h2>Ads</h2>
          <nav aria-label="Format">
            <Link href={link({ format: "" })} aria-current={!query.format ? "true" : undefined}>All</Link>
            {FORMATS.map((f) => <Link key={f} href={link({ format: f })} aria-current={query.format === f ? "true" : undefined}>{FORMAT_LABEL[f]}</Link>)}
          </nav>
          {batches.length > 1 && <nav aria-label="Batch">
            <Link href={link({ batch: "" })} aria-current={!query.batch ? "true" : undefined}>All batches</Link>
            {batches.map((b) => <Link key={b} href={link({ batch: b })} aria-current={query.batch === b ? "true" : undefined}>{b}</Link>)}
          </nav>}
          {passed.length > 0 && <a href={`/b3_creative/csv?city=${campaign.key}`}>Download upload list</a>}
        </div>
        {shown.length === 0 && <p>No ads here yet.</p>}
        <LoadFolder campaignId={campaign.id} city={campaign.key} />
        <div className={css.grid}>
          {shown.map((ad) => (
            <article key={ad.key} className={css.card}>
              <Media ad={ad} />
              <div>
                <h3><Link href={`/b3_creative/${ad.key}`}>{ad.hook}</Link></h3>
                <p>{ad.angle_label}</p>
                <p>For {ad.persona_label} · {FORMAT_LABEL[ad.format]}, {ad.platform === "meta" ? "Meta" : "LinkedIn"}</p>
                <p className={ad.qc_status === "passed" ? css.good : css.error}>
                  {ad.qc_status === "passed" ? "Passed the check" : `Rejected: ${ad.qc_report.find((c) => !c.passed)?.check}`}
                  {ad.approval === "approved" && ", approved"}{ad.approval === "rejected" && ", rejected by a person"}
                </p>
                {ad.inspired_by && <p>Varies a <Link href={`/b3_creative/${ad.inspired_by}`}>winner</Link></p>}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section>
        <h2>What works</h2>
        <p>Each ad carries its key in its link, so clicks and calculator leads come back to the exact ad. An ad wins or stops only when we are at least 90% sure that it is better or worse than the rest. Winners are varied one thing at a time: hook, then format, then reader.</p>
        {passed.length > 0 && <Results campaignId={campaign.id} />}
        {results && <>
          {results.simulated && <p className={css.simulated}>Simulated numbers. They show how the engine learns, not how these ads would perform.</p>}
          <div className={css.scroll}><table>
            <thead><tr><th>Ad</th><th>Seen</th><th>Clicks</th><th>Click rate</th><th>Leads</th><th>Spent</th><th>Chance it beats the rest</th><th>Decision</th></tr></thead>
            <tbody>{results.ads.map((r) => (
              <tr key={r.key}>
                <td><Link href={`/b3_creative/${r.key}`}>{r.hook}</Link><br /><small>{name.get(r.angle) ?? r.angle}, {FORMAT_LABEL[r.format]}</small></td>
                <td>{whole(r.impressions)}</td><td>{whole(r.clicks)}</td><td>{percent(r.ctr)}</td><td>{whole(r.leads)}</td><td>{whole(Math.round(r.spend))} €</td>
                <td>{Math.floor(r.chance * 100)}%</td><td className={r.verdict === "winner" ? css.good : r.verdict === "stop" ? css.error : undefined}>{VERDICT[r.verdict]}</td>
              </tr>
            ))}</tbody>
          </table></div>
          <div className={css.makers}>
            {([["Angle", results.byAngle, name], ["Reader", results.byPersona, reader]] as const).map(([title, rows, labels]) => (
              <table key={title}>
                <thead><tr><th>{title}</th><th>Ads</th><th>Click rate</th></tr></thead>
                <tbody>{rows.map((r) => <tr key={r.name}><td>{labels.get(r.name) ?? r.name}</td><td>{r.ads}</td><td>{percent(r.clicks / (r.impressions || 1))}</td></tr>)}</tbody>
              </table>
            ))}
          </div>
        </>}
      </section>

      <section>
        <h2>Angles</h2>
        <dl className={css.angles}>{ctx.angles.map((a) => <div key={a.key}><dt>{a.label}</dt><dd>{a.idea}</dd></div>)}</dl>
        <AddAngle layouts={Object.keys(LAYOUTS)} />
      </section>
    </main>
  );
}
