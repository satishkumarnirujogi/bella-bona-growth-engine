import type { Slide } from "@/app/viewer";
import type { Pending } from "@/builds/b0_console/approvals";
import { listCampaigns } from "@/builds/b3_creative/config";
import { listAds, type Ad } from "@/builds/b3_creative/gallery";

export type WaitingAd = { item: Pending; ad: Ad };

/** Ads that wait for approval, newest first, with their files. An ad that a newer version has replaced no longer needs a decision. */
export async function waitingAds(groups: { items: Pending[] }[]): Promise<WaitingAd[]> {
  const items = new Map(groups.flatMap((g) => g.items).filter(isAd).map((i) => [String(i.preview.open).split("/").pop(), i]));
  if (!items.size) return [];
  const ads = (await Promise.all((await listCampaigns()).map((c) => listAds({ campaignId: c.id })))).flat();
  return ads.flatMap((ad) => { const item = items.get(ad.key); return item && ad.is_latest ? [{ item, ad }] : []; });
}

export const isAd = (item: Pending) => item.subject_type === "creative";

/** The film with its still picture, or every picture of the ad. */
export function slidesOf(ad: Ad): Slide[] {
  const url = (path: string) => `/b3_creative/file/${path}`;
  const film = ad.asset_paths.find((p) => p.endsWith(".mp4")), pictures = ad.asset_paths.filter((p) => p.endsWith(".jpg"));
  return film ? [{ src: url(film), poster: pictures[0] && url(pictures[0]), title: ad.hook }] : pictures.map((p) => ({ src: url(p), title: ad.hook }));
}
