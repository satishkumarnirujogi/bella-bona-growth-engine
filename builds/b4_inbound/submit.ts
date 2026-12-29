import "server-only";
import { createHmac } from "node:crypto";
import { db } from "@/shared/db";
import { calculate, maxSubsidy, taxFreeSubsidy, type Inputs, type Result, type Rule } from "./calc";
import { getCampaign, getRule } from "./config";
import { findCompany } from "./match";
import { texts, type FieldError } from "./texts";
import { validate, type Submission } from "./validate";

/** What the proposal shows. Saved with the submission, so it stays the same when tax values change. */
export type Saved = { rule: Rule; chosen: Result; taxFree: Result; max: Result };

const compare = (inputs: Inputs, rule: Rule): Saved => ({
  rule,
  chosen: calculate(inputs, rule),
  taxFree: calculate({ ...inputs, subsidy: taxFreeSubsidy(inputs.price, rule) }, rule),
  max: calculate({ ...inputs, subsidy: maxSubsidy(inputs.price, rule) }, rule),
});

/** Counts this attempt and says whether the limit is used up. */
async function overLimit(kind: string, value: string, limit: number, hours: number): Promise<boolean> {
  const sql = db("b4_inbound");
  const key = `${kind}:${createHmac("sha256", process.env.DATABASE_URL_B4_INBOUND ?? "").update(value).digest("hex")}`;
  await sql`delete from b4_inbound.rate_hit where at < now() - interval '1 day'`;
  await sql`insert into b4_inbound.rate_hit (key) values (${key})`;
  const [{ hits }] = await sql<{ hits: number }[]>`
    select count(*)::int as hits from b4_inbound.rate_hit
     where key = ${key} and at > now() - make_interval(hours => ${hours})`;
  return hits > limit;
}

/** The next working day at 9:00 UTC. */
function nextWorkday(): Date {
  const day = new Date();
  do day.setUTCDate(day.getUTCDate() + 1);
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6);
  day.setUTCHours(9, 0, 0, 0);
  return day;
}

/** What sales should do. It never suggests a contact the person has not agreed to. */
function nextStep(s: Submission, headcountMin: number): string {
  if (s.callConsent) return "Call to offer a tasting (agreed to a call)"; // also for a small company: the person asked for it
  if (s.inputs.headcount < headcountMin) return `Below ${headcountMin} people on site: no active follow-up`;
  if (s.emailConsent) return "Email a tasting offer (agreed to email, not to a call)";
  return "Wait for a reply to the proposal (no consent to further contact)";
}

