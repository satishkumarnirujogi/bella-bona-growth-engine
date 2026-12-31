import { getT } from "@/app/language/server";
import { Viewer, type Slide } from "@/app/viewer";
import type { Ad } from "@/builds/b3_creative/gallery";
import css from "./creative.module.css";

const url = (path: string) => `/b3_creative/file/${path}`;

/** A still picture of the ad, also for films and audio. */
export function pictureOf(ad: Ad): string | undefined {
  const path = ad.asset_paths.find((p) => p.endsWith(".jpg"));
  return path && url(path);
}

/** What the large view shows of an ad: its film, or every picture of it. */
function slidesOf(ad: Ad): Slide[] {
  const [first] = ad.asset_paths;
  if (!first) return [];
  if (first.endsWith(".mp4")) return [{ src: url(first), poster: pictureOf(ad), title: ad.hook }];
  return ad.asset_paths.map((path, i, all) => ({ src: url(path), title: all.length > 1 ? `${ad.hook} (${i + 1}/${all.length})` : ad.hook }));
}

/** The pictures and films of all ads in the order of the page, and the place where each ad starts. */
export function lineUp(ads: Ad[]): { slides: Slide[]; start: Map<string, number> } {
  const slides: Slide[] = [];
  const start = new Map<string, number>();
  for (const ad of ads) {
    start.set(ad.key, slides.length);
    slides.push(...slidesOf(ad));
  }
  return { slides, start };
}

/** The ad as a picture that opens large. Short-lived links open through our own route, so <img> and not next/image. */
export async function Media({ ad, slides, start }: { ad: Ad; slides: Slide[]; start: number }) {
  const t = await getT();
  if (!ad.asset_paths.length) return <p>{t("No file: the text did not pass the check")}</p>;
  return <Viewer slides={slides} start={start} className={css.open}><img src={slides[start].poster ?? slides[start].src} alt="" loading="lazy" /></Viewer>;
}
