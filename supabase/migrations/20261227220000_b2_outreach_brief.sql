set role b2_outreach;
alter table b2_outreach.sequence
  add column role text,    -- a reader outside the persona list, such as "Head of IT"; persona then only holds a fallback
  add column brief text;   -- what the sender asked the AI for, kept for the next rewrite
reset role;
