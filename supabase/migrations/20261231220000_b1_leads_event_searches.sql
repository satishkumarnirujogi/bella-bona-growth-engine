set role b1_leads;
-- Searches for news run before the others, also while companies are still waiting: a company that has just moved or grown is the better lead.
alter table b1_leads.search_term add column runs_first boolean not null default false;
insert into b1_leads.search_term (kind, template, signal_type) values
 ('web','{city} Unternehmen vergrößert Büro neue Räume bezogen Mitarbeiter {year}','office_move'),
 ('web','{city} IT Beratung Software bezieht neues Büro Standort {year}','office_move'),
 ('web','{city} Unternehmen investiert Neubau Firmenzentrale Verwaltungsgebäude {year}','office_move'),
 ('web','{city} Unternehmen eröffnet neue Niederlassung Büro Mitarbeiter {year}','office_move'),
 ('web','wachstumsstarke Unternehmen {city} Auszeichnung {year} Mittelstand Preisträger',null),
 ('web','Kantine schließt {city} Unternehmen Mitarbeiter Betriebsrestaurant {year}',null);
update b1_leads.search_term set runs_first = true where kind = 'web' and template like '%{year}%';
reset role;
