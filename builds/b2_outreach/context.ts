import "server-only";
import { db } from "@/shared/db";
import type { ProviderSetting } from "./providers";
import { DEFAULT_CALENDAR, type Calendar } from "./slots";

export const sql = () => db("b2_outreach");

export type Fact = { value: unknown; confidence: number; is_estimate: boolean; source_url: string | null; note: string | null };
export type Signal = { type: string; title: string; source_url: string; observed_at: string; usable: boolean };
export type Lead = {
  lead_id: string; company_id: string; campaign_id: string; campaign_key: string; language: string; company_name: string;
  website: string | null; city: string | null; industry: string | null; rank: number; score: number | null;
  stage: string; next_step: string | null; next_step_at: Date | null; summary: string | null;
  facts: Record<string, Fact>; signals: Signal[];
};
export type Contact = { id: string; full_name: string; role_title: string | null; persona: string | null; source_url: string | null; consented_channels: string[] };
export type Persona = { key: string; label: string; cares_about: string[] };
export type Step = { channel: string; wait_days: number };
export type Outreach = {
  top_n: number; min_steps: number; steps: Step[]; call_languages: string[]; calendar: Calendar; call: CallRules; linkedin: { sender: string; page_url: string; daily_limit: number };
};

const DEFAULT_STEPS: Step[] = [
  { channel: "email", wait_days: 0 },
  { channel: "linkedin", wait_days: 3 },
  { channel: "email", wait_days: 4 },
  { channel: "linkedin", wait_days: 5 },
  { channel: "phone", wait_days: 5 }, // the text is a plan for the AI caller
];

// From the case study. Add "product" to the brand setting to change it.
const DEFAULT_PRODUCT = [
  "Office lunch for companies, and corporate catering",
  "Employees order individually on the platform from a rotating weekly menu",
  "Companies can subsidise the meals and choose how much",
  "Fresh meals are delivered to the office in reusable packaging",
];

/** How calls are made, and when somebody who asked for one in the lunch calculator is due. Edited at /b0_console/settings. */
export type CallRules = { requests: boolean; wait_minutes: number; from: string; to: string; native_voice: boolean; instructions: string };
const DEFAULT_CALL: CallRules = { requests: true, wait_minutes: 15, from: "09:00", to: "17:00", native_voice: false, instructions: "" };

/** An empty answer means that the company has not published it. */
export type CompanyFact = { topic: string; answer: string; source_url: string };

export async function loadSettings(campaignId: string) {
  const [row] = await sql()<{ outreach: Partial<Outreach> & { call?: Partial<CallRules> & { languages?: string[] } }; company_facts: CompanyFact[] | null; call_documents: { name: string; text: string }[] | null; brand: Record<string, unknown>; providers: ProviderSetting; city: string; language: string; config: Record<string, unknown> }[]>`
    select core.get_setting(id, 'outreach') as outreach, core.get_setting(id, 'brand') as brand,
           core.get_setting(id, 'company_facts') as company_facts, core.get_setting(id, 'call_documents') as call_documents,
           coalesce(core.get_setting(id, 'providers'), '{}') as providers, city, language, config
      from core.campaign where id = ${campaignId}`;
  const outreach: Outreach = {
    top_n: row.outreach?.top_n ?? 10,
    min_steps: row.outreach?.min_steps ?? 3,
    steps: row.outreach?.steps ?? DEFAULT_STEPS,
    call_languages: row.outreach?.call_languages ?? row.outreach?.call?.languages ?? [...new Set([row.language, "en-GB"])],
    calendar: { ...DEFAULT_CALENDAR, ...row.outreach?.calendar },
    call: { ...DEFAULT_CALL, ...row.outreach?.call },
    linkedin: { sender: "", page_url: "https://www.linkedin.com/company/bella-bona/", daily_limit: 15, ...row.outreach?.linkedin },
  };
  if (outreach.steps.length < outreach.min_steps) throw new Error("The outreach setting has fewer steps than min_steps");
  return {
    outreach,
    brand: {
      product: DEFAULT_PRODUCT,
      launch: `About to open in ${row.city} and the surrounding area. No customers and no local references there yet`,
      ...row.brand,
    } as Record<string, unknown>,
    companyFacts: row.company_facts ?? [], // only the call uses them: the drafts were tuned without
    callDocuments: row.call_documents ?? [],
    providers: row.providers,
    timeZone: (row.config.time_zone as string | undefined) ?? "Europe/Berlin",
    state: row.config.state as string | undefined, // decides the public holidays, for example "BY"
  };
}

