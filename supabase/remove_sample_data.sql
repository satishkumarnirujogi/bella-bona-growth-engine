-- Build tables that point at the sample campaign itself (such as briefs) must be cleared by their build first.
begin;
delete from core.event  where campaign_id = (select id from core.campaign where key = 'sample');
delete from core.metric where campaign_id = (select id from core.campaign where key = 'sample');
delete from core.run    where campaign_id = (select id from core.campaign where key = 'sample');
delete from core.lead   where campaign_id = (select id from core.campaign where key = 'sample');
delete from core.company where domain like '%.invalid';
delete from core.campaign where key = 'sample';
commit;
