import type { Metadata } from "next";
import { headers } from "next/headers";
import { db } from "@/shared/db";
import { isStaff } from "@/shared/staff";
import type { Inputs } from "@/builds/b4_inbound/calc";
import type { Saved } from "@/builds/b4_inbound/submit";
import { euro } from "@/builds/b4_inbound/texts";
import { resendEmail } from "../actions";
import styles from "../styles.module.css";

export const metadata: Metadata = { title: "Lead magnet inbox" };

const EMAIL = { pending: "Waiting", sending: "Sending", sent: "Sent", failed: "Failed", not_configured: "No mail login yet" };
const time = (date: Date) => date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" });

/** Staff only: what came in and which follow-ups fired. */
export default async function Page() {
  if (!isStaff((await headers()).get("authorization"))) {
    // A plain link, because the browser has to open this address itself to ask for the password.
    return <main className={styles.memo} lang="en"><h1>Lead magnet inbox</h1><p><a className={styles.primary} href="/b4_inbound/signin">Sign in</a></p></main>;
  }
  const rows = await db("b4_inbound")<{
    id: string; created_at: Date; is_test: boolean; inputs: Inputs; result: Saved; email_status: keyof typeof EMAIL;
    company: string; city: string; full_name: string; email: string; phone: string | null; role: string | null;
    channels: string[]; stage: string; next_step: string; next_step_at: Date | null; events: { summary: string; time: string }[];
  }[]>`
    select s.id, s.created_at, s.is_test, s.inputs, s.result, s.email_status, co.name as company, ca.city,
           c.full_name, c.email, c.phone, p.label as role, c.consented_channels as channels,
           st.label as stage, l.next_step, l.next_step_at,
           (select coalesce(json_agg(json_build_object('summary', e.summary, 'time', e.time) order by e.id), '[]')
              from core.event e where e.lead_id = l.id and e.source = 'b4_inbound'
               and (e.data->>'submission_id' = s.id::text or e.time = s.created_at)) as events
      from b4_inbound.submission s
      join core.v_contact c on c.id = s.contact_id
      join core.lead l on l.id = s.lead_id
      join core.company co on co.id = l.company_id
      join core.campaign ca on ca.id = l.campaign_id
      join core.vocab st on st.kind = 'stage' and st.key = l.stage
      left join core.vocab p on p.kind = 'persona' and p.key = c.persona
     order by s.created_at desc limit 100`;

  return (
    <main className={styles.inbox} lang="en">
      <h1>Lead magnet inbox</h1>
      {rows.length === 0 && <p>Nothing yet. Fill in the calculator form and it appears here.</p>}
      <div className={styles.scroll}>
        {rows.length > 0 && (
          <table>
            <thead><tr><th>Received</th><th>Lead</th><th>Request</th><th>Status and next step</th><th>Follow-ups</th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{time(row.created_at)}<br />{row.city}{row.is_test && <><br /><mark>Test</mark></>}</td>
                  <td><b>{row.company}</b><br />{row.full_name}{row.role && `, ${row.role}`}<br />{row.email}{row.phone && <><br />{row.phone}</>}</td>
                  <td>{row.inputs.headcount} on site<br />{euro("en", row.result.chosen.subsidy)} per dish<br />{euro("en", row.result.chosen.monthlyTotal, 0)} a month<br /><a href={`/b4_inbound/memo/${row.id}`}>Proposal</a></td>
                  <td><b>{row.stage}</b><br />{row.next_step}{row.next_step_at && <><br />Due {time(row.next_step_at)}</>}<br />Agreed to: {row.channels.join(", ") || "no further contact"}</td>
                  <td>
                    {row.events.map((e) => <div key={e.summary}>{e.summary}</div>)}
                    <div>Email: {EMAIL[row.email_status]}</div>
                    {(row.email_status === "failed" || row.email_status === "not_configured") && (
                      <form action={resendEmail}><input type="hidden" name="id" value={row.id} /><button>Send email now</button></form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </main>
  );
}
