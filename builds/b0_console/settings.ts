import "server-only";
import { db } from "@/shared/db";
import { MAX_INSTRUCTIONS } from "./document-limits";

export type Fact = { topic: string; answer: string; source_url: string };
export type Settings = {
  prices: { meal_price_min_eur: number; meal_price_max_eur: number; dishes_per_week: number; customer_claim: string };
  facts: Fact[];
  call: { requests: boolean; wait_minutes: number; from: string; to: string; languages: string[]; native_voice: boolean; instructions: string };
  calendar: { lead_days: number; working_days: number; minutes: number; times: string[]; closed: string[] };
  linkedin: { sender: string; page_url: string; daily_limit: number };
};

/** Shown until somebody saves. The outreach build uses the same values when a setting is missing. */
const DEFAULTS: Pick<Settings, "call" | "calendar" | "linkedin"> = {
  call: { requests: true, wait_minutes: 15, from: "09:00", to: "17:00", languages: ["de-DE", "en-GB"], native_voice: false, instructions: "" },
  calendar: { lead_days: 2, working_days: 10, minutes: 60, times: ["10:00", "11:00", "12:00", "13:00", "14:00", "15:00"], closed: ["12-24", "12-31"] },
  linkedin: { sender: "", page_url: "https://www.linkedin.com/company/bella-bona/", daily_limit: 15 }, // the page that bellabona.com links to
};

/** The settings for all cities. A city can still have its own row in core.setting, which wins. */
export async function loadSettings(): Promise<Settings> {
  const rows = await db("b0_console")<{ key: string; value: unknown }[]>`
    select key, value from core.setting where campaign_id is null and key in ('brand', 'company_facts', 'outreach')`;
  const value = Object.fromEntries(rows.map((r) => [r.key, r.value])) as {
    brand: Settings["prices"]; company_facts?: Fact[]; outreach?: Partial<Pick<Settings, "call" | "calendar" | "linkedin">>;
  };
  return {
    prices: value.brand, facts: value.company_facts ?? [],
    call: { ...DEFAULTS.call, ...value.outreach?.call }, calendar: { ...DEFAULTS.calendar, ...value.outreach?.calendar },
    linkedin: { ...DEFAULTS.linkedin, ...value.outreach?.linkedin },
  };
}

/** Changes only what the page shows. Everything else in the "brand" and "outreach" settings stays. */
export async function saveSettings({ prices, facts, call, calendar, linkedin }: Settings): Promise<void> {
  await db("b0_console").begin(async (tx) => {
    const merge = (key: string, value: object) => tx`
      insert into core.setting (key, value) values (${key}, ${tx.json(value as never)})
      on conflict (campaign_id, key) do update set value = core.setting.value || excluded.value`;
    await merge("brand", prices);
    await merge("outreach", { call, calendar, linkedin });
    await tx`insert into core.setting (key, value) values ('company_facts', ${tx.json(facts)})
      on conflict (campaign_id, key) do update set value = excluded.value`;
  });
}

/** Reads the form. Throws a message for the person who filled it in. */
export function readForm(form: FormData): Settings {
  const text = (name: string) => String(form.get(name) ?? "").trim().slice(0, 500);
  const number = (name: string, min: number, max: number, whole = true) => {
    const value = Number(text(name).replace(",", "."));
    if (!text(name) || !(value >= min && value <= max) || (whole && !Number.isInteger(value))) throw new Error("A number is missing or out of range");
    return value;
  };
  const list = (name: string, shape: RegExp, problem: string) => {
    const items = [...new Set(text(name).split(/[\s,;]+/).filter(Boolean))];
    if (items.some((item) => !shape.test(item))) throw new Error(problem);
    return items.sort();
  };
  const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
  const [topics, answers, sources] = ["topic", "answer", "source_url"].map((name) => form.getAll(name).map((v) => String(v).replace(/\s+/g, " ").trim().slice(0, 500)));
  const facts = topics.map((topic, i) => ({ topic, answer: answers[i] ?? "", source_url: sources[i] ?? "" })).filter((f) => f.topic || f.answer);
  if (facts.some((f) => !f.topic)) throw new Error("Every answer needs a topic");
  if (facts.some((f) => f.source_url && !/^https:\/\/[^\s/]+\.[^\s]+$/.test(f.source_url))) throw new Error("A source must be a web address that starts with https://");

  const settings: Settings = {
    prices: {
      meal_price_min_eur: number("meal_price_min_eur", 0.5, 100, false), meal_price_max_eur: number("meal_price_max_eur", 0.5, 100, false),
      dishes_per_week: number("dishes_per_week", 1, 1000), customer_claim: text("customer_claim"),
    },
    facts,
    call: {
      requests: form.has("requests"), wait_minutes: number("wait_minutes", 0, 10_080), from: text("from"), to: text("to"),
      languages: text("language") === "en-GB" ? ["en-GB", "de-DE"] : ["de-DE", "en-GB"], native_voice: form.has("native_voice"),
      instructions: String(form.get("instructions") ?? "").replace(/\r\n/g, "\n").trim(),
    },
    linkedin: { sender: text("linkedin_sender"), page_url: text("linkedin_page"), daily_limit: number("linkedin_daily_limit", 1, 50) },
    calendar: {
      lead_days: number("lead_days", 1, 60), working_days: number("working_days", 1, 30), minutes: number("minutes", 5, 480),
      times: list("times", TIME, "Write times like 10:00, 14:30"),
      closed: list("closed", /^(\d{4}-)?(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Write closed days like 12-24 (every year) or 2027-05-07 (once)"),
    },
  };
  if (settings.call.instructions.length > MAX_INSTRUCTIONS) throw new Error("The instructions are too long");
  if (settings.prices.meal_price_min_eur > settings.prices.meal_price_max_eur) throw new Error("The lowest price is above the highest");
  if (settings.linkedin.page_url && !/^https:\/\/([a-z]+\.)?linkedin\.com\/company\/[^\s/]+\/?$/.test(settings.linkedin.page_url)) throw new Error("The LinkedIn page must look like https://www.linkedin.com/company/name");
  if (!TIME.test(settings.call.from) || !TIME.test(settings.call.to) || settings.call.from >= settings.call.to) throw new Error("Calls must start before they end");
  if (!settings.calendar.times.length) throw new Error("Add at least one time for appointments");
  return settings;
}
