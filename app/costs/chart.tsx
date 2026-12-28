"use client";
import { useState } from "react";
import css from "./costs.module.css";

export type Column = { key: string; label: string; title: string; parts: number[]; notes: string[]; value: string };

/** Columns on one scale. Each part has its colour by position: AI first, then search credits. Every value is in the table below the chart too. */
export function Columns({ name, columns, parts, format }: { name: string; columns: Column[]; parts: string[]; format: { lang: string; digits: number } }) {
  const [open, setOpen] = useState<string | null>(null);
  const sum = (c: Column) => c.parts.reduce((a, b) => a + b, 0);
  const top = nice(Math.max(...columns.map(sum), 0));
  const money = (n: number) => n.toLocaleString(format.lang, { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", minimumFractionDigits: format.digits, maximumFractionDigits: format.digits });
  const labels = columns.length <= 12;
  return (
    <figure className={css.chart} aria-label={name}>
      {parts.length > 1 && <ul className={css.legend}>{parts.map((p, i) => <li key={p}><i data-part={i} />{p}</li>)}</ul>}
      <div className={css.plot}>
        {[1, 0.5, 0].map((step) => <div key={step} className={css.grid} style={{ bottom: `${step * 100}%` }}><span>{money(top * step)}</span></div>)}
        <div className={css.columns}>
          {columns.map((c, i) => (
            <div key={c.key} className={css.slot} tabIndex={0} aria-label={`${c.title}: ${c.value}. ${c.notes.join(". ")}`}
              onPointerEnter={() => setOpen(c.key)} onPointerLeave={() => setOpen(null)} onFocus={() => setOpen(c.key)} onBlur={() => setOpen(null)}>
              <div className={css.stack} style={{ height: `${(sum(c) / top) * 100}%` }}>
                {labels && <b>{c.value}</b>}
                {c.parts.map((n, part) => n > 0 && <i key={part} data-part={part} style={{ flexGrow: (n / sum(c)) * 100 }} />).reverse()}
              </div>
              {open === c.key && (
                <div className={css.tip} data-side={i > columns.length / 2 ? "left" : "right"} role="presentation">
                  <strong>{c.value}</strong><span>{c.title}</span>{c.notes.map((n) => <small key={n}>{n}</small>)}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      {labels && <div className={css.labels}>{columns.map((c) => <span key={c.key}>{c.label}</span>)}</div>}
    </figure>
  );
}

/** The next round number, so that the scale reads well. */
function nice(n: number) {
  if (n <= 0) return 1;
  const unit = 10 ** Math.floor(Math.log10(n));
  return [1, 1.5, 2, 2.5, 4, 5, 6, 8, 10].map((m) => m * unit).find((m) => m >= n * 1.08) ?? 20 * unit;
}

export const Print = ({ children }: { children: string }) => <button type="button" onClick={() => window.print()}>{children}</button>;
