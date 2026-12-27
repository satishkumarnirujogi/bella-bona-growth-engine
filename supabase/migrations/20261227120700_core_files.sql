-- One private bucket for every build's files, used through shared/files.ts. It has no access policies,
-- so only the server's secret key can open it. Plain PostgreSQL has no storage schema and skips this.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('files', 'files', false, 52428800)
    on conflict (id) do nothing;
  end if;
end $$;

update core.setting set value = '"1.1.0"' where key = 'contract_version' and campaign_id is null;
