import "server-only";
import { calendarProvider, overlaps, type Busy } from "./calendar";
import { sql, type Outreach } from "./context";
import { addDays, weekday } from "./holidays";
import type { ProviderSetting } from "./providers";
import { atLocal, offerSlots, reasonClosed } from "./slots";

type Rules = { outreach: Pick<Outreach, "calendar">; providers: ProviderSetting; timeZone: string; state?: string };
/** An appointment in this app. An open one is a wish that a colleague still has to confirm, so it blocks nothing. */
export type Entry = { id: string; lead_id: string; company_name: string; kind: "tasting" | "demo"; status: "open" | "booked"; starts_at: Date };
export type Availability = { offered: string[]; free: string[]; busy: Busy[]; entries: Entry[]; source: "google" | "simulated"; failed: boolean };

/**
 * The one answer to "when are we free?", for the AI caller and for the Calendar page: our rules, less what is in Google, less what is booked here.
 * Busy times are read up to the last time on offer, or up to `until` if that is later.
 */
export async function loadAvailability({ outreach, providers, timeZone, state }: Rules, now = new Date(), until = now): Promise<Availability> {
  const { minutes } = outreach.calendar;
  const offered = offerSlots(timeZone, outreach.calendar, state, now);
  const entries = await sql()<Entry[]>`
    select b.id, b.lead_id, c.name as company_name, b.kind, b.status, b.starts_at
      from b2_outreach.booking b join core.lead l on l.id = b.lead_id join core.company c on c.id = l.company_id
     where b.status <> 'cancelled' and b.starts_at > ${now}::timestamptz - interval '7 days' order by b.starts_at`;
  let busy: Busy[] = [], source: Availability["source"] = "simulated", failed = false;
  try {
    const calendar = await calendarProvider(providers, timeZone);
    const end = Math.max(until.getTime(), offered.length ? Date.parse(offered.at(-1)!) + minutes * 60_000 : 0);
    if (calendar && end > now.getTime()) busy = await calendar.busy(now, new Date(end));
    if (calendar) source = "google";
  } catch (error) {
    failed = true;
    console.error("calendar not read, only the appointments in this app are known", error);
  }
  const taken = [...busy, ...entries.filter((e) => e.status === "booked").map((e) => ({ eventId: e.id, start: e.starts_at, end: new Date(e.starts_at.getTime() + minutes * 60_000) }))];
  return { offered, free: offered.filter((slot) => !overlaps(taken, new Date(slot), minutes)), busy, entries, source, failed };
}

export type Cell = { time: string; state: "free" | "taken" | "outside" | "booked"; entry?: Entry };
export type Day = { date: string; closed: string | null; cells: Cell[] };

export const WEEKS = 4; // on one page

/** The Monday on which a page of the calendar starts. Page 1 starts with this week, or on a weekend with the next one. */
export function firstMonday(timeZone: string, page = 1, now = new Date()): string {
  const today = now.toLocaleDateString("en-CA", { timeZone }), past = (weekday(today) + 6) % 7;
  return addDays(today, (past > 4 ? 7 : 0) - past + (page - 1) * WEEKS * 7);
}

/** Monday to Friday, for one page of weeks. */
export function calendarWeeks({ outreach: { calendar }, timeZone, state }: Rules, { free, busy, entries }: Availability, now = new Date(), page = 1): Day[][] {
  const monday = firstMonday(timeZone, page, now);
  return Array.from({ length: WEEKS }, (_, week) => {
    const start = addDays(monday, week * 7);
    return [0, 1, 2, 3, 4].map((i) => {
      const date = addDays(start, i);
      return {
        date, closed: reasonClosed(date, calendar, state),
        cells: calendar.times.map((time): Cell => {
          const slot = atLocal(date, time, timeZone), at = new Date(slot);
          const entry = entries.find((e) => e.status === "booked" && overlaps([{ eventId: e.id, start: e.starts_at, end: new Date(e.starts_at.getTime() + calendar.minutes * 60_000) }], at, calendar.minutes));
          if (entry) return { time, state: "booked", entry };
          if (overlaps(busy, at, calendar.minutes)) return { time, state: "taken" };
          return { time, state: free.includes(slot) ? "free" : "outside" };
        }),
      };
    });
  });
}
