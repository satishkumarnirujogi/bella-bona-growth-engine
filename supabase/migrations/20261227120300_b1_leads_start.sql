set role b1_leads;
create table b1_leads.search_hit (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references core.run (id) on delete cascade,
  company_id uuid references core.company (id) on delete set null,
  query text not null, url text not null, title text, raw jsonb not null default '{}',
  unique (run_id, url)
);
create table b1_leads.page_cache (url text primary key, body text, fetched_at timestamptz not null default now());
reset role;
