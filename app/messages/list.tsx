"use client";
import Link from "next/link";
import { useState } from "react";
import { useT } from "@/app/language/client";
import css from "./messages.module.css";

export type Entry = { id: string; href: string; title: string; tag?: { text: string; tone: "wait" | "bad" } };
export type Company = { key: string; title: string; entries: Entry[] };

/** Every company once. A click on the name shows its emails, LinkedIn texts and call; one company is open at a time. */
export function Companies({ companies, current, own, opened }: { companies: Company[]; current?: string; own?: string; opened: boolean }) {
  const t = useT();
  const [choice, setChoice] = useState<{ at?: string; key: string | null } | null>(null);
  // Moving to another message opens its company again, whatever was clicked before.
  const open = choice && choice.at === current ? choice.key : opened ? own : null;
  return companies.map((c) => (
    <div key={c.key}>
      <button type="button" className={css.company} aria-expanded={open === c.key} data-current={own === c.key || undefined} onClick={() => setChoice({ at: current, key: open === c.key ? null : c.key })}>
        <strong>{c.title}</strong><span aria-label={t("Entries: {n}", { n: c.entries.length })}>{c.entries.length}</span>
      </button>
      {open === c.key && (
        <div className={css.entries}>
          {c.entries.map((e) => (
            <Link key={e.id} href={e.href} scroll={false} aria-current={e.id === current ? "true" : undefined}>
              {e.title}{e.tag && <span className={css[e.tag.tone]}>{e.tag.text}</span>}
            </Link>
          ))}
        </div>
      )}
    </div>
  ));
}
