import "server-only";
import nodemailer from "nodemailer";
import { db } from "@/shared/db";
import type { EmailProvider } from "@/shared/ports";
import type { Inputs } from "./calc";
import type { Saved } from "./submit";
import { euro, texts, type Lang } from "./texts";

/** Gmail by default. The "providers" setting can name another SMTP server: {"email":{"host":"...","port":465}}. */
function smtp(setting: { host?: string; port?: number } | null, fromName: string): EmailProvider | null {
  const { SMTP_USER: user, SMTP_PASSWORD: pass } = process.env;
  if (!user || !pass) return null;
  const port = setting?.port ?? 465;
  const transport = nodemailer.createTransport({
    host: setting?.host ?? "smtp.gmail.com", port, secure: port === 465, requireTLS: port !== 465,
    auth: { user, pass }, connectionTimeout: 10_000, socketTimeout: 20_000,
  });
  return {
    async send({ to, subject, text }) {
      const sent = await transport.sendMail({ from: { name: fromName, address: user }, to: { name: "", address: to }, subject, text });
      return { value: { messageId: sent.messageId }, costUsd: 0, model: "smtp" };
    },
  };
}

function siteUrl(): string {
  const host = process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : process.env.VERCEL_BRANCH_URL;
  return host ? `https://${host}` : "http://localhost:3000";
}

/** Emails the proposal link to the person who filled in the form. Safe to call again: it sends once. */
export async function sendProposal(submissionId: string): Promise<void> {
  const sql = db("b4_inbound");
  // Claiming the row first means two calls at the same time cannot both send.
  const [row] = await sql<{
    lead_id: string; campaign_id: string; is_test: boolean; language: Lang; inputs: Inputs; result: Saved;
    full_name: string; email: string; provider: { host?: string; port?: number } | null;
  }[]>`
    update b4_inbound.submission s set email_status = 'sending', email_at = now()
      from core.contact c, core.lead l
     where s.id = ${submissionId} and c.id = s.contact_id and l.id = s.lead_id
       and (s.email_status in ('pending', 'failed', 'not_configured')
            or (s.email_status = 'sending' and s.email_at < now() - interval '10 minutes'))
    returning s.lead_id, l.campaign_id, s.is_test, s.language, s.inputs, s.result, c.full_name, c.email,
              core.get_setting(l.campaign_id, 'providers')->'email' as provider`;
  if (!row) return;

  const finish = (status: string) =>
    sql`update b4_inbound.submission set email_status = ${status}, email_at = now() where id = ${submissionId}`;
  const t = texts[row.language].mail;
  const mailer = smtp(row.provider, t.from);
  if (!mailer) {
    await finish("not_configured");
    return;
  }

  const { chosen, rule } = row.result;
  let failure: string | null = null;
  try {
    await mailer.send({
      to: row.email,
      subject: t.subject(rule.year),
      text: t.body({
        name: row.full_name,
        link: `${siteUrl()}/b4_inbound/memo/${submissionId}`,
        subsidy: euro(row.language, chosen.subsidy),
        month: euro(row.language, chosen.monthlyTotal, 0),
        tax: euro(row.language, chosen.monthlyTax, 0),
      }),
    });
  } catch (error) {
    failure = (error as { code?: string }).code ?? "unknown"; // the message could contain the address
  }
  await finish(failure ? "failed" : "sent");
  await sql`
    insert into core.run (campaign_id, kind, status, error, is_simulated, finished_at)
    values (${row.campaign_id}, 'followup_email', ${failure ? "failed" : "done"}, ${failure}, ${row.is_test}, now())`;
  if (failure) {
    console.error("b4_inbound: follow-up email failed", failure);
    return;
  }
  await sql`
    insert into core.event (type, campaign_id, lead_id, summary, data, is_simulated)
    values ('followup.sent', ${row.campaign_id}, ${row.lead_id}, 'Proposal emailed to the person who asked for it',
            ${sql.json({ kind: "email", submission_id: submissionId })}, ${row.is_test})`;
}
