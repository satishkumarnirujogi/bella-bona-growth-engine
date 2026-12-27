set role b3_creative;
create table b3_creative.brief (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references core.campaign (id),
  batch text not null, persona text not null, angle text not null, hook text not null,
  format text not null, platform text not null check (platform in ('meta','linkedin')),
  inspired_by text,                            -- creative key of an earlier winner
  created_at timestamptz not null default now()
);
create table b3_creative.creative (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,                    -- public tracking key, used as utm_content
  brief_id uuid not null references b3_creative.brief on delete cascade,
  made_by text not null default 'pipeline' check (made_by in ('pipeline','hand')),
  copy jsonb not null default '{}', asset_paths text[] not null default '{}',
  qc_status text not null default 'pending' check (qc_status in ('pending','passed','failed')),
  qc_report jsonb not null default '[]',       -- [{check, passed, reason}]
  created_at timestamptz not null default now()
);
reset role;
