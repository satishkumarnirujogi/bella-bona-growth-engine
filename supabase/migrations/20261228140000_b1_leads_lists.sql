set role b1_leads;
-- An uploaded list keeps its companies, so it can be used in any batch. Only names and websites are stored, nothing else from the file.
-- Removing a list deletes them. The row stays, hidden, if a batch used it, so that old batches still show their source.
alter table b1_leads.source
  add column file_name   text,
  add column companies   jsonb check (jsonb_typeof(companies) = 'array'),   -- [{name, domain}]
  add column uploaded_at timestamptz,
  add column removed_at  timestamptz;
reset role;
