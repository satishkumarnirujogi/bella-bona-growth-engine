import Link from "next/link";
import { notFound } from "next/navigation";
import { listCampaigns } from "@/builds/b3_creative/config";
import { adLink } from "@/builds/b3_creative/folder";
import { listAds } from "@/builds/b3_creative/gallery";
import { Again } from "../controls";
import { Media } from "../media";
import css from "../creative.module.css";

export const dynamic = "force-dynamic";

export default async function Page({ params }: PageProps<"/b3_creative/[key]">) {
  const [ad] = await listAds({ key: (await params).key });
  if (!ad) notFound();
  const campaign = (await listCampaigns()).find((c) => c.id === ad.campaign_id);
  const { copy } = ad;
  const sound = ad.asset_paths.find((p) => p.endsWith(".mp3"));
  return (
    <main className={css.page}>
      <p><Link href={`/b3_creative${campaign ? `?city=${campaign.key}` : ""}`}>All ads</Link></p>
      <h1>{ad.hook}</h1>
      <p>{ad.angle_label} · for {ad.persona_label} · {ad.format} for {ad.platform === "meta" ? "Meta" : "LinkedIn"} · {ad.batch} · cost ${ad.cost_usd.toFixed(3)}{ad.made_by === "hand" && " · made by hand"}</p>
      <div className={css.media}><Media ad={ad} all /></div>
      {sound && <p><audio controls preload="none" src={`/b3_creative/file/${sound}`} aria-label="Sound alone" /></p>}
      <h2>Text around the ad</h2>
      <p>{copy.primary_text}</p>
      <p><strong>{copy.headline}</strong> · button: {copy.cta}</p>
      {campaign && <p>Link: <a href={`${adLink("", campaign.key, ad)}&test=1`} className={css.link}>{adLink("", campaign.key, ad)}</a><br /><small>Opening it from here marks the visit as a test.</small></p>}
      <h2>Quality check</h2>
      <ul className={css.checks}>{ad.qc_report.map((c, i) => <li key={i} className={c.passed ? undefined : css.error}><strong>{c.passed ? "Yes" : "No"}: {c.check}.</strong> {c.reason}</li>)}</ul>
      <div className={css.bar}>
        {ad.approval === "pending" && <Link href="/b0_console">Approve or reject it in the console</Link>}
        {ad.approval === "approved" && <span className={css.good}>Approved</span>}
        {ad.approval === "rejected" && <span className={css.error}>Rejected{ad.note && `: ${ad.note}`}</span>}
        <Again briefId={ad.brief_id} />
      </div>
    </main>
  );
}
