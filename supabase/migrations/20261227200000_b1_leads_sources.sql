set role b1_leads;
-- Sites whose terms rule out automated use. The engine neither reads them nor uses their search snippets.
create table b1_leads.blocked_site (
  host   text primary key,          -- covers its subdomains too
  reason text not null
);
insert into b1_leads.blocked_site (host, reason) values
 ('kununu.com','Terms reserve text and data mining'),
 ('stepstone.de','Terms ban scraping'),
 ('indeed.com','Terms allow personal job search only'),
 ('linkedin.com','Terms ban automated access'),
 ('xing.com','Terms ban automated access'),
 ('arbeitsagentur.de','Terms ban robots; the job search interface is unofficial');

-- The job board is off. Hiring signals now come from each company's own career pages.
update b1_leads.search_term set active = false where kind = 'job';
insert into b1_leads.signal_rule (type, proof) values
 ('hiring_office_hr','The quote is the title of a current opening for a role in office management, HR or recruiting, facility management, or assistance to management or a team. Not proof: a department name, a contact person, a sales, IT or production job, an apprenticeship, a caretaker, cleaning or mini job.');

-- A web search with a signal_type looks for companies in the news for that reason. {year} is the current year.
insert into b1_leads.search_term (kind, template, signal_type) values
 ('web','{city} Bürogebäude Mieter Umzug Firmensitz Immobilien News {year}','office_move'),
 ('web','site:konii.de {city} Bürofläche mietet Mieter {year}','office_move');   -- property news for all of Germany
-- The article that named the company, read again as a source when its signals are checked.
alter table b1_leads.candidate add column article text;
reset role;
