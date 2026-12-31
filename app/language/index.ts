import { stored, templates, ui } from "./de";

export const LANGUAGES = { en: "EN", de: "DE" } as const;
export const LANGUAGE_NAMES = { en: "English", de: "Deutsch" } as const; // shown when pointing at the short label
export type Lang = keyof typeof LANGUAGES;
export type Text = keyof typeof ui;
type Values = Record<string, string | number>;

export const COOKIE = "lang";
export const isLang = (value: unknown): value is Lang => value === "de" || value === "en";
const LOCALE = { de: "de-DE", en: "en-GB" };

const fill = (text: string, values: Values) => text.replace(/\{(\w+)\}/g, (all, key) => String(values[key] ?? all));
const known = new Map<string, string>([...Object.entries(ui), ...Object.entries(stored)]);
const patterns = Object.entries(templates).map(([english, german]) => ({
  names: [...english.matchAll(/\{(\w+)\}/g)].map((m) => m[1]),
  shape: new RegExp(`^${english.split(/\{\w+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(.+)")}$`, "s"),
  german,
}));

function germanFor(text: string): string {
  const exact = known.get(text);
  if (exact) return exact;
  for (const { names, shape, german } of patterns) {
    const found = shape.exec(text);
    if (found) return fill(german, Object.fromEntries(names.map((name, i) => [name, germanFor(found[i + 1])])));
  }
  return text;
}

/** The code and the database hold English. German comes from de.ts. */
export function translator(lang: Lang) {
  const t = (text: Text, values: Values = {}) => fill(lang === "de" ? ui[text] : text, values);
  return Object.assign(t, {
    lang,
    /** For text from the database or an error: translated if de.ts knows it, otherwise shown as it is. */
    stored: (text: string) => (lang === "de" ? germanFor(text) : text),
    date: (date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleString(LOCALE[lang], options),
    number: (value: number, options?: Intl.NumberFormatOptions) => value.toLocaleString(LOCALE[lang], options),
    usd: (value: number, digits: number) =>
      value.toLocaleString(LOCALE[lang], { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", minimumFractionDigits: digits, maximumFractionDigits: digits }),
  });
}
