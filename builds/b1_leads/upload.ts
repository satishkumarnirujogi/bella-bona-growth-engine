// Reads a list of companies from a CSV file that another tool exported. Runs in the browser, so only names and websites are sent.
import { websiteOf } from "./evidence";

export type Row = { name: string; domain: string | null };
export const MAX_ROWS = 2000;
const NAME = [/^(company|account|organi[sz]ation)[ _]?name$/i, /^(company|account|firma|firmenname|unternehmen|unternehmensname|organi[sz]ation)$/i, /^name$/i];
const SITE = [/^(company[ _]?)?(domain|website|web ?site|webseite|homepage)$/i, /domain|website|webseite|homepage/i, /^(web|url)$/i];

export function parseCompanies(text: string): Row[] {
  const lines = parse(text.replace(/^\ufeff/, ""));
  const head = (lines[0] ?? []).map((h) => h.trim());
  const column = (patterns: RegExp[]) => patterns.map((p) => head.findIndex((h) => p.test(h))).find((i) => i >= 0) ?? -1;
  const name = column(NAME), site = column(SITE);
  if (name < 0) return [];
  const rows = lines.slice(1).map((l) => ({ name: (l[name] ?? "").trim().slice(0, 200), domain: site >= 0 ? websiteOf(l[site]) : null }));
  return rows.filter((r) => r.name).slice(0, MAX_ROWS);
}

/** Comma, semicolon or tab, whichever the first line uses most. Quoted cells may hold any of them. */
function parse(text: string): string[][] {
  const first = text.split("\n", 1)[0];
  const mark = [",", ";", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [[]];
  let cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += c; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === mark || c === "\n") {
      rows.at(-1)!.push(cell);
      cell = "";
      if (c === "\n") rows.push([]);
    } else if (c !== "\r") cell += c;
  }
  rows.at(-1)!.push(cell);
  return rows;
}
