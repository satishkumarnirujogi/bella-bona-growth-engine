set role b0_console;
-- Only saved when the company links to it from its own website. The source is that page.
insert into core.vocab (kind, key, label, config) values
 ('fact_key', 'linkedin_page', 'Company page on LinkedIn', '{"type":"string"}')
on conflict (kind, key) do nothing;
reset role;
