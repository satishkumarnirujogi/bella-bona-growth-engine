// Adapters to outside services. The "providers" setting picks them; these are the defaults.
import type { ChatMessage, Costed, SearchProvider, TextProvider } from "../../shared/ports";
import { htmlToPage, type Page } from "./evidence";

export type JobAd = { employer: string; title: string; url: string; date: string; place: string };
export interface JobsProvider {
  /** Open job ads around a city, for a role or for one employer. `total` counts all matches. */
  jobs(input: { role?: string; employer?: string; city: string; radiusKm: number }): Promise<{ total: number; ads: JobAd[]; url: string }>;
}
export interface PageProvider {
  /** Null when the page cannot or may not be read. */
  read(url: string): Promise<Page | null>;
}
export type Providers = { search: SearchProvider; text: TextProvider; jobs: JobsProvider; pages: PageProvider };

/** A service failed or is not set up; the work can be tried again later. */
export class ProviderError extends Error {
  constructor(message: string, readonly status?: number) { super(message); }
}

const AGENT = "LeadResearchBot/1.0";

function key(name: string): string {
  const value = process.env[name];
  if (!value) throw new ProviderError(`${name} is not set (see .env.example)`);
  return value;
}

async function json(url: string, init: RequestInit, what: string): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(90_000) }).catch((e) => {
      throw new ProviderError(`${what} could not be reached: ${e.cause?.code ?? e.message}`);
    });
    if (res.ok) return res.json();
    const body = await res.text();
    // OpenRouter also refuses while other running requests hold the last of the balance; that passes.
    const busy = res.status === 429 || (res.status === 402 && body.includes("in-flight"));
    if ((!busy && res.status < 500) || attempt === (busy ? 6 : 2))
      throw new ProviderError(`${what} answered ${res.status}: ${body.slice(0, 200)}`, res.status);
    await new Promise((r) => setTimeout(r, attempt * 5_000));
  }
}

/** The free plan allows two requests at a time; other plans can raise it. */
let slots = Number(process.env.FIRECRAWL_CONCURRENCY) || 2;
const waiting: (() => void)[] = [];
async function firecrawl(path: string, body: object) {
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

function firecrawlSearch(country: string): SearchProvider {
  return {
    async search(query, limit) {
      const out = await firecrawl("search", { query, limit, country, sources: [{ type: "web" }], lane: "instant", domainTools: false });
      const value = (out.data?.web ?? []).map((r: any) => ({ url: r.url, title: r.title ?? "", snippet: r.description ?? "" }));
      return { value, costUsd: 0, model: "firecrawl" }; // free tier: 2 credits per search, 1,000 a month
    },
  };
}

function openrouterText(model: string): TextProvider {
  return {
    async complete(messages: ChatMessage[], jsonSchema?: object): Promise<Costed<string>> {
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

/** The public job board of the German employment agency. Free; the key is the one its own website uses. */
const arbeitsagentur: JobsProvider = {
  async jobs({ role, employer, city, radiusKm }) {
    const q = new URLSearchParams({
      wo: city, umkreis: String(radiusKm), angebotsart: "1", zeitarbeit: "false", pav: "false", page: "1", size: "100",
      ...(role && { was: role }), ...(employer && { arbeitgeber: employer }),
    });
    const out = await json(`https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v6/jobs?${q}`,
      { headers: { "X-API-Key": "jobboerse-jobsuche", "User-Agent": AGENT } }, "Arbeitsagentur");
    const site = "https://www.arbeitsagentur.de/jobsuche";
    return {
      total: Number(out.maxErgebnisse ?? 0),
      url: `${site}/suche?${q}`,
      ads: (out.ergebnisliste ?? []).filter((a: any) => a.firma && a.referenznummer).map((a: any) => ({
        employer: a.firma, title: a.stellenangebotsTitel ?? a.hauptberuf ?? "", url: `${site}/jobdetail/${a.referenznummer}`,
        date: String(a.datumErsteVeroeffentlichung ?? "").slice(0, 10), place: a.stellenlokationen?.[0]?.adresse?.ort ?? "",
      })),
    };
  },
};

/** Markdown without images and link addresses, which would crowd out the text. */
const plain = (markdown: string) => markdown.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\n\s*\n+/g, "\n");

/** Reads a page itself, politely: obeys robots.txt, one agent name, small limits. Falls back to Firecrawl for script-only pages. */
function directPages(): PageProvider {
  const robots = new Map<string, Promise<RegExp[]>>();
  const get = (url: string) =>
    fetch(url, { headers: { "User-Agent": AGENT, "Accept-Language": "de,en;q=0.7" }, signal: AbortSignal.timeout(12_000) });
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
        const out = await firecrawl("scrape", { url, formats: ["markdown", "links"], onlyMainContent: false });
        return { url, text: plain(out.data?.markdown ?? ""), links: (out.data?.links ?? []).map((l: string) => ({ url: l, text: "" })) };
      } catch (error) {
        // No credits, a bad key or too many calls is our problem; anything else is a page that cannot be read.
        if (error instanceof ProviderError && [undefined, 401, 402, 429].includes(error.status)) throw error;
        return null;
      }
    },
  };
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
export function pickProviders(setting: Record<string, Choice>, country: string): Providers {
  const only = (name: string, wanted: string) => {
    const adapter = setting[name]?.adapter ?? wanted;
    if (adapter !== wanted) throw new Error(`No ${name} adapter called "${adapter}" in the lead engine`);
  };
  only("search", "firecrawl");
  only("text", "openrouter");
  return {
    search: firecrawlSearch(country),
    text: openrouterText(setting.text?.model ?? "anthropic/claude-haiku-5.5"),
    jobs: arbeitsagentur,
    pages: directPages(),
  };
}
