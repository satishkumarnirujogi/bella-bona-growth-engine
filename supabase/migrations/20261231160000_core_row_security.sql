-- Row level security on every shared table. The column grants still decide what each build may write;
-- these policies make sure that nobody outside the builds sees a row, even if a grant slips in later.
do $$
declare t text;
begin
  foreach t in array array['campaign','setting','vocab','company','lead','signal','fact','task','approval','event','metric'] loop
    execute format('alter table core.%I enable row level security', t);
    execute format('create policy builds_only on core.%I to builds using (true) with check (true)', t);
  end loop;
  -- Personal data: only the builds that need contacts.
  foreach t in array array['contact','consent'] loop
    execute format('alter table core.%I enable row level security', t);
    execute format('create policy contact_builds_only on core.%I to builds_contacts using (true) with check (true)', t);
  end loop;
end $$;

-- What the AI may cost, for all builds together. Read by shared/budget.ts; change the row to change the limit.
insert into core.setting (key, value) values ('limits', '{"ai_usd_per_month": 15, "ai_jobs_per_hour": 200}')
on conflict (campaign_id, key) do nothing;
