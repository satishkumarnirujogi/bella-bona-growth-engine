set role b3_creative;
-- The build owns its tables, so it keeps full access. Every other login is refused.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'b3_creative' loop
    execute format('alter table b3_creative.%I enable row level security', t);
  end loop;
end $$;
reset role;
