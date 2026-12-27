set role b2_outreach;
alter table b2_outreach.call add column calendar text not null default 'simulated';   -- which calendar the offered times were checked against
-- The booking form: filled in from the call, checked and corrected by a person.
create table b2_outreach.booking (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references core.lead (id) on delete cascade,
  call_id uuid unique references b2_outreach.call (id) on delete cascade,
  kind text not null default 'tasting' check (kind in ('tasting', 'demo')),
  starts_at timestamptz,                    -- null while the time is still open
  people int check (people > 0),
  food_wishes text,
  notes text,
  status text not null default 'open' check (status in ('open', 'booked', 'cancelled')),
  calendar_event_id text, calendar_url text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index on b2_outreach.booking (lead_id);
reset role;
