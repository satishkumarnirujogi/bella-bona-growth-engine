import "server-only";
import { createSign } from "node:crypto";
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

/** An Outlook calendar would be a second adapter here, picked with {"calendar":{"adapter":"outlook"}} in the "providers" setting. */
export function calendarProvider(setting: ProviderSetting, timeZone: string): CalendarProvider | null {
  const adapter = setting.calendar?.adapter ?? "google";
  if (adapter !== "google") throw new Error(`Outreach has no calendar adapter named "${adapter}"`);
  const { GOOGLE_CALENDAR_ID: id, GOOGLE_SERVICE_ACCOUNT_KEY: key } = process.env;
  return id && key ? google(id.trim(), key, timeZone) : null;
}

export const overlaps = (busy: Busy[], start: Date, minutes: number, except: string | null = null) =>
  busy.some((b) => b.eventId !== except && b.start.getTime() < start.getTime() + minutes * 60_000 && b.end > start);

const API = "https://www.googleapis.com/calendar/v3";
let token: { value: string; until: number } | null = null;

/** Google Calendar through a service account. The owner shares the calendar with the account's address ("Make changes to events"). */
function google(calendarId: string, keyJson: string, timeZone: string): CalendarProvider {
  async function accessToken(): Promise<string> {
    if (token && token.until > Date.now()) return token.value;
    let key: { client_email: string; private_key: string; token_uri: string };
    try { key = JSON.parse(keyJson); } catch { throw new Error("GOOGLE_SERVICE_ACCOUNT_KEY is not the complete JSON file"); }
    const now = Math.floor(Date.now() / 1000);
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({
      iss: key.client_email, scope: "https://www.googleapis.com/auth/calendar.events", aud: key.token_uri, iat: now, exp: now + 3600,
    })}`;
    const signature = createSign("RSA-SHA256").update(unsigned).sign(key.private_key, "base64url");
    const response = await fetch(key.token_uri, {
      method: "POST", signal: AbortSignal.timeout(8_000),
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
    });
    if (!response.ok) throw new Error(`Google refused the service account (${response.status})`);
    const { access_token, expires_in } = await response.json();
    token = { value: access_token, until: Date.now() + (expires_in - 60) * 1000 };
    return access_token;
  }

  async function request(path: string, method = "GET", body?: object): Promise<Response> {
    const response = await fetch(`${API}/calendars/${encodeURIComponent(calendarId)}/events${path}`, {
      method, signal: AbortSignal.timeout(8_000), body: body && JSON.stringify(body),
      headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    });
    const gone = method === "DELETE" && [404, 410].includes(response.status);
    if (!response.ok && !gone) {
      throw new Error(response.status === 404 || response.status === 403
        ? "Google Calendar is not shared with the service account, or not with the right to change events" : `Google Calendar answered ${response.status}`);
    }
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
      const response = await request(eventId ? `/${encodeURIComponent(eventId)}` : "", eventId ? "PATCH" : "POST", {
        summary: title, description: text,
        start: { dateTime: start.toISOString(), timeZone }, end: { dateTime: new Date(start.getTime() + minutes * 60_000).toISOString(), timeZone },
      });
      const { id, htmlLink } = await response.json();
      return { eventId: id, url: htmlLink };
    },
    async remove(eventId) { await request(`/${encodeURIComponent(eventId)}`, "DELETE"); },
  };
}
