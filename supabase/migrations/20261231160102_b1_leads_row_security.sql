set role b1_leads;
-- The build owns its tables, so it keeps full access. Every other login is refused.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'b1_leads' loop
    execute format('alter table b1_leads.%I enable row level security', t);
  end loop;
end $$;
reset role;
