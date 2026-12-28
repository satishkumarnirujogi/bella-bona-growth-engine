set role b1_leads;
-- Where company names come from. A 'file' source is any tool that can export a list: its CSV is uploaded.
create table b1_leads.source (
  key        text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  label      text not null unique check (length(label) between 2 and 60),
  kind       text not null check (kind in ('web','api','file')),
  created_at timestamptz not null default now()
);
insert into b1_leads.source (key, label, kind) values
 ('firecrawl','Firecrawl','web'), ('dealfront','Dealfront','api'), ('cognism','Cognism','api');

-- Access to a company database, entered on the Connections page. `secret` is encrypted by the app; the database never sees the key.
create table b1_leads.connection (
  source     text primary key references b1_leads.source (key) on delete cascade,
  secret     text not null,
  hint       text not null,             -- the last characters, to tell keys apart
  created_at timestamptz not null default now(),
  checked_at timestamptz                -- when the service last accepted it
);

-- One batch = one search for new companies. The job itself, with its time, cost and progress, is the core.run row.
create table b1_leads.batch (
  run_id      uuid primary key references core.run (id) on delete cascade,
  campaign_id uuid not null references core.campaign (id) on delete cascade,
  number      int not null,
  source      text not null default 'firecrawl' references b1_leads.source (key),
  keywords    text not null default '',      -- as typed, separated by commas
  settings    jsonb not null default '{}',   -- {terms, companies, credits}: what "Run again" repeats
  unique (campaign_id, number)
);

-- run_id is the run that looked last. These three keep the history.
alter table b1_leads.candidate
  add column found_run_id   uuid references core.run (id) on delete set null,   -- the batch that first named it
  add column named_run_id   uuid references core.run (id) on delete set null,   -- the last batch that named it
  add column checked_run_id uuid references core.run (id) on delete set null;   -- the batch that first decided on it
create index on b1_leads.candidate (found_run_id);
create index on b1_leads.candidate (checked_run_id);

-- {industry} in a search term, in the language of the search. An industry without a row is searched as it is written.
create table b1_leads.industry_word (
  language text not null,
  industry text not null,
  words    text not null,
  primary key (language, industry)
);
insert into b1_leads.industry_word values
 ('de-DE','tech','Technologie Software'), ('de-DE','professional services','Beratung Wirtschaftsprüfung Kanzlei'),
 ('de-DE','finance','Versicherung Bank Finanzdienstleister'), ('de-DE','media','Medien Verlag Agentur'),
 ('de-DE','pharma','Pharma Medizintechnik'), ('de-DE','industrial','Industrie Maschinenbau');
reset role;
