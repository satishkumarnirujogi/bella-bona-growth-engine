// Needs the scratch database from `npm run db:local`. The company is fictional, and the mail server does not exist, so nothing can leave.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import postgres from "postgres";

const base = "localhost:5432/bb_scratch";
process.env.DATABASE_URL_B2_OUTREACH ??= `postgresql://b2_outreach:local@${base}`;
process.env.SMTP_USER = "own@test.example";
process.env.SMTP_PASSWORD = "test";
delete process.env.OUTREACH_SENDS_TO_COMPANIES;
const owner = postgres(process.env.DATABASE_URL_OWNER ?? `postgresql://bb_owner:local@${base}`, { max: 1 });
const { db } = await import("@/shared/db");
const { emailFooter, render, sendEmail } = await import("./mail");
const { listDecided } = await import("./overview");

const run = `m${Date.now()}`;
let campaign = "", company = "";
after(async () => {
  await owner`delete from core.lead where campaign_id = ${campaign}`;
  await owner`delete from core.campaign where id = ${campaign}`;
  await owner`delete from core.company where id = ${company}`;
  await owner.end();
  await db("b2_outreach").end();
});

test("an email needs approval and consent, and a failed one stays unsent", async () => {
  [{ id: campaign }] = await owner<{ id: string }[]>`insert into core.campaign (key, city) values (${run}, 'Test') returning id`;
  await owner`insert into core.setting (campaign_id, key, value) values (${campaign}, 'providers', '{"email":{"host":"localhost","port":1}}')`;
  [{ id: company }] = await owner<{ id: string }[]>`select core.ensure_company(${`Mail ${run}`}, ${`${run}.example`}) as id`;
  const [{ id: lead }] = await owner<{ id: string }[]>`select core.ensure_lead(${campaign}, ${company}) as id`;
  const [{ id: sequence }] = await owner<{ id: string }[]>`insert into b2_outreach.sequence (lead_id, persona, language) values (${lead}, 'office_manager', 'de') returning id`;
  const [{ id: message }] = await owner<{ id: string }[]>`
    insert into b2_outreach.message (sequence_id, step, channel, wait_days, subject, body) values (${sequence}, 1, 'email', 0, 'Test', 'Text') returning id`;
  const listed = async () => (await listDecided()).some((m) => m.id === message && m.state === "ready");

  const footer = await emailFooter(lead);
  assert.equal(footer?.text, "Bella&Bona auf LinkedIn");
  const { text, html } = render("Eins <b>\nZwei", footer);
  assert.equal(text, "Eins <b>\nZwei\n\nBella&Bona auf LinkedIn"); // no raw address
  assert.match(html, /Eins &#60;b&#62;<br>Zwei<br><br><a href="https:\/\/www\.linkedin\.com\/company\/bella-bona\/">Bella&#38;Bona auf LinkedIn<\/a>/);
  await owner`insert into core.setting (campaign_id, key, value) values (${campaign}, 'outreach', '{"linkedin":{"page_url":""}}')`;
  assert.equal(await emailFooter(lead), null);

  await assert.rejects(sendEmail(message, "info@test.example"), /approved first/);
  assert.equal(await listed(), false);
  await owner`insert into core.approval (subject_type, subject_id, lead_id, content_hash, title, preview, status, decided_by, decided_at)
    select 'message', id, ${lead}, content_hash, 'Test', '{}', 'approved', 'test', now() from b2_outreach.message where id = ${message}`;
  assert.equal(await listed(), true);

  await assert.rejects(sendEmail(message, "a@test.example, b@test.example"), /valid email address/);
  await assert.rejects(sendEmail(message, "info@test.example"), /could not be sent/); // the mail server is not there
  assert.equal(await listed(), true);

  process.env.OUTREACH_SENDS_TO_COMPANIES = "yes";
  await assert.rejects(sendEmail(message, "info@test.example"), /UWG/);
});
