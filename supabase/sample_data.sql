-- FICTIONAL rows so every build can start before real leads exist. Remove with remove_sample_data.sql.
insert into core.campaign (key, city, config) values ('sample', 'Musterstadt', '{"is_sample":true}');
do $$
declare camp uuid; co uuid; ld uuid; i int; ct uuid;
begin
  select id into camp from core.campaign where key = 'sample';
  for i in 1..12 loop
    co := core.ensure_company('Beispielfirma ' || i || ' GmbH (sample)', 'beispiel' || i || '.invalid', 'Musterstadt');
    update core.company set industry = (array['tech','finance','media','pharma'])[1 + i % 4] where id = co;
    insert into core.fact (company_id, key, value, confidence, is_estimate, note) values
      (co, 'headcount_onsite', to_jsonb(60 * i), 0.6, true, 'sample'),
      (co, 'has_canteen', case when i % 3 = 0 then null when i % 3 = 1 then 'false'::jsonb else 'true'::jsonb end, 0.5, true, 'sample');
    insert into core.signal (company_id, type, title, source_url, observed_at) values
      (co, 'hiring_office_hr', 'Sample job ad: Office Manager', 'https://beispiel' || i || '.invalid/jobs', current_date - i),
      (co, 'office_move', 'Sample office move', 'https://beispiel' || i || '.invalid/news', current_date - 2 * i);
    insert into core.contact (company_id, full_name, role_title, persona, is_decision_maker, source_kind)
      values (co, 'Muster Person ' || i, 'Office Manager', 'office_manager', true, 'test') returning id into ct;
    ld := core.ensure_lead(camp, co, '{"channel":"sample"}');
    update core.lead set score = 95 - 5 * i, scored_at = now(),
      score_breakdown = jsonb_build_array(jsonb_build_object('key','sample','points',95 - 5 * i,'max',100,'reason','sample row')) where id = ld;
    insert into core.event (type, campaign_id, lead_id, data, is_simulated)
      values ('lead.scored', camp, ld, jsonb_build_object('score', 95 - 5 * i), true);
  end loop;
end $$;
