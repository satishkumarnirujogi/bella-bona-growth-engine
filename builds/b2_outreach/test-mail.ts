import "server-only";
import nodemailer from "nodemailer";
import { sql } from "./context";

/** Without the mailbox of the project there is no test email. */
export const testMailbox = () => (process.env.SMTP_USER && process.env.SMTP_PASSWORD ? process.env.SMTP_USER : null);

/**
 * Sends one draft to our own mailbox, to see what it looks like there. The recipient is always the sender's own address.
 * It is not a parameter, so that no caller can ever reach a company with this.
 */
export async function sendTestToOurselves(messageId: string): Promise<void> {
  const own = testMailbox();
  if (!own) throw new Error("No mailbox is set up for test emails");
  const [message] = await sql()<{ subject: string | null; body: string; name: string | null; host: string | null; port: number | null }[]>`
    select m.subject, m.body, k.full_name as name, core.get_setting(l.campaign_id, 'providers')->'email'->>'host' as host,
           (core.get_setting(l.campaign_id, 'providers')->'email'->>'port')::int as port
      from b2_outreach.message m join b2_outreach.sequence s on s.id = m.sequence_id join core.lead l on l.id = s.lead_id
      left join core.contact k on k.id = s.contact_id where m.id = ${messageId} and m.channel = 'email'`;
  if (!message) throw new Error("Only emails can be tested");
  const port = message.port ?? 465;
  const transport = nodemailer.createTransport({
    host: message.host ?? "smtp.gmail.com", port, secure: port === 465, requireTLS: port !== 465,
    auth: { user: own, pass: process.env.SMTP_PASSWORD! }, connectionTimeout: 10_000, socketTimeout: 20_000,
  });
  await transport.sendMail({
    from: { name: "Bella&Bona (Test)", address: own }, to: own,
    subject: `[TEST] ${message.subject ?? ""}`, text: message.body.replaceAll("{{name}}", message.name ?? ""),
  });
}
