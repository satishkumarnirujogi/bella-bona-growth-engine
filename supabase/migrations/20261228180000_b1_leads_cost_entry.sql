set role b1_leads;
-- What each search and each checked company cost within a run. core.run keeps the total; runs before this table have no rows.
create table b1_leads.cost_entry (
  run_id     uuid not null references core.run (id) on delete cascade,
  kind       text not null check (kind in ('search','company','other')),
  item       text not null,                 -- the search as it was sent, the candidate id, or the name of the step
  credits    numeric not null default 0,    -- Firecrawl credits
  cost_usd   numeric(12,6) not null default 0,   -- AI models
  found      int not null default 0,        -- new company names a search brought
  created_at timestamptz not null default now(),
  primary key (run_id, kind, item)
);
reset role;
