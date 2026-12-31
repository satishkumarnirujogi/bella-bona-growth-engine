"use client";
import { useRef, useState, type ReactNode } from "react";
import { useT } from "./language/client";
import css from "./viewer.module.css";

/** One picture or film. `poster` is the still picture of a film. */
export type Slide = { src: string; poster?: string; title: string };
const isFilm = (slide: Slide) => slide.src.endsWith(".mp4");

/** A small picture that opens large in a window and plays films there. With several slides, the window has buttons for back and forward.
    A click beside the picture or Esc closes it. `children` takes the place of the small picture, for a page that shows it in another size. */
export function Viewer({ slides, start = 0, className, children }: { slides: Slide[]; start?: number; className?: string; children?: ReactNode }) {
  const t = useT();
  const box = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState<number | null>(null); // null: closed, so nothing loads or plays
  const small = slides[start];
  if (!small) return null;
  const slide = at === null ? undefined : slides[at];
  const picture = small.poster ?? (isFilm(small) ? undefined : small.src);
  const step = (by: number) => setAt((now) => (now === null || !slides[now + by] ? now : now + by));
  return (
    <>
      <button type="button" className={[css.open, !children && css.small, className].filter(Boolean).join(" ")} aria-label={t("Open large: {title}", { title: small.title })} onClick={() => { setAt(start); box.current?.showModal(); }}>
        {children ?? (picture ? <img src={picture} alt="" loading="lazy" /> : <video src={small.src} preload="metadata" muted playsInline />)}
        {isFilm(small) && <span className={css.play} aria-hidden />}
        <svg className={css.expand} viewBox="0 0 24 24" aria-hidden><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" /></svg>
      </button>
      <dialog ref={box} className={css.box} aria-label={slide?.title} onClose={() => setAt(null)}
        onClick={(e) => { if (!(e.target as HTMLElement).closest("img, video, button")) box.current?.close(); }}
        onKeyDown={(e) => { if ((e.target as HTMLElement).tagName !== "VIDEO" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) step(e.key === "ArrowRight" ? 1 : -1); }}>
        {slide && at !== null && (
          <div className={css.stage}>
            {isFilm(slide) ? <video key={slide.src} src={slide.src} poster={slide.poster} controls autoPlay playsInline aria-label={slide.title} /> : <img key={slide.src} src={slide.src} alt={slide.title} />}
            {slides.length > 1 && <>
              <button type="button" className={css.back} disabled={at === 0} aria-label={t("Previous")} onClick={() => step(-1)}>‹</button>
              <button type="button" className={css.next} disabled={at === slides.length - 1} aria-label={t("Next")} onClick={() => step(1)}>›</button>
              <p>{t("{n} of {all}", { n: at + 1, all: slides.length })}</p>
            </>}
            <button type="button" className={css.close} aria-label={t("Close")} onClick={() => box.current?.close()}>×</button>
          </div>
        )}
      </dialog>
    </>
  );
}
