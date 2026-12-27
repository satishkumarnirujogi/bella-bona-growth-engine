set role b0_console;
-- What the company says about itself, each with its public page. An empty answer means: not published, so nobody may guess it.
-- Prices stay in the "brand" setting, which every build already reads.
insert into core.setting (key, value)
select 'company_facts', jsonb_agg(jsonb_build_object('topic', topic, 'answer', answer, 'source_url', source_url) order by n)
  from (values
    (1, 'Smallest order for office lunch', 'Office lunch starts from 30 employees', 'https://bellabona.com/en/employers'),
    (2, 'Smallest order for catering', 'Corporate catering starts from 8 guests and can often be booked 48 hours ahead', 'https://bellabona.com/en/employers'),
    (3, 'Start', 'Most regular services can start within 7 days', 'https://bellabona.com/en/employers'),
    (4, 'Changing the number of people', 'The number of people can be adjusted every month', 'https://bellabona.com/en/employers'),
    (5, 'What the price includes', 'Delivery, setup, use of the app, customer support and monthly reporting are included in the agreed scope, no hidden extras', 'https://bellabona.com/en/employers'),
    (6, 'Payment', 'One monthly invoice, paid by bank transfer or SEPA direct debit', 'https://bellabona.com/en/employers'),
    (7, 'Diets and allergens', 'Labelled options for vegan, vegetarian, flexitarian, gluten-free, lactose-free and halal diets, and allergens are clearly labelled', 'https://bellabona.com/en/employees'),
    (8, 'Cooking and delivery', 'Meals are cooked in our own kitchens in Berlin, Munich and NRW and delivered the same day, in time for lunch', 'https://bellabona.com/en/employers'),
    (9, 'Price of a tasting', 'A tasting is free', 'https://bellabona.com/en'),
    (10, 'Contract length', '', ''),
    (11, 'Cancellation', '', ''),
    (12, 'Order deadline', '', ''),
    (13, 'Return of the packaging', '', '')
  ) f(n, topic, answer, source_url)
on conflict (campaign_id, key) do nothing;
reset role;
