set role b2_outreach;
-- One living sequence per lead. Redrafting updates its messages in place, so approvals keep pointing at them.
alter table b2_outreach.sequence add constraint sequence_one_per_lead unique (lead_id);
alter table b2_outreach.sequence add column updated_at timestamptz not null default now();
-- Set when the send step is simulated. Nothing is ever really sent.
alter table b2_outreach.message add column simulated_sent_at timestamptz;
alter table b2_outreach.call
  add column language text not null default 'de-DE',
  add column persona text,
  add column voice text,
  add column slots jsonb not null default '[]',   -- appointment times offered (mock calendar)
  add column run_id uuid references core.run (id);
create index on b2_outreach.call (lead_id, started_at desc);
reset role;
