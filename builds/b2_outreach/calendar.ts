import "server-only";
import { accessToken, CALENDAR_API, googleAccount } from "./google";
import type { ProviderSetting } from "./providers";
import { atLocal } from "./slots";

export type Busy = { eventId: string; start: Date; end: Date };
export type Appointment = { title: string; text: string; start: Date; minutes: number };

/** A calendar we own. It has no way to invite anybody, so a booking can never reach a company. */
export interface CalendarProvider {
  busy(from: Date, to: Date): Promise<Busy[]>;
  /** Changes the event if there is an id, otherwise adds one. */
  save(appointment: Appointment, eventId: string | null): Promise<{ eventId: string; url: string }>;
  remove(eventId: string): Promise<void>;
}

/**
 * Null while no Google account is connected. An Outlook calendar would be a second adapter here,
 * picked with {"calendar":{"adapter":"outlook"}} in the "providers" setting.
 */
export async function calendarProvider(setting: ProviderSetting, timeZone: string): Promise<CalendarProvider | null> {
  const adapter = setting.calendar?.adapter ?? "google";
  if (adapter !== "google") throw new Error(`Outreach has no calendar adapter named "${adapter}"`);
  return (await googleAccount()).connected ? google(timeZone) : null;
}

export const overlaps = (busy: Busy[], start: Date, minutes: number, except: string | null = null) =>
  busy.some((b) => b.eventId !== except && b.start.getTime() < start.getTime() + minutes * 60_000 && b.end > start);

/** The main calendar of the connected Google account. */
function google(timeZone: string): CalendarProvider {
  async function request(path: string, method = "GET", body?: object, missingIsFine = false): Promise<Response> {
    const response = await fetch(CALENDAR_API + path, {
      method, signal: AbortSignal.timeout(8_000), body: body && JSON.stringify(body),
      headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    });
    if (!response.ok && !(missingIsFine && [404, 410].includes(response.status))) throw new Error(`Google Calendar answered ${response.status}`);
    return response;
  }

  type Time = { dateTime?: string; date?: string };
  const at = (time: Time) => new Date(time.dateTime ?? atLocal(time.date!, "00:00", timeZone)); // only all-day events have a date
  return {
    async busy(from, to) {
      const query = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true", maxResults: "2500" });
      const { items } = (await (await request(`?${query}`)).json()) as { items: { id: string; start: Time; end: Time; transparency?: string }[] };
      return items.filter((e) => e.transparency !== "transparent").map((e) => ({ eventId: e.id, start: at(e.start), end: at(e.end) }));
    },
    async save({ title, text, start, minutes }, eventId) {
      const event = {
        summary: title, description: text, status: "confirmed", // brings an event back that somebody deleted by hand
        start: { dateTime: start.toISOString(), timeZone }, end: { dateTime: new Date(start.getTime() + minutes * 60_000).toISOString(), timeZone },
      };
      // An event that was deleted, or that is in the calendar of an earlier account, is added again.
      const changed = eventId ? await request(`/${encodeURIComponent(eventId)}`, "PATCH", event, true) : null;
      const response = changed?.ok ? changed : await request("", "POST", event);
      const { id, htmlLink } = await response.json();
      return { eventId: id, url: htmlLink };
    },
    async remove(eventId) { await request(`/${encodeURIComponent(eventId)}`, "DELETE", undefined, true); },
  };
}
