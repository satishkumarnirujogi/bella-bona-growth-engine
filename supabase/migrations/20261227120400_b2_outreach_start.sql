set role b2_outreach;
create table b2_outreach.sequence (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references core.lead (id) on delete cascade,
  contact_id uuid references core.contact (id) on delete cascade,
  persona text not null, language text not null, created_at timestamptz not null default now()
);
create table b2_outreach.message (
  id uuid primary key default gen_random_uuid(),
  sequence_id uuid not null references b2_outreach.sequence on delete cascade,
  step int not null, channel text not null, wait_days int not null default 0,
  subject text, body text not null,
  facts_used jsonb not null default '[]',      -- which facts and signals the text relies on
  content_hash text generated always as (md5(coalesce(subject,'') || '|' || body)) stored,
  unique (sequence_id, step, channel)
);
create table b2_outreach.call (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references core.lead (id) on delete cascade,
  contact_id uuid references core.contact (id) on delete cascade,
  is_simulated boolean not null default true,
  transcript jsonb not null default '[]', objections jsonb not null default '[]',
  outcome text, summary text, booked_for timestamptz, recording_path text,
  started_at timestamptz not null default now(), ended_at timestamptz
);
reset role;
