import Link from "next/link";
import { Suspense } from "react";
import { getT } from "@/app/language/server";
import { listPending } from "@/builds/b0_console/approvals";
import { isAd, waitingAds } from "./messages/ads";
import { TIME_ZONE } from "@/builds/b0_console/companies";
import { listCalls, listDue } from "@/builds/b0_console/today";
import { BUILDS, db, type Build } from "@/shared/db";
import { requireStaff } from "@/shared/require-staff";
import { Finish } from "./b0_console/companies/[id]/forms";
import { Reasons } from "./b0_console/reasons";
import css from "./today.module.css";

export const dynamic = "force-dynamic";

type T = Awaited<ReturnType<typeof getT>>;
const SHOWN = 5;

async function check(build: Build, t: T) {
  try {
    const [row] = await db(build)<{ login: string; label: string; leads: number }[]>`
      select current_user as login,
             (select label from core.vocab where kind = 'build' and key = ${build}) as label,
             (select count(*)::int from core.v_lead) as leads`;
    if (row.login !== build) return { build, label: t.stored(row.label), status: t("Wrong login: {login}", { login: row.login }) };
    return { build, label: t.stored(row.label), status: t("Connected, sees {n} leads", { n: row.leads }) };
  } catch (error) {
    console.error(`${build}: database check failed`, error);
    return { build, label: build, status: t("Not connected (see the server log)") };
  }
}

async function Status() {
  const t = await getT();
  const builds = await Promise.all(BUILDS.map((build) => check(build, t)));
  return (
    <details>
      <summary className="button small">{t("System status")}</summary>
      <table>
        <thead><tr><th>{t("Build")}</th><th>{t("Database")}</th></tr></thead>
        <tbody>{builds.map(({ build, label, status }) => <tr key={build}><td>{label}</td><td>{status}</td></tr>)}</tbody>
      </table>
    </details>
  );
}

/** What a person has to do. The app itself never contacts anyone. */
async function Work() {
  const t = await getT();
  const [{ groups: all }, calls, allDue] = await Promise.all([listPending(), listCalls(), listDue()]);
  const groups = all.filter((g) => !isAd(g.items[0]));
  const ads = (await waitingAds(all)).length;
  // The lead magnet also saves a task for each call request, which would show the same call twice.
  const due = allDue.filter((d) => !(d.title.endsWith("(agreed to a call)") && calls.some((c) => c.lead_id === d.lead_id)));
  const drafts = groups.reduce((sum, g) => sum + g.items.length, 0);
  const total = drafts + ads + calls.length + due.length;
  const show = (date: Date) => t.date(date, { timeZone: TIME_ZONE, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const never = <span className={css.never}>{t("Do not contact")}</span>;
  return (
    <>
      <p className={css.lead}>{total === 0 ? t("Nothing needs you right now.") : total === 1 ? t("1 thing needs you.") : t("{n} things need you.", { n: total })}</p>
      {calls.length > 0 && (
        <section className={css.panel}>
          <h2>{t("Calls people asked for")} <span>{calls.length}</span></h2>
          <ul>{calls.map((c) => (
            <li key={c.lead_id}>
              <div><strong>{c.contact_name}</strong>, <Link href={`/b0_console/companies/${c.lead_id}`}>{c.company_name}</Link> {c.is_test && <small>({t("Test entry")})</small>} {c.blocked && never}
                <small>{t("Asked {when}", { when: show(c.asked_at) })}</small></div>
              {!c.blocked && <Link className={css.go} href={`/messages?view=calls&id=${c.lead_id}&call=${c.language ?? "asked"}`}>{t("Start practice call")}</Link>}
            </li>
          ))}</ul>
        </section>
      )}
      {due.length > 0 && (
        <section className={css.panel}>
          <h2>{t("Tasks for today")} <span>{due.length}</span></h2>
          <ul>{due.map((d) => (
            <li key={d.task_id ?? `n${d.lead_id}`}>
              {d.task_id ? <Finish id={d.task_id} done={false} title={t.stored(d.title)} when={d.due_at ? show(d.due_at) : t("No date")} late={d.late} />
                : <div>{t.stored(d.title)}<small className={d.late ? css.late : undefined}>{d.due_at && show(d.due_at)}</small></div>}
              <div className={css.who}><Link href={`/b0_console/companies/${d.lead_id}`}>{d.company_name}</Link> {d.blocked && never}</div>
            </li>
          ))}</ul>
        </section>
      )}
      {drafts > 0 && (
        <section className={css.panel}>
          <h2>{t("Drafts to approve")} <span>{drafts}</span></h2>
          <ul>{groups.slice(0, SHOWN).map((g) => {
            const best = g.items.flatMap((i) => i.reasons).find((r) => r.kind === "news") ?? g.items.flatMap((i) => i.reasons)[0];
            return (
              <li key={g.key}>
                <div><strong>{g.lead_id ? g.title : t.stored(g.title)}</strong> <small>{g.items.length === 1 ? t("1 draft") : t("{n} drafts", { n: g.items.length })}</small>
                  {best && <Reasons reasons={[best]} short />}</div>
                <Link className={css.go} href={`/messages?id=${g.items[0].subject_id}`}>{t("Review")}</Link>
              </li>
            );
          })}</ul>
          {groups.length > SHOWN && <p><Link className="button" href="/messages">{t("See all {n} companies", { n: groups.length })}</Link></p>}
        </section>
      )}
      {ads > 0 && (
        <section className={css.panel}>
          <h2>{t("Ads to review")} <span>{ads}</span></h2>
          <p><Link className="button" href="/messages?view=ads">{t("Review")}</Link></p>
        </section>
      )}
    </>
  );
}

export default async function Home() {
  await requireStaff();
  const t = await getT();
  return (
    <main className={css.page}>
      <h1>{t("Today")}</h1>
      <Suspense fallback={<p>{t("Loading…")}</p>}><Work /></Suspense>
      <Suspense><Status /></Suspense>
    </main>
  );
}
