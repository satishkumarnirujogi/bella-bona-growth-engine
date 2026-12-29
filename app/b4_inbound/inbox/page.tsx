import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import type { Text } from "@/app/language";
import { getT } from "@/app/language/server";
import { db } from "@/shared/db";
import { isStaff } from "@/shared/staff";
import type { Inputs } from "@/builds/b4_inbound/calc";
import type { Saved } from "@/builds/b4_inbound/submit";
import { euro } from "@/builds/b4_inbound/texts";
import { checkCompanies, resendEmail } from "../actions";
import styles from "../styles.module.css";

export const maxDuration = 300; // "Look up now" reads the website of a company

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getT())("Lead magnet inbox") });

const EMAIL = { pending: "Waiting", sending: "Sending", sent: "Sent", failed: "Failed", not_configured: "No mail login yet" } as const satisfies Record<string, Text>;

/** Staff only: what came in and which follow-ups fired. */
export default async function Page() {
  const t = await getT();
  const time = (date: Date) => t.date(date, { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" });
  if (!isStaff((await headers()).get("authorization"))) {
    // A plain link, because the browser has to open this address itself to ask for the password.
    return <main className={styles.memo} lang={t.lang}><h1>{t("Lead magnet inbox")}</h1><p><a className={styles.primary} href="/b4_inbound/signin">{t("Sign in")}</a></p></main>;
  }
  const rows = await db("b4_inbound")<{
    id: string; lead_id: string; created_at: Date; is_test: boolean; inputs: Inputs; result: Saved; email_status: keyof typeof EMAIL;
    company: string; city: string; full_name: string; email: string; phone: string | null; role: string | null;
    channels: string[]; stage: string; next_step: string; next_step_at: Date | null; events: { summary: string; time: string }[];
    summary: string | null; match: "domain" | "name" | "new" | null; scored: boolean; checked: { status: string; result: string | null } | null;
    call: { objections: string[] } | null;
  }[]>`
    select s.id, l.id as lead_id, s.created_at, s.is_test, s.inputs, s.result, s.email_status, co.name as company, ca.city,
           c.full_name, c.email, c.phone, p.label as role, c.consented_channels as channels,
           st.label as stage, l.next_step, l.next_step_at, l.summary, l.score is not null as scored,
           (select e.data->>'company_match' from core.event e where e.lead_id = l.id and e.type = 'inbound.submitted' and e.data->>'submission_id' = s.id::text) as match,
           (select json_build_object('status', r.status, 'result', r.stats->>'result') from core.run r
             where r.build = 'b1_leads' and r.kind = 'check_inbound' and r.cursor->>'lead_id' = l.id::text order by r.started_at desc limit 1) as checked,
           (select json_build_object('objections', coalesce(e.data->'objections', '[]')) from core.event e
             where e.lead_id = l.id and e.type = 'call.completed' and e.time > s.created_at and 'phone' = any(c.consented_channels) order by e.id desc limit 1) as call,
           (select coalesce(json_agg(json_build_object('summary', e.summary, 'time', e.time) order by e.id), '[]')
              from core.event e where e.lead_id = l.id and e.source = 'b4_inbound'
               and (e.data->>'submission_id' = s.id::text or e.time = s.created_at)
                  or e.lead_id = l.id and e.type = 'call.completed' and e.time > s.created_at and 'phone' = any(c.consented_channels)) as events
      from b4_inbound.submission s
      join core.v_contact c on c.id = s.contact_id
      join core.lead l on l.id = s.lead_id
      join core.company co on co.id = l.company_id
      join core.campaign ca on ca.id = l.campaign_id
      join core.vocab st on st.kind = 'stage' and st.key = l.stage
      left join core.vocab p on p.kind = 'persona' and p.key = c.persona
     order by s.created_at desc limit 100`;

  return (
    <main className={styles.inbox} lang={t.lang}>
      <h1>{t("Lead magnet inbox")}</h1>
      <p><a className="button" href="/b4_inbound">{t("Open the lunch calculator")}</a></p>
      {rows.length === 0 && <p>{t("Nothing yet. Fill in the calculator form and it appears here.")}</p>}
      <div className={styles.scroll}>
        {rows.length > 0 && (
          <table>
            <thead><tr><th>{t("Received")}</th><th>{t("Lead")}</th><th>{t("Request")}</th><th>{t("Status and next step")}</th><th>{t("Follow-ups")}</th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{time(row.created_at)}<br />{row.city}{row.is_test && <><br /><mark>Test</mark></>}</td>
                  <td><Link href={`/b0_console/companies/${row.lead_id}`}><b>{row.company}</b></Link><br />{row.full_name}{row.role && `, ${t.stored(row.role)}`}<br />{row.email}{row.phone && <><br />{row.phone}</>}
                    {row.match === "name" && <div className={styles.small}>{t("Matched by company name only. Please check that it is the same company.")}</div>}
                    {row.checked?.status === "done" ? <div className={styles.small}>{row.checked.result === "qualified" ? t("Company looked up: fits") : t("Company looked up: {reason}", { reason: t.stored(row.checked.result ?? "") })}</div>
                      : row.scored ? <div className={styles.small}>{t("On the lead list")}</div>
                      : row.is_test ? <div className={styles.small}>{t("Test: the company is not looked up")}</div>
                      : row.match && <form action={checkCompanies} className={styles.small}>{t("Company not looked up yet")} <button>{t("Look up now")}</button></form>}
                  </td>
                  <td>{t("{n} on site", { n: t.number(row.inputs.headcount) })}<br />{t("{amount} per dish", { amount: euro(t.lang, row.result.chosen.subsidy) })}<br />{t("{amount} a month", { amount: euro(t.lang, row.result.chosen.monthlyTotal, 0) })}<br /><a className="button small" href={`/b4_inbound/memo/${row.id}`}>{t("Proposal")}</a></td>
                  <td><b>{t.stored(row.stage)}</b><br />{t.stored(row.next_step)}{row.next_step_at && <><br />{t("Due {time}", { time: time(row.next_step_at) })}</>}<br />{t("Agreed to: {list}", { list: row.channels.map(t.stored).join(", ") || t("no further contact") })}</td>
                  <td>
                    {row.events.map((e) => <div key={e.summary}>{t.stored(e.summary)}</div>)}
                    {row.call && (
                      <div>
                        {row.summary && <p>{t.stored(row.summary)}</p>}
                        {row.call.objections.length > 0 && <p>{t("Concerns: {list}", { list: [...new Set(row.call.objections)].map(t.stored).join(", ") })}</p>}
                        <Link className="button small" href={`/b2_outreach/lead/${row.lead_id}#call`}>{t("Transcript")}</Link>
                      </div>
                    )}
                    <div>{t("Email: {status}", { status: t(EMAIL[row.email_status]) })}</div>
                    {(row.email_status === "failed" || row.email_status === "not_configured") && (
                      <form action={resendEmail}><input type="hidden" name="id" value={row.id} /><button>{t("Send email now")}</button></form>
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
