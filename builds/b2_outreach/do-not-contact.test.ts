// Needs the scratch database from `npm run db:local`. All companies here are fictional, and nothing calls a model.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import postgres from "postgres";

const base = "localhost:5432/bb_scratch";
process.env.DATABASE_URL_B2_OUTREACH ??= `postgresql://b2_outreach:local@${base}`;
process.env.OPENROUTER_API_KEY = "";
const owner = postgres(process.env.DATABASE_URL_OWNER ?? `postgresql://bb_owner:local@${base}`, { max: 1 });
const { db } = await import("@/shared/db");
const { startCall } = await import("./call");
const { draftSequence } = await import("./draft");
const { leadsToDraft } = await import("./events");
const { loadQueue, markNote } = await import("./notes");
const { simulateSend } = await import("./sequence");

const run = `o${Date.now()}`;
let campaign = "", company = "";
after(async () => {
  await owner`delete from core.lead where campaign_id = ${campaign}`;
  await owner`delete from core.campaign where id = ${campaign}`;
  await owner`delete from core.company where id = ${company}`;
  await owner.end();
  await db("b2_outreach").end();
});

test("nothing is drafted, called, sent or ticked off for a blocked company", async () => {
  [{ id: campaign }] = await owner<{ id: string }[]>`insert into core.campaign (key, city) values (${run}, 'Test') returning id`;
  [{ id: company }] = await owner<{ id: string }[]>`select core.ensure_company(${`Blocked ${run}`}, ${`${run}.example`}) as id`;
  const [{ id: lead }] = await owner<{ id: string }[]>`select core.ensure_lead(${campaign}, ${company}) as id`;
  await owner`update core.lead set score = 90 where id = ${lead}`;
  await owner`insert into core.contact (company_id, full_name, is_decision_maker, source_kind) values (${company}, 'Muster Person', true, 'test')`;
  assert.deepEqual(await leadsToDraft(campaign, 10), [lead]);
  assert.equal((await loadQueue(campaign, "Europe/Berlin")).toWrite, 1);

  const before = await owner`select value from core.setting where key = 'do_not_contact' and campaign_id is null`;
  await owner`insert into core.setting as s (key, value) values ('do_not_contact', ${owner.json([{ id: run, name: run, domain: `${run}.example`, reason: "asked", added_at: "2027-01-01" }])})
    on conflict (campaign_id, key) do update set value = s.value || excluded.value`;
  try {
    assert.deepEqual(await leadsToDraft(campaign, 10), []);
    assert.equal((await loadQueue(campaign, "Europe/Berlin")).toWrite, 0);
    const refused = /do-not-contact/;
    await assert.rejects(draftSequence(lead), refused);
    await assert.rejects(startCall(lead, { language: "de-DE", persona: "", voice: "", requested: false }), refused);
    await assert.rejects(simulateSend(lead), refused);
    await assert.rejects(markNote(lead, true), refused);
  } finally {
    if (before.length) await owner`update core.setting set value = (select coalesce(jsonb_agg(e), '[]') from jsonb_array_elements(value) e where e->>'id' <> ${run}) where key = 'do_not_contact' and campaign_id is null`;
    else await owner`delete from core.setting where key = 'do_not_contact' and campaign_id is null`;
  }
});
