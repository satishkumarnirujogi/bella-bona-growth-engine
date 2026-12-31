set role b4_inbound;
-- The build owns its tables, so it keeps full access. Every other login is refused.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'b4_inbound' loop
    execute format('alter table b4_inbound.%I enable row level security', t);
  end loop;
end $$;
reset role;
