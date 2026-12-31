// Adapters to outside services. The "providers" setting picks them; these are the defaults.
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import type { ChatMessage, Costed, SearchProvider, TextProvider } from "../../shared/ports";
import { assertBudget } from "../../shared/budget";
import { json, ProviderError } from "./request";
import { companyDatabase, type Access, type CompanyProvider } from "./databases";
import { htmlToPage, type Page } from "./evidence";

export type JobAd = { employer: string; title: string; url: string; date: string; place: string };
/** No adapter yet: the free boards forbid automated use. A licensed feed can be plugged in here. */
export interface JobsProvider {
  /** Open job ads around a city, for a role or for one employer. `total` counts all matches. */
  jobs(input: { role?: string; employer?: string; city: string; radiusKm: number }): Promise<{ total: number; ads: JobAd[]; url: string }>;
}
export interface PageProvider {
  /** Null when the page cannot or may not be read. */
  read(url: string): Promise<Page | null>;
}
export type Providers = { search: SearchProvider; text: TextProvider; jobs?: JobsProvider; pages: PageProvider; companies?: (source: string, access: Access) => CompanyProvider };


export { ProviderError };
/** The batch has used the credits it was allowed. What is left to do waits for the next batch. */
export class LimitReached extends ProviderError {
  constructor() { super("The credit limit of this batch is reached"); }
}

/** Counts search credits and refuses a call that could go over the limit. */
export class Meter {
  private spent = 0;
  private pool: { left: number; held: number };
  constructor(limit: number | Meter = Infinity) { this.pool = limit instanceof Meter ? limit.pool : { left: limit, held: 0 }; }
  /** Counts on its own but draws on the same limit, so that work done side by side can be told apart. */
  fork() { return new Meter(this); }
  get remaining() { return this.pool.left - this.pool.held; }
  async use<T>(most: number, call: () => Promise<{ value: T; credits: number }>): Promise<T> {
    if (most > this.remaining) throw new LimitReached();
    this.pool.held += most;
    try {
      const { value, credits } = await call();
      this.pool.left -= credits;
      this.spent += credits;
      return value;
    } finally {
      this.pool.held -= most;
    }
  }
  /** Credits used since the last call of this. */
  take() { const n = this.spent; this.spent = 0; return n; }
}

const AGENT = "LeadResearchBot/1.0";

function key(name: string): string {
  const value = process.env[name];
  if (!value) throw new ProviderError(`${name} is not set (see .env.example)`);
  return value;
}

/** The free plan allows two requests at a time; other plans can raise it. */
let slots = Number(process.env.FIRECRAWL_CONCURRENCY) || 2;
const waiting: (() => void)[] = [];
async function firecrawl(path: string, body: object): Promise<any> {
  if (slots > 0) slots--;
  else await new Promise<void>((go) => waiting.push(go));
  try {
    return await firecrawlCall(path, body);
  } finally {
    const next = waiting.shift();
    if (next) next();
    else slots++;
  }
}
const firecrawlCall = (path: string, body: object) =>
  json(`https://api.firecrawl.dev/v2/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key("FIRECRAWL_API_KEY")}` },
    body: JSON.stringify(body),
  }, "Firecrawl");

function firecrawlSearch(country: string, meter: Meter): SearchProvider {
  return {
    async search(query, limit) {
      const out = await meter.use(2, async () => {
        const value = await firecrawl("search", { query, limit, country, sources: [{ type: "web" }], lane: "instant", domainTools: false });
        return { value, credits: value.creditsUsed ?? 2 };
      });
      const value = (out.data?.web ?? []).map((r: any) => ({ url: r.url, title: r.title ?? "", snippet: r.description ?? "" }));
      return { value, costUsd: 0, model: "firecrawl" }; // free tier: 2 credits per search, 1,000 a month
    },
  };
}

function openrouterText(model: string): TextProvider {
  return {
    async complete(messages: ChatMessage[], jsonSchema?: object): Promise<Costed<string>> {
      await assertBudget("b1_leads").catch((error) => { throw new ProviderError(error.message); }); // the batch can go on later
      const out = await json("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key("OPENROUTER_API_KEY")}` },
        body: JSON.stringify({
          model, messages, max_tokens: 6000, reasoning: { enabled: false }, usage: { include: true },
          ...(jsonSchema && { response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: jsonSchema } } }),
        }),
      }, "OpenRouter");
      const value = out.choices?.[0]?.message?.content;
      if (!value) throw new ProviderError(`OpenRouter sent no text: ${JSON.stringify(out.error ?? { reason: out.choices?.[0]?.finish_reason, usage: out.usage })}`);
      return { value, costUsd: out.usage?.cost ?? 0, model };
    },
  };
}

/** Markdown without images and link addresses, which would crowd out the text. */
const plain = (markdown: string) => markdown.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\n\s*\n+/g, "\n");

