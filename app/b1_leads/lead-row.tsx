import type { getT } from "@/app/language/server";
import styles from "./leads.module.css";

type T = Awaited<ReturnType<typeof getT>>;
type Part = { key: string; points: number; max: number; reason: string };
type Signal = { type: string; title: string; source_url: string; observed_at: string };
type Fact = { value: unknown; is_estimate?: boolean; note?: string | null; source_url?: string | null };

/** Links come from the web, so only plain web addresses are allowed. */
export function Source({ url, children }: { url?: string | null; children: React.ReactNode }) {
  return url && /^https?:\/\//.test(url) ? <a href={url} target="_blank" rel="noreferrer">{children}</a> : <>{children}</>;
}

/** One company of the ranked list. With `facts` (the names of the fact keys) it shows everything saved about it, else its batch. */
export function LeadRow({ lead: l, labels, facts, t }: { lead: Record<string, any>; labels: Map<string, string>; facts?: Map<string, string>; t: T }) {
  const size = l.facts.headcount_onsite, canteen = l.facts.has_canteen;
  const signals = l.signals as Signal[];
  const text = (v: unknown) => (v === true ? t("Yes") : v === false ? t("No") : typeof v === "number" ? t.number(v) : String(v ?? "–"));
  return (
    <tr>
      <td className={styles.number}>{l.rank}</td>
      <td className={`${styles.number} ${styles.score}`}><span>{l.score ?? "–"}</span></td>
      <td><Source url={l.website}>{l.company_name}</Source><div className={styles.muted}>{l.industry && t.stored(l.industry)}<br />{l.street && `${l.street}, `}{l.postal_code} {l.city}</div></td>
      <td className={styles.number} title={size?.note ? t.stored(size.note) : undefined}><Source url={size?.source_url}>{size?.is_estimate ? "≈ " : ""}{size?.value ?? "?"}</Source></td>
      <td><Source url={canteen?.source_url}>{canteen?.value === true ? t("Yes") : canteen?.value === false ? t("No") : t("Not stated")}</Source></td>
      {!facts && <td>{l.batch ? <>{l.batch}<div className={styles.muted}>{t.date(l.batch_at, { timeZone: "Europe/Berlin", day: "numeric", month: "short" })}</div></> : "–"}</td>}
      <td>{l.full_name ? <Source url={l.contact_source}>{l.full_name}</Source> : t("Not found")}<div className={styles.muted}>{l.role_title}</div></td>
      <td>
        <details className={styles.details}>
          <summary>{[...new Set(signals.map((s) => t.stored(labels.get(s.type) ?? s.type)))].join(", ") || t("No signal")}</summary>
          <ul>{signals.map((s) => <li key={s.type + s.source_url}><Source url={s.source_url}>{t.stored(s.title)}</Source> <span className={styles.muted}>{s.observed_at}</span></li>)}</ul>
          <ul>{((l.score_breakdown ?? []) as Part[]).map((p) => <li key={p.key}>{t("{points} of {max}: {reason}", { points: t.number(p.points), max: p.max, reason: p.key === "signals" ? p.reason.split(", ").map(t.stored).join(", ") : t.stored(p.reason) })}</li>)}</ul>
        </details>
        {facts && (
          <details className={styles.details}>
            <summary className="button small">{t("All data")}</summary>
            <dl className={styles.facts}>
              {(Object.entries(l.facts) as [string, Fact][]).map(([key, f]) => (
                <div key={key}>
                  <dt>{t.stored(facts.get(key) ?? key)}</dt>
                  <dd>{f.is_estimate && "≈ "}<Source url={typeof f.value === "string" && f.value.startsWith("https://") ? f.value : null}>{text(f.value)}</Source>{f.note && <span className={styles.muted}> {t.stored(f.note)}</span>}{f.source_url && <> <Source url={f.source_url}>{t("Source")}</Source></>}</dd>
                </div>
              ))}
            </dl>
            <a className="button small" href={`/b0_console/companies/${l.company_id}`}>{t("Company page")}</a>
          </details>
        )}
      </td>
    </tr>
  );
}
