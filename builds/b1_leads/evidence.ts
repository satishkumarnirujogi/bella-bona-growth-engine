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

/** The website in a list from another tool, which may be written with or without https://. */
export const websiteOf = (text: unknown): string | null => {
  const url = typeof text === "string" ? text.trim() : "";
  return /^[^\s]+\.[^\s]+$/.test(url) ? domainOf(/^https?:\/\//i.test(url) ? url : `https://${url}`) : null;
};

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
      return /^(https?|mailto):$/.test(target.protocol) ? [{ url: target.href, text: a.text.replace(/\s+/g, " ").trim() }] : [];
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

// ---------- the general email address a company publishes ----------

// Best first. Anything else (a person, applications, press, data protection) is never taken.
const GENERAL = ["info", "kontakt", "contact", "office", "mail", "email", "zentrale", "headquarters", "deutschland", "germany", "group", "post", "dialog", "anfrage", "inquiries", "service", "sales", "vertrieb", "impressum", "imprint"];
const COUNTRY = ["de", "deutschland", "germany"];
/** "www.niehoff-gmbh.info" and "niehoff.de" are both "niehoff"; "ue" and "u" count as the same. */
const siteName = (host: string) => (host.replace(/\.(com?|org|net)\.\w\w$/, ".x").split(".").at(-2) ?? "").replace(/([aou])e/g, "$1");
const sameOwner = (a: string, b: string) => {
  const [x, y] = [siteName(a), siteName(b)], [p, q] = [x.split("-")[0], y.split("-")[0]];
  return x === y || (p.length > 2 && p === q);
};

/** The company's own general address, word for word from one of its own pages, or null. Nothing is guessed or put together. */
export function generalEmail(company: string, domain: string, pages: Page[]): { email: string; url: string } | null {
  const words = companyKey(company).split(" ").filter((w) => w.length > 3);
  const found = pages.flatMap((page) => {
    const links = page.links.filter((l) => l.url.startsWith("mailto:")).map((l) => l.url.slice(7).split("?")[0]);
    const text = [page.text, ...links].join("\n").replace(/\s?[([]\s?(?:at|ät)\s?[)\]]\s?/gi, "@");
    return (text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi) ?? []).flatMap((raw) => {
      const email = raw.toLowerCase(), [local, host] = email.split("@");
      const parts = local.split(/[._-]/).filter((p, i) => i === 0 || !COUNTRY.includes(p));
      const rank = parts.length === 1 ? GENERAL.indexOf(parts[0]) : -1;
      const named = local === siteName(host) || words.includes(local);
      if ((rank < 0 && !named) || !sameOwner(host, domain)) return [];
      const kind = /impressum|imprint|legal/i.test(page.url) ? 0 : /kontakt|contact/i.test(page.url) ? 1 : 2;
      // A brochure may be years old, so a normal page comes first.
      const place = host === domain ? 0 : /\.(de|com)$/.test(host) ? 1 : 2;
      return [{ email, url: page.url, order: [place === 2 ? 1 : 0, /\.pdf\b/i.test(page.url) ? 1 : 0, rank < 0 ? GENERAL.length : rank, place, kind, page.url.length] }];
    });
  });
  found.sort((a, b) => a.order.map((n, i) => n - b.order[i]).find((d) => d !== 0) ?? 0);
  return found[0] ? { email: found[0].email, url: found[0].url } : null;
}

/** The company's LinkedIn page, taken from links on its own website. LinkedIn itself is never opened. */
export function linkedinPage(company: string, pages: Page[]): { url: string; source: string } | null {
  const found = new Map<string, { url: string; source: string; links: number; rank: number }>();
  const key = companyKey(company);
  for (const page of pages) for (const link of page.links) {
    const m = link.url.match(/^https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/(company|showcase|school)\/([^/?#]+)/i);
    if (!m) continue;
    let slug = m[2];
    try { slug = decodeURIComponent(slug); } catch { /* keep it as written */ }
    const id = `${m[1]}/${slug}`.toLowerCase(), name = companyKey(slug);
    const seen = found.get(id);
    if (seen) seen.links++;
    else found.set(id, {
      url: `https://www.linkedin.com/${m[1].toLowerCase()}/${m[2]}`, source: page.url, links: 1,
      // Groups link to several pages: the one named like the company, then a German one, before those of other countries.
      rank: name === key ? 2 : /(^| )(deutschland|germany|de|dach)( |$)/.test(squash(slug)) ? 1 : 0,
    });
  }
  const [best] = [...found.values()].sort((a, b) => b.rank - a.rank || b.links - a.links);
  return best ? { url: best.url, source: best.source } : null;
}
