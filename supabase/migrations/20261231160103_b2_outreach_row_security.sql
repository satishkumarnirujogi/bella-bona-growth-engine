set role b2_outreach;
-- The build owns its tables, so it keeps full access. Every other login is refused.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'b2_outreach' loop
    execute format('alter table b2_outreach.%I enable row level security', t);
  end loop;
end $$;
reset role;
