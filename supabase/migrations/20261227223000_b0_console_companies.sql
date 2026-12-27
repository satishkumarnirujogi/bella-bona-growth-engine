set role b0_console;
-- The company's own general address, for example from its imprint. It is saved as a fact, with the page it stands on.
insert into core.vocab (kind, key, label, config) values
 ('fact_key', 'general_email', 'General email address', '{"type":"string"}'),
 ('event_type', 'stage.changed', 'Stage changed by hand', '{"by":"b0_console","data":{"from":"string","to":"string"}}')
on conflict (kind, key) do nothing;

-- What staff write down about a company. It may name people, so it stays out of core.event.
create table b0_console.note (
  id         uuid primary key default gen_random_uuid(),
  lead_id    uuid not null references core.lead (id) on delete cascade,
  body       text not null check (length(body) between 1 and 4000),
  author     text not null,
  created_at timestamptz not null default now()
);
create index on b0_console.note (lead_id, created_at desc);
reset role;
