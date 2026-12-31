// Needs the scratch database from `npm run db:local`. The company is fictional, and no model is asked.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import postgres from "postgres";

const base = "localhost:5432/bb_scratch";
process.env.DATABASE_URL_B2_OUTREACH ??= `postgresql://b2_outreach:local@${base}`;
const owner = postgres(process.env.DATABASE_URL_OWNER ?? `postgresql://bb_owner:local@${base}`, { max: 1 });
const { db } = await import("@/shared/db");
const { inEuros, isOtherLanguage, loadPlan, startCall } = await import("./call");
const { leadsToDraft } = await import("./events");
const { listCallers, listDecided } = await import("./overview");
const { simulateSend } = await import("./sequence");

const run = `p${Date.now()}`;
let campaign = "", company = "";
after(async () => {
  await owner`delete from core.lead where campaign_id = ${campaign}`;
  await owner`delete from core.run where campaign_id = ${campaign}`;
  await owner`delete from core.campaign where id = ${campaign}`;
  await owner`delete from core.company where id = ${company}`;
  await owner.end();
  await db("b2_outreach").end();
});

test("a call follows its plan only once somebody approved it", async () => {
  [{ id: campaign }] = await owner<{ id: string }[]>`insert into core.campaign (key, city) values (${run}, 'Test') returning id`;
  [{ id: company }] = await owner<{ id: string }[]>`select core.ensure_company(${`Plan ${run}`}, ${`${run}.example`}) as id`;
  const [{ id: lead }] = await owner<{ id: string }[]>`select core.ensure_lead(${campaign}, ${company}) as id`;
  const [{ id: sequence }] = await owner<{ id: string }[]>`insert into b2_outreach.sequence (lead_id, persona, language) values (${lead}, 'office_manager', 'de') returning id`;
  const steps = [{ channel: "email", wait_days: 0 }, { channel: "phone", wait_days: 5 }];
  const add = async (step: number, channel: string, body: string) =>
    (await owner<{ id: string }[]>`insert into b2_outreach.message (sequence_id, step, channel, wait_days, subject, body) values (${sequence}, ${step}, ${channel}, 5, null, ${body}) returning id`)[0].id;
  const approve = (id: string) => owner`insert into core.approval (subject_type, subject_id, lead_id, content_hash, title, preview, status, decided_by, decided_at)
    select 'message', id, ${lead}, content_hash, 'Test', '{"english_body":"In English"}', 'approved', 'test', now() from b2_outreach.message where id = ${id}`;
  const plan = async (language = "de-DE") => {
    const call = await startCall(lead, { language, persona: "office_manager", voice: "free", requested: false });
    return (await owner<{ plan: string | null }[]>`select plan from b2_outreach.call where id = ${call}`)[0].plan;
  };

  const email = await add(1, "email", "Text");
  assert.deepEqual(await leadsToDraft(campaign, 10, steps), [lead]); // the call step is missing
  const phone = await add(2, "phone", "The plan");
  assert.deepEqual(await leadsToDraft(campaign, 10, steps), []);

  assert.equal((await loadPlan(lead))?.approved, false);
  assert.equal(await plan(), null);
  await approve(email);
  await simulateSend(lead); // the plan is not a text to send, so it neither blocks sending nor is marked
  assert.equal((await loadPlan(lead))?.done, false);
  await assert.rejects(simulateSend(lead, phone), /approved first/);

  await approve(phone);
  assert.equal(await plan(), "The plan");
  assert.equal(await plan("en-GB"), "In English");
  assert.equal((await listDecided()).some((m) => m.id === phone), false);
  const planned = (await listCallers()).planned.find((p) => p.lead_id === lead);
  assert.equal(planned?.after, 1);
  assert.ok(planned?.due_at && planned.due_at > new Date());

  await owner`update b2_outreach.message set body = 'Changed' where id = ${phone}`;
  assert.equal(await plan(), null);
});

test("a turn in the wrong language is noticed", () => {
  const german = "Guten Tag, hier spricht der KI-Assistent von Bella&Bona. Dieses Gespräch wird aufgezeichnet. Ist das für Sie in Ordnung, und haben Sie kurz zwei Minuten?";
  const english = "Good morning, this is the AI assistant of Bella&Bona. This call is recorded. Is that all right with you, and do you have two minutes?";
  assert.ok(isOtherLanguage(german, "en-GB") && isOtherLanguage(english, "de-DE"));
  assert.ok(!isOtherLanguage(german, "de-DE") && !isOtherLanguage(english, "en-GB"));
  assert.ok(!isOtherLanguage("Thank you. Is that GMN Paul Müller Industrie GmbH & Co. KG, on the Äußere Bayreuther Straße?", "en-GB"));
  assert.ok(!isOtherLanguage("Danke, gern.", "en-GB"), "too short to tell");
  assert.ok(!isOtherLanguage(german, "fr-FR"));
});

test("prices are always spoken in euros", () => {
  assert.equal(inEuros("Meals cost between seven pounds ninety and ten pounds forty each."), "Meals cost between seven euros ninety and ten euros forty each.");
  assert.equal(inEuros("From £7.90, or ninety pence more."), "From 7.90 euros, or ninety cents more.");
  assert.equal(inEuros("Die Gerichte kosten ab 7,90 Euro."), "Die Gerichte kosten ab 7,90 Euro.");
});

test("a call service without an adapter stops the call", async () => {
  await owner`insert into core.setting (campaign_id, key, value) values (${campaign}, 'providers', '{"call":{"adapter":"retell"}}')`;
  const [{ id: lead }] = await owner<{ id: string }[]>`select id from core.lead where campaign_id = ${campaign}`;
  await assert.rejects(startCall(lead, { language: "de-DE", persona: "office_manager", voice: "free", requested: false }), /no adapter/);
});
