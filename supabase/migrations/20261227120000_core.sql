-- CORE v1.0.0. Shared by every build. Changes here are additive only (see SPEC.md, section 3).
create schema core;
create role builds nologin;           -- every build: reads core without personal data
create role builds_contacts nologin;  -- builds that also need contacts and consent
grant usage on schema core to builds;

-- ---------- helpers ----------
create function core.touch() returns trigger language plpgsql as
$$ begin new.updated_at := now(); return new; end $$;

-- Lists that people change live (personas, signal types, stages...) are rows, not enums.
create table core.vocab (
  kind   text not null,
  key    text not null check (key ~ '^[a-z0-9_.]+$'),
  label  text not null,
  config jsonb not null default '{}',
  active boolean not null default true,
  primary key (kind, key)
);

-- Trigger arguments: column, vocab kind, column, vocab kind...
create function core.check_vocab() returns trigger language plpgsql as $$
declare i int := 0; v text;
begin
  while i < tg_nargs loop
    v := to_jsonb(new) ->> tg_argv[i];
    if v is not null and not exists
       (select 1 from core.vocab where kind = tg_argv[i+1] and key = v) then
      raise exception 'unknown % "%" in %.%: add a row to core.vocab first',
        tg_argv[i+1], v, tg_table_name, tg_argv[i] using errcode = '23503';
    end if;
    i := i + 2;
  end loop;
  return new;
end $$;

