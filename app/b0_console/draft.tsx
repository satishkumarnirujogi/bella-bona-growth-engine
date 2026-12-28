"use client";
import { useState, type ReactNode } from "react";
import { LANGUAGES, type Lang } from "@/app/language";
import { useT } from "@/app/language/client";
import css from "./console.module.css";

/** One waiting draft. A message can be read in English or German, but the original is always the text that is approved. */
export function Draft({ title, preview, isMessage, children }: { title: string; preview: Record<string, unknown>; isMessage: boolean; children?: ReactNode }) {
  const t = useT();
  const [picked, setPicked] = useState<Lang>();
  const lang = picked ?? t.lang; // follows the page until this message has its own choice
  const translated = typeof preview.english_body === "string";
  const english = isMessage && lang === "en" && translated;
  const rows = Object.entries(preview).filter(([key]) => !key.startsWith("english_") && key !== "based_on")
    .sort((a, b) => String(a[1]).length - String(b[1]).length)
    .map(([key, value]) => [key, (english && preview[`english_${key}`]) || value] as const);
  return (
    <>
      <div className={css.head}>
        <h3>{t.stored(title)}</h3>
        {isMessage && (
          <select aria-label={t("Language of this message")} value={lang} onChange={(e) => setPicked(e.target.value as Lang)}>
            {(Object.keys(LANGUAGES) as Lang[]).map((key) => <option key={key} value={key} lang={key}>{LANGUAGES[key]}</option>)}
          </select>
        )}
      </div>
      {isMessage && lang === "en" && (
        <p className={css.hint}>{translated ? t("English translation, only for reading. Approve applies to the German text.") : t("There is no English version of this message. This is the original.")}</p>
      )}
      {children}
      <dl>
        {rows.map(([key, value]) => value === null || value === "" ? null : (
          <div key={key}><dt>{t.stored(key.replaceAll("_", " "))}</dt><dd>{typeof value === "string" ? (key === "reader" ? t.stored(value) : value) : Array.isArray(value) ? value.join(", ") : JSON.stringify(value)}</dd></div>
        ))}
      </dl>
    </>
  );
}
