// Needs the scratch database from `npm run db:local`. Google is played by a stand-in, so nothing leaves.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import postgres from "postgres";

const base = "localhost:5432/bb_scratch";
process.env.DATABASE_URL_B2_OUTREACH ??= `postgresql://b2_outreach:local@${base}`;
const owner = postgres(process.env.DATABASE_URL_OWNER ?? `postgresql://bb_owner:local@${base}`, { max: 1 });
const SCOPE = "https://www.googleapis.com/auth/calendar.events";
const calls: string[] = [];
let answer: (url: string, body: string) => [number, object] = () => [500, {}];
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
  const body = String(init?.body ?? "");
  calls.push(`${init?.method ?? "GET"} ${url} ${body}`);
  const [status, json] = answer(String(url), body);
  return new Response(JSON.stringify(json), { status });
}) as typeof fetch;

const { db } = await import("@/shared/db");
const { calendarProvider } = await import("./calendar");
const { disconnect, finishSignIn, googleAccount, saveClient, signInUrl } = await import("./google");
const forget = () => owner`delete from b2_outreach.google_account`;
after(async () => { await forget(); await owner.end(); await db("b2_outreach").end(); });

test("connect, use, lose and withdraw a Google account", async () => {
  await forget();
  await assert.rejects(saveClient("not-an-id", "test-secret-1"), /googleusercontent/);
  await saveClient("1-test.apps.googleusercontent.com", "test-secret-1");
  const url = new URL(await signInUrl("https://app.example", "state-1"));
  assert.equal(url.searchParams.get("redirect_uri"), "https://app.example/b2_outreach/google/callback");
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.equal(await calendarProvider({}, "Europe/Berlin"), null);

  // A person who leaves the calendar box empty, or whose project lacks the API, is not connected.
  answer = () => [200, { access_token: "a", refresh_token: "r", expires_in: 3600, scope: "openid" }];
  await assert.rejects(finishSignIn("https://app.example", "code"), /calendar box/);
  answer = (to) => to.endsWith("/token") ? [200, { access_token: "a", refresh_token: "r", expires_in: 3600, scope: SCOPE }] : [403, {}];
  await assert.rejects(finishSignIn("https://app.example", "code"), /Calendar API/);
  assert.equal((await googleAccount()).connected, false);

  answer = (to) => to.endsWith("/token") ? [200, { access_token: "a", refresh_token: "refresh-1", expires_in: 3600, scope: SCOPE }]
    : to.includes("/events/gone") ? [404, {}] : [200, { summary: "own@test.example", items: [], id: "event-1", htmlLink: "https://calendar.example/1" }];
  await finishSignIn("https://app.example", "code");
  assert.deepEqual(await googleAccount(), { ready: true, connected: true, calendar: "own@test.example" });
  const [row] = await owner`select * from b2_outreach.google_account`;
  assert.ok(!JSON.stringify(row).includes("refresh-1") && !JSON.stringify(row).includes("test-secret-1"));

  const calendar = (await calendarProvider({}, "Europe/Berlin"))!;
  assert.deepEqual(await calendar.busy(new Date(), new Date()), []);
  const saved = await calendar.save({ title: "Tasting", text: "", start: new Date(), minutes: 30 }, "gone");
  assert.equal(saved.eventId, "event-1"); // an event that is no longer there is added again
  await calendar.remove("gone");
  assert.ok(!calls.some((c) => c.includes("attendees")));

  await disconnect();
  assert.ok(calls.at(-1)!.includes("/revoke token=refresh-1"));
  assert.equal((await googleAccount()).connected, false);

  // Google ends the access: the next use says so, and the page offers to connect again.
  answer = (to) => to.endsWith("/token") ? [200, { access_token: "a", refresh_token: "refresh-2", expires_in: 3600, scope: SCOPE }] : [200, { summary: "x" }];
  await finishSignIn("https://app.example", "code");
  answer = () => [400, { error: "invalid_grant" }];
  await assert.rejects((await calendarProvider({}, "Europe/Berlin"))!.busy(new Date(), new Date()), /Connect the account again/);
  assert.deepEqual(await googleAccount(), { ready: true, connected: false, calendar: "x" });
});
