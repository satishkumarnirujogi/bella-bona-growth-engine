"use client";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useMemo, useTransition, type ReactNode } from "react";
import { COOKIE, LANGUAGES, translator, type Lang } from "./index";
import css from "./language.module.css";

const Current = createContext<Lang>("en");
export const LanguageProvider = ({ lang, children }: { lang: Lang; children: ReactNode }) => <Current value={lang}>{children}</Current>;

export function useT() {
  const lang = useContext(Current);
  return useMemo(() => translator(lang), [lang]);
}

/** Remembers the choice for a year and shows the page again. What was typed on the page stays. */
export function LanguageSwitch() {
  const lang = useContext(Current);
  const router = useRouter();
  const [busy, start] = useTransition();
  const pick = (next: Lang) => {
    document.cookie = `${COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    start(() => router.refresh());
  };
  return (
    <div className={css.switch} role="group" aria-label="Sprache / Language">
      {(Object.keys(LANGUAGES) as Lang[]).map((key) => (
        <button key={key} type="button" lang={key} aria-pressed={key === lang} disabled={busy} onClick={() => pick(key)}>{LANGUAGES[key]}</button>
      ))}
    </div>
  );
}

/** On every staff page. The public lead magnet has its own switch, which works without a cookie. */
export function LanguageBar() {
  const path = usePathname();
  return path === "/b4_inbound" || path.startsWith("/b4_inbound/") ? null : <div className={css.bar}><LanguageSwitch /></div>;
}