const PRIVATE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16], ["224.0.0.0", 3]] as const) PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["64:ff9b::", 96]] as const) PRIVATE.addSubnet(net, bits, "ipv6");
export const isPrivate = (ip: string) => PRIVATE.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");

/** Websites can come from the public form, so no address may lead into a private network, not even through a redirect. */
async function publicFetch(address: string, init: RequestInit): Promise<Response> {
  let url = new URL(address);
  for (let hop = 0; hop < 6; hop++) {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const found = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    if (!/^https?:$/.test(url.protocol) || found.some((a) => isPrivate(a.address))) throw new Error("Not a public address");
    const res = await fetch(url, { ...init, redirect: "manual" });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!next) return res;
    await res.body?.cancel();
    url = new URL(next, url);
  }
  throw new Error("Too many redirects");
}

/** Reads a page itself, politely: obeys robots.txt, one agent name, small limits. Falls back to Firecrawl for script-only pages. */
function directPages(meter: Meter): PageProvider {
  const robots = new Map<string, Promise<RegExp[]>>();
  const get = (url: string) =>
    publicFetch(url, { headers: { "User-Agent": AGENT, "Accept-Language": "de,en;q=0.7" }, signal: AbortSignal.timeout(12_000) });
  const blocked = (origin: string) => {
    let rules = robots.get(origin);
    if (!rules) {
      rules = get(`${origin}/robots.txt`).then(async (r) => (r.ok ? disallowed(await r.text()) : []), () => []);
      robots.set(origin, rules);
    }
    return rules;
  };
  return {
    async read(url) {
      const u = new URL(url);
      if (!/^https?:$/.test(u.protocol) || !/\.[a-z]{2,}$/i.test(u.hostname) || /\.(local|internal|localhost)$/i.test(u.hostname)) return null;
      if ((await blocked(u.origin)).some((rule) => rule.test(u.pathname + u.search))) return null;
      try {
        const res = await get(url);
        if (res.ok && (res.headers.get("content-type") ?? "").includes("html")) {
          const page = htmlToPage((await res.text()).slice(0, 2_000_000), res.url || url);
          if (page.text.length > 400) return page;
        }
      } catch { /* fall through to Firecrawl */ }
      if (!process.env.FIRECRAWL_API_KEY) return null;
      try {
        // One credit a page, and a PDF is billed by its pages, so only the first few are read.
        const out = await meter.use(3, async () => {
          const value = await firecrawl("scrape", { url, formats: ["markdown", "links"], onlyMainContent: false, parsers: [{ type: "pdf", maxPages: 3 }] });
          return { value, credits: value.data?.metadata?.creditsUsed ?? 1 };
        });
        return { url, text: plain(out.data?.markdown ?? ""), links: (out.data?.links ?? []).map((l: string) => ({ url: l, text: "" })) };
      } catch (error) {
        // No credits, a bad key or too many calls is our problem; anything else is a page that cannot be read.
        if (error instanceof ProviderError && [undefined, 401, 402, 429].includes(error.status)) throw error;
        return null;
      }
    },
  };
}

/** Firecrawl credits left on the account, or null when that cannot be told. Asking is free. */
export async function creditsLeft(): Promise<number | null> {
  if (!process.env.FIRECRAWL_API_KEY) return null;
  try {
    const res = await fetch("https://api.firecrawl.dev/v2/team/credit-usage", { headers: { Authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}` }, signal: AbortSignal.timeout(3_000), cache: "no-store" });
    const left = (await res.json()).data?.remainingCredits;
    return typeof left === "number" ? left : null;
  } catch { return null; }
}

/** Disallow rules that apply to everyone. */
export function disallowed(robotsTxt: string): RegExp[] {
  let applies = false, inAgents = false;
  const rules: RegExp[] = [];
  for (const line of robotsTxt.split("\n")) {
    const [, field, value] = line.replace(/#.*/, "").match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];
    if (!field) continue;
    if (/^user-agent$/i.test(field)) {
      applies = inAgents ? applies || value === "*" : value === "*";
      inAgents = true;
    } else {
      inAgents = false;
      if (applies && /^disallow$/i.test(field) && value) 
        rules.push(new RegExp("^" + value.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")));
    }
  }
  return rules;
}

type Choice = { adapter?: string; model?: string } | null | undefined;
export function pickProviders(setting: Record<string, Choice>, country: string, meter = new Meter()): Providers {
  const only = (name: string, wanted: string) => {
    const adapter = setting[name]?.adapter ?? wanted;
    if (adapter !== wanted) throw new Error(`No ${name} adapter called "${adapter}" in the lead engine`);
  };
  only("search", "firecrawl");
  only("text", "openrouter");
  if (setting.jobs?.adapter) throw new Error(`No jobs adapter called "${setting.jobs.adapter}" in the lead engine`);
  return {
    search: firecrawlSearch(country, meter),
    text: openrouterText(setting.text?.model ?? "anthropic/claude-haiku-5.5"),
    pages: directPages(meter),
    companies: companyDatabase,
  };
}
