set role b4_inbound;

-- Tax values and calculation assumptions per country and year. A new year is a new row, not new code.
create table b4_inbound.tax_rule (
  country            char(2) not null,
  year               int not null,
  shown_from         date not null,             -- the calculator uses the latest year already shown
  lunch_value_eur    numeric(5,2) not null,     -- official value of a lunch (Sachbezugswert)
  top_up_eur         numeric(5,2) not null,     -- a subsidy may exceed that value by this much
  flat_tax           numeric(5,4) not null,     -- paid by the employer on the taxable part
  solidarity         numeric(5,4) not null,     -- added on top of the flat tax
  raise_net_share    numeric(5,4) not null,     -- assumption: what is left of 1 euro of extra gross pay
  employer_social    numeric(5,4) not null,     -- assumption: employer contributions on extra pay
  work_weeks         int not null,              -- assumption: weeks per year without holiday and sickness
  sources            jsonb not null,            -- [{label, url}]
  primary key (country, year)
);
insert into b4_inbound.tax_rule values ('DE', 2027, '2026-12-01', 4.70, 3.10, 0.25, 0.055, 0.55, 0.21, 44, '[
  {"label":"BMF, 11.12.2026, IV C 5 - S 2334/00088/008/011 (4,70 €)","url":"https://www.datev.de/web/de/berufsgruppenuebergreifend/nachrichten/ndsr/steuern/Lohnsteuerliche-Behandlung-unentgeltliche-verbilligte-Mahlzeiten-2027"},
  {"label":"Bayerisches Landesamt für Steuern, 13.05.2026, S 2334.1.1-43/10 St36 (3,10 €)","url":"https://datenbank.nwb.de/Dokument/1101855/"},
  {"label":"§ 40 Abs. 2 Satz 1 Nr. 1 EStG (25 %)","url":"https://www.gesetze-im-internet.de/estg/__40.html"}]');

-- What each persona reads first. "default" is used when a persona has no row of its own.
create table b4_inbound.persona_copy (
  language text not null, persona text not null,
  label text, headline text not null, intro text not null,
  primary key (language, persona)
);
insert into b4_inbound.persona_copy values
 ('de','default',null,'Was kostet ein Essenszuschuss wirklich?','Rechnet aus, was euer Betrieb zahlt, was beim Team ankommt und wie viel Steuer anfällt. Das Ergebnis bekommt ihr als fertige Beschlussvorlage.'),
 ('de','office_manager','Office Management','Die Beschlussvorlage für euren Essenszuschuss','Zahlen eingeben, Vorlage weiterleiten. Kosten, Steuer und Regeln stehen schon drin.'),
 ('de','hr','HR / People & Culture','Essenszuschuss oder Gehaltserhöhung?','Seht, was von jedem Euro beim Team ankommt, und nehmt den Vergleich als Beschlussvorlage mit.'),
 ('de','facility_manager','Workplace / Facility Management','Mittagessen im Büro, sauber durchgerechnet','Kosten pro Gericht, Monat und Jahr für euren Standort, mit allen Regeln auf einer Seite.'),
 ('de','finance','Finanzen','Essenszuschuss: die Kosten inklusive Pauschalsteuer','Budget pro Monat und Jahr, Steuer pro Mahlzeit und der Zuschuss, bei dem gar keine anfällt.'),
 ('de','ceo','Geschäftsführung','Was bringt ein Essenszuschuss, und was kostet er?','Kosten für den Betrieb und Vorteil fürs Team auf einen Blick, mit Vergleich zur Gehaltserhöhung.'),
 ('de','procurement','Einkauf','Budget für Mitarbeiteressen planen','Rechnet Zuschuss, Beteiligung und Tage durch, bevor ihr Angebote einholt.'),
 ('en','default',null,'What does a lunch subsidy really cost?','Work out what your company pays, what reaches the team and how much tax is due. You get the result as a ready-made proposal for sign-off.'),
 ('en','office_manager','Office management','The sign-off proposal for your lunch subsidy','Enter your numbers and forward the proposal. Cost, tax and rules are already in it.'),
 ('en','hr','HR / People & Culture','Lunch subsidy or pay rise?','See how much of every euro reaches the team, and take the comparison with you as a proposal.'),
 ('en','facility_manager','Workplace / facility management','Office lunch, properly costed','Cost per dish, month and year for your site, with every rule on one page.'),
 ('en','finance','Finance','Lunch subsidy: the cost including flat tax','Budget per month and year, tax per meal, and the subsidy at which no tax is due.'),
 ('en','ceo','Managing director','What does a lunch subsidy bring, and what does it cost?','Cost to the company and benefit to the team at a glance, compared with a pay rise.'),
 ('en','procurement','Procurement','Plan the budget for staff lunches','Try out subsidy, take-up and days before you ask for quotes.');

alter table b4_inbound.submission
  add column request_id   uuid unique,          -- one per opened form, so a double click saves once
  add column language     text not null default 'de',
  add column email_status text not null default 'pending'
    check (email_status in ('pending','sending','sent','failed','not_configured')),
  add column email_at     timestamptz;
create index on b4_inbound.submission (created_at desc);

-- Rate limiting. Keys are keyed hashes, never an IP or email address. Rows are deleted after a day.
create table b4_inbound.rate_hit (key text not null, at timestamptz not null default now());
create index on b4_inbound.rate_hit (key, at);

reset role;
