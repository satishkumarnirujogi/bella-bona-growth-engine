import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import type { Text } from "@/app/language";
import { getT } from "@/app/language/server";
import { listPending, type Pending } from "@/builds/b0_console/approvals";
import { TIME_ZONE } from "@/builds/b0_console/companies";
import { loadLead, loadSettings } from "@/builds/b2_outreach/context";
import { addressesFor, emailFooter, mailbox, sendsToCompanies } from "@/builds/b2_outreach/mail";
import { greeted, listCallers, listDecided, loadNote, type Item } from "@/builds/b2_outreach/overview";
import { loadMessages } from "@/builds/b2_outreach/sequence";
import { requireStaff } from "@/shared/require-staff";
import { CompanyLink } from "../b0_console/company-link";
import { Copy } from "../b0_console/copy";
import { Draft } from "../b0_console/draft";
import { Reasons } from "../b0_console/reasons";
import { channelName } from "../b2_outreach/channel";
import { CallSection } from "../b2_outreach/call-section";
import { EditMessage, SendMessage, SyncEvents } from "../b2_outreach/controls";
import { NoteTools } from "../b2_outreach/linkedin/controls";
import { Viewer } from "../viewer";
import { isAd, slidesOf, waitingAds, type WaitingAd } from "./ads";
import { Decide, Keys } from "./decide";
import { Companies, type Company as Listed } from "./list";
import css from "./messages.module.css";

export const dynamic = "force-dynamic";
export const maxDuration = 120; // a practice call runs on this page
export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getT())("Messages") });

type T = Awaited<ReturnType<typeof getT>>;
const VIEWS = { review: "To review", ready: "Ready to send", calls: "Calls", changes: "To change", sent: "Sent (trial)", ads: "Ads" } as const satisfies Record<string, Text>;
type View = keyof typeof VIEWS;
const FORMATS = { static: "Image", carousel: "Carousel", video: "Video", audio: "Audio" } as const satisfies Record<string, Text>;
/** One line of the list on the left. Lines with the same company stand together. */
type Row = { id: string; lead_id: string | null; company: string; title: string; line: string; tag?: { text: string; tone: "wait" | "bad" }; heading?: string; query?: string };

/** Puts everything of one company together, in the order in which the companies first appear. */
function together(items: Item[]): Item[] {
  const groups = new Map<string, Item[]>();
  for (const item of items) groups.set(item.lead_id, [...(groups.get(item.lead_id) ?? []), item]);
  return [...groups.values()].flat();
}

const day = (t: T, date: Date) => t.date(date, { timeZone: TIME_ZONE, weekday: "short", day: "numeric", month: "short" });

