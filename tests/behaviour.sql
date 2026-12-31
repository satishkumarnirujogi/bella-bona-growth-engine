-- Proves the promises in SPEC.md. Runs in one transaction and rolls everything back.
\set ON_ERROR_STOP on
\set QUIET on
begin;
create function pg_temp.must_fail(p_role text, p_sql text, p_what text) returns void language plpgsql as $$
begin
  begin
    execute format('set local role %I', p_role);
    execute p_sql;
  exception when insufficient_privilege or foreign_key_violation or check_violation then
    raise notice 'ok   % (refused: %)', p_what, sqlerrm; return;
  end;
  raise exception 'FAIL %: this should have been refused', p_what;
end $$;
create function pg_temp.ok(p boolean, p_what text) returns void language plpgsql as $$
begin if p is not true then raise exception 'FAIL %', p_what; end if; raise notice 'ok   %', p_what; end $$;

create temp table before as select table_name, column_name, data_type from information_schema.columns where table_schema = 'core';

-- 1. No build can damage the base or another build
select pg_temp.must_fail('b3_creative', 'alter table core.lead add column x int', 'a build cannot alter a core table');
select pg_temp.must_fail('b3_creative', 'drop table core.company', 'a build cannot drop a core table');
select pg_temp.must_fail('b2_outreach', 'select * from b1_leads.search_hit', 'a build cannot read another build''s tables');
select pg_temp.must_fail('b2_outreach', 'update core.lead set score = 100', 'outreach cannot change scores');
select pg_temp.must_fail('b1_leads', 'update core.lead set stage = ''booked''', 'lead engine cannot change stages');
select pg_temp.must_fail('b3_creative', 'select * from core.contact', 'creative engine cannot see personal data');
select pg_temp.must_fail('b2_outreach', 'update core.approval set status = ''approved''', 'a build cannot approve its own drafts');

