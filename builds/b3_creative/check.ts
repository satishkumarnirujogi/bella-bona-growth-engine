// Text rules that need no AI. Pure functions, tested in engine.test.ts.
/** Longest text above and below an ad, in characters. */
export const CAPTION = { text: 260, headline: 45 };

export type Check = { check: string; passed: boolean; reason: string };

/** Every number in a text, written the same way: "7,90 €" and "7.90" both give "7.90". */
export function numbersIn(text: string): string[] {
  return (text.match(/\d+(?:[.,:]\d+)*/g) ?? []).map((n) => {
    if (n.includes(":")) return n;
    const plain = n.replace(",", ".");
    return /^\d+\.\d{1,2}$/.test(plain) ? Number(plain).toFixed(2).replace(/\.00$/, "") : plain;
  });
}

// Things that turn an ad into an invented customer or an unprovable claim, in German and English.
const FORBIDDEN: [RegExp, string][] = [
  [/[★⭐]|\b\d([.,]\d)?\s*(von|out of)\s*5\b|\bsterne?\b|\bstars?\b/i, "looks like a rating"],
  [/\b(unsere?n?|zufriedene[nr]?|our|happy)\s+(kund(e|en|innen)|customers?)\b/i, "speaks for customers"],
  [/\b(kund(en|innen)|customers?|mitarbeite(r|nde)|employees)\s+(sagen|lieben|berichten|say|love|report)\b/i, "speaks for customers"],
  [/\b(testimonials?|bewertung(en)?|reviews?|rezension(en)?|erfahrungsberichte?)\b/i, "mentions reviews"],
  [/\b(studien?|studies|study|umfragen?|surveys?|bewiesen|proven)\b/i, "refers to a study we do not have"],
  [/\b(garantiert|guaranteed|nr\.?\s*1|no\.?\s*1|number one|marktführer|market leader|das beste|der beste|die beste[nr]?)\b/i, "makes a superlative or guarantee"],
  [/\b(kostenlose?s?\s+(essen|probeessen|tasting|mahlzeit)|free\s+(lunch|meal|tasting)s?)\b/i, "promises free food"],
  [/\bbella\s*(und|and|\+)\s*bona\b|\bbella\s+&\s+bona\b/i, "misspells Bella&Bona"],
  [/\p{Extended_Pictographic}/u, "contains emoji"],
  [/\s[–—]\s/, "uses a dash as punctuation"],
];

export function checkText(texts: string[], allowed: string, extraNumbers: string[]): Check[] {
  const all = texts.join("\n");
  const known = new Set([...numbersIn(allowed), ...extraNumbers.flatMap(numbersIn)]);
  const strange = [...new Set(numbersIn(all).filter((n) => !known.has(n)))];
  const hits = FORBIDDEN.flatMap(([pattern, why]) => {
    const found = pattern.exec(all);
    return found ? [`"${found[0].trim()}" ${why}`] : [];
  });
  return [
    { check: "Only numbers we can prove", passed: strange.length === 0, reason: strange.length ? `Not in the brand facts: ${strange.join(", ")}` : "Every number is in the brand facts" },
    { check: "No invented customers, reviews or claims", passed: hits.length === 0, reason: hits.join("; ") || "No forbidden wording found" },
  ];
}

export function checkLengths(fields: { name: string; text: string; max: number }[]): Check {
  const long = fields.filter((f) => f.text.length > f.max);
  const empty = fields.filter((f) => !f.text.trim());
  return {
    check: "Fits the ad format", passed: long.length + empty.length === 0,
    reason: [...long.map((f) => `${f.name} has ${f.text.length} characters, the limit is ${f.max}`), ...empty.map((f) => `${f.name} is empty`)].join("; ") || "All texts are within their limits",
  };
}

const wordsOf = (text: string) => text.toLowerCase().replace(/ß/g, "ss").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

/** Share of words two texts have in common, 0 to 1. */
export function overlap(a: string, b: string): number {
  const [x, y] = [new Set(wordsOf(a)), new Set(wordsOf(b))];
  if (!x.size || !y.size) return 0;
  return [...x].filter((w) => y.has(w)).length / Math.min(x.size, y.size);
}