/** A title such as "Company, step 1 (email)" without the company, which the list already shows. */
function what(t: T, item: Pending, company: string | null) {
  const rest = company && item.title.startsWith(`${company}, `) ? item.title.slice(company.length + 2) : item.title;
  const step = /^step (\d+) \((\w+)\)$/.exec(rest);
  if (step) return t("Step {n}: {channel}", { n: step[1], channel: channelName(t, step[2]) });
  return item.subject_type === "connection_note" ? t("LinkedIn connection note") : t.stored(rest);
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaff();
  const query = await searchParams;
  const view: View = typeof query.view === "string" && Object.hasOwn(VIEWS, query.view) ? (query.view as View) : "review";
  const wanted = typeof query.id === "string" ? query.id : undefined;
  const [t, { groups, hidden }, decided, callers] = await Promise.all([getT(), listPending(), listDecided(), listCallers()]);

  const drafts = groups.flatMap((group) => group.items.filter((item) => !isAd(item)).map((item) => ({ group, item })));
  const ads = await waitingAds(groups);
  const by = (state: Item["state"]) => together(decided.filter((d) => d.state === state));
  const counts: Record<View, number> = { review: drafts.length, ready: by("ready").length, calls: callers.requests.length + callers.planned.length, changes: by("changes").length, sent: by("sent").length, ads: ads.length };
  const now = new Date();
  const line = (d: Item) => (d.kind === "note" ? t("LinkedIn connection note") : t("Step {n}: {channel}", { n: d.step!, channel: channelName(t, d.channel) }));
  const due = (d: { after: number | null; due_at: Date | null }): Row["tag"] =>
    d.after === null || (d.due_at && d.due_at <= now) ? undefined : { text: d.due_at ? t("From {day}", { day: day(t, d.due_at) }) : t("After step {n}", { n: d.after }), tone: "wait" };
  const rows: Row[] = view === "review"
    ? drafts.map(({ group, item }) => ({ id: item.subject_id, lead_id: group.lead_id, company: group.key, title: group.lead_id ? group.title : t.stored(group.title), line: group.lead_id ? what(t, item, group.title) : t.stored(item.title) }))
    : view === "ads" ? ads.map(({ item, ad }) => ({ id: item.subject_id, lead_id: null, company: "", title: ad.hook, line: `${t(FORMATS[ad.format])}, ${platform(ad)}` }))
    : view === "calls" ? [
      ...callers.requests.map((r, i): Row => ({ id: r.lead_id, lead_id: r.lead_id, company: r.lead_id, title: r.company_name, line: r.contact_name, query: `&call=${r.language ?? "asked"}`, heading: i ? undefined : t("Calls people asked for"),
        tag: r.blocked ? { text: t("Do not contact"), tone: "bad" } : { text: r.due_at <= now ? t("Due now") : day(t, r.due_at), tone: "wait" } })),
      ...callers.planned.map((c, i): Row => ({ id: c.lead_id, lead_id: c.lead_id, company: c.lead_id, title: c.company_name, line: t("Call plan approved"), heading: i ? undefined : t("Planned calls"), tag: due(c) })),
      ...callers.called.map((c, i): Row => ({ id: c.lead_id, lead_id: c.lead_id, company: c.lead_id, title: c.company_name, line: `${t.stored((c.outcome ?? "").replaceAll("_", " "))} · ${day(t, c.at!)}`, heading: i ? undefined : t("Earlier calls") })),
      ...callers.practice.map((c, i): Row => ({ id: c.lead_id, lead_id: c.lead_id, company: c.lead_id, title: c.company_name, line: t("Practice call"), heading: i ? undefined : t("Practise with a top company") })),
    ]
    : by(view).map((d) => ({ id: d.id, lead_id: d.lead_id, company: d.lead_id, title: d.company_name, line: line(d) + (d.sent_at ? ` · ${day(t, d.sent_at)}` : ""),
      tag: view === "ready" ? due(d) : undefined }));

  const link = (row: Row) => `/messages?view=${view}&id=${row.id}${row.query ?? ""}`;
  const companies: Listed[] = [];
  for (const row of rows) {
    if (companies.at(-1)?.key !== row.company) companies.push({ key: row.company, title: row.title, entries: [] });
    companies.at(-1)!.entries.push({ id: row.id, href: link(row), title: row.line, tag: row.tag });
  }
  // What was just sent or changed stays on screen, although it has left this list. So does a company that was called from its own page.
  const moved = wanted && !rows.some((r) => r.id === wanted) ? decided.find((d) => d.id === wanted) : undefined;
  const elsewhere = view === "calls" && wanted && /^[0-9a-f-]{36}$/i.test(wanted) && !rows.some((r) => r.id === wanted) ? wanted : undefined;
  const index = Math.max(0, rows.findIndex((r) => r.id === wanted));
  const current = moved || elsewhere ? undefined : rows[index];
  const others = rows.filter((r) => r !== current);
  const next = moved ? rows[0] : rows[index + 1], before = rows[index - 1];
  const leadId = elsewhere ?? moved?.lead_id ?? current?.lead_id ?? null;
  const draft = view === "review" && current ? drafts[index] : undefined;
  const ad = view === "ads" && current ? ads[index] : undefined;
  const shown = moved ?? (view !== "review" && view !== "calls" && view !== "ads" ? by(view)[index] : undefined);

  let panel: ReactNode = <p>{view === "review" || view === "ads" ? t("Nothing is waiting for you.") : view === "ready" ? t("Nothing is waiting to be sent. Messages appear here once they are approved.") : t("Nothing here yet.")}</p>;
  if (view === "calls" && leadId) panel = <CallSection key={leadId} leadId={leadId} requested={typeof query.call === "string" ? query.call : callers.requests.find((r) => r.lead_id === leadId)?.language ?? (callers.requests.some((r) => r.lead_id === leadId) ? "asked" : undefined)} />;
  else if (draft) panel = <Review t={t} group={draft.group} item={draft.item} next={next ?? others[0]} link={link} nextCompany={others.find((r) => r.lead_id !== draft.group.lead_id)} position={{ n: index + 1, all: rows.length }} />;
  else if (ad) panel = <ReviewAd t={t} waiting={ad} next={next ?? others[0]} link={link} position={{ n: index + 1, all: rows.length }} />;
  else if (shown) panel = <Decided t={t} item={shown} />;

  const tab = (v: View) => <Link key={v} href={`/messages?view=${v}`} aria-current={v === view ? "page" : undefined}>{t(VIEWS[v])}{counts[v] > 0 && <span> {counts[v]}</span>}</Link>;
  return (
    <main className={css.page}>
      <SyncEvents />
      <h1>{t("Messages")}</h1>
      <div className={css.kinds}>
        <nav className={css.tabs} aria-label={t("Kind of message")}>{(Object.keys(VIEWS) as View[]).filter((v) => v !== "ads" && (v !== "changes" || counts.changes > 0 || view === v)).map(tab)}</nav>
        <nav className={css.tabs} aria-label={t("Ads to review")}>{tab("ads")}</nav>
      </div>
      {view === "review" && hidden > 0 && <p className={css.muted}>{t("Hidden because the company is on the do-not-contact list: {n}", { n: hidden })} <Link className="button small" href="/b0_console/do-not-contact">{t("Do-not-contact list")}</Link></p>}
      <Keys next={next && link(next)} before={before && link(before)} />
      <div className={css.columns} data-open={wanted ? true : undefined}>
        <nav className={css.list} aria-label={t(VIEWS[view])}>
          {rows.length === 0 && <p className={css.muted}>{t("The list is empty.")}</p>}
          {view !== "calls" && view !== "ads" && <Companies key={view} companies={companies} current={current?.id} own={leadId ?? current?.company} opened={!!wanted} />}
          {(view === "calls" || view === "ads") && rows.map((r) => (
            <div key={r.id}>
              {r.heading && <h2>{r.heading}</h2>}
              <Link href={link(r)} scroll={false} aria-current={r === current ? "true" : undefined}>
                <strong>{r.title}</strong><small>{r.line}</small>{r.tag && <span className={css[r.tag.tone]}>{r.tag.text}</span>}
              </Link>
            </div>
          ))}
        </nav>
        <div className={css.middle}>
          <p className={css.back}><Link className="button small back" href={`/messages?view=${view}`}>{t("Back to the list")}</Link></p>
          {(shown || (view === "calls" && leadId)) && <Suspense><Title leadId={leadId!} /></Suspense>}
          {panel}
        </div>
        <aside className={css.side} aria-label={ad ? t("About the ad") : t("About the company")}>
          {draft && ["message", "connection_note"].includes(draft.item.subject_type) && <Reasons reasons={draft.item.reasons} />}
          {ad && <AboutAd t={t} ad={ad.ad} />}
          {leadId && <Suspense key={leadId} fallback={<p>{t("Loading…")}</p>}><Company leadId={leadId} /></Suspense>}
        </aside>
      </div>
    </main>
  );
}

