set role b2_outreach;
-- The short note that goes with a LinkedIn connection request. A colleague sends it by hand, the app only keeps the list.
create table b2_outreach.connection_note (
  lead_id uuid primary key references core.lead (id) on delete cascade,
  contact_id uuid not null references core.contact (id) on delete cascade,
  body text not null,                       -- {{name}} stands for the person
  facts_used jsonb not null default '[]',
  done_at timestamptz,                      -- marked by a person, a simulation during the case study
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
reset role;
