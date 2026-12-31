import "server-only";
import nodemailer from "nodemailer";
import { assertMayContact } from "@/shared/do-not-contact";
import { loadLead, loadSettings, sql } from "./context";
import { markSent } from "./sequence";

/** The mailbox that sends, or null if none is set up. */
export const mailbox = () => (process.env.SMTP_USER && process.env.SMTP_PASSWORD ? process.env.SMTP_USER : null);

/**
 * Off during the case study: every email goes to our own mailbox, whatever address is chosen.
 * Only somebody with access to the hosting settings can switch it on. No page in the app can.
 */
export const sendsToCompanies = () => process.env.OUTREACH_SENDS_TO_COMPANIES === "yes";

/** "agreed" is a recorded consent to emails. A general address never has one, because no person agreed. */
export type Address = { email: string; kind: "person" | "general"; agreed: boolean };
type Email = { lead_id: string; channel: string; subject: string | null; body: string; name: string | null; host: string | null; port: number | null };

const load = async (messageId: string): Promise<Email> => {
  const [email] = await sql()<Email[]>`
    select s.lead_id, m.channel, m.subject, m.body, k.full_name as name, core.get_setting(l.campaign_id, 'providers')->'email'->>'host' as host,
           (core.get_setting(l.campaign_id, 'providers')->'email'->>'port')::int as port
      from b2_outreach.message m join b2_outreach.sequence s on s.id = m.sequence_id join core.lead l on l.id = s.lead_id
      left join core.contact k on k.id = s.contact_id where m.id = ${messageId}`;
  if (email?.channel !== "email") throw new Error("Only emails can be sent from here");
  return email;
};

/** The last line of every email: words that link to our LinkedIn page. Null if the settings name no page. */
export type Footer = { text: string; url: string };
export async function emailFooter(leadId: string): Promise<Footer | null> {
  const { lead } = await loadLead(leadId);
  const { outreach: { linkedin: { page_url: url } } } = await loadSettings(lead.campaign_id);
  return /^https:\/\//.test(url) ? { text: lead.language.startsWith("de") ? "Bella&Bona auf LinkedIn" : "Bella&Bona on LinkedIn", url } : null;
}

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** Programs that show plain text only get the words of the last line, never the raw address. */
export function render(body: string, footer: Footer | null): { text: string; html: string } {
  return {
    text: footer ? `${body}\n\n${footer.text}` : body,
    html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">${escape(body).replace(/\r?\n/g, "<br>")}${
      footer ? `<br><br><a href="${escape(footer.url)}">${escape(footer.text)}</a>` : ""}</div>`,
  };
}

/** The addresses we know for this company: the person the texts greet, then the general address from its website. */
export async function addressesFor(leadId: string): Promise<Address[]> {
  const rows = await sql()<Address[]>`
    select k.email, 'person' as kind, 'email' = any(v.consented_channels) as agreed
      from b2_outreach.sequence s join core.contact k on k.id = s.contact_id join core.v_contact v on v.id = k.id
     where s.lead_id = ${leadId} and k.email is not null
    union all
    select facts->'general_email'->>'value', 'general', false from core.v_lead where lead_id = ${leadId} and facts->'general_email'->>'value' is not null`;
  return rows.filter((row, i) => rows.findIndex((r) => r.email === row.email) === i);
}

/** Sends one approved email and marks it as sent, once. During the trial it goes to our own mailbox and names the chosen address in the subject. */
export async function sendEmail(messageId: string, address: string): Promise<void> {
  const email = await load(messageId);
  const to = address.trim();
  if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(to)) throw new Error("Choose a valid email address first");
  await assertMayContact(sql(), email.lead_id);
  const live = sendsToCompanies();
  if (live && !(await addressesFor(email.lead_id)).some((a) => a.email === to && a.agreed)) {
    throw new Error("Nobody at this address has agreed to emails, so it may not be written to (UWG §7)");
  }
  await sql().begin(async (tx) => {
    await markSent(tx, email.lead_id, messageId); // locks the message, so that a double click sends one email
    await deliver(email, live ? to : null, live ? "" : `[TRIAL, for ${to}] `);
  });
}

/** Sends a draft to our own mailbox, also before it is approved, to see what it looks like there. */
export async function sendTestToOurselves(messageId: string): Promise<void> {
  await deliver(await load(messageId), null, "[TEST] ");
}

/** Without a recipient the email goes to the mailbox that sends it. */
async function deliver(email: Email, to: string | null, prefix: string): Promise<void> {
  const own = mailbox();
  if (!own) throw new Error("No mailbox is connected");
  const footer = await emailFooter(email.lead_id);
  const port = email.port ?? 465;
  const transport = nodemailer.createTransport({
    host: email.host ?? "smtp.gmail.com", port, secure: port === 465, requireTLS: port !== 465,
    auth: { user: own, pass: process.env.SMTP_PASSWORD! }, connectionTimeout: 10_000, socketTimeout: 20_000,
  });
  try {
    await transport.sendMail({
      from: { name: "Bella&Bona", address: own }, to: to ?? own,
      subject: prefix + (email.subject ?? ""), ...render(email.body.replaceAll("{{name}}", email.name ?? ""), footer),
    });
  } catch (error) {
    console.error("email not sent", error);
    throw new Error((error as { code?: string }).code === "EAUTH"
      ? "The mailbox refused the sign-in. Check SMTP_USER and SMTP_PASSWORD in Vercel" : "The email could not be sent. Please try again");
  }
}
