import Link from "next/link";
import { getT } from "@/app/language/server";
import { loadSettings, position, sql } from "@/builds/b2_outreach/context";
import { leadsToDraft } from "@/builds/b2_outreach/events";
import { listCallRequests } from "@/builds/b2_outreach/requests";
import { CALLBACK, googleAccount, PROBLEMS, type Problem } from "@/builds/b2_outreach/google";
import { mailbox as ownMailbox, sendsToCompanies } from "@/builds/b2_outreach/mail";
import { blocked } from "@/shared/do-not-contact";
import { CompanyLink } from "./company-link";
import { GoogleCalendar } from "./google/controls";
import { siteOrigin } from "./google/origin";
import { DraftAll, SyncEvents } from "./controls";
import css from "./outreach.module.css";

export const dynamic = "force-dynamic";
export const maxDuration = 120; // drafting one lead can take up to a minute

type Row = {
  lead_id: string; company_name: string; rank: number; score: number | null; stage: string; next_step: string | null;
  next_step_at: Date | null; messages: number; approved: number; outcome: string | null; linkedin_page: string | null; blocked: boolean;
};

export default async function Page({ searchParams }: { searchParams: Promise<{ campaign?: string; google?: string }> }) {
  const t = await getT();
  const db = sql();
  const campaigns = await db<{ id: string; key: string; city: string; top_n: number }[]>`
    select id, key, city, coalesce((core.get_setting(id, 'outreach')->>'top_n')::int, 10) as top_n
      from core.campaign c where active order by exists (select 1 from core.lead where campaign_id = c.id) desc,
      coalesce(config->>'is_sample', 'false'), created_at desc`;
  const { campaign: wanted, google: problem } = await searchParams;
  const campaign = campaigns.find((c) => c.key === wanted) ?? campaigns[0];
  if (!campaign) return <main><h1>{t("Outreach")}</h1><p>{t("There is no active campaign yet.")}</p></main>;
  const rows = await db<Row[]>`
    select v.lead_id, v.company_name, ${position()} as rank, v.score::float as score, st.label as stage, v.next_step, v.next_step_at, v.facts->'linkedin_page'->>'value' as linkedin_page,
           v.company_id in (select company_id from ${blocked(db)} b) as blocked,
           (select count(*)::int from b2_outreach.message m join b2_outreach.sequence s on s.id = m.sequence_id where s.lead_id = v.lead_id) as messages,
           (select count(*)::int from b2_outreach.message m join b2_outreach.sequence s on s.id = m.sequence_id
             where s.lead_id = v.lead_id and core.is_approved('message', m.id, m.content_hash)) as approved,
           (select c.outcome from b2_outreach.call c where c.lead_id = v.lead_id and c.ended_at is not null order by c.started_at desc limit 1) as outcome
      from core.v_lead v join core.vocab st on st.kind = 'stage' and st.key = v.stage
     where v.campaign_id = ${campaign.id} order by rank limit 100`;
  const settings = await loadSettings(campaign.id);
  const requests = await listCallRequests(campaign.id, settings);
  const mailbox = ownMailbox();
  const google = await googleAccount();
  const { linkedin } = settings.outreach;
  const show = (date: Date) => t.date(date, { ...WHEN, timeZone: settings.timeZone });
  const top = rows.filter((r) => r.score !== null && r.rank <= campaign.top_n);
  const unplanned = settings.outreach.steps.some((s) => s.channel === "phone") ? (await leadsToDraft(campaign.id, campaign.top_n, settings.outreach.steps)).length : 0;
  const missing = top.filter((r) => r.messages === 0 && !r.blocked).length;

  return (
    <main className={css.page}>
      <SyncEvents />
      <p className={css.notice}>{t("Simulation. Nothing on these pages can write to a company or call a real number.")}</p>
      <h1>{t("Outreach")}</h1>
      <nav className={css.tabs} aria-label={t("City")}>
        {campaigns.map((c) => (
          <Link key={c.id} href={`/b2_outreach?campaign=${c.key}`} aria-current={c.id === campaign.id ? "page" : undefined}>{c.city}</Link>
        ))}
      </nav>
      <section id="connections">
        <h2>{t("Connections")}</h2>
        <div className={css.connections}>
          <article className={css.card}>
            <h3>{t("Company email")} <span className={mailbox ? css.approved : css.pending}>{mailbox ? t("connected") : t("not connected")}</span></h3>
            <p>{mailbox ?? t("No mailbox is set up in Vercel.")}</p>
            {mailbox && <p>{sendsToCompanies() ? t("Emails go to companies whose contact has agreed to them.") : t("Trial mode: every email you send arrives in this mailbox.")}</p>}
            <p><Link className="button" href="/messages?view=ready">{t("Approved messages")}</Link></p>
          </article>
          <article className={css.card}>
            <h3>{t("Google Calendar")} <span className={google.connected ? css.approved : css.pending}>{google.connected ? t("connected") : t("not connected")}</span></h3>
            {google.connected && google.calendar && <p>{google.calendar}</p>}
            <p>{google.connected ? t("The agent offers times that are free there, and bookings are saved there. The company gets no invitation.")
              : t("The agent offers simulated times, and bookings are only saved in this app.")}</p>
            <p><Link className="button" href={`/b2_outreach/calendar?campaign=${campaign.key}`}>{t("Open the calendar")}</Link></p>
            <GoogleCalendar ready={google.ready} connected={google.connected} callback={await siteOrigin() + CALLBACK} account={mailbox}
              problem={!google.connected && problem && problem in PROBLEMS ? PROBLEMS[problem as Problem] : null} />
          </article>
          <article className={css.card}>
            <h3>LinkedIn</h3>
            <p>{linkedin.sender || t("No colleague is chosen yet.")}{linkedin.page_url && <> <a className="button small" href={linkedin.page_url} target="_blank" rel="noreferrer">{t("Company page")}</a></>}</p>
            <p>{t("Copy each text and paste it on LinkedIn, because LinkedIn does not let apps write to people.")} <Link className="button small" href="/b0_console/settings#linkedin">{t("Settings")}</Link></p>
            <p><Link className="button" href={`/b2_outreach/linkedin?campaign=${campaign.key}`}>{t("Connection notes")}</Link></p>
          </article>
          <article className={css.card}>
            <h3>{t("AI calls")} <span className={css.approved}>{t("practice calls")}</span></h3>
            <p>{t("The agent calls in the browser, and you play the prospect. A phone service can be connected here later.")}</p>
            <p><Link className="button" href="/messages?view=calls">{t("Calls")}</Link></p>
          </article>
        </div>
      </section>
      {requests.length > 0 && (
        <section>
          <h2>{t("Call requests")}</h2>
          <p>{t("These people left their number in the lunch calculator and agreed to a call by an AI assistant. The call is simulated: you play them.")}</p>
          <div className={css.scroll}>
            <table>
              <thead><tr><th>{t("Company")}</th><th>{t("Contact")}</th><th>{t("Asked")}</th><th>{t("Call at")}</th><th /></tr></thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.lead_id}>
                    <td>{r.company_name}</td><td>{r.contact_name}</td><td>{show(r.asked_at)}</td>
                    <td>{r.due_at <= new Date() ? <strong>{t("Due now")}</strong> : show(r.due_at)}</td>
                    <td>{r.blocked ? <Link className="button small" href={`/b0_console/companies/${r.lead_id}`}>{t("On the do-not-contact list")}</Link> : <Link className="button small" href={`/messages?view=calls&id=${r.lead_id}&call=${r.language ?? "asked"}`}>{t("Start call")}</Link>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {rows.length === 0 ? <p>{t("No companies here yet. The lead engine adds them.")}</p> : (
        <>
          <div className={css.bar}>
            <DraftAll campaignId={campaign.id} missing={missing} topN={campaign.top_n} />
            {unplanned > 0 && <DraftAll campaignId={campaign.id} missing={unplanned} topN={campaign.top_n} addSteps />}
            <Link className="button" href="/messages">{t("Approve drafts")}</Link>
            <Link className="button" href="/b0_console/settings">{t("Settings")}</Link>
            <a className="button" href={`/b2_outreach/export?campaign=${campaign.key}`}>{t("Download sequences")}</a>
          </div>
          <div className={css.scroll}>
            <table>
              <thead><tr><th>#</th><th>{t("Company")}</th><th>{t("Score")}</th><th>{t("Status")}</th><th>{t("Drafts approved")}</th><th>{t("Next step")}</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.lead_id}>
                    <td>{r.rank}</td>
                    <td><Link href={`/b2_outreach/lead/${r.lead_id}`}>{r.company_name}</Link> <small className={css.when}><CompanyLink page={r.linkedin_page} name={r.company_name} /></small></td>
                    <td>{r.score ?? "–"}</td>
                    <td>{t.stored(r.stage)}{r.blocked && <> <span className={css.rejected}>{t("Do not contact")}</span></>}</td>
                    <td>{r.messages ? t("{done} of {all}", { done: r.approved, all: r.messages }) : "–"}</td>
                    <td>{r.next_step ? t.stored(r.next_step) : "–"}{r.next_step_at && <small className={css.when}>{t.date(r.next_step_at, WHEN)}</small>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}

const WHEN = { timeZone: "Europe/Berlin", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } as const;
