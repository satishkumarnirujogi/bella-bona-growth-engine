set role b0_console;
-- Who did what on the staff pages, written by shared/require-staff.ts and kept for 180 days.
-- "who" is the name typed at sign-in. Never store content, addresses or keys here.
create table b0_console.activity (
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  who    text not null,
  action text not null
);
-- The build owns its tables, so it keeps full access. Every other login is refused.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'b0_console' loop
    execute format('alter table b0_console.%I enable row level security', t);
  end loop;
end $$;
reset role;