select pg_temp.ok(not exists (select from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r' and not c.relrowsecurity and (n.nspname = 'core' or n.nspname ~ '^b[0-9]+_')), 'every table has row level security');
create role t_stranger nologin;
grant t_stranger to current_user with set true;
grant usage on schema core, b2_outreach to t_stranger;
grant select on core.contact, core.lead, core.setting, b2_outreach.message to t_stranger;
set local role t_stranger;
select pg_temp.ok((select count(*) from core.contact) + (select count(*) from core.lead) + (select count(*) from core.setting) + (select count(*) from b2_outreach.message) = 0,
  'a login outside the builds sees no rows, even with a grant');
reset role;

-- 2. New city, new persona, new attribute: rows only, written by the console
set local role b0_console;
insert into core.campaign (key, city) values ('t_leipzig', 'Leipzig');
insert into core.vocab (kind, key, label, config) values
  ('persona', 't_works_council', 'Works council', '{"cares_about":["fairness"]}'),
  ('fact_key', 't_parking', 'Parking', '{}');
insert into core.setting (campaign_id, key, value) select id, 'scoring', '{"signals":50}' from core.campaign where key = 't_leipzig';
set local role b1_leads;
do $$
declare camp uuid; co uuid; ld uuid;
begin
  select id into camp from core.campaign where key = 't_leipzig';
  co := core.ensure_company('Test GmbH', 'https://www.T-Test.invalid/kontakt', 'Leipzig');
  perform pg_temp.ok(co = core.ensure_company('Test again', 't-test.invalid'), 'the same website never creates a second company');
  ld := core.ensure_lead(camp, co);
  perform pg_temp.ok(ld = core.ensure_lead(camp, co), 'running a city twice does not duplicate leads');
  insert into core.contact (company_id, full_name, persona, source_kind) values (co, 'Test Person', 't_works_council', 'test');
  insert into core.fact (company_id, key, value, confidence, note) values (co, 't_parking', 'true', 0.9, 'test');
  insert into core.fact (company_id, key, value, confidence) values (co, 'has_canteen', null, 0);
  update core.lead set score = 80, scored_at = now() where id = ld;
  insert into core.event (type, campaign_id, lead_id, data) values ('lead.scored', camp, ld, '{"score":80}');
  perform pg_temp.ok((select facts ? 't_parking' and facts->'has_canteen'->'value' = 'null' from core.v_lead where lead_id = ld),
    'new city, persona and attribute work without a schema change; unknown stays unknown');
  perform pg_temp.ok(core.get_setting(camp, 'scoring') = '{"size_fit":25,"industry_fit":15,"canteen_fit":20,"signals":50,"decision_maker":10}',
    'a city can override one score weight and keep the rest');
end $$;
reset role;

-- 3. Mistakes are caught at the door
select pg_temp.must_fail('b1_leads', $q$insert into core.signal (company_id, type, title, source_url, observed_at) select id, 'ofice_move', 'x', 'https://x.invalid', current_date from core.company where domain = 't-test.invalid'$q$, 'a misspelt signal type is rejected');
select pg_temp.must_fail('b1_leads', $q$insert into core.event (type, data) values ('lead.scored', '{}')$q$, 'an event with missing data is rejected');
select pg_temp.must_fail('b1_leads', $q$insert into core.event (type, source, data) values ('lead.scored', 'b2_outreach', '{"score":1}')$q$, 'a build cannot pretend to be another build');

-- 4. Events reach each build once, and failures come back
set local role b2_outreach;
select pg_temp.ok((select count(*) = 1 from core.claim_events(array['lead.scored'], 1000) where lead_id in (select lead_id from core.v_lead where campaign_key = 't_leipzig')), 'outreach receives the scored lead');
select pg_temp.ok((select count(*) = 0 from core.claim_events(array['lead.scored'], 1000)), 'it is not delivered twice');
select core.finish_event(max(id), 'test error') from core.event where type = 'lead.scored';
select pg_temp.ok((select count(*) = 1 from core.claim_events(array['lead.scored'], 1000)), 'a failed event is retried');

-- 5. Approval belongs to one exact version of a text
insert into b2_outreach.sequence (lead_id, contact_id, persona, language)
  select l.lead_id, c.id, 'hr', 'de-DE' from core.v_lead l join core.contact c using (company_id) where campaign_key = 't_leipzig';
insert into b2_outreach.message (sequence_id, step, channel, subject, body) select id, 1, 'email', 'Hallo', 'Text A' from b2_outreach.sequence order by created_at desc limit 1;
insert into core.approval (subject_type, subject_id, content_hash, title) select 'message', id, content_hash, 'Step 1' from b2_outreach.message where body = 'Text A';
set local role b0_console;
update core.approval set status = 'approved', decided_by = 'test', decided_at = now() where title = 'Step 1';
set local role b2_outreach;
select pg_temp.ok((select core.is_approved('message', id, content_hash) from b2_outreach.message where body = 'Text A'), 'an approved text counts as approved');
update b2_outreach.message set body = 'Text B' where body = 'Text A';
select pg_temp.ok((select not core.is_approved('message', id, content_hash) from b2_outreach.message where body = 'Text B'), 'editing it afterwards cancels the approval');

-- 6. Erasing a person cascades into the builds
set local role b0_console;
delete from core.contact where full_name = 'Test Person';
set local role b2_outreach;
select pg_temp.ok((select count(*) = 0 from b2_outreach.message where body = 'Text B'), 'erasing a contact removes their drafts');
reset role;

-- 7. A build can be thrown away and a new one added
drop schema b3_creative cascade;
select core.register_build('b9_test', 'Test build');
set local role b9_test;
create table b9_test.anything (id int, lead_id uuid references core.lead (id));
insert into core.run (kind) values ('hello');
select pg_temp.ok((select count(*) > 0 from core.v_lead), 'a new build can read leads straight away');
reset role;
select pg_temp.ok(not exists (select * from before except select table_name, column_name, data_type from information_schema.columns where table_schema = 'core')
              and not exists (select table_name, column_name, data_type from information_schema.columns where table_schema = 'core' except select * from before),
  'after deleting one build and adding another, the base is identical');
rollback;
