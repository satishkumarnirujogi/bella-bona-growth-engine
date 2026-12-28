set role b2_outreach;
-- The Google account whose calendar the call agent uses. One row at most. The secrets are encrypted by the app (builds/b2_outreach/google.ts).
create table b2_outreach.google_account (
  id            boolean primary key default true check (id),
  client_id     text not null,          -- of the OAuth client in Google Cloud, not a secret
  client_secret text not null,          -- encrypted
  refresh_token text,                   -- encrypted, null until somebody has signed in
  calendar      text,                   -- the name Google gives the calendar, usually the Gmail address
  updated_at    timestamptz not null default now()
);
reset role;
