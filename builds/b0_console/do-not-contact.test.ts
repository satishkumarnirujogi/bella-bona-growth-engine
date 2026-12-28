// Needs the scratch database from `npm run db:local`. All companies here are fictional.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import postgres from "postgres";

const base = "localhost:5432/bb_scratch";
process.env.DATABASE_URL_B0_CONSOLE ??= `postgresql://b0_console:local@${base}`;
const owner = postgres(process.env.DATABASE_URL_OWNER ?? `postgresql://bb_owner:local@${base}`, { max: 1 });
const { db } = await import("@/shared/db");
const { addCompany, addEntry, blockOf, loadList, removeEntry, toDomain } = await import("./do-not-contact");
const { decide, listPending } = await import("./approvals");
const { moveStage } = await import("./companies");

const run = `t${Date.now()}`;
const cities: string[] = [];
after(async () => {
  for (const e of (await loadList()).entries) if (e.name.includes(run) || e.domain?.includes(run)) await removeEntry(e.id);
  await owner`delete from core.event where campaign_id in ${owner(cities)}`;
  await owner`delete from core.lead where campaign_id in ${owner(cities)}`;
  await owner`delete from core.campaign where id in ${owner(cities)}`;
  await owner`delete from core.company where name like ${`%${run}%`}`;
  await owner.end();
  await db("b0_console").end();
});
const city = async (key: string) => {
  const [c] = await owner<{ id: string }[]>`insert into core.campaign (key, city) values (${`${run}-${key}`}, ${key}) returning id`;
  cities.push(c.id);
  return c.id;
};
const company = async (name: string, domain: string | null) => (await owner<{ id: string }[]>`select core.ensure_company(${`${name} ${run}`}, ${domain && `${domain}`}) as id`)[0].id;
const lead = async (campaign: string, id: string) => (await owner<{ id: string }[]>`select core.ensure_lead(${campaign}, ${id}) as id`)[0].id;

test("web addresses", () => {
  for (const text of ["acme.de", "https://www.acme.de/kontakt?x=1", "info@acme.de", "ACME.de:443"]) assert.equal(toDomain(text), "acme.de");
  for (const text of ["acme", "not an address", "", "10.0.0.1"]) assert.equal(toDomain(text), null);
});

test("an entry blocks the company, its subdomains and nobody else, in every city", async () => {
  const [a, b] = [await city("A"), await city("B")];
  const [main, sub, near, unnamed] = [await company("Main", `${run}.example`), await company("Sub", `shop.${run}.example`), await company("Near", `not${run}.example`), await company("Unnamed", null)];
  const inA = await lead(a, main);
  await lead(b, main);
  await addCompany(inA, "asked");
  await addCompany(inA, "customer"); // a second time changes nothing
  await addEntry({ name: ` unnamed ${run} `, domain: null, reason: "other" });
  const { entries } = await loadList();
  assert.equal(entries.filter((e) => e.domain === `${run}.example`).length, 1);
  assert.equal((await blockOf(main))?.reason, "asked");
  assert.ok(await blockOf(sub));
  assert.ok(await blockOf(unnamed));
  assert.equal(await blockOf(near), null);
  await removeEntry(entries.find((e) => e.domain === `${run}.example`)!.id);
  assert.equal(await blockOf(main), null);
  assert.ok(await blockOf(unnamed), "the other entries stay");
});

test("a no in one city counts in the others, and drafts cannot be approved", async () => {
  const [a, b] = [await city("C"), await city("D")];
  const id = await company("Refuses", `no-${run}.example`);
  const [there, here] = [await lead(a, id), await lead(b, id)];
  const [draft] = await owner<{ id: string }[]>`insert into core.approval (lead_id, subject_type, subject_id, content_hash, title, preview)
    values (${here}, 'message', gen_random_uuid(), 'x', 'Draft', '{"body":"Hello","based_on":["city"]}') returning id`;
  const waiting = async () => (await listPending()).groups.some((g) => g.lead_id === here);
  assert.ok(await waiting());
  await moveStage(there, "lost");
  assert.equal((await blockOf(id))?.city, "C");
  assert.equal(await waiting(), false);
  await assert.rejects(decide([draft.id], "approved", "test", null), /do-not-contact/);
  await moveStage(there, "new");
  assert.ok(await waiting());
  await decide([draft.id], "approved", "test", null);
});
