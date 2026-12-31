import type { Metadata } from "next";
import Link from "next/link";
import { getT } from "@/app/language/server";
import { calendarWeeks, firstMonday, loadAvailability, type Cell, type Entry } from "@/builds/b2_outreach/availability";
import { loadSettings, sql } from "@/builds/b2_outreach/context";
import { blocked } from "@/shared/do-not-contact";
import { requireStaff } from "@/shared/require-staff";
import { AddAppointment, AddButton } from "./add";
import css from "./calendar.module.css";

const PAGES = 13; // a year ahead

export const dynamic = "force-dynamic";
export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getT())("Calendar") });

export default async function Page({ searchParams }: { searchParams: Promise<{ campaign?: string; page?: string }> }) {
  await requireStaff();
  const [t, { campaign: wanted, page: asked }] = await Promise.all([getT(), searchParams]);
  const campaigns = await sql()<{ id: string; key: string; city: string }[]>`
    select id, key, city from core.campaign c where active
     order by exists (select 1 from core.lead where campaign_id = c.id) desc, coalesce(config->>'is_sample', 'false'), created_at desc`;
  const campaign = campaigns.find((c) => c.key === wanted) ?? campaigns[0];
  if (!campaign) return <main><h1>{t("Calendar")}</h1><p>{t("There is no active campaign yet.")}</p></main>;
  const settings = await loadSettings(campaign.id);
  const now = new Date();
  const page = Math.min(Math.max(Math.trunc(Number(asked)) || 1, 1), PAGES);
  const availability = await loadAvailability(settings, now, new Date(`${firstMonday(settings.timeZone, page + 1, now)}T00:00:00Z`));
  const weeks = calendarWeeks(settings, availability, now, page);
  const companies = await sql()<{ lead_id: string; name: string }[]>`
    select l.id as lead_id, c.name from core.lead l join core.company c on c.id = l.company_id
     where l.campaign_id = ${campaign.id} and l.company_id not in (select company_id from ${blocked(sql())} b) order by lower(c.name)`;
  const { source, failed, offered, free, entries } = availability;
  const lastOffered = offered.length ? new Date(offered.at(-1)!).toLocaleDateString("en-CA", { timeZone: settings.timeZone }) : null;
  const to = (n: number) => `/b2_outreach/calendar?campaign=${campaign.key}${n > 1 ? `&page=${n}` : ""}#weeks`;
  const full = (date: string) => t.date(new Date(`${date}T12:00:00Z`), { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
  const day = (date: string, long = false) => t.date(new Date(`${date}T12:00:00Z`), { timeZone: "UTC", weekday: long ? "long" : "short", day: "numeric", month: long ? "long" : "short" });
  const when = (date: Date) => t.date(date, { timeZone: settings.timeZone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const NAMES = { free: t("Free"), taken: t("Busy"), booked: t("Booked"), outside: t("Not offered") } satisfies Record<Cell["state"], string>;
  const kind = (e: Entry) => (e.kind === "demo" ? t("Demo") : t("Tasting"));
  const upcoming = entries.filter((e) => e.starts_at > now);

  return (
    <main className={css.page}>
     <AddAppointment campaignId={campaign.id} companies={companies} connected={source === "google"}>
      <h1>{t("Calendar")}</h1>
      <p>{t("This is what the AI caller sees. It offers the free times. If a customer wants a time that is busy or booked, it suggests the nearest free one. Click a free time to book it yourself.")}</p>
      {campaigns.length > 1 && (
        <nav className={css.cities} aria-label={t("City")}>
          {campaigns.map((c) => <Link key={c.id} href={`/b2_outreach/calendar?campaign=${c.key}`} aria-current={c.id === campaign.id ? "page" : undefined}>{c.city}</Link>)}
        </nav>
      )}
      {failed ? <p role="alert" className={css.problem}>{t("Google Calendar could not be read, so busy times from there are missing. Connect it again in Outreach.")}</p>
        : <p>{source === "google" ? t("Checked in Google Calendar just now. To block a time, add an event there.") : t("No Google Calendar is connected, so only the appointments in this app count as busy.")}</p>}
      <div className="actions">
        {companies.length > 0 && <AddButton>{t("Add an appointment")}</AddButton>}
        {source === "google" ? <a className="button" href="https://calendar.google.com/calendar/r" target="_blank" rel="noreferrer">{t("Open Google Calendar")}</a>
          : <Link className="button" href="/b2_outreach#connections">{t("Connect Google Calendar")}</Link>}
        <Link className="button" href="/b0_console/settings#appointments">{t("Change times and closed days")}</Link>
      </div>

      <ul className={css.legend}>
        <li><span data-state="free">{NAMES.free}</span> {t("the agent offers it ({n} times)", { n: t.number(free.length) })}</li>
        <li><span data-state="booked">{NAMES.booked}</span> {t("an appointment with a company")}</li>
        <li><span data-state="taken">{NAMES.taken}</span> {t("something else is in Google Calendar")}</li>
        <li><span data-state="outside">{NAMES.outside}</span> {t("too soon or too far ahead")}</li>
      </ul>

      {lastOffered && <p>{t("The agent offers times up to {date}. This moves on by itself every working day. A later wish is noted for a colleague to confirm.", { date: day(lastOffered, true) })}</p>}
      <nav id="weeks" className={css.pages} aria-label={t("Weeks")}>
        <h2 aria-live="polite">{t("{from} to {to}", { from: full(weeks[0][0].date), to: full(weeks.at(-1)![4].date) })}</h2>
        <div className="actions">
          {page > 1 && <Link className="button" href={to(1)}>{t("This week")}</Link>}
          {page > 1 && <Link className="button" href={to(page - 1)}>{t("Previous weeks")}</Link>}
          {page < PAGES && <Link className="button" href={to(page + 1)}>{t("Next weeks")}</Link>}
        </div>
      </nav>
      {weeks.map((week) => (
        <section key={week[0].date} className={css.week} aria-label={t("Week of {date}", { date: day(week[0].date, true) })}>
          {week.map((d) => (
            <div key={d.date} className={css.day}>
              <h2>{day(d.date)}</h2>
              {d.closed && !d.cells.some((c) => c.entry) ? <p className={css.closed}>{t("Closed")}<small>{t.stored(d.closed)}</small></p>
                : d.cells.every((c) => c.state === "outside") ? <p className={css.closed}>{lastOffered && d.date > lastOffered ? t("Not open yet") : NAMES.outside}</p> : (
                <ul>
                  {d.cells.map((c) => (
                    <li key={c.time} data-state={c.state}>
                      {c.state === "free" && companies.length > 0 ? (
                        <AddButton at={`${d.date}T${c.time}`} className={css.slot} label={t("Book {time}", { time: `${day(d.date, true)}, ${c.time}` })}><time>{c.time}</time> {NAMES.free}</AddButton>
                      ) : <><time>{c.time}</time>{" "}
                        {c.entry ? <Link href={`/b2_outreach/lead/${c.entry.lead_id}#call`}>{c.entry.company_name}</Link> : NAMES[c.state]}</>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      ))}

      <section>
        <h2>{t("Appointments")}</h2>
        {upcoming.length === 0 ? <p>{t("No appointments yet. They appear here after a call, or when you add one.")}</p> : (
          <div className={css.scroll}>
            <table>
              <thead><tr><th>{t("Date")}</th><th>{t("Company")}</th><th>{t("Appointment")}</th><th>{t("Status")}</th></tr></thead>
              <tbody>
                {upcoming.map((e) => (
                  <tr key={e.id}>
                    <td>{when(e.starts_at)}</td>
                    <td><Link href={`/b2_outreach/lead/${e.lead_id}#call`}>{e.company_name}</Link></td>
                    <td>{kind(e)}</td>
                    <td>{e.status === "booked" ? <span className="tag good">{NAMES.booked}</span> : <span className="tag wait">{t("Wished, please confirm")}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
     </AddAppointment>
    </main>
  );
}
