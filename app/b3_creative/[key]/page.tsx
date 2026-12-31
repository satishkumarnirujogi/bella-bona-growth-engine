import Link from "next/link";
import { notFound } from "next/navigation";
import { getT } from "@/app/language/server";
import { listCampaigns } from "@/builds/b3_creative/config";
import { adLink } from "@/builds/b3_creative/folder";
import { listAds } from "@/builds/b3_creative/gallery";
import { Again, Caption, Restore } from "../controls";
import { lineUp, Media } from "../media";
import css from "../creative.module.css";

export const dynamic = "force-dynamic";

export default async function Page({ params }: PageProps<"/b3_creative/[key]">) {
  const [ad] = await listAds({ key: (await params).key });
  if (!ad) notFound();
  const campaign = (await listCampaigns()).find((c) => c.id === ad.campaign_id);
  const t = await getT();
  const { copy } = ad;
  const { slides } = lineUp([ad]);
  const sound = ad.asset_paths.find((p) => p.endsWith(".mp3"));
  return (
    <main className={css.page}>
      <p><Link className="button small back" href={`/b3_creative${campaign ? `?city=${campaign.key}` : ""}`}>{t("All ads")}</Link></p>
      <h1>{ad.hook}</h1>
      <p>{t.stored(ad.angle_label)} · {t("For {persona}", { persona: t.stored(ad.persona_label) })} · {t.stored(ad.format)}, {ad.platform === "meta" ? "Meta" : "LinkedIn"} · {ad.batch} · {t("cost {amount}", { amount: t.usd(ad.cost_usd, 3) })}{ad.made_by === "hand" && ` · ${t("made by hand")}`}</p>
      <div className={css.media}>{slides.length ? slides.map((s, i) => <Media key={s.src} ad={ad} slides={slides} start={i} />) : <Media ad={ad} slides={slides} start={0} />}</div>
      {sound && <p><audio controls preload="none" src={`/b3_creative/file/${sound}`} aria-label={t("Sound alone")} /></p>}
      <h2>{t("Text around the ad")}</h2>
      <Caption adKey={ad.key} name={ad.hook} hidden={ad.hidden} text={copy.primary_text} headline={copy.headline} button={copy.cta} approved={ad.approval === "approved"} />
      {campaign && <p>{t("Link:")} <a href={`${adLink("", campaign.key, ad)}&test=1`} className={css.link}>{adLink("", campaign.key, ad)}</a><br /><small>{t("Opening it from here marks the visit as a test.")}</small></p>}
      <h2>{t("Quality check")}</h2>
      <ul className={css.checks}>{ad.qc_report.map((c, i) => <li key={i} className={c.passed ? undefined : css.error}><strong>{c.passed ? t("Yes") : t("No")}: {t.stored(c.check)}.</strong> {t.stored(c.reason)}</li>)}</ul>
      <div className={css.bar}>
        {ad.approval === "pending" && !ad.hidden && <Link className="button" href="/messages?view=ads">{t("Approve or reject it")}</Link>}
        {ad.approval === "approved" && <span className={css.good}>{t("Approved")}</span>}
        {ad.approval === "rejected" && <span className={css.error}>{t("Rejected")}{ad.note && `: ${ad.note}`}</span>}
        <Again briefId={ad.brief_id} />
        {ad.hidden && <><span className={css.error}>{t("This ad is deleted.")}</span><Restore adKey={ad.key} name={ad.hook} /></>}
      </div>
    </main>
  );
}
