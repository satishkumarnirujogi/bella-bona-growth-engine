"use client";
import { useRouter } from "next/navigation";
import { createContext, useContext, useMemo, useTransition, type ReactNode } from "react";
import { COOKIE, LANGUAGE_NAMES, LANGUAGES, translator, type Lang } from "./index";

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
    <div className="segments" role="group" aria-label="Sprache / Language">
      {(Object.keys(LANGUAGES) as Lang[]).map((key) => (
        <button key={key} type="button" lang={key} title={LANGUAGE_NAMES[key]} aria-pressed={key === lang} disabled={busy} onClick={() => pick(key)}>{LANGUAGES[key]}</button>
      ))}
    </div>
  );
}
