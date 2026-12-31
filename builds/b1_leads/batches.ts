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

export type Source = { key: string; label: string; kind: "web" | "api" | "file"; ready: boolean; file_name: string | null; companies: number; uploaded_at: Date | null };
export async function listSources(sql: Sql): Promise<Source[]> {
  return sql<Source[]>`select key, s.label, s.kind, case s.kind when 'api' then c.source is not null when 'file' then s.companies is not null else true end as ready,
      s.file_name, coalesce(jsonb_array_length(s.companies), 0) as companies, s.uploaded_at
    from b1_leads.source s left join b1_leads.connection c on c.source = s.key where s.removed_at is null
    order by s.kind = 'web' desc, s.kind = 'api' desc, s.created_at, s.label desc`;
}

export type ListFile = { name: string; rows: { name: string; domain: string | null }[] };
const check = (file: ListFile) => { if (!file.rows.length) throw new Error("The file names no companies"); return file; };

/** Saves an uploaded list under a label. The label of a removed list can be used again. */
export async function addList(sql: Sql, name: string, file: ListFile): Promise<string> {
  const text = name.trim().replace(/\s+/g, " ");
  const key = slug(text).replaceAll("-", "_").slice(0, 40);
  if (key.length < 2 || text.length > 60) throw new Error("Give the list a label of 2 to 60 characters");
  const { name: fileName, rows } = check(file);
  const [row] = await sql`insert into b1_leads.source (key, label, kind, file_name, companies, uploaded_at) values (${key}, ${text}, 'file', ${fileName}, ${sql.json(rows)}, now())
    on conflict (key) do update set label = excluded.label, file_name = excluded.file_name, companies = excluded.companies, uploaded_at = now(), removed_at = null
      where source.kind = 'file' and source.removed_at is not null returning key`;
  if (!row) throw new Error("This label is already on the list");
  return row.key;
}

export async function replaceList(sql: Sql, key: string, file: ListFile) {
  const { name, rows } = check(file);
  const done = await sql`update b1_leads.source set file_name = ${name}, companies = ${sql.json(rows)}, uploaded_at = now() where key = ${key} and kind = 'file' and removed_at is null`;
  if (!done.count) throw new Error("Unknown source");
}

/** Deletes the uploaded companies and takes the label off the list. What batches found with it stays. */
export async function removeList(sql: Sql, key: string) {
  await sql.begin(async (tx) => {
    const done = await tx`update b1_leads.source set removed_at = now(), file_name = null, companies = null, uploaded_at = null where key = ${key} and kind = 'file' and removed_at is null`;
    if (!done.count) throw new Error("Unknown source");
    await tx`delete from b1_leads.source s where key = ${key} and not exists (select 1 from b1_leads.batch b where b.source = s.key)`;
  });
}

export type Batch = {
  run_id: string; finished_at: Date | null; cost_usd: number; number: number; source: string; kind: Source["kind"]; label: string; keywords: string; settings: { terms: string[] | null; companies: number | null; credits: number | null };
  status: string; started_at: Date; stats: Record<string, any>; queries: string[]; found: number; kept: number; rejected: number; waiting: number;
};
/** "Kept" and "turned down" count each company in the batch that decided on it, "found" and "waiting" in the batch that first named it. */
export const listBatches = (sql: Sql, campaign: string) => sql<Batch[]>`
  select b.run_id, r.finished_at, r.cost_usd::float, b.number, b.source, s.kind, s.label, b.keywords, b.settings, r.status, r.started_at, r.stats,
    (select coalesce(jsonb_agg(t->>'query' order by n) filter (where n <= (r.cursor->>'next')::int and t->>'kind' = 'web'), '[]')
       from jsonb_array_elements(coalesce(r.cursor->'tasks', '[]')) with ordinality x(t, n)) as queries,
    (select count(*)::int from b1_leads.candidate c where c.found_run_id = b.run_id) as found,
    (select count(*)::int from b1_leads.candidate c where c.found_run_id = b.run_id and c.status in ('new','working','failed')) as waiting,
    (select count(*)::int from b1_leads.candidate c where c.checked_run_id = b.run_id and c.status = 'qualified') as kept,
    (select count(*)::int from b1_leads.candidate c where c.checked_run_id = b.run_id and c.status = 'rejected') as rejected
  from b1_leads.batch b join core.run r on r.id = b.run_id join b1_leads.source s on s.key = b.source
  where b.campaign_id = ${campaign} order by b.number desc`;

export type Named = { name: string; domain: string | null; status: string; reason: string | null; found_at: string | null; is_new: boolean; checked_in: number | null };
/** Every name this batch brought or decided on. A known name that a later batch named again is listed there only. */
export const batchNames = (sql: Sql, run: string) => sql<Named[]>`
  select c.name, c.domain, c.status, c.reason, c.found_at, c.found_run_id is not distinct from ${run} as is_new, b.number as checked_in
  from b1_leads.candidate c left join b1_leads.batch b on b.run_id = c.checked_run_id
  where ${run} in (c.found_run_id, c.named_run_id, c.checked_run_id) order by lower(c.name)`;

/** The searches a batch sent, in order, with the pages each one returned. */
export async function batchSearches(sql: Sql, batch: Batch) {
  const rows = await sql<{ query: string; pages: { url: string; title?: string }[] | null }[]>`
    select query, case when jsonb_typeof(raw) = 'array' then raw end as pages from b1_leads.search_hit where run_id = ${batch.run_id} and url like 'search:%' order by query`;
  const pages = new Map(rows.map((r) => [r.query, r.pages]));
  return {
    names: batch.queries.map((query) => ({ query, pages: pages.get(query) ?? null })),
    companies: rows.filter((r) => !batch.queries.includes(r.query)),
  };
}

export const standardTerms = async (sql: Sql, language = "de-DE"): Promise<string[]> =>
  (await sql`select template from b1_leads.search_term where active and kind = 'web' and language = ${language} order by runs_first desc, signal_type nulls last, template`).map((t) => t.template);
