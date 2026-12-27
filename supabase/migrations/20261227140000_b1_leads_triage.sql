set role b1_leads;
-- 1 = likely fit, 2 = unclear, 3 = clearly not one of ours. Only decides who is checked first; null = not sorted yet.
alter table b1_leads.candidate add column priority int check (priority between 1 and 3);
-- {town} runs once for each nearby town of the campaign.
insert into b1_leads.search_term (kind, template, signal_type) values
 ('web','mittelständische Unternehmen {city} 100 bis 500 Mitarbeiter Hauptsitz',null),
 ('web','{city} IT Softwareunternehmen Liste Mitarbeiter Standort',null),
 ('web','{town} größte Arbeitgeber Unternehmen Hauptsitz Mitarbeiter',null),
 ('company','{company} {city} Mitarbeiterzahl Anzahl Beschäftigte',null),
 ('job','HR Business Partner','hiring_office_hr'),
 ('job','Personalleiter','hiring_office_hr'),
 ('job','Teamassistenz','hiring_office_hr');
reset role;
