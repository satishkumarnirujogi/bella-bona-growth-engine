# Bella&Bona growth engine

A trial AI growth tool for office lunches in a new city. It is an independent case study and contacts no company: outreach stays a draft, and calls are simulated.

| Part | Page | What it does |
| --- | --- | --- |
| Today and messages | `/`, `/messages` | What is due, and the one place to approve drafts |
| Companies | `/b0_console/companies` | Board and history per company, do-not-contact list, settings |
| Lead engine | `/b1_leads` | Finds and scores companies, with a source for every fact |
| Outreach | `/b2_outreach` | Drafts email and LinkedIn steps, and runs the practice call |
| Creative engine | `/b3_creative` | Makes ads and checks them against the brand rules |
| Lunch calculator | `/b4_inbound` | The only public page. Its form creates a lead and one email |
| Costs | `/costs` | What the AI work cost |

`SPEC.md` holds the rules for the database and for every build. Coding agents start with `AGENTS.md`.

## Run it

Needs Node 22 and PostgreSQL 16 or newer.

```
npm install
npm run db:local   # makes a scratch database and prints the lines for .env.local
npm run dev
```

## Environment variables

They live in Vercel (production) and in `.env.local` on your machine, never in the code. `.env.example` lists them all.

| Variable | Needed for |
| --- | --- |
| `DATABASE_URL_B0_CONSOLE`, `_B1_LEADS`, `_B2_OUTREACH`, `_B3_CREATIVE`, `_B4_INBOUND` | One database login per build |
| `CONSOLE_PASSWORD` | Every page except the calculator. Without it a deployed app refuses staff pages |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Pictures, films and recordings |
| `OPENROUTER_API_KEY` | All AI models |
| `FIRECRAWL_API_KEY` | Web search of the lead engine |
| `SMTP_USER`, `SMTP_PASSWORD` | The calculator's email and test emails (Gmail app password) |
| `OUTREACH_SENDS_TO_COMPANIES` | Leave it unset. See `builds/b2_outreach/AGENTS.md` |

A changed variable takes effect with the next deployment.

## Security

- **Login:** `proxy.ts` checks every request, and `requireStaff()` checks again in every action and route. After 20 wrong passwords an address waits 10 minutes. Everyone shares one password, so the name typed at sign-in is a label, not proof.
- **Database:** each build has its own login with rights to its own columns, and every table has row level security. The browser never talks to the database.
- **AI limits:** the `limits` setting stops AI work at $15 a month and 200 jobs an hour (`shared/budget.ts`). Change the row in `core.setting` to change them. Also set a credit limit on the key itself at OpenRouter.
- **Who did what:** the table `b0_console.activity`, kept for 180 days, without any content.
- **AI safety:** the model has no tools and no database access. Code checks its drafts (`builds/b2_outreach/check.ts`), and a person approves them.

## Checks

GitHub runs all of these on every pull request, except the evals: a scan of the whole history for keys, `npm audit`, the database checks, all tests, the type check, the build and a smoke test that tries every page and route with no login and with a wrong one.

```
npm run db:local && DATABASE_URL=postgresql://bb_owner:local@localhost:5432/bb_scratch tests/check.sh
npm test
npm run typecheck && npm run build && npm run smoke
npm run evals -w builds/b2_outreach   # 20 questions and 10 attacks for the call agent, about 1 cent
```

Run the evals after every change to a call prompt or a model.

## When something breaks

- **Errors:** Vercel > the project > Observability and Logs.
- **Go back to the previous version:** Vercel > Deployments > the last good one > Instant Rollback. The database stays as it is, which is safe because migrations only add. New merges then do not go live by themselves until you promote a deployment again.
- **Restore the database:** GitHub > Actions > `backup` > open a run and download the file. Then, with PostgreSQL 17 tools:

  ```
  gpg --decrypt backup.dump.gpg > backup.dump
  pg_restore --dbname="<empty database>" --no-owner --no-privileges backup.dump
  ```

  On a new Supabase project, run `supabase/migrations/` first and add `--data-only --disable-triggers`, so that logins and rights exist. The backup covers the database, not the pictures and films in Supabase Storage.
