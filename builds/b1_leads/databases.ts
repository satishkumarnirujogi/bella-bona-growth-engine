// Company databases with an API. Both adapters follow the public documentation and have not been tried with a real account yet.
// Dealfront: docs.leadfeeder.com   Cognism: docs.cognism.com
import { websiteOf } from "./evidence";
import { json, ProviderError } from "./request";

export type Access = Record<string, string>;
export type CompanyQuery = { cities: string[]; country: string; keywords: string[]; least: number; known: string[]; cursor?: string };
/** Names companies. The engine still checks each one on public pages. */
export interface CompanyProvider {
  companies(query: CompanyQuery): Promise<{ companies: { name: string; domain: string | null; employees: string | null }[]; next?: string }>;
  /** Asks the service whether it accepts the access. Costs nothing. Returns what to store. */
  check(): Promise<Access>;
}

function dealfront(access: Access): CompanyProvider {
  const headers = { "Content-Type": "application/json", "X-Api-Key": access.api_key };
  return {
    // Searching is free of Dealfront credits. Size is left out of the query, because the accepted ranges are not documented.
    async companies({ cities, country, keywords, cursor }) {
      const query = new URLSearchParams({ account_id: access.account_id, "page[size]": "20", ...(cursor && { "page[cursor]": cursor }) });
      const out = await json(`https://api.leadfeeder.com/v1/companies/search?${query}`, {
        method: "POST", headers, body: JSON.stringify({ locations: [{ city: cities[0], country_code: country }], ...(keywords.length && { search_terms: keywords }) }),
      }, "Dealfront");
      return {
        companies: (out.data ?? []).map((c: any) => ({ name: c.attributes?.name ?? "", domain: websiteOf(c.attributes?.url), employees: c.attributes?.employee_range ?? null })),
        next: out.meta?.pagination?.next_cursor || undefined,
      };
    },
    async check() {
      const out = await json("https://api.leadfeeder.com/v1/accounts", { headers }, "Dealfront");
      const id = out.data?.[0]?.id;
      if (!id) throw new ProviderError("Dealfront accepted the key but shows no account for it");
      return { api_key: access.api_key, account_id: String(id) };
    },
  };
}

const COUNTRY: Record<string, string> = { DE: "Germany", AT: "Austria", CH: "Switzerland" };
function cognism(access: Access): CompanyProvider {
  const signIn = async () => {
    const out = await json("https://cognism-production.eu.auth0.com/oauth/token", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ grant_type: "client_credentials", audience: "https://api.cognism.com", client_id: access.client_id, client_secret: access.client_secret }),
    }, "Cognism");
    return { "Content-Type": "application/json", Authorization: `Bearer ${out.access_token}` };
  };
  let headers: ReturnType<typeof signIn> | undefined;
  return {
    // One search token per company returned, so known websites are left out by the search itself.
    async companies({ cities, country, keywords, least, known, cursor }) {
      const out = await json(`https://api.cognism.com/companies/filter?${new URLSearchParams({ limit: "25", ...(cursor && { cursor }) })}`, {
        method: "POST", headers: await (headers ??= signIn()),
        body: JSON.stringify({ company: {
          location: { type: "office", city: { include: cities }, ...(COUNTRY[country] && { country: { include: [COUNTRY[country]] } }) }, headcount: { gte: least },
          ...(keywords.length && { keyword: { include: keywords } }), ...(known.length && { domain: { exclude: known } }),
        } }),
      }, "Cognism");
      return {
        companies: (out.data ?? []).map((c: any) => ({ name: c.name ?? "", domain: websiteOf(c.website), employees: c.headcount == null ? null : String(c.headcount) })),
        next: out.page?.hasMore ? out.page.nextCursor : undefined,
      };
    },
    async check() { await signIn(); return access; },
  };
}

const ADAPTERS: Record<string, (access: Access) => CompanyProvider> = { dealfront, cognism };
export function companyDatabase(source: string, access: Access): CompanyProvider {
  const adapter = ADAPTERS[source];
  if (!adapter) throw new ProviderError(`No adapter for "${source}"`);
  return adapter(access);
}
