// Sorting and filtering of the lead list. The state lives in the page address, so a view can be linked and reloaded.
export const SORTS = ["score", "company", "onsite", "canteen"] as const;
export type Sort = (typeof SORTS)[number];
export type Dir = "asc" | "desc";
export const CANTEEN = ["no", "unknown", "yes"] as const;
export const SIZES = { "50-249": [50, 249], "250-999": [250, 999], "1000": [1000, Infinity], unknown: null } as const;
export const SCORES = ["40", "50", "55", "60"] as const;
export type View = { sort: Sort; dir: Dir; canteen: (typeof CANTEEN)[number] | ""; size: keyof typeof SIZES | ""; min: (typeof SCORES)[number] | ""; batch: string };
type Row = { rank: number; score: number | null; company_name: string; facts: Record<string, any>; batch?: number | null };

/** The direction that a first click on a column gives: best score and most people first, names from A, no canteen first. */
export const firstDir = (sort: Sort): Dir => (sort === "score" || sort === "onsite" ? "desc" : "asc");

export function parseView(query: Record<string, string | string[] | undefined>): View {
  const pick = <T extends string>(key: string, allowed: readonly T[]) => allowed.find((a) => a === query[key]);
  const sort = pick("sort", SORTS) ?? "score";
  return {
    sort, dir: pick("dir", ["asc", "desc"] as const) ?? firstDir(sort),
    canteen: pick("canteen", CANTEEN) ?? "", size: pick("size", Object.keys(SIZES) as (keyof typeof SIZES)[]) ?? "",
    min: pick("min", SCORES) ?? "", batch: typeof query.batch === "string" && /^\d{1,6}$/.test(query.batch) ? query.batch : "",
  };
}

const canteen = (row: Row) => { const v = row.facts.has_canteen?.value; return v === true ? "yes" : v === false ? "no" : "unknown"; };
const onsite = (row: Row) => { const v = row.facts.headcount_onsite?.value; return typeof v === "number" ? v : null; };
const names = new Intl.Collator("de", { sensitivity: "base", numeric: true });

export function applyView<T extends Row>(rows: T[], view: View): T[] {
  const range = view.size && SIZES[view.size];
  const kept = rows.filter((row) => {
    const n = onsite(row);
    return (!view.canteen || canteen(row) === view.canteen)
      && (!view.min || (row.score ?? 0) >= Number(view.min)) && (!view.batch || row.batch === Number(view.batch))
      && (!view.size || (range ? n !== null && n >= range[0] && n <= range[1] : n === null));
  });
  const value = (row: T) => (view.sort === "score" ? row.score : view.sort === "onsite" ? onsite(row) : CANTEEN.indexOf(canteen(row)));
  const sign = view.dir === "asc" ? 1 : -1;
  return kept.sort((a, b) => {
    const byName = names.compare(a.company_name, b.company_name);
    if (view.sort === "company") return sign * byName;
    const x = value(a), y = value(b);
    // An unknown number goes last in both directions. Equal rows keep the ranking.
    if (x === null || y === null) return Number(x === null) - Number(y === null) || a.rank - b.rank || byName;
    return sign * (x - y) || a.rank - b.rank || byName;
  });
}
