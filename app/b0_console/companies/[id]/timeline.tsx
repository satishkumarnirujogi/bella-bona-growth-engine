"use client";
import Link from "next/link";
import { useState } from "react";
import { useT } from "@/app/language/client";
import type { Entry } from "@/builds/b0_console/companies";
import css from "../companies.module.css";

type Item = Omit<Entry, "at"> & { at: string };

export function Timeline({ leadId, entries }: { leadId: string; entries: Item[] }) {
  const t = useT();
  const [kind, setKind] = useState<Entry["kind"] | "all">("all");
  const tabs = { all: t("All"), message: t("Messages"), call: t("Calls"), note: t("Notes"), update: t("Updates") } as const;
  const names = { message: t("Message"), call: t("Call"), note: t("Note"), update: t("Update") } as const;
  const shown = entries.filter((e) => kind === "all" || e.kind === kind);
  return (
    <>
      <div className={css.filter} role="group" aria-label={t("Show")}>
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map((key) => (
          <button key={key} type="button" aria-pressed={key === kind} onClick={() => setKind(key)}>{tabs[key]} {key === "all" ? entries.length : entries.filter((e) => e.kind === key).length}</button>
        ))}
      </div>
      {shown.length === 0 && <p className={css.muted}>{t("Nothing here yet.")}</p>}
      <ol className={css.timeline}>
        {shown.map((e) => {
          const english = t.lang === "en" ? e.english : null;
          const body = (english?.body ?? e.text)?.replaceAll("{{name}}", `[${t("name")}]`);
          return (
            <li key={e.id} data-kind={e.kind}>
              <p className={css.when}><strong>{names[e.kind]}</strong> · {e.at}
                {e.is_simulated && <span className={css.tag}>{t("simulated")}</span>}
                {e.status && <span className={css[e.status]}>{t.stored(e.status)}{e.by && ` (${e.by})`}</span>}
              </p>
              {e.kind === "message" ? (
                <details>
                  <summary>{(english?.subject ?? e.subject) || t.stored(e.title)}</summary>
                  {english && <p className={css.muted}>{t("English translation, only for reading")}</p>}
                  <p className={css.body}>{body}</p>
                </details>
              ) : e.kind === "note" ? <><p className={css.body}>{e.text}</p><p className={css.muted}>{e.title}</p></>
                : <p>{t.stored(e.text ?? e.title)} {e.kind === "call" && <Link className="button small" href={`/b2_outreach/lead/${leadId}#call`}>{t("Transcript")}</Link>}</p>}
            </li>
          );
        })}
      </ol>
    </>
  );
}
