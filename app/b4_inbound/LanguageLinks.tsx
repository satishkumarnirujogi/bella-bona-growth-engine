import Link from "next/link";
import { LANGUAGE_NAMES, LANGUAGES, type Lang } from "@/app/language";
import css from "@/app/language/language.module.css";

/** The switch for the public pages. It puts the language into the address, so visitors get no cookie. */
export function LanguageLinks({ lang, query = {} }: { lang: Lang; query?: Record<string, string> }) {
  return (
    <nav className={css.switch} aria-label="Sprache / Language">
      {(Object.keys(LANGUAGES) as Lang[]).map((key) => (
        <Link key={key} href={`?${new URLSearchParams({ ...query, lang: key })}`} lang={key} title={LANGUAGE_NAMES[key]} aria-current={key === lang ? "true" : undefined} replace scroll={false}>{LANGUAGES[key]}</Link>
      ))}
    </nav>
  );
}
