// Pure helpers. A model may only report what a source literally says; these functions check that it does.
import { parse } from "node-html-parser";

export type Page = { url: string; text: string; links: { url: string; text: string }[] };

export const squash = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** True when the quote stands in the text, ignoring case, spacing and punctuation. */
export function quoted(quote: string, text: string): boolean {
  const q = squash(quote);
  return q.length >= 3 && ` ${squash(text)} `.includes(` ${q} `);
}

/** Whole numbers written in a German or English text: "rund 1.200", "1,200", "1 200". */
export function numbersIn(text: string): number[] {
  return (text.match(/\d{1,3}(?:[.,\s\u00a0\u202f']\d{3})+(?!\d)|\d+/g) ?? []).map((n) => Number(n.replace(/\D/g, "")));
}

const LEGAL = /\b(gmbh|co|kg|kgaa|ag|se|ug|mbh|ohg|gbr|ev|eg|holding|group|gruppe|deutschland|germany|haftungsbeschränkt|inc|ltd)\b/g;
/** Spellings of one company share a key: "DATEV eG" and "Datev". */
export function companyKey(name: string): string {
  const plain = squash(name.replace(/\be\.\s?([GV])\b\.?/g, "e$1").replace(/&/g, " "));
  return plain.replace(LEGAL, " ").replace(/\s+/g, " ").trim() || plain;
}

/** Third-party pages count only if they name the company. */
export function names(company: string, text: string): boolean {
  const key = companyKey(company);
  return key.length > 1 && ` ${squash(text)} `.includes(` ${key} `);
}

export function domainOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function htmlToPage(html: string, url: string): Page {
  const root = parse(html, { blockTextElements: { script: false, style: false, noscript: false } });
  const links = root.querySelectorAll("a[href]").flatMap((a) => {
    try {
      const target = new URL(a.getAttribute("href") ?? "", url);
      target.hash = "";
      return /^https?:$/.test(target.protocol) ? [{ url: target.href, text: a.text.replace(/\s+/g, " ").trim() }] : [];
    } catch {
      return [];
    }
  });
  root.querySelectorAll("script,style,noscript,svg,template").forEach((n) => n.remove());
  return { url, links, text: root.structuredText.replace(/[ \t\u00a0]+/g, " ").replace(/\n\s*\n+/g, "\n").trim() };
}

/** Shortens a page but keeps the lines around any address in one of the towns, which often stand at the very end. */
export function excerpt(text: string, towns: string[], limit = 14_000): string {
  if (text.length <= limit) return text;
  const place = new RegExp(`\\b\\d{5}\\s+(?:${towns.map((t) => t.replace(/[^\p{L}\p{N} ]/gu, ".")).join("|")})`, "giu");
  const kept = [...text.slice(limit).matchAll(place)].slice(0, 3).map((m) => text.slice(limit + m.index - 200, limit + m.index + 200));
  return [text.slice(0, limit), ...kept].join("\n…\n");
}

/** Finds "Street 1, 90000 Town" by pattern, for when the model overlooks it. */
export function findAddress(text: string, towns: string[]): { street: string; postal_code: string; city: string; quote: string } | null {
  const town = towns.map((t) => t.replace(/[^\p{L}\p{N} ]/gu, ".")).join("|");
  const m = text.match(new RegExp(`(\\p{Lu}[\\p{L}.\\- ]{2,40}\\s\\d{1,4}(?:\\s?[-–/]\\s?\\d{1,4})?\\s?[a-z]?)[\\s,|·•*]{1,12}(?:D[-– ]\\s?)?(\\d{5})\\s+(${town})(?![\\p{L}])`, "u"));
  return m && { street: m[1].trim(), postal_code: m[2], city: m[3], quote: m[0] };
}
