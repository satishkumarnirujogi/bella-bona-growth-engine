set role b2_outreach;
-- A connection note is approved like every other draft. The hash ties the approval to the exact text.
alter table b2_outreach.connection_note add column content_hash text generated always as (md5(body)) stored;
insert into core.approval (lead_id, subject_type, subject_id, content_hash, title, preview)
select n.lead_id, 'connection_note', n.lead_id, n.content_hash, c.name || ', LinkedIn connection note', jsonb_build_object('body', n.body, 'based_on', n.facts_used)
  from b2_outreach.connection_note n join core.lead l on l.id = n.lead_id join core.company c on c.id = l.company_id
 where n.done_at is null
on conflict (subject_type, subject_id, content_hash) do nothing;
reset role;