async function Title({ leadId }: { leadId: string }) {
  const { lead } = await loadLead(leadId);
  return <h2 className={css.title}>{lead.company_name}</h2>;
}

async function Review({ t, group, item, next, nextCompany, link, position }: {
  t: T; group: Awaited<ReturnType<typeof listPending>>["groups"][number]; item: Pending; next?: Row; nextCompany?: Row; link: (row: Row) => string; position: { n: number; all: number };
}) {
  const names = group.lead_id ? await greeted(group.lead_id) : null;
  const note = item.subject_type === "connection_note";
  const name = note ? names?.note : names?.message;
  const text = (key: string) => (typeof item.preview[key] === "string" ? (item.preview[key] as string) : null);
  const body = text("body");
  // The drafts keep the {{name}} token. People read the text with the name in it.
  const preview = name ? Object.fromEntries(Object.entries(item.preview).map(([key, value]) => [key, typeof value === "string" ? value.replaceAll("{{name}}", name) : value])) : item.preview;
  const edit = body === null || !group.lead_id ? null
    : note ? <NoteTools leadId={group.lead_id} body={body} text="" search="" done={false} approved={false} locked={false} />
    : item.subject_type === "message" ? <EditMessage id={item.subject_id} subject={text("subject")} body={body} /> : null;
  return (
    <>
      <h2 className={css.title}>{group.lead_id ? group.title : t.stored(group.title)}</h2>
      <div className={css.card} key={item.id}>
        <Draft title={group.lead_id ? what(t, item, group.title) : item.title} preview={preview} isMessage={item.subject_type === "message"} />
        {edit && <div data-edit>{edit}</div>}
      </div>
      <Decide key={`decide-${item.id}`} id={item.id} next={next ? link(next) : "/messages"} position={t("{n} of {all}", position)}
        company={group.lead_id && group.items.length > 1 ? { ids: group.items.map((i) => i.id), next: nextCompany ? link(nextCompany) : "/messages" } : null} />
      <p className={css.muted}>{/\(phone\)$/.test(item.title) ? t("This is the plan for the AI call. Once approved, the call waits under Calls. Nobody is called.") : t("Approving unlocks a draft. It does not send anything.")}</p>
    </>
  );
}

