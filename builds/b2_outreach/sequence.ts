import "server-only";
import { loadSettings, sql } from "./context";
import { requestApproval } from "./draft";
import { toEnglish } from "./translate";

export type Message = {
  id: string; step: number; channel: string; wait_days: number; subject: string | null; body: string;
  facts_used: string[]; simulated_sent_at: Date | null; status: "pending" | "approved" | "rejected"; note: string | null;
  /** Only for reading. It belongs to this exact version, so an edited message has none. */
  english_subject: string | null; english_body: string | null;
};

export async function loadMessages(leadId: string): Promise<Message[]> {
  return sql()<Message[]>`
    select m.id, m.step, m.channel, m.wait_days, m.subject, m.body, m.facts_used, m.simulated_sent_at,
           coalesce(a.status, 'pending') as status, a.note,
           a.preview->>'english_subject' as english_subject, a.preview->>'english_body' as english_body
      from b2_outreach.message m join b2_outreach.sequence s on s.id = m.sequence_id
      left join core.approval a on a.subject_type = 'message' and a.subject_id = m.id and a.content_hash = m.content_hash
     where s.lead_id = ${leadId} order by m.step`;
}

/** An edit changes the content hash, so any earlier approval stops counting and a new one is requested. */
export async function editMessage(messageId: string, subject: string | null, body: string): Promise<void> {
  if (!body.trim()) throw new Error("The message is empty");
  const text = { subject: subject?.trim() || null, body: body.trim() };
  const english = await translateEdit(messageId, text);
  await sql().begin(async (tx) => {
    await tx`update b2_outreach.message set subject = ${text.subject}, body = ${text.body}, simulated_sent_at = null where id = ${messageId}`;
    await requestApproval(tx, messageId, english);
    await tx`update core.lead set next_step = 'Review the drafts' where stage = 'drafted' and id =
      (select s.lead_id from b2_outreach.message m join b2_outreach.sequence s on s.id = m.sequence_id where m.id = ${messageId})`;
  });
}

async function translateEdit(messageId: string, text: { subject: string | null; body: string }) {
  const db = sql();
  const [old] = await db<{ campaign_id: string; language: string; known: boolean }[]>`
    select l.campaign_id, s.language, exists (select 1 from core.approval a where a.subject_type = 'message' and a.subject_id = m.id
             and a.content_hash = md5(coalesce(${text.subject}::text, '') || '|' || ${text.body}::text)) as known
      from b2_outreach.message m join b2_outreach.sequence s on s.id = m.sequence_id join core.lead l on l.id = s.lead_id where m.id = ${messageId}`;
  if (!old || old.known) return null; // this exact version already has its approval row, with its translation
  const { providers } = await loadSettings(old.campaign_id);
  const { value: [english], costUsd } = await toEnglish([text], old.language, providers);
  if (costUsd) {
    await db`insert into core.run (campaign_id, kind, status, finished_at, cost_usd) values (${old.campaign_id}, 'translate', 'done', now(), ${costUsd})`;
  }
  return english;
}

/** SIMULATION. Marks one message, or the whole sequence, as sent if, and only if, a person approved it. No code here can send anything. */
export async function simulateSend(leadId: string, messageId?: string): Promise<void> {
  await sql().begin(async (tx) => {
    const messages = await tx<{ id: string; approved: boolean }[]>`
      select m.id, core.is_approved('message', m.id, m.content_hash) as approved
        from b2_outreach.message m join b2_outreach.sequence s on s.id = m.sequence_id where s.lead_id = ${leadId}
         and m.id = coalesce(${messageId ?? null}::uuid, m.id) for update of m`;
    if (messages.length === 0 || messages.some((m) => !m.approved)) throw new Error(messageId ? "This message has to be approved first" : "Every message has to be approved first");
    const [lead] = await tx<{ stage: string }[]>`select stage from core.lead where id = ${leadId}`;
    if (lead.stage === "lost") throw new Error("This company said no, so nothing more goes out");
    await tx`update b2_outreach.message set simulated_sent_at = now() where id in ${tx(messages.map((m) => m.id))}`;
    await tx`update core.lead set stage = 'contacted', next_step = 'Wait for a reply, or call (simulation)' where id = ${leadId} and stage in ('new', 'drafted')`;
  });
}
