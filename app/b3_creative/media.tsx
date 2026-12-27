import type { Ad } from "@/builds/b3_creative/gallery";

const url = (path: string) => `/b3_creative/file/${path}`;

/** The ad itself. Short-lived links open through our own route, so <img> and not next/image. */
export function Media({ ad, all = false }: { ad: Ad; all?: boolean }) {
  const [first, ...rest] = ad.asset_paths;
  if (!first) return <p>No file: the text did not pass the check</p>;
  if (first.endsWith(".mp4")) {
    const poster = rest.find((p) => p.endsWith(".jpg"));
    return <video controls preload="none" playsInline poster={poster && url(poster)} src={url(first)} aria-label={ad.hook} />;
  }
  return (all ? ad.asset_paths : [first]).map((path, i) => (
    <img key={path} src={url(path)} alt={i === 0 ? ad.hook : `Slide ${i + 1}`} loading="lazy" />
  ));
}