const platform = (ad: WaitingAd["ad"]) => (ad.platform === "meta" ? "Meta" : "LinkedIn");

/** The ad as people would see it, with the decision right below. */
function ReviewAd({ t, waiting: { item, ad }, next, link, position }: { t: T; waiting: WaitingAd; next?: Row; link: (row: Row) => string; position: { n: number; all: number } }) {
  return (
    <>
      <h2 className={css.title}>{ad.hook}</h2>
      <div className={css.card} key={item.id}>
        <div className={css.ad}>
          <Viewer slides={slidesOf(ad)} />
          <div>
            <p className={css.text}>{ad.copy.primary_text}</p>
            <p><strong>{ad.copy.headline}</strong> · {t("button: {text}", { text: ad.copy.cta })}</p>
          </div>
        </div>
      </div>
      <Decide key={`decide-${item.id}`} id={item.id} next={next ? link(next) : "/messages?view=ads"} position={t("{n} of {all}", position)} company={null} />
      <p className={css.muted}>{t("Approving an ad does not publish it.")}</p>
    </>
  );
}

function AboutAd({ t, ad }: { t: T; ad: WaitingAd["ad"] }) {
  return (
    <section className={css.card}>
      <h2>{t("Ad")}</h2>
      <dl>
        <div><dt>{t("Angle")}</dt><dd>{t.stored(ad.angle_label)}</dd></div>
        <div><dt>{t("Reader")}</dt><dd>{t.stored(ad.persona_label)}</dd></div>
        <div><dt>{t("Format")}</dt><dd>{t(FORMATS[ad.format])}, {platform(ad)}</dd></div>
        <div><dt>{t("Quality check")}</dt><dd>{ad.qc_status === "passed" ? <span className={css.good}>{t("Passed the check")}</span> : <span className={css.bad}>{t("Not passed")}</span>}</dd></div>
      </dl>
      <div className="actions"><Link className="button small" href={`/b3_creative/${ad.key}`}>{t("Open in the creative engine")}</Link></div>
    </section>
  );
}

