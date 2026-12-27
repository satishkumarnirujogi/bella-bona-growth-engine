set role b1_leads;
-- What counts as proof for a signal. A second model call checks every claimed signal against this text.
-- A signal type without a row here is judged by its label alone.
create table b1_leads.signal_rule (
  type  text primary key,
  proof text not null
);
insert into b1_leads.signal_rule (type, proof) values
 ('office_move','The company itself moves into, builds or extends an office, plant or warehouse in the area. Not proof: an address, an existing site, a shop, a data centre, another company''s building, a reorganisation.'),
 ('headcount_growth','The company''s staff in the area grows or new jobs there are announced or planned. Not proof: a plain number of employees, one vacancy, a call for applications, sales growth.'),
 ('new_benefits','The company introduces a new staff benefit, or offers staff a food benefit such as a meal subsidy, free food or healthy meals. Not proof: pension, holidays, training, sports, flexible hours, or having a canteen.'),
 ('provider_change','The company replaces, ends or searches for a canteen operator, caterer or lunch provider. Not proof: having one.'),
 ('return_to_office','The company asks staff to work on site more often than before, or sets fixed office days. Not proof: offering remote work.'),
 ('funding','The company gets an investor or funding, is bought, or announces an investment in the area. Not proof: revenue figures or awards.');
reset role;
