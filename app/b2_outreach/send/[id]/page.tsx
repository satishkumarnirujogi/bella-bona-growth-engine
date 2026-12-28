import Link from "next/link";
import { notFound } from "next/navigation";
import { getT } from "@/app/language/server";
import { loadLead, loadSettings, sql } from "@/builds/b2_outreach/context";
import { addressesFor, mailbox, sendsToCompanies } from "@/builds/b2_outreach/mail";
import { loadMessages } from "@/builds/b2_outreach/sequence";
import { SendMessage } from "../../controls";
import css from "../../outreach.module.css";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [found] = await sql()<{ lead_id: string; contact: string | null }[]>`
    select s.lead_id, k.full_name as contact from b2_outreach.message m join b2_outreach.sequence s on s.id = m.sequence_id
      left join core.contact k on k.id = s.contact_id where m.id = ${id}`;
  if (!found) notFound();
  const [t, { lead }, messages, addresses] = await Promise.all([getT(), loadLead(found.lead_id), loadMessages(found.lead_id), addressesFor(found.lead_id)]);
  const m = messages.find((message) => message.id === id)!;
  const { outreach } = await loadSettings(lead.campaign_id);
  return (
    <main className={css.page}>
      <p><Link href="/b0_console">{t("Approvals")}</Link> · <Link href="/b2_outreach/send">{t("Approved messages")}</Link> · <Link href={`/b2_outreach/lead/${lead.lead_id}`}>{lead.company_name}</Link></p>
      <h1>{t("Preview and send")}</h1>
      <p>{lead.company_name}, {t("Step {n}: {channel}", { n: m.step, channel: t.stored(m.channel === "linkedin" ? "LinkedIn" : "Email") })}</p>
      <SendMessage leadId={lead.lead_id} contact={found.contact} company={lead.company_name} mailbox={mailbox()} live={sendsToCompanies()} sender={outreach.linkedin.sender} addresses={addresses}
        message={{ id: m.id, step: m.step, channel: m.channel, subject: m.subject, body: m.body, status: m.status, sent: m.simulated_sent_at !== null }} />
    </main>
  );
}