-- ---------- configuration ----------
create table core.campaign (           -- one row per city run
  id         uuid primary key default gen_random_uuid(),
  key        text not null unique,     -- 'nuremberg-2027-01'
  city       text not null,
  country    char(2) not null default 'DE',   -- ISO 3166-1
  language   text not null default 'de-DE',   -- BCP 47
  config     jsonb not null default '{}',     -- radius_km, nearby_towns, search_terms...
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table core.setting (            -- campaign_id null = default for all cities
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid references core.campaign on delete cascade,
  key         text not null,
  value       jsonb not null,
  unique nulls not distinct (campaign_id, key)
);

-- Default merged with the city's override (top-level keys).
create function core.get_setting(p_campaign uuid, p_key text) returns jsonb
language sql stable as $$
  select case
    when o.value is null then d.value
    when jsonb_typeof(o.value) = 'object' and jsonb_typeof(d.value) = 'object' then d.value || o.value
    else o.value end
  from (select 1) x
  left join core.setting d on d.key = p_key and d.campaign_id is null
  left join core.setting o on o.key = p_key and o.campaign_id = p_campaign
$$;

-- ---------- companies ----------
create table core.company (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  domain      text unique check (domain = lower(domain) and domain !~ '^www\.|/'),
  website     text,
  street      text, postal_code text, city text,
  industry    text,
  created_by  text not null default current_user,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Anything found out about a company. A new attribute is a new vocab row, never a new column.
create table core.fact (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references core.company on delete cascade,
  key         text not null,
  value       jsonb,                    -- SQL null = we looked and it is unknown
  confidence  numeric(3,2) not null check (confidence between 0 and 1),
  is_estimate boolean not null default false,
  source_url  text,
  note        text,                     -- how it was estimated, if there is no single source
  observed_at timestamptz not null default now(),
  created_by  text not null default current_user,
  check (value is null or source_url is not null or note is not null)
);
create index on core.fact (company_id, key);

create table core.signal (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references core.company on delete cascade,
  type        text not null,
  title       text not null,
  source_url  text not null,
  observed_at date not null,
  data        jsonb not null default '{}',
  created_by  text not null default current_user,
  created_at  timestamptz not null default now(),
  unique (company_id, type, source_url)
);

create table core.contact (             -- personal data
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references core.company on delete cascade,
  full_name         text not null,
  role_title        text,
  persona           text,
  is_decision_maker boolean not null default false,
  email             text, phone text,
  source_kind       text not null check (source_kind in ('public_page','inbound_form','test')),
  source_url        text,
  created_by        text not null default current_user,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check (source_kind <> 'public_page' or source_url is not null)
);
create index on core.contact (company_id);

create table core.consent (             -- UWG section 7 / GDPR proof
  id           uuid primary key default gen_random_uuid(),
  contact_id   uuid not null references core.contact on delete cascade,
  channel      text not null,
  wording      text not null,           -- the exact text the person agreed to
  granted_at   timestamptz not null default now(),
  withdrawn_at timestamptz,
  created_by   text not null default current_user
);
create index on core.consent (contact_id);

-- ---------- pipeline ----------
create table core.lead (                -- one company in one campaign = the CRM row
  id              uuid primary key default gen_random_uuid(),
  campaign_id     uuid not null references core.campaign,
  company_id      uuid not null references core.company on delete cascade,
  origin          jsonb not null default '{}',   -- channel, creative_key, utm...
  score           numeric(5,2) check (score between 0 and 100),
  score_breakdown jsonb,                -- [{key, points, max, reason}]
  scored_at       timestamptz,
  stage           text not null default 'new',
  next_step       text, next_step_at timestamptz,
  summary         text,
  created_by      text not null default current_user,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (campaign_id, company_id)
);

create table core.task (                -- to-dos for the sales team
  id         uuid primary key default gen_random_uuid(),
  lead_id    uuid not null references core.lead on delete cascade,
  title      text not null,
  due_at     timestamptz,
  done_at    timestamptz,
  created_by text not null default current_user,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table core.approval (            -- the human gate; content_hash ties it to one exact version
  id           uuid primary key default gen_random_uuid(),
  lead_id      uuid references core.lead on delete cascade,
  subject_type text not null,           -- 'message', 'creative'
  subject_id   uuid not null,           -- id inside the build's own schema
  content_hash text not null,
  title        text not null,
  preview      jsonb not null default '{}',   -- what the approver sees
  status       text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by   text, decided_at timestamptz, note text,
  requested_by text not null default current_user,
  created_at   timestamptz not null default now(),
  unique (subject_type, subject_id, content_hash),
  check (status = 'pending' or (decided_by is not null and decided_at is not null))
);

create function core.is_approved(p_type text, p_id uuid, p_hash text) returns boolean
language sql stable as $$ select exists (select 1 from core.approval
  where subject_type = p_type and subject_id = p_id and content_hash = p_hash and status = 'approved') $$;

-- ---------- how builds talk to each other ----------
-- Append-only. Column names follow CloudEvents 1.0 (id, type, source, time, data).
create table core.event (
  id           bigint generated always as identity primary key,
  type         text not null,
  source       text not null default current_user,
  time         timestamptz not null default now(),
  campaign_id  uuid references core.campaign,
  lead_id      uuid references core.lead on delete cascade,
  summary      text,                    -- one line for the CRM timeline, no personal data
  data         jsonb not null default '{}',
  is_simulated boolean not null default false
);
create index on core.event (lead_id, time);
create index on core.event (type, id);

-- Required keys and their types come from the event type's vocab row: config.data = {"key":"jsontype"}
create function core.check_event() returns trigger language plpgsql as $$
declare k text; t text;
begin
  for k, t in select e.key, e.value from core.vocab v, jsonb_each_text(v.config->'data') e
              where v.kind = 'event_type' and v.key = new.type loop
    if jsonb_typeof(new.data->k) is distinct from t then
      raise exception 'event "%" needs data.% of type %', new.type, k, t using errcode = '23514';
    end if;
  end loop;
  return new;
end $$;

create table core.event_receipt (       -- which build has handled which event
  event_id   bigint not null references core.event on delete cascade,
  consumer   text not null default current_user,
  status     text not null default 'processing' check (status in ('processing','done','failed')),
  attempts   int not null default 1,
  error      text,
  claimed_at timestamptz not null default now(),
  primary key (event_id, consumer)
);
alter table core.event_receipt enable row level security;
create policy own_receipts on core.event_receipt to builds
  using (consumer = current_user) with check (consumer = current_user);

-- Each event reaches each consumer once; failures are retried up to 5 times.
create function core.claim_events(p_types text[], p_limit int default 10,
                                  p_since timestamptz default '-infinity')
returns setof core.event language sql as $$
  with claimed as (
    insert into core.event_receipt as r (event_id)
    select e.id from core.event e
      left join core.event_receipt x on x.event_id = e.id and x.consumer = current_user
     where e.type = any(p_types) and e.time >= p_since
       and (x.event_id is null or (x.attempts < 5 and
            (x.status = 'failed' or (x.status = 'processing' and x.claimed_at < now() - interval '10 minutes'))))
     order by e.id limit p_limit
    on conflict (event_id, consumer) do update
       set status = 'processing', attempts = r.attempts + 1, claimed_at = now(), error = null
     where r.status = 'failed' or (r.status = 'processing' and r.claimed_at < now() - interval '10 minutes')
    returning event_id)
  select e.* from core.event e join claimed c on c.event_id = e.id order by e.id
$$;

-- p_error null = handled, otherwise the event is retried.
create function core.finish_event(p_event bigint, p_error text default null) returns void
language sql as $$
  update core.event_receipt set status = case when p_error is null then 'done' else 'failed' end, error = p_error
   where event_id = p_event and consumer = current_user
$$;

-- ---------- measurement ----------
create table core.run (                 -- every automated job, with what it cost
  id           uuid primary key default gen_random_uuid(),
  build        text not null default current_user,
  campaign_id  uuid references core.campaign,
  kind         text not null,           -- 'discover', 'score', 'draft', 'render'...
  status       text not null default 'running' check (status in ('running','done','failed')),
  cursor       jsonb not null default '{}',   -- where to resume a long job
  stats        jsonb not null default '{}',
  cost_usd     numeric(10,4) not null default 0,
  is_simulated boolean not null default false,
  error        text,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz
);
alter table core.run enable row level security;
create policy read_runs   on core.run for select to builds using (true);
create policy insert_runs on core.run for insert to builds with check (build = current_user);
create policy update_runs on core.run for update to builds using (build = current_user);

create table core.metric (              -- ad and funnel numbers; winners feed the next batch
  id           bigint generated always as identity primary key,
  campaign_id  uuid not null references core.campaign,
  subject_type text not null,           -- 'creative', 'sequence_step', 'lead_magnet'
  subject_key  text not null,
  metric       text not null,           -- 'impressions', 'clicks', 'spend_eur'...
  value        numeric not null,
  day          date not null default current_date,
  is_simulated boolean not null,        -- no default: the writer must say
  source       text not null default current_user,
  unique (campaign_id, subject_type, subject_key, metric, day, is_simulated)
);

-- ---------- triggers ----------
create trigger t_touch before update on core.company for each row execute function core.touch();
create trigger t_touch before update on core.contact for each row execute function core.touch();
create trigger t_touch before update on core.lead    for each row execute function core.touch();
create trigger t_touch before update on core.task    for each row execute function core.touch();
create trigger t_vocab before insert or update on core.fact    for each row execute function core.check_vocab('key','fact_key');
create trigger t_vocab before insert or update on core.signal  for each row execute function core.check_vocab('type','signal_type');
create trigger t_vocab before insert or update on core.contact for each row execute function core.check_vocab('persona','persona');
create trigger t_vocab before insert or update on core.consent for each row execute function core.check_vocab('channel','channel');
create trigger t_vocab before insert or update on core.lead    for each row execute function core.check_vocab('stage','stage');
create trigger t_vocab before insert on core.event for each row execute function core.check_vocab('type','event_type');
create trigger t_zdata before insert on core.event for each row execute function core.check_event();

-- ---------- safe "find or create" ----------
create function core.ensure_company(p_name text, p_domain text, p_city text default null) returns uuid
language plpgsql as $$
declare v uuid; d text := nullif(regexp_replace(lower(trim(p_domain)), '^(https?://)?(www\.)?([^/:]+).*$', '\3'), '');
begin
  insert into core.company (name, domain, city) values (p_name, d, p_city)
    on conflict (domain) do nothing returning id into v;
  if v is null then select id into v from core.company where domain = d; end if;
  return v;
end $$;

create function core.ensure_lead(p_campaign uuid, p_company uuid, p_origin jsonb default '{}') returns uuid
language plpgsql as $$
declare v uuid;
begin
  insert into core.lead (campaign_id, company_id, origin) values (p_campaign, p_company, p_origin)
    on conflict (campaign_id, company_id) do nothing returning id into v;
  if v is null then select id into v from core.lead where campaign_id = p_campaign and company_id = p_company; end if;
  return v;
end $$;

-- ---------- read views: the stable way to read across builds ----------
create view core.v_company_fact as    -- best current answer per attribute
  select distinct on (company_id, key) * from core.fact
  order by company_id, key, (value is not null) desc, confidence desc, observed_at desc;

create view core.v_lead as
  select l.id as lead_id, l.campaign_id, ca.key as campaign_key, ca.language,
         l.company_id, co.name as company_name, co.domain, co.website, co.city, co.industry,
         rank() over (partition by l.campaign_id order by l.score desc nulls last) as rank,
         l.score, l.score_breakdown, l.stage, l.next_step, l.next_step_at, l.summary, l.origin,
         coalesce(f.facts, '{}') as facts, coalesce(s.signals, '[]') as signals
    from core.lead l
    join core.campaign ca on ca.id = l.campaign_id
    join core.company co on co.id = l.company_id
    left join lateral (select jsonb_object_agg(key, jsonb_build_object('value', value, 'confidence', confidence,
           'is_estimate', is_estimate, 'source_url', source_url, 'note', note)) as facts
           from core.v_company_fact where company_id = l.company_id) f on true
    left join lateral (select jsonb_agg(jsonb_build_object('type', type, 'title', title,
           'source_url', source_url, 'observed_at', observed_at) order by observed_at desc) as signals
           from core.signal where company_id = l.company_id) s on true;

create view core.v_contact as         -- 'phone' = any(consented_channels) is required before a real call
  select c.*, array(select distinct channel from core.consent
                     where contact_id = c.id and withdrawn_at is null) as consented_channels
    from core.contact c;

create view core.v_funnel as
  select campaign_id, stage, count(*) as leads from core.lead group by 1, 2;

create view core.v_build_cost as
  select campaign_id, build, kind, count(*) as runs, sum(cost_usd) as cost_usd from core.run group by 1, 2, 3;

-- ---------- rights every build gets ----------
grant select on core.vocab, core.campaign, core.setting, core.company, core.fact, core.signal, core.lead,
  core.task, core.approval, core.event, core.event_receipt, core.run, core.metric,
  core.v_company_fact, core.v_lead, core.v_funnel, core.v_build_cost to builds;
grant references (id) on core.campaign, core.company, core.lead, core.run to builds;
grant insert (type, campaign_id, lead_id, summary, data, is_simulated) on core.event to builds;
grant insert (event_id), update (status, attempts, error, claimed_at) on core.event_receipt to builds;
grant insert (campaign_id, kind, status, cursor, stats, cost_usd, is_simulated, error, finished_at),
      update (status, cursor, stats, cost_usd, error, finished_at) on core.run to builds;
grant insert (lead_id, subject_type, subject_id, content_hash, title, preview) on core.approval to builds;
grant select on core.contact, core.consent, core.v_contact to builds_contacts;
grant references (id) on core.contact to builds_contacts;

-- Adding a build = one call. It gets its own schema and login, and cannot touch anyone else's.
create function core.register_build(p_name text, p_label text, p_needs_contacts boolean default false)
returns void language plpgsql as $$
begin
  if p_name !~ '^b[0-9]+_[a-z_]+$' then raise exception 'build name must look like b5_referral'; end if;
  execute format('create role %I nologin', p_name);
  execute format('grant %I to current_user with inherit true, set true', p_name);
  execute format('grant builds to %I', p_name);
  if p_needs_contacts then execute format('grant builds_contacts to %I', p_name); end if;
  execute format('create schema %I authorization %I', p_name, p_name);
  insert into core.vocab (kind, key, label) values ('build', p_name, p_label);
end $$;
revoke execute on function core.register_build from public;
