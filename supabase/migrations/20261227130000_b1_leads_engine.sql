set role b1_leads;
-- What to search for. {city}, {industry} and {company} are filled in at run time, so a new city needs no new rows.
create table b1_leads.search_term (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('web','job','company','news')),
  language    text not null default 'de-DE',
  template    text not null,
  signal_type text,                  -- job terms only: the signal a matching job ad proves
  active      boolean not null default true,
  unique (kind, language, template),
  check (kind <> 'job' or signal_type is not null)
);
insert into b1_leads.search_term (kind, template, signal_type) values
 ('web','größte Arbeitgeber {city} Unternehmen Mitarbeiter',null),
 ('web','{city} Unternehmen {industry} Hauptsitz Mitarbeiter Karriere',null),
 ('web','{city} Unternehmen Umzug neue Firmenzentrale neues Bürogebäude',null),
 ('web','{city} Unternehmen neuer Standort Büro Mitarbeiter Ausbau',null),
 ('web','{city} Arbeitgeber Essenszuschuss Benefits Karriere',null),
 ('web','beste Arbeitgeber {city} Great Place to Work Mittelstand',null),
 ('job','Office Manager','hiring_office_hr'),
 ('job','Personalreferent','hiring_office_hr'),
 ('job','HR Manager','hiring_office_hr'),
 ('job','Recruiter','hiring_office_hr'),
 ('job','Facility Manager','hiring_office_hr'),
 ('job','Assistenz Geschäftsführung','hiring_office_hr'),
 ('company','{company} {city} Standort Mitarbeiter Kantine',null),
 ('news','{company} {city} Umzug Neubau neuer Standort Erweiterung Homeoffice Büropflicht',null);

-- Every company the engine looked at, including those it turned down and why.
create table b1_leads.candidate (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references core.campaign (id) on delete cascade,
  key         text not null,         -- normalised name, so spellings of one company meet
  name        text not null,
  domain      text,
  status      text not null default 'new' check (status in ('new','working','qualified','rejected','failed')),
  reason      text,
  mentions    int not null default 1,
  job_ads     jsonb not null default '[]',   -- [{title, url, date, place, type}]
  found_at    text,                  -- page or job search that named it
  run_id      uuid references core.run (id) on delete set null,   -- the run that last worked on it
  updated_at  timestamptz not null default now(),
  unique (campaign_id, key)
);
create index on b1_leads.candidate (campaign_id, status);
reset role;