export async function submit(raw: unknown, ip: string): Promise<{ id: string } | { error: FieldError }> {
  const checked = validate(raw);
  if ("error" in checked) return checked;
  const s = checked.ok;
  const sql = db("b4_inbound");

  const campaign = await getCampaign(s.campaign);
  if (!campaign) return { error: "failed" };
  if (await overLimit("ip", ip, 10, 1)) return { error: "rate" };
  if (await overLimit("email", s.email, 3, 24)) return { error: "rate" };
  if (await overLimit("all", "", 200, 24)) return { error: "rate" }; // Gmail allows about 500 emails a day

  const rule = await getRule(campaign.country);
  const result = compare(s.inputs, rule);
  const t = texts[s.lang];
  const sourceKind = s.isTest ? "test" : "inbound_form";
  const origin = { channel: "lead_magnet", ...s.utm, ...(s.isTest && { is_test: true }) };

  try {
    return await sql.begin(async (tx) => {
      // Without a company domain the database cannot recognise a returning company, so look for the same person there.
      const match = await findCompany(tx, campaign.id, s.company, s.domain);
      const [{ company }] = match ? [{ company: match.id }] : await tx<{ company: string }[]>`
        select coalesce(
          (select c.company_id from core.contact c join core.company co on co.id = c.company_id
            where ${s.domain}::text is null and lower(c.email) = ${s.email} and c.source_kind = ${sourceKind}
              and lower(co.name) = lower(${s.company}) limit 1),
          core.ensure_company(${s.company}, ${s.domain})) as company`;

      // Reuse a contact only if this form created it. People found by the lead engine stay untouched.
      const [known] = await tx<{ id: string }[]>`
        select id from core.contact
         where company_id = ${company} and lower(email) = ${s.email} and source_kind = ${sourceKind} limit 1`;
      const persona = tx`(select key from core.vocab where kind = 'persona' and active and key = ${s.role})`;
      const [contact] = known
        ? await tx<{ id: string }[]>`
            update core.contact set persona = coalesce(${persona}, persona), phone = coalesce(${s.phone}, phone)
             where id = ${known.id} returning id`
        : await tx<{ id: string }[]>`
            insert into core.contact (company_id, full_name, persona, email, phone, source_kind)
            values (${company}, ${s.name}, ${persona}, ${s.email}, ${s.phone}, ${sourceKind}) returning id`;

      if (s.emailConsent) await tx`insert into core.consent (contact_id, channel, wording) values (${contact.id}, 'email', ${t.emailConsent})`;
      if (s.callConsent) await tx`insert into core.consent (contact_id, channel, wording) values (${contact.id}, 'phone', ${t.callConsent})`;

      const facts: [string, number | string | boolean][] = [["headcount_onsite", s.inputs.headcount]];
      if (s.lunchNow) facts.push(["lunch_solution", s.lunchNow], ["has_canteen", s.lunchNow === "canteen"]);
      // Only the name matched: the person may be from another company, so a proven fact stays the better one.
      const confidence = match?.by === "name" ? 0.5 : 0.8;
      // A test never adds facts to a company that somebody else found.
      for (const [key, value] of s.isTest && match && !match.own ? [] : facts) {
        await tx`insert into core.fact (company_id, key, value, confidence, note)
                 values (${company}, ${key}, ${tx.json(value)}, ${confidence}, 'Stated in the lead magnet form')`;
      }

      const [{ lead, headcount_min }] = await tx<{ lead: string; headcount_min: number }[]>`
        select core.ensure_lead(${campaign.id}, ${company}, ${tx.json(origin)}) as lead,
               coalesce((core.get_setting(${campaign.id}, 'icp')->>'headcount_min')::int, 0) as headcount_min`;
      const step = nextStep(s, headcount_min);
      const due = nextWorkday();
      // Never moves a lead backwards, for example one that already booked a tasting.
      await tx`
        update core.lead set stage = 'engaged', next_step = ${step}, next_step_at = ${due},
               summary = ${`Requested a lunch subsidy proposal: ${s.inputs.headcount} on site, EUR ${result.chosen.subsidy.toFixed(2)} per dish, about EUR ${Math.round(result.chosen.monthlyTotal)} a month`}
         where id = ${lead} and (select (config->>'order')::int from core.vocab where kind = 'stage' and key = stage)
                             <= (select (config->>'order')::int from core.vocab where kind = 'stage' and key = 'engaged')`;

      const [{ id }] = await tx<{ id: string }[]>`
        insert into b4_inbound.submission (lead_id, contact_id, inputs, result, utm, is_test, request_id, language)
        values (${lead}, ${contact.id}, ${tx.json({ ...s.inputs, lunch_now: s.lunchNow })}, ${tx.json(result)},
                ${tx.json(s.utm)}, ${s.isTest}, ${s.requestId}, ${s.lang}) returning id`;
      await tx`
        insert into core.event (type, campaign_id, lead_id, summary, data, is_simulated)
        values ('inbound.submitted', ${campaign.id}, ${lead}, ${`Lead magnet: ${s.inputs.headcount} on site`},
                ${tx.json({ submission_id: id, contact_id: contact.id, call_consent: s.callConsent, email_consent: s.emailConsent, language: s.lang, company_match: match?.by ?? "new" })}, ${s.isTest})`;

      // The first follow-up is a task for sales. It is saved together with the lead, so it cannot get lost.
      const [task] = await tx<{ id: string }[]>`
        insert into core.task (lead_id, title, due_at) values (${lead}, ${step}, ${due}) returning id`;
      await tx`
        insert into core.event (type, campaign_id, lead_id, summary, data, is_simulated)
        values ('followup.sent', ${campaign.id}, ${lead}, 'Task created for sales', ${tx.json({ kind: "sales_task", task_id: task.id })}, ${s.isTest})`;

      // utm_content is the key of the ad, so this tells the creative engine which ads bring leads.
      const counters = [["lead_magnet", "subsidy_calculator", "submissions"]];
      if (/^[a-z0-9_.-]+$/i.test(s.utm.utm_content ?? "")) counters.push(["creative", s.utm.utm_content, "leads"]);
      for (const [type, key, metric] of counters) {
        await tx`
          insert into core.metric (campaign_id, subject_type, subject_key, metric, value, is_simulated)
          values (${campaign.id}, ${type}, ${key}, ${metric}, 1, ${s.isTest})
          on conflict (campaign_id, subject_type, subject_key, metric, day, is_simulated)
          do update set value = core.metric.value + 1`;
      }
      return { id };
    });
  } catch (error) {
    // Sent twice, for example by a double click: show the proposal that is already saved.
    const [saved] = await sql<{ id: string }[]>`select id from b4_inbound.submission where request_id = ${s.requestId}`;
    if (saved) return saved;
    console.error("b4_inbound: submission failed", (error as { code?: string }).code ?? "unknown"); // no personal data in logs
    return { error: "failed" };
  }
}
