-- The first builds and exactly which core columns each may write. One writer per column.
select core.register_build('b0_console',  'Console: settings, approvals, CRM view', true);
select core.register_build('b1_leads',    'Lead engine', true);
select core.register_build('b2_outreach', 'Outreach and voice call', true);
select core.register_build('b3_creative', 'Creative engine');
select core.register_build('b4_inbound',  'Lead magnet', true);

grant insert, update on core.campaign, core.setting, core.vocab to b0_console;
grant update (status, decided_by, decided_at, note) on core.approval to b0_console;
grant update (stage, next_step, next_step_at, summary) on core.lead to b0_console, b2_outreach, b4_inbound;
grant insert (lead_id, title, due_at), update (title, due_at, done_at) on core.task to b0_console, b2_outreach, b4_inbound;
grant insert (campaign_id, subject_type, subject_key, metric, value, day, is_simulated), update (value) on core.metric
  to b0_console, b2_outreach, b3_creative, b4_inbound;
grant delete on core.contact to b0_console;       -- GDPR erasure: cascades into every build

grant insert (name, domain, website, street, postal_code, city, industry) on core.company to b1_leads, b4_inbound;
grant update (name, domain, website, street, postal_code, city, industry) on core.company to b1_leads;
grant insert (company_id, key, value, confidence, is_estimate, source_url, note, observed_at) on core.fact to b1_leads, b4_inbound;
grant insert (company_id, type, title, source_url, observed_at, data) on core.signal to b1_leads;
grant insert (campaign_id, company_id, origin) on core.lead to b1_leads, b4_inbound;
grant update (score, score_breakdown, scored_at) on core.lead to b1_leads;
grant insert (company_id, full_name, role_title, persona, is_decision_maker, email, phone, source_kind, source_url),
      update (role_title, persona, is_decision_maker, email, phone) on core.contact to b1_leads, b4_inbound;
grant insert (contact_id, channel, wording, granted_at), update (withdrawn_at) on core.consent to b4_inbound;