/** The contact is the decision-maker, unless another one is asked for: "consented" is whoever agreed to a phone call last. */
export async function loadLead(leadId: string, wanted: string | "consented" | null = null): Promise<{ lead: Lead; contact: Contact | null }> {
  const [lead] = await sql()<Lead[]>`select *, rank::int as rank, score::float as score from core.v_lead where lead_id = ${leadId}`;
  if (!lead) throw new Error("Lead not found");
  // Old or undated news stays out of the texts. The lead engine uses the same age limit for its score.
  lead.signals = await sql()<Signal[]>`
    select s.type, s.title, s.source_url, s.observed_at::text as observed_at,
           coalesce(s.data->>'undated', 'false') <> 'true' and s.observed_at >= current_date
             - coalesce((core.get_setting(${lead.campaign_id}, 'icp')->>'signal_max_age_days')::int, 540) as usable
      from core.signal s where s.company_id = ${lead.company_id} order by s.observed_at desc`;
  const [contact] = await sql()<Contact[]>`
    select v.id, v.full_name, v.role_title, v.persona, v.source_url, v.consented_channels
      from core.v_contact v join core.lead l on l.company_id = v.company_id
     where l.id = ${leadId}
     order by v.id::text = ${wanted} desc nulls last, (${wanted} = 'consented' and 'phone' = any(v.consented_channels)) desc nulls last, v.is_decision_maker desc, v.created_at limit 1`;
  return { lead, contact: contact ?? null };
}

export async function listPersonas(): Promise<Persona[]> {
  return sql()<Persona[]>`select key, label, coalesce(config->'cares_about', '[]') as cares_about
    from core.vocab where kind = 'persona' and active order by label`;
}

export async function pickPersona(wanted: string | null | undefined, contact: Contact | null): Promise<Persona> {
  const personas = await listPersonas();
  const persona = personas.find((p) => p.key === (wanted || contact?.persona)) ?? personas[0];
  if (!persona) throw new Error("There is no active persona");
  return persona;
}

export type Grounding = { ref: string; text: string; source_url: string | null; quotable: boolean };

/** The order of the ranking. Ties are broken by name, so that "top 10" is always exactly ten. */
export const position = () => sql()`row_number() over (partition by v.campaign_id order by v.score desc nulls last, v.company_name, v.lead_id)::int`;

/** Everything we know about the company. Estimates may steer the angle but must not be stated. */
export function grounding(lead: Lead): Grounding[] {
  const items: Grounding[] = [];
  if (lead.industry) items.push({ ref: "industry", text: `Industry: ${lead.industry}`, source_url: null, quotable: true });
  if (lead.city) items.push({ ref: "city", text: `Location: ${lead.city}`, source_url: null, quotable: true });
  for (const signal of lead.signals) {
    if (signal.usable) items.push({ ref: `signal:${signal.type}`, text: `${signal.title} (seen ${signal.observed_at})`, source_url: signal.source_url, quotable: true });
  }
  for (const [key, fact] of Object.entries(lead.facts)) {
    if (fact.value === null || key === "general_email" || key === "linkedin_page") continue; // addresses are for staff, not for the text
    items.push({
      ref: `fact:${key}`, text: `${key} = ${JSON.stringify(fact.value)}`, source_url: fact.source_url,
      // Company numbers are often a range or a rounded figure at the source, so they are never quoted.
      quotable: typeof fact.value !== "number" && !fact.is_estimate && fact.confidence >= 0.7 && fact.source_url !== null,
    });
  }
  return items;
}

export function describe(items: Grounding[]): string {
  const line = (item: Grounding) => `- [${item.ref}] ${item.text}`;
  return [
    "Known and public (you may mention these):", ...items.filter((i) => i.quotable).map(line),
    "Estimates and unsure facts (use them to choose the angle, never state them):", ...items.filter((i) => !i.quotable).map(line),
  ].join("\n");
}
