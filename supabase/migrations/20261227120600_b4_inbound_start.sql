set role b4_inbound;
create table b4_inbound.submission (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references core.lead (id) on delete cascade,
  contact_id uuid not null references core.contact (id) on delete cascade,
  inputs jsonb not null, result jsonb not null, utm jsonb not null default '{}',
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);
reset role;
