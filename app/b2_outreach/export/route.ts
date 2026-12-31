import { getT } from "@/app/language/server";
import { position, sql } from "@/builds/b2_outreach/context";
import { blocked } from "@/shared/do-not-contact";
import { requireStaff } from "@/shared/require-staff";

type Row = {
  rank: number; score: number | null; company_name: string; contact: string | null; role_title: string | null; persona: string;
  step: number; channel: string; wait_days: number; subject: string | null; body: string; approved: boolean;
  english_subject: string | null; english_body: string | null;
};

/** All sequences of one campaign as a Markdown file. */
export async function GET(request: Request) {
  await requireStaff("outreach.export");
  const campaign = new URL(request.url).searchParams.get("campaign") ?? "";
  if (!/^[a-z0-9_-]+$/i.test(campaign)) return new Response("Bad request", { status: 400 });
  const rows = await sql()<Row[]>`
    select v.place as rank, v.score::float as score, v.company_name, k.full_name as contact, k.role_title, coalesce(s.role, p.label) as persona,
           m.step, m.channel, m.wait_days, m.subject, m.body, core.is_approved('message', m.id, m.content_hash) as approved,
           a.preview->>'english_subject' as english_subject, a.preview->>'english_body' as english_body
      from b2_outreach.sequence s join b2_outreach.message m on m.sequence_id = s.id
      join (select v.*, ${position()} as place from core.v_lead v) v on v.lead_id = s.lead_id join core.vocab p on p.kind = 'persona' and p.key = s.persona
      left join core.contact k on k.id = s.contact_id
      left join core.approval a on a.subject_type = 'message' and a.subject_id = m.id and a.content_hash = m.content_hash
     where v.campaign_key = ${campaign} and v.company_id not in (select company_id from ${blocked(sql())} b) order by v.place, m.step`;
  const { lang } = await getT();
  let text = `# Outreach sequences: ${campaign}\n\nDrafts only. Nothing was sent.\n`;
  for (const [i, r] of rows.entries()) {
    if (r.company_name !== rows[i - 1]?.company_name) {
      text += `\n## ${r.rank}. ${r.company_name}\n\nScore ${r.score ?? "-"}. For: ${r.contact ? `${r.contact}, ${r.role_title ?? r.persona}` : r.persona}\n`;
    }
    text += `\n### Step ${r.step}: ${r.channel}, ${r.wait_days ? `${r.wait_days} days later` : "first message"} (${r.approved ? "approved" : "not approved yet"})\n\n`;
    text += `${r.subject ? `**${r.subject}**\n\n` : ""}${r.body.replaceAll("{{name}}", r.contact ?? "")}\n`;
    if (lang === "en" && r.english_body) {
      const english = `English translation, only for reading\n\n${r.english_subject ? `**${r.english_subject}**\n\n` : ""}${r.english_body.replaceAll("{{name}}", r.contact ?? "")}`;
      text += `\n${english.replace(/^/gm, "> ")}\n`;
    }
  }
  return new Response(text, {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": `attachment; filename="sequences-${campaign}.md"`, "Cache-Control": "no-store" },
  });
}
