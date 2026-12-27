-- Gives every build login a new random password and prints the lines for Vercel's environment variables.
-- Run in the Supabase SQL editor. Before running, replace POOLER_HOST and PROJECT_REF below; both are
-- in the dashboard under Connect > Transaction pooler. The output is secret: never save it in a file or chat.
-- Running it again replaces all passwords, so update every variable afterwards.
drop table if exists pg_temp.logins;
create temp table logins as
  select key as build, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') as password
    from core.vocab where kind = 'build';
do $$
declare l record;
begin
  for l in select * from pg_temp.logins loop
    execute format('alter role %I login password %L', l.build, l.password);
  end loop;
end $$;
select string_agg(format('DATABASE_URL_%s=postgresql://%s.PROJECT_REF:%s@POOLER_HOST:6543/postgres?sslmode=require',
                         upper(build), build, password), E'\n' order by build)
       || E'\nCONSOLE_PASSWORD=' || replace(gen_random_uuid()::text, '-', '') as environment_variables
  from pg_temp.logins;
