import Link from "next/link";
import type { Text } from "@/app/language";
import { getT } from "@/app/language/server";
import { loadResults } from "@/builds/b3_creative/batch";
import { FORMATS, listCampaigns, loadContext } from "@/builds/b3_creative/config";
import { listAds, totals } from "@/builds/b3_creative/gallery";
import { LAYOUTS } from "@/builds/b3_creative/layouts";
import { design } from "./designs";
import { AddAngle, Caption, LoadAds, Maker, Restore, Results } from "./controls";
import { lineUp, Media, pictureOf } from "./media";
import css from "./creative.module.css";

export const dynamic = "force-dynamic";

const FORMAT_LABEL = { static: "Image", carousel: "Carousel", video: "Video", audio: "Audio" } as const satisfies Record<string, Text>;
const VERDICT = { winner: "Winner: vary it", stop: "Stop it", wait: "Needs more data" } as const satisfies Record<string, Text>;

export default async function Page({ searchParams }: PageProps<"/b3_creative">) {
  const t = await getT();
  const percent = (n: number) => t.number(n, { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const whole = (n: number) => t.number(n);
  const query = await searchParams;
  const campaigns = await listCampaigns();
  const campaign = campaigns.find((c) => c.key === query.city) ?? campaigns[0];
  if (!campaign) return <main><h1>{t("Creative engine")}</h1><p>{t("Add a city in core.campaign first.")}</p></main>;
  const [ctx, ads, deleted, sum, results] = await Promise.all([loadContext(campaign.id), listAds({ campaignId: campaign.id }), listAds({ campaignId: campaign.id, hidden: true }), totals(campaign.id), loadResults(campaign.id)]);
  const shown = ads.filter((a) => a.is_latest && (!query.format || a.format === query.format) && (!query.batch || a.batch === query.batch));
  const { slides, start } = lineUp(shown);
  const passed = ads.filter((a) => a.is_latest && a.qc_status === "passed");
  const batches = [...new Set(ads.map((a) => a.batch))];
  const name = new Map(ctx.angles.map((a) => [a.key, t.stored(a.label)]));
  const reader = new Map(ctx.personas.map((p) => [p.key, t.stored(p.label)]));
  // An idea is shown by its newest good ad, still images first. Until it has one, by its design.
  const examples = [...passed].sort((a, b) => Number(b.format === "static") - Number(a.format === "static"));
  const angles = ctx.angles.map((a) => {
    const ad = examples.find((x) => x.angle === a.key);
    return { key: a.key, label: a.label, idea: a.idea, picture: (ad && pictureOf(ad)) ?? design(a.layout).picture };
  });
  const winners = results?.ads.filter((a) => a.verdict === "winner") ?? [];
  const link = (change: Record<string, string>) => {
    const now = { city: campaign.key, format: String(query.format ?? ""), batch: String(query.batch ?? ""), ...change };
    return `/b3_creative?${new URLSearchParams(Object.entries(now).filter(([, v]) => v))}#ads`;
  };
  return (
    <main className={css.page}>
      <header className={css.head}>
        <h1>{t("Creative engine")}</h1>
        <nav className={css.tabs} aria-label={t("City")}>{campaigns.map((c) => <Link key={c.id} href={`/b3_creative?city=${c.key}`} aria-current={c.id === campaign.id ? "page" : undefined}>{c.city}</Link>)}</nav>
      </header>
      <p>{t("{ads} ads passed the check, from {angles} angles in {formats} formats. Spent so far: {cost}. Nothing is published from here.", {
        ads: passed.length, angles: new Set(passed.map((a) => a.angle)).size, formats: new Set(passed.map((a) => a.format)).size, cost: t.usd(sum.cost, 2),
      })}</p>

      <Maker campaignId={campaign.id} personas={ctx.personas} angles={angles} open={sum.open} hasWinners={winners.length > 0} limits={ctx.kit.batch} mix={ctx.kit.mix} costs={ctx.kit.cost_usd}
        formats={FORMATS.map((f) => ({ key: f, label: t(FORMAT_LABEL[f]) }))} />

      <section id="ads">
        <div className={css.head}>
          <h2>{t("Ads")}</h2>
          <nav className={css.tabs} aria-label={t("Format")}>
            <Link href={link({ format: "" })} aria-current={!query.format ? "true" : undefined}>{t("All")}</Link>
            {FORMATS.map((f) => <Link key={f} href={link({ format: f })} aria-current={query.format === f ? "true" : undefined}>{t(FORMAT_LABEL[f])}</Link>)}
          </nav>
          {batches.length > 1 && <nav className={css.tabs} aria-label={t("Batch")}>
            <Link href={link({ batch: "" })} aria-current={!query.batch ? "true" : undefined}>{t("All batches")}</Link>
            {batches.map((b) => <Link key={b} href={link({ batch: b })} aria-current={query.batch === b ? "true" : undefined}>{b}</Link>)}
          </nav>}
          {passed.length > 0 && <a className="button" href={`/b3_creative/csv?city=${campaign.key}`}>{t("Download upload list")}</a>}
        </div>
        {shown.length === 0 && <p>{t("No ads here yet.")}</p>}
        <LoadAds campaignId={campaign.id} city={campaign.key} />
        <div className={css.grid}>
          {shown.map((ad) => (
            <article key={ad.key} className={css.card}>
              <Media ad={ad} slides={slides} start={start.get(ad.key)!} />
              <div>
                <h3><Link href={`/b3_creative/${ad.key}`}>{ad.hook}</Link></h3>
                <p>{t.stored(ad.angle_label)}</p>
                <p>{t("For {persona}", { persona: t.stored(ad.persona_label) })} · {t(FORMAT_LABEL[ad.format])}, {ad.platform === "meta" ? "Meta" : "LinkedIn"}</p>
                <p className={ad.qc_status === "passed" ? css.good : css.error}>
                  {ad.qc_status === "passed" ? t("Passed the check") : t("Rejected: {check}", { check: t.stored(ad.qc_report.find((c) => !c.passed)?.check ?? "") })}
                  {ad.approval === "approved" && `, ${t("approved")}`}{ad.approval === "rejected" && `, ${t("rejected by a person")}`}
                </p>
                {ad.inspired_by && <p>{t("Varies a")} <Link href={`/b3_creative/${ad.inspired_by}`}>{t("winner")}</Link></p>}
                <Caption adKey={ad.key} name={ad.hook} hidden={false} text={ad.copy.primary_text} headline={ad.copy.headline} button={ad.copy.cta} approved={ad.approval === "approved"} />
              </div>
            </article>
          ))}
        </div>
        {deleted.length > 0 && <details className={css.deleted}>
          <summary className="button small">{t("Deleted ads ({n})", { n: deleted.length })}</summary>
          <ul>{deleted.map((ad) => (
            <li key={ad.key}>{pictureOf(ad) && <img src={pictureOf(ad)} alt="" loading="lazy" />}<Link href={`/b3_creative/${ad.key}`}>{ad.hook}</Link><Restore adKey={ad.key} name={ad.hook} /></li>
          ))}</ul>
        </details>}
      </section>

      <section>
        <h2>{t("What works")}</h2>
        <p>{t("Each ad carries its key in its link, so clicks and calculator leads come back to the exact ad. An ad wins or stops only when we are at least 90% sure that it is better or worse than the rest. Winners are varied one thing at a time: hook, then format, then reader.")}</p>
        {passed.length > 0 && <Results campaignId={campaign.id} />}
        {results && <>
          {results.simulated && <p className={css.simulated}>{t("Simulated numbers. They show how the engine learns, not how these ads would perform.")}</p>}
          <div className={css.scroll}><table>
            <thead><tr><th>{t("Ad")}</th><th>{t("Seen")}</th><th>{t("Clicks")}</th><th>{t("Click rate")}</th><th>{t("Leads")}</th><th>{t("Spent")}</th><th>{t("Chance it beats the rest")}</th><th>{t("Decision")}</th></tr></thead>
            <tbody>{results.ads.map((r) => (
              <tr key={r.key}>
                <td><Link href={`/b3_creative/${r.key}`}>{r.hook}</Link><br /><small>{name.get(r.angle) ?? r.angle}, {t(FORMAT_LABEL[r.format])}</small></td>
                <td>{whole(r.impressions)}</td><td>{whole(r.clicks)}</td><td>{percent(r.ctr)}</td><td>{whole(r.leads)}</td><td>{whole(Math.round(r.spend))} €</td>
                <td>{t.number(Math.floor(r.chance * 100) / 100, { style: "percent" })}</td><td className={r.verdict === "winner" ? css.good : r.verdict === "stop" ? css.error : undefined}>{t(VERDICT[r.verdict])}</td>
              </tr>
            ))}</tbody>
          </table></div>
          <div className={css.makers}>
            {([["Angle", results.byAngle, name], ["Reader", results.byPersona, reader]] as const).map(([title, rows, labels]) => (
              <table key={title}>
                <thead><tr><th>{t(title)}</th><th>{t("Ads")}</th><th>{t("Click rate")}</th></tr></thead>
                <tbody>{rows.map((r) => <tr key={r.name}><td>{labels.get(r.name) ?? r.name}</td><td>{r.ads}</td><td>{percent(r.clicks / (r.impressions || 1))}</td></tr>)}</tbody>
              </table>
            ))}
          </div>
        </>}
      </section>

      <section>
        <h2>{t("Angles")}</h2>
        <p>{t("The {n} ideas the engine picks from. Click one to read it.", { n: angles.length })}</p>
        <div className={css.angles}>{angles.map((a) => (
          <details key={a.key} name="angle">
            <summary>{a.picture && <img src={a.picture} alt="" loading="lazy" />}<span>{t.stored(a.label)}</span></summary>
            <p>{t.stored(a.idea)}</p>
          </details>
        ))}</div>
        <AddAngle designs={Object.keys(LAYOUTS).map(design)} />
      </section>
    </main>
  );
}
