import { getT } from "@/app/language/server";
import { loadBookings } from "@/builds/b2_outreach/booking";
import { loadPlan, type Line } from "@/builds/b2_outreach/call";
import { listPersonas, loadLead, loadSettings, pickPersona, sql } from "@/builds/b2_outreach/context";
import { googleAccount } from "@/builds/b2_outreach/google";
import { voicesFor } from "@/builds/b2_outreach/providers";
import { files } from "@/shared/files";
import { BookingForm } from "./controls";
import { CallPanel } from "./lead/[id]/call-panel";
import css from "./outreach.module.css";

type CallRow = {
  id: string; outcome: string; summary: string | null; booked_for: Date | null; started_at: Date; calendar: string; recording_path: string | null;
  transcript: Line[]; objections: { type: string; said: string; answer: string; resolved: boolean }[]; cost_usd: number;
};

/** The browser call with one company, its appointments and its earlier calls. "requested" is "de", "en" or "asked", if the person asked for the call. */
export async function CallSection({ leadId, requested }: { leadId: string; requested?: string }) {
  const [t, { lead, contact }] = await Promise.all([getT(), loadLead(leadId, requested ? "consented" : null)]);
  const db = sql();
  const [settings, personas, [sequence], bookings, account, plan, calls] = await Promise.all([
    loadSettings(lead.campaign_id), listPersonas(), db<{ persona: string }[]>`select persona from b2_outreach.sequence where lead_id = ${leadId}`, loadBookings(leadId), googleAccount(), requested ? null : loadPlan(leadId),
    db<CallRow[]>`select c.id, c.outcome, c.summary, c.booked_for, c.started_at, c.calendar, c.recording_path, c.transcript, c.objections, coalesce(r.cost_usd, 0)::float as cost_usd
      from b2_outreach.call c left join core.run r on r.id = c.run_id
      where c.lead_id = ${leadId} and c.ended_at is not null and jsonb_array_length(c.transcript) > 0 order by c.started_at desc`,
  ]);
  const { connected } = account;
  const persona = await pickPersona(sequence?.persona, contact);
  const show = (date: Date) => t.date(date, { timeZone: settings.timeZone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const recordings = new Map<string, string>();
  for (const call of calls) {
    if (!call.recording_path) continue;
    // A missing file or storage key must not take the whole page down.
    try { recordings.set(call.id, await files("b2_outreach").link(call.recording_path)); } catch (error) { console.error("recording link failed", error); }
  }

  return (
    <section id="call">
      <h2>{t("Practice call")}</h2>
      <p>{t("You play the prospect.")} {contact?.consented_channels.includes("phone")
        ? t("This person agreed to phone calls, but calls here are always simulated.")
        : t("A real call would not be allowed: this person has not agreed to phone calls (UWG §7).")}</p>
      {plan && !plan.done && (
        <details className={css.card} open={plan.approved}>
          <summary>{t("Plan for this call")} <span className={plan.approved ? css.approved : css.pending}>{plan.approved ? t.stored("approved") : t("not approved yet")}</span></summary>
          <p className={css.body}>{(t.lang === "en" && plan.english) || plan.body}</p>
          <p><small>{plan.approved ? t("The agent follows this plan. The call can be in another language than the plan.") : t("The agent does not use this plan until somebody approves it.")}</small></p>
        </details>
      )}
      <CallPanel leadId={leadId} persona={persona.key} personas={personas}
        languages={settings.outreach.call_languages.map((key) => ({ key, voices: voicesFor(settings.providers, key, settings.outreach.call.native_voice) }))}
        request={requested ? { language: /^[a-z]{2}$/.test(requested) ? requested : undefined } : null}
        fileName={`call-${lead.campaign_key}-${lead.rank}`} />
      <p>{connected ? t("The agent offers times that are free in our Google Calendar.") : t("No calendar is connected, so the times the agent offers are simulated.")}</p>
      {bookings.length > 0 && <h2>{t("Appointment")}</h2>}
      {bookings.map((b) => <BookingForm key={`${b.id}${b.status}`} campaignId={lead.campaign_id} connected={connected} booking={{
        ...b, when: b.starts_at ? b.starts_at.toLocaleString("sv-SE", { timeZone: settings.timeZone }).slice(0, 16).replace(" ", "T") : "" }} />)}
      {calls.map((call) => (
        <article key={call.id} className={css.card}>
          <h3>{t.stored(call.outcome.replaceAll("_", " "))}{call.booked_for && `, ${show(call.booked_for)}`}</h3>
          <small>{show(call.started_at)} · {call.calendar === "google" ? t("times checked in Google Calendar") : t("simulated times")} · {t("cost {amount}", { amount: t.usd(call.cost_usd, 4) })}</small>
          <p>{call.summary && t.stored(call.summary)}</p>
          {recordings.has(call.id) && <audio controls preload="none" src={recordings.get(call.id)} />}
          {call.objections.length > 0 && (
            <ul>{call.objections.map((o, i) => <li key={i}><strong>{t.stored(o.type)}</strong> ({o.resolved ? t("resolved") : t("open")}): “{o.said}” {t("Answer: {answer}", { answer: o.answer })}</li>)}</ul>
          )}
          <details><summary className="button small">{t("Transcript")}</summary>
            {call.transcript.map((l, i) => <p key={i}><strong>{l.role === "agent" ? t("Agent") : t("Prospect")}:</strong> {l.text}</p>)}
          </details>
        </article>
      ))}
    </section>
  );
}
