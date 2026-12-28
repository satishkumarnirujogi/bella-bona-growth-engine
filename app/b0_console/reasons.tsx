import { getT } from "@/app/language/server";
import type { Reason } from "@/builds/b0_console/approvals";
import { TIME_ZONE } from "@/builds/b0_console/companies";
import css from "./console.module.css";

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return null; } };

/** Why we write to this company, with the page each reason comes from. */
export async function Reasons({ reasons, short = false }: { reasons: Reason[]; short?: boolean }) {
  const t = await getT();
  if (!reasons.length) return short ? null : <p className={css.reasons}>{t("This draft names no fact about the company.")}</p>;
  const say = (r: Reason) => {
    if (r.value === null) return t("no longer in our data");
    if (typeof r.value === "boolean") return r.value ? t("Yes") : t("No");
    return `${r.is_estimate ? `${t("about")} ` : ""}${typeof r.value === "number" ? t.number(r.value) : t.stored(r.value)}`;
  };
  const line = (r: Reason, i: number) => {
    const site = r.source_url && /^https?:\/\//.test(r.source_url) ? host(r.source_url) : null;
    return (
      <span key={i} className={css.reason}>
        {r.kind === "news" ? <strong>{say(r)}</strong> : <>{t.stored(r.label)}: {say(r)}</>}
        {r.kind === "news" && <> · {t.stored(r.label)}{r.seen && `, ${t.date(new Date(`${r.seen}T12:00:00Z`), { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric" })}`}</>}
        {site && <> · <a href={r.source_url!} target="_blank" rel="noreferrer">{t("Source: {site}", { site })}</a></>}
      </span>
    );
  };
  if (short) return line(reasons[0], 0);
  return (
    <div className={css.reasons}>
      <h4>{reasons[0].kind === "news" ? t("Why now") : t("Why this company")}</h4>
      {reasons.map(line)}
      {reasons.every((r) => r.kind === "fact" || r.kind === "basic") && <small>{t("No current news is used in this draft.")}</small>}
    </div>
  );
}
