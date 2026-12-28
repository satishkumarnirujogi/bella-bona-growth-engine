-- The lead engine may add a city picked in its form. It cannot change or remove one. Approved by the project owner on 2026-12-28.
grant insert (key, city, country, language, config) on core.campaign to b1_leads;
