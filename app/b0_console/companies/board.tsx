"use client";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { useT } from "@/app/language/client";
import type { Card as Row, Stage } from "@/builds/b0_console/companies";
import { Copy } from "../copy";
import { move } from "./actions";
import css from "./companies.module.css";

type Card = Row & { when: string | null; overdue: boolean };
const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** One column per stage. A card moves by dragging, or with the list on the company's page, which also works by keyboard and on a phone. */
export function Board({ stages, cards }: { stages: Stage[]; cards: Card[] }) {
  const t = useT();
  const [search, setSearch] = useState("");
  const [over, setOver] = useState("");
  const [failed, setFailed] = useState(false);
  const [, start] = useTransition();
  const [shown, place] = useOptimistic(cards, (all, { id, stage }: { id: string; stage: string }) => all.map((c) => (c.lead_id === id ? { ...c, stage } : c)));
  const drop = (id: string, stage: string) => {
    setOver("");
    if (!shown.some((c) => c.lead_id === id && c.stage !== stage)) return;
    start(async () => {
      place({ id, stage });
      try { await move(id, stage); setFailed(false); } catch { setFailed(true); }
    });
  };
  const words = plain(search).split(/\s+/).filter(Boolean);
  const found = shown.filter((c) => { const all = plain([c.company_name, c.contact, c.city, c.email].filter(Boolean).join(" ")); return words.every((w) => all.includes(w)); });

  return (
    <>
      <div className={css.bar}>
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Search company, person or email")} aria-label={t("Search company, person or email")} />
        <span role="status">{t("Showing {n} of {all}.", { n: found.length, all: cards.length })}</span>
      </div>
      <p className={css.muted}>{t("Drag a card to change its status. This only changes the list, nothing is sent.")}</p>
      {failed && <p role="alert">{t("That did not work. Reload the page and try again.")}</p>}
      <div className={css.board}>
        {stages.map((stage) => {
          const inside = found.filter((c) => c.stage === stage.key);
          return (
            <section key={stage.key} className={css.column} data-over={over === stage.key || undefined} aria-label={stage.label}
              onDragOver={(e) => { e.preventDefault(); setOver(stage.key); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(""); }}
              onDrop={(e) => { e.preventDefault(); drop(e.dataTransfer.getData("text/plain"), stage.key); }}>
              <h2>{stage.label} <span>{inside.length}</span></h2>
              <div className={css.cards}>
                {inside.map((c) => (
                  <article key={c.lead_id} className={css.card} draggable onDragStart={(e) => { e.dataTransfer.setData("text/plain", c.lead_id); e.dataTransfer.effectAllowed = "move"; }}>
                    <h3><Link href={`/b0_console/companies/${c.lead_id}`} draggable={false}>{c.company_name}</Link>{c.score !== null && <span className={css.score} title={t("Score")}>{t.number(c.score)}</span>}</h3>
                    <p>{c.contact ?? <span className={css.muted}>{t("No person known")}</span>}</p>
                    <p>{c.email ? <Copy value={c.email} /> : <span className={css.muted}>{t("No email found")}</span>}</p>
                    {c.next_step && <p className={c.overdue ? css.late : undefined}>{c.next_step}{c.when && ` · ${c.when}`}</p>}
                    {(c.blocked || c.pending > 0 || c.open_tasks > 0) && (
                      <p className={css.tags}>
                        {c.blocked && <span className={css.rejected}>{t("Do not contact")}</span>}
                        {c.pending > 0 && !c.blocked && <span className={css.pending}>{t("{n} to approve", { n: c.pending })}</span>}
                        {c.open_tasks > 0 && <span className={c.late ? css.rejected : css.tag}>{c.open_tasks === 1 ? t("1 task") : t("{n} tasks", { n: c.open_tasks })}</span>}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
