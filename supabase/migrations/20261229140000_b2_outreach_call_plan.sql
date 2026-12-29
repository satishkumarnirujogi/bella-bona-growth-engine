set role b2_outreach;
-- The approved plan a call followed, kept as it was at that moment. Null when there was none.
alter table b2_outreach.call add column plan text;
reset role;
