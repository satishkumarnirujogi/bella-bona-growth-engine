set role b0_console;
-- bellabona.com now sends /en/employers and /en/employees to its English start page (seen 2026-12-28), so the links there no longer showed where a fact stands.
-- The text part of each address makes the browser jump to the sentence. Rows that somebody has changed since are left alone.
update core.setting s set value = (
  select jsonb_agg(case when new.url is null then f else f || jsonb_build_object('source_url', 'https://bellabona.com/en#:~:text=' || new.url) end order by n)
    from jsonb_array_elements(s.value) with ordinality as e (f, n)
    left join (values
      ('Smallest order for office lunch', 'from%2030%20employees'),
      ('Smallest order for catering', 'from%208%20guests'),
      ('Start', 'within%207%20days'),
      ('Changing the number of people', 'adjusted%20monthly'),
      ('What the price includes', 'No%20hidden%20extras'),
      ('Payment', 'one%20monthly%20invoice'),
      ('Diets and allergens', 'clearly%20labelled%20options'),
      ('Price of a tasting', 'free%20tasting'),
      ('Cooking and delivery', 'freshly%20prepared%20in%20our%20own%20kitchens')
    ) as new (topic, url) on new.topic = f->>'topic' and f->>'source_url' in ('https://bellabona.com/en/employers', 'https://bellabona.com/en/employees', 'https://bellabona.com/en'))
 where key = 'company_facts' and jsonb_array_length(value) > 0;
reset role;
