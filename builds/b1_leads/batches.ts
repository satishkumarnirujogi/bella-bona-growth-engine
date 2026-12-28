// What the batch form and the batch list need: cities, sources, and what each batch brought.
import type { Sql } from "postgres";
import towns from "./german-towns.json";

type Town = { name: string; people: number; lat: number; lon: number; areas: string[] };
const all: Town[] = (towns as unknown as [string, number, number, number, string[]][]).map(([name, people, lat, lon, areas]) => ({ name, people, lat, lon, areas }));
const twice = new Set(all.filter((t, i) => all.findIndex((o) => o.name === t.name) !== i).map((t) => t.name));
const label = (t: Town) => (twice.has(t.name) ? `${t.name} (${t.areas[0]}…)` : t.name);
/** Largest first. A name that exists more than once carries the start of its postcode. */
export const cityLabels: string[] = [...new Set(all.map(label))];

const ENGLISH: Record<string, string> = { München: "Munich", Köln: "Cologne", Nürnberg: "Nuremberg", Hannover: "Hanover", Braunschweig: "Brunswick" };
const km = (a: Town, b: Town) => {
  const rad = Math.PI / 180;
  return 6371 * Math.hypot((b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad), (b.lat - a.lat) * rad);
};

/** What the engine needs to know about a city: its larger neighbours and the postcodes around it. */
export function cityConfig(cityLabel: string, radiusKm = 25) {
  const town = all.find((t) => label(t) === cityLabel);
  if (!town) return null;
  const near = all.filter((t) => t !== town && t.name !== town.name && t.people >= 8000 && km(town, t) <= radiusKm).slice(0, 15);
  return {
    city: town.name, areas: town.areas,
    config: {
      radius_km: radiusKm, nearby_towns: near.map((t) => t.name), postcode_prefixes: [...new Set([...town.areas, ...near.flatMap((t) => t.areas)])].sort(),
      ...(ENGLISH[town.name] && { city_aliases: [ENGLISH[town.name]] }),
    },
  };
}

const slug = (text: string) => text.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The campaign of a city from the list. A city that is new here is added. */
export async function campaignOf(sql: Sql, cityLabel: string): Promise<string> {
  const found = cityConfig(cityLabel);
  if (!found) throw new Error("Choose a city from the list");
  const same = await sql`select key, config from core.campaign where city = ${found.city} and country = 'DE' and active and not coalesce((config->>'is_sample')::boolean, false) order by created_at`;
  const match = same.find((c) => !c.config.postcode_prefixes || c.config.postcode_prefixes.some((p: string) => found.areas.includes(p)));
  if (match) return match.key;
  const key = slug(cityLabel);
  await sql`insert into core.campaign (key, city, config) values (${key}, ${found.city}, ${sql.json(found.config)})`;
  return key;
}

export type Source = { key: string; label: string; kind: "web" | "api" | "file"; ready: boolean };
export async function listSources(sql: Sql): Promise<Source[]> {
  return sql<Source[]>`select key, s.label, s.kind, s.kind <> 'api' or c.source is not null as ready
    from b1_leads.source s left join b1_leads.connection c on c.source = s.key order by s.kind = 'web' desc, s.kind = 'api' desc, s.created_at, s.label desc`;
}

export async function addSource(sql: Sql, name: string): Promise<string> {
  const text = name.trim().replace(/\s+/g, " ");
  const key = slug(text).replaceAll("-", "_").slice(0, 40);
  if (key.length < 2 || text.length > 60) throw new Error("Give the source a name of 2 to 60 characters");
  const [row] = await sql`insert into b1_leads.source (key, label, kind) values (${key}, ${text}, 'file') on conflict do nothing returning key`;
  if (!row) throw new Error("This source is already on the list");
  return row.key;
}

export type Batch = {
  number: number; source: string; kind: Source["kind"]; label: string; keywords: string; settings: { terms: string[] | null; companies: number | null; credits: number | null };
  status: string; started_at: Date; stats: Record<string, any>; queries: string[]; found: number; kept: number; rejected: number; waiting: number;
};
/** "Kept" and "turned down" count each company in the batch that decided on it, "found" and "waiting" in the batch that first named it. */
export const listBatches = (sql: Sql, campaign: string) => sql<Batch[]>`
  select b.number, b.source, s.kind, s.label, b.keywords, b.settings, r.status, r.started_at, r.stats,
    (select coalesce(jsonb_agg(t->>'query' order by n) filter (where n <= (r.cursor->>'next')::int and t->>'kind' = 'web'), '[]')
       from jsonb_array_elements(coalesce(r.cursor->'tasks', '[]')) with ordinality x(t, n)) as queries,
    (select count(*)::int from b1_leads.candidate c where c.found_run_id = b.run_id) as found,
    (select count(*)::int from b1_leads.candidate c where c.found_run_id = b.run_id and c.status in ('new','working','failed')) as waiting,
    (select count(*)::int from b1_leads.candidate c where c.checked_run_id = b.run_id and c.status = 'qualified') as kept,
    (select count(*)::int from b1_leads.candidate c where c.checked_run_id = b.run_id and c.status = 'rejected') as rejected
  from b1_leads.batch b join core.run r on r.id = b.run_id join b1_leads.source s on s.key = b.source
  where b.campaign_id = ${campaign} order by b.number desc`;

export const standardTerms = async (sql: Sql, language = "de-DE"): Promise<string[]> =>
  (await sql`select template from b1_leads.search_term where active and kind = 'web' and language = ${language} order by signal_type nulls last, template`).map((t) => t.template);