/** A text that a person has approved, sent back or sent. */
async function Decided({ t, item }: { t: T; item: Item }) {
  const names = await greeted(item.lead_id);
  if (item.kind === "note") {
    const note = await loadNote(item.lead_id);
    if (!note) return null;
    const text = note.body.replaceAll("{{name}}", names.note ?? "");
    return (
      <div className={css.card} key={item.id + item.state}>
        <h3>{t("LinkedIn connection note")}</h3>
        <p className={css.text}>{text}</p>
        {item.state === "changes" && note.review && <p>{t("Reviewer: {note}", { note: note.review })}</p>}
        <NoteTools leadId={item.lead_id} body={note.body} text={text} search={[names.note, item.company_name].filter(Boolean).join(" ")} done={item.state === "sent"} approved={item.state === "ready"} locked={false} />
        <p className={css.muted}>{t("Practice only: please do not send this text to anyone until the case study is over.")}</p>
      </div>
    );
  }
  const [messages, addresses, footer, { lead }] = await Promise.all([loadMessages(item.lead_id), addressesFor(item.lead_id), emailFooter(item.lead_id), loadLead(item.lead_id)]);
  const m = messages.find((message) => message.id === item.id);
  if (!m) return null;
  const { outreach } = await loadSettings(lead.campaign_id);
  if (m.channel === "phone") {
    return (
      <div className={css.card} key={item.id}>
        <h3>{t("Step {n}: {channel}", { n: m.step, channel: channelName(t, m.channel) })}</h3>
        {m.note && <p>{t("Reviewer: {note}", { note: m.note })}</p>}
        <p className={css.text}>{m.body}</p>
        <EditMessage id={m.id} subject={null} body={m.body} />
      </div>
    );
  }
  return (
    <div className={css.card} key={item.id}>
      <h3>{t("Step {n}: {channel}", { n: m.step, channel: channelName(t, m.channel) })}</h3>
      {item.state === "changes" && m.note && <p>{t("Reviewer: {note}", { note: m.note })}</p>}
      <SendMessage leadId={item.lead_id} contact={names.message} company={item.company_name} mailbox={mailbox()} live={sendsToCompanies()} sender={outreach.linkedin.sender} addresses={addresses} footer={footer}
        message={{ id: m.id, step: m.step, channel: m.channel, subject: m.subject, body: m.body, status: m.status, sent: m.simulated_sent_at !== null }}>
        {!m.simulated_sent_at && <EditMessage id={m.id} subject={m.subject} body={m.body} />}
      </SendMessage>
      {item.state === "changes" && <p><Link className="button" href={`/b2_outreach/lead/${item.lead_id}`}>{t("Rewrite all messages with AI")}</Link></p>}
    </div>
  );
}

async function Company({ leadId }: { leadId: string }) {
  const [t, { lead, contact }] = await Promise.all([getT(), loadLead(leadId)]);
  const fact = (key: string) => lead.facts[key]?.value ?? null;
  const email = fact("general_email"), people = fact("headcount_onsite"), canteen = fact("has_canteen");
  const agreed = (name: string) => (contact?.consented_channels.includes(name) ? <span className={css.good}>{t("Agreed")}</span> : <span className={css.bad}>{t("No consent")}</span>);
  return (
    <section className={css.card}>
      <h2>{t("Company")}</h2>
      <dl>
        <div><dt>{t("Contact")}</dt><dd>{contact ? [contact.full_name, contact.role_title].filter(Boolean).join(", ") : t("No person known")}</dd></div>
        <div><dt>{t("General email address")}</dt><dd>{typeof email === "string" ? <Copy value={email} /> : t("Not found")}</dd></div>
        {typeof people === "number" && <div><dt>{t("People on site")}</dt><dd>{lead.facts.headcount_onsite.is_estimate && `${t("about")} `}{t.number(people)}</dd></div>}
        <div><dt>{t("Canteen")}</dt><dd>{canteen === true ? t("Yes") : canteen === false ? t("No") : t("Not stated")}</dd></div>
        <div><dt>{t("Score")}</dt><dd>{lead.score ?? "–"}{lead.score !== null && ` (${t("rank {n}", { n: lead.rank })})`}</dd></div>
        <div><dt>{t("Advertising by email")}</dt><dd>{agreed("email")}</dd></div>
        <div><dt>{t("Phone calls")}</dt><dd>{agreed("phone")}</dd></div>
      </dl>
      <div className="actions">
        <Link className="button small" href={`/b0_console/companies/${leadId}`}>{t("Open the company page")}</Link>
        <CompanyLink page={fact("linkedin_page")} name={lead.company_name} />
        <Link className="button small" href={`/b2_outreach/lead/${leadId}`}>{t("Write or edit messages")}</Link>
      </div>
    </section>
  );
}
