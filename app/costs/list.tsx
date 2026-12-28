"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useT } from "@/app/language/client";
import css from "./costs.module.css";

/** `value` sorts and filters, `text` is what people read. */
export type Cell = { value: string | number | null; text: string; href?: string; note?: string; tag?: boolean };
/** search: found with the search box above the list. pick: choose one. number: at least this much. */
export type Field = { label: string; filter: "search" | "pick" | "number" };
export type Row = { key: string; cells: Cell[] };
type Sort = { column: number; down: boolean } | null;

const SHORT = 4; // costs.module.css hides the rest on screen; a printed page has all of them

/** Empty values stay at the end, whichever way the list is sorted. */
function sorted(rows: Row[], sort: Sort, lang: string) {
  if (!sort) return rows;
  return [...rows].sort((x, y) => {
    const a = x.cells[sort.column].value, b = y.cells[sort.column].value;
    if (a === null || b === null) return Number(a === null) - Number(b === null);
    const order = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), lang, { numeric: true });
    return sort.down ? -order : order;
  });
}

function matches({ value, text, note }: Cell, filter: Field["filter"], wanted: string) {
  if (!wanted.trim()) return true;
  if (filter === "pick") return text === wanted;
  if (filter === "search") return `${text} ${note ?? ""}`.toLowerCase().includes(wanted.trim().toLowerCase());
  const least = Number(wanted.replace(",", ".").replace(/[^\d.-]/g, ""));
  return Number.isNaN(least) || (typeof value === "number" && value >= least);
}

/** A list of four rows that opens into a window with the whole list and its filters. A click beside the window closes it.
    The search stays when the window closes, because its box is on the page too. The filters do not. */
export function List({ title, search, fields, rows }: { title: string; search: string; fields: Field[]; rows: Row[] }) {
  const t = useT();
  const box = useRef<HTMLDialogElement>(null);
  const [sort, setSort] = useState<Sort>(null);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<string[]>([]);
  const inOrder = useMemo(() => sorted(rows, sort, t.lang), [rows, sort, t.lang]);
  const named = inOrder.filter((row) => fields.every((f, i) => f.filter !== "search" || matches(row.cells[i], f.filter, query)));
  const found = named.filter((row) => fields.every((f, i) => matches(row.cells[i], f.filter, f.filter === "search" ? "" : filters[i] ?? "")));
  const set = (column: number, value: string) => setFilters(fields.map((_, i) => (i === column ? value : filters[i] ?? "")));
  // Numbers start with the highest, words with A. The third click brings the first order back.
  const turn = (column: number) => {
    const first = fields[column].filter === "number";
    setSort(sort?.column !== column ? { column, down: first } : sort.down === first ? { column, down: !first } : null);
  };
  const side = (f: Field) => (f.filter === "number" ? css.number : undefined);
  const heads = (
    <tr>{fields.map((f, i) => (
      <th key={f.label} className={side(f)} aria-sort={sort?.column === i ? (sort.down ? "descending" : "ascending") : undefined}>
        <button type="button" className={css.sort} onClick={() => turn(i)}>{f.label}<span aria-hidden>{sort?.column === i ? (sort.down ? "↓" : "↑") : "↕"}</span></button>
      </th>
    ))}</tr>
  );
  const body = (list: Row[]) => list.map((row) => (
    <tr key={row.key}>{row.cells.map((c, i) => (
      <td key={i} className={side(fields[i])}>
        {c.href ? <Link href={c.href}>{c.text}</Link> : c.tag ? <span className={css.tag}>{c.text}</span> : c.text}{c.note && <span className={css.muted}> {c.note}</span>}
      </td>
    ))}</tr>
  ));

  const searchBox = <input type="search" className={css.search} aria-label={search} placeholder={search} value={query} onChange={(e) => setQuery(e.target.value)} />;
  const nothing = <p className={css.muted}>{t("Nothing matches your search or filters.")}</p>;

  return (
    <>
      {rows.length > SHORT && searchBox}
      <div className={css.scroll}><table className={css.short}><thead>{heads}</thead><tbody>{body(named)}</tbody></table></div>
      {!named.length && nothing}
      <div className={css.more}>
        <span className={css.muted}>{t("{n} of {all}", { n: Math.min(SHORT, named.length), all: named.length })}</span>
        <button type="button" onClick={() => box.current?.showModal()}>{t("Expand view")}</button>
      </div>
      <dialog ref={box} className={css.window} aria-label={title} onClose={() => setFilters([])} onClick={(e) => { if (e.target === e.currentTarget) box.current?.close(); }}>
        <div className={css.inside}>
          <header>
            <h2>{title}</h2>
            <span className={css.muted} role="status">{t("{n} of {all}", { n: found.length, all: rows.length })}</span>
            {searchBox}
            {(query || filters.some(Boolean)) && <button type="button" className={css.quiet} onClick={() => { setQuery(""); setFilters([]); }}>{t("Clear filters")}</button>}
            <button type="button" onClick={() => box.current?.close()}>{t("Close")}</button>
          </header>
          <div className={css.all}>
            <table>
              <thead>
                {heads}
                <tr className={css.filters}>{fields.map((f, i) => {
                  const label = t("Filter: {name}", { name: f.label });
                  return (
                    <th key={f.label} className={side(f)}>
                      {f.filter === "pick" ? (
                        <select aria-label={label} value={filters[i] ?? ""} onChange={(e) => set(i, e.target.value)}>
                          <option value="">{t("All")}</option>
                          {[...new Map(rows.map((r) => [r.cells[i].text, r])).values()].sort((a, b) => sorted([a, b], { column: i, down: false }, t.lang)[0] === a ? -1 : 1).map((r) => <option key={r.cells[i].text}>{r.cells[i].text}</option>)}
                        </select>
                      ) : f.filter === "number" && <input aria-label={label} inputMode="decimal" placeholder={t("At least")} value={filters[i] ?? ""} onChange={(e) => set(i, e.target.value)} />}
                    </th>
                  );
                })}</tr>
              </thead>
              <tbody>{body(found)}</tbody>
            </table>
            {!found.length && nothing}
          </div>
        </div>
      </dialog>
    </>
  );
}
