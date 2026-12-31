// Needs the scratch database from `npm run db:local`. The companies are fictional, and no model and no calendar is asked.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import postgres from "postgres";

const base = "localhost:5432/bb_scratch";
process.env.DATABASE_URL_B2_OUTREACH ??= `postgresql://b2_outreach:local@${base}`;
const owner = postgres(process.env.DATABASE_URL_OWNER ?? `postgresql://bb_owner:local@${base}`, { max: 1 });
const { db } = await import("@/shared/db");
const { calendarWeeks, firstMonday, loadAvailability } = await import("./availability");
const { addBooking, book, cancelBooking } = await import("./booking");
const { callPrompt } = await import("./call");
const { loadLead, loadSettings, pickPersona } = await import("./context");

const run = `v${Date.now()}`;
let campaign = "", company = "";
after(async () => {
  await owner`delete from core.lead where campaign_id = ${campaign}`;
  await owner`delete from core.campaign where id = ${campaign}`;
  await owner`delete from core.company where id = ${company}`;
  await owner.end();
  await db("b2_outreach").end();
});

test("a booked time is no longer free, and the agent knows that it is taken", async () => {
  await owner`delete from b2_outreach.google_account`;
  [{ id: campaign }] = await owner<{ id: string }[]>`insert into core.campaign (key, city, config) values (${run}, 'Test', '{"state":"BY"}') returning id`;
  [{ id: company }] = await owner<{ id: string }[]>`select core.ensure_company(${`Free ${run}`}, ${`${run}.example`}) as id`;
  const [{ id: leadId }] = await owner<{ id: string }[]>`select core.ensure_lead(${campaign}, ${company}) as id`;
  const settings = await loadSettings(campaign);
  const before = await loadAvailability(settings);
  assert.equal(before.source, "simulated");
  const slot = before.free[1];
  const add = async (at: string) => (await owner<{ id: string }[]>`insert into b2_outreach.booking (lead_id, kind, starts_at) values (${leadId}, 'tasting', ${at}) returning id`)[0].id;

  const first = await add(slot);
  assert.ok((await loadAvailability(settings)).free.includes(slot), "a wish blocks nothing");
  await book(first);
  const now = await loadAvailability(settings);
  assert.ok(!now.free.includes(slot));
  assert.equal(now.free.length, before.free.length - 1);
  await assert.rejects(book(await add(slot)), /already taken/);

  const status = async () => (await owner<{ data: { booking_id: string; status: string } }[]>`select data from core.event where lead_id = ${leadId} and type = 'appointment.changed' order by id desc limit 1`)[0].data;
  assert.deepEqual([(await status()).booking_id, (await status()).status], [first, "booked"]);

  const cells = calendarWeeks(settings, now).flat().flatMap((d) => d.closed ? [] : d.cells);
  assert.deepEqual(cells.filter((c) => c.entry).map((c) => c.entry!.id), [first]);
  assert.equal(cells.filter((c) => c.state === "free").length, now.free.length);

  const { lead } = await loadLead(leadId);
  const prompt = callPrompt({ language: "en-GB", plan: null, slots: now.free }, lead, null, await pickPersona(null, null), settings);
  const taken = prompt.split("Taken times:\n")[1].split("Closed days:")[0].trim();
  assert.match(taken, /^- \S+ \d+ \S+: \d\d:\d\d$/);

  await cancelBooking(first);
  assert.equal((await status()).status, "cancelled");
  assert.ok((await loadAvailability(settings)).free.includes(slot));
});

test("a colleague can book a free time by hand, and a refused time leaves nothing behind", async () => {
  const [{ id: leadId }] = await owner<{ id: string }[]>`select id from core.lead where campaign_id = ${campaign}`;
  const settings = await loadSettings(campaign);
  const [first, second] = (await loadAvailability(settings)).free.map((slot) => new Date(slot));
  const form = { kind: "demo" as const, starts_at: first, people: null, food_wishes: null, notes: null };
  const rows = () => owner<{ kind: string; status: string; people: number | null; starts_at: Date }[]>`select kind, status, people, starts_at from b2_outreach.booking where lead_id = ${leadId} and status <> 'cancelled' order by starts_at`;
  await addBooking(leadId, form);
  assert.deepEqual((await rows()).map((b) => [b.kind, b.status]), [["demo", "booked"]]);
  const [lead] = await owner`select stage, next_step from core.lead where id = ${leadId}`;
  assert.deepEqual([lead.stage, lead.next_step], ["booked", "Prepare the demo"]);
  await assert.rejects(addBooking(leadId, form), /already taken/);
  await assert.rejects(addBooking(leadId, { ...form, starts_at: new Date(Date.now() - 60_000) }), /in the past/);
  assert.equal((await rows()).length, 1);

  // A wish from a call becomes the appointment and keeps what the call noted.
  await owner`insert into b2_outreach.booking (lead_id, kind, people) values (${leadId}, 'tasting', 40)`;
  await addBooking(leadId, { ...form, kind: "tasting", starts_at: second });
  assert.deepEqual((await rows()).map((b) => [b.kind, b.status, b.people]), [["demo", "booked", null], ["tasting", "booked", 40]]);

  await owner`update core.lead set stage = 'lost' where id = ${leadId}`;
  await assert.rejects(addBooking(leadId, form), /do-not-contact/);
});

test("weeks show closed days with the reason, and Google's busy times", async () => {
  const settings = await loadSettings(campaign);
  const now = new Date("2026-12-31T13:00:00Z"); // a Thursday
  const busy = [{ eventId: "g", start: new Date("2027-01-07T09:30:00Z"), end: new Date("2027-01-07T10:15:00Z") }]; // 10:30 to 11:15 in Nuremberg
  const { offerSlots } = await import("./slots");
  const offered = offerSlots("Europe/Berlin", settings.outreach.calendar, "BY", now);
  const weeks = calendarWeeks(settings, { offered, free: offered, busy, entries: [], source: "google", failed: false }, now);
  assert.equal(weeks[0][0].date, "2026-12-28");
  const epiphany = weeks.flat().find((d) => d.date === "2027-01-06");
  assert.match(epiphany!.closed!, /Epiphany/);
  const thursday = weeks.flat().find((d) => d.date === "2027-01-07")!;
  assert.deepEqual(thursday.cells.slice(0, 3).map((c) => c.state), ["taken", "taken", "free"]);

  // Later pages follow without a gap and show what is busy there, although nothing is offered yet.
  const later = [{ eventId: "h", start: new Date("2027-02-03T09:00:00Z"), end: new Date("2027-02-03T10:00:00Z") }];
  const second = calendarWeeks(settings, { offered, free: offered, busy: later, entries: [], source: "google", failed: false }, now, 2);
  assert.deepEqual([weeks.at(-1)![0].date, second[0][0].date], ["2027-01-18", "2027-01-25"]);
  assert.deepEqual(second.flat().find((d) => d.date === "2027-02-03")!.cells.slice(0, 2).map((c) => c.state), ["taken", "outside"]);
  assert.equal(firstMonday("Europe/Berlin", 1, new Date("2027-01-02T12:00:00Z")), "2027-01-04", "on a Saturday, this week is over");
});
