-- A deleted ad is only hidden, so that it can be brought back. Its files, results and costs stay.
set role b3_creative;
alter table b3_creative.creative add column hidden_at timestamptz;
reset role;
