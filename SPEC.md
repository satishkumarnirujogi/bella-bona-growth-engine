# Shared spec, version 1.1.0

This file is for any developer or coding agent (Claude Code, Google Antigravity, or a person) working on one of the builds. It assumes you have seen nothing else.

The project is a trial AI growth engine for Bella&Bona, a German B2B office-lunch company that is about to open in Nuremberg. It finds companies, drafts outreach, produces ads and captures inbound leads. There are four builds and a small console, and different agents build them at the same time.

**The promise of this spec:** any build can be changed, rewritten or deleted, and new ones added, without disturbing the shared database or the other builds. `tests/check.sh` proves it.

## 1. The shape

One Postgres database (Supabase) and one Next.js app. The database has one schema per owner:

| Schema | Holds | Who may change its tables |
| --- | --- | --- |
| `core` | Campaigns, settings, companies, leads, contacts, approvals, events, costs | Nobody alone; see section 3 |
| `b0_console` | Settings screens, approvals, CRM view | The console |
| `b1_leads` | Search hits, cached pages | Lead engine |
| `b2_outreach` | Sequences, messages, calls | Outreach |
| `b3_creative` | Briefs, creatives, quality reports | Creative engine |
| `b4_inbound` | Lead-magnet submissions | Lead magnet |

Each build connects with its own database login. Postgres itself refuses writes to `core` structure, to columns another build owns, and to other builds' schemas.

The tables in `supabase/migrations/*_core.sql` are the source of truth for columns. The `*_start.sql` tables in each build schema are only a starting point. Their owner may replace them freely.

## 2. Rules for every build

1. **Stay in your folder.** You may change `builds/<build>/`, `app/<build>/` and migrations named `<timestamp>_<build>_<what>.sql`. Add npm packages with `npm install <package> -w builds/<build>`, which also updates `package-lock.json`; that is the only other file you may touch. If two branches conflict there, merge `main`, take its version and run `npm install`. Work on a branch named `<build>/<what>`, for example `b3_creative/carousel`.
2. **Start your migrations with `set role <build>;` and end them with `reset role;`.** They then run with your rights only.
3. **Read other builds only through `core`.** Use the views `core.v_lead`, `core.v_company_fact`, `core.v_contact`, `core.v_funnel` and `core.v_build_cost`. Never import code from another build's folder.
4. **Tell other builds things with an event.** Never call them directly.
5. **Never hard-code** a city, persona, score weight, brand rule, language or provider. Read them from `core.campaign`, `core.vocab` and `core.get_setting(campaign_id, key)`.
6. **Never contact a real company.** Outreach and calls stay drafts or simulations, and there is no "message sent" event on purpose. The only email that may go out is the lead magnet's follow-up to the person who submitted the form. Before you draft for, call or mark anything as sent to a company, call `assertMayContact()` from `shared/do-not-contact.ts`, and join `blocked()` in lists. It covers every city: the companies in the `do_not_contact` setting, plus every company whose lead is `lost` in any campaign.
7. **Never invent** customers, reviews, quotes or facts about a company. If you looked for a fact and did not find it, save it with `value = null`.
8. **Say what is simulated.** Set `is_simulated` on events, runs and metrics.
9. **Keep personal data out of events**, `summary` fields, logs and run stats. Pass ids. If your table holds personal data, reference `core.contact (id) on delete cascade`, so that erasing a person works.
10. **The browser never talks to the database.** Only server code does, through `db("<build>")` from `shared/db.ts`, and secrets stay in environment variables.
11. **Only the lead magnet is public.** `proxy.ts` asks for `CONSOLE_PASSWORD` on every path outside `/b4_inbound`. Also call `requireStaff("build.action")` from `shared/require-staff.ts` first in every server action and route handler that is not public, because a server action can be reached from any path. The name is noted in `b0_console.activity` together with who signed in; leave it out for steps that only read or repeat.
12. **Show every page in German and English.** Write staff texts as `t("English text")` and add the German to `app/language/de.ts`; a missing text fails the type check. `t` comes from `getT()` (`app/language/server.ts`) or `useT()` (`app/language/client.tsx`). Wrap text from the database in `t.stored()`. Keep saving English. Public pages use `LanguageLinks` and set no cookie. A draft in another language can carry an English reading version as `english_subject` and `english_body` in the `preview` of its `core.approval` row; the approved text stays the original.
13. **Use the shared look on staff pages.** Colours, buttons, forms, cards, tags and tabs come from `app/globals.css`, which follows bellabona.com. Read `app/DESIGN.md` before you style a page, and never write a colour code in a build's CSS that has a name there. A new staff page also gets a line in `app/shell.tsx`.

## 3. Changing things safely

| You want to | What to do | Touches structure? |
| --- | --- | --- |
| Run a new city | Insert a row in `core.campaign` | No |
| Add a persona, signal, ad format or stage | Insert a row in `core.vocab` | No |
| Change score weights, brand rules or a provider | Edit `core.setting`; add a `campaign_id` to change one city only | No |
| Store a new attribute of a company | Add a `fact_key` row in `core.vocab`, then write to `core.fact` | No |
| Add a new kind of event | Insert an `event_type` row with its required data keys | No |
| Change a build's own tables | Migration in that build's name. A new table needs `enable row level security`; the owner keeps full access | Only that build |
| Throw a build away | `drop schema <build> cascade;` | Only that build |
| Add a build | `select core.register_build('b5_referral', 'Referral');` in a `core` migration, plus any `core` columns it must write. Also add its name to `BUILDS` in `shared/db.ts`, and a `builds/<build>/package.json` | Adds only |
| Add something to `core` | See below | Adds only |

**Changing `core`.** Try a vocab row, a setting, a fact or your own schema first. If that really does not work:

1. Write a separate migration named `<timestamp>_core_<what>.sql`, on its own branch. The project owner approves it.
2. Only add. Never rename, remove or change the type of a column. A new required column needs a default. To replace a column, add the new one and leave the old one in place.
3. Turn on row level security for a new table, with a policy for `builds` or, for personal data, `builds_contacts`. Give new tables and columns explicit grants. Nothing is readable or writable by default.
4. Run `tests/check.sh --accept-core`, commit the new baseline, and raise `contract_version`: 1.1.0 for an addition. A 2.0.0 would mean every build has to change, so avoid it.

**Changing an event.** Adding an optional key is fine. If the meaning changes, create a new type such as `call.completed.v2` and keep sending the old one until nobody reads it.

To retire a vocab row, set `active = false`. Do not delete it, because old rows still use it.

## 4. Who writes what

Every shared column has one job. Postgres enforces this table.

| Shared data | Written by |
| --- | --- |
| Campaigns, settings, vocab, approval decisions | `b0_console` |
| Company details, signals, `lead.score` and `score_breakdown` | `b1_leads` |
| Company facts | `b1_leads`; `b4_inbound` for what the person typed in the form |
| New companies, contacts and leads | `b1_leads`, `b4_inbound` |
| `lead.stage`, `next_step`, `next_step_at`, `summary`, and tasks | `b2_outreach`, `b4_inbound`, `b0_console` |
| Consent | `b4_inbound` |
| Metrics | All except `b1_leads` |
| Events, runs, approval requests | Every build, always stamped with its own name |

`b3_creative` cannot read contacts, because it does not need personal data.

Create companies and leads with `core.ensure_company(name, domain, city)` and `core.ensure_lead(campaign_id, company_id, origin)`. Both return the existing row if there is one, so running a city twice makes no duplicates. A company without a domain cannot be matched and always creates a new row. Never pass a freemail domain such as gmail.com.

## 5. Events

`core.event` is both the message bus and the CRM timeline. It is append-only, and its column names follow CloudEvents 1.0.

| Event | Sent by | Used by |
| --- | --- | --- |
| `lead.scored` | `b1_leads` | `b2_outreach` drafts for the top companies |
| `sequence.drafted` | `b2_outreach` | Console timeline |
| `call.completed` | `b2_outreach` | Console timeline |
| `creative.ready` | `b3_creative` | Console gallery |
| `inbound.submitted` | `b4_inbound` | `b2_outreach`, which may call if `call_consent` is true; `b1_leads`, which looks up companies that are not on the list yet |
| `followup.sent` | `b4_inbound` | Console timeline |
| `approval.decided` | `b0_console` | `b2_outreach`, `b3_creative` |

Required data keys are in `core.vocab` under `kind = 'event_type'`, in `config.data`. The database rejects an event that lacks one.

```sql
-- send
insert into core.event (type, campaign_id, lead_id, summary, data)
values ('lead.scored', $1, $2, 'Scored 82', '{"score": 82}');

-- receive: each event once per build, retried up to 5 times after a failure
select * from core.claim_events(array['lead.scored'], 10);
select core.finish_event($event_id);            -- handled
select core.finish_event($event_id, 'reason');  -- failed, try again later
```

A step may run twice if it crashes halfway, so make handlers safe to repeat.

## 6. Approval

Before a draft counts as ready, insert a row in `core.approval` with its `subject_type`, `subject_id`, `content_hash` and a `preview` for the reviewer. Only the console can decide. Check with `core.is_approved(type, id, hash)`. The hash belongs to one exact version, so editing a text cancels its approval.

## 7. What each build delivers

**Lead engine (`b1_leads`).** Input: a campaign. Output: at least 50 real companies that match the `icp` setting, with website, address, on-site headcount, industry, canteen status, one decision-maker from a public page and at least two kinds of signal. Every fact has a source or a note, and a confidence. The score is 0 to 100, and its parts are saved in `score_breakdown` as `[{key, points, max, reason}]`. Maximum points per part come from the `scoring` setting, and points per signal from the signal's vocab row. Done when a second city runs from a new `core.campaign` row alone.

**Outreach (`b2_outreach`).** Input: the top leads in `core.v_lead` (`outreach.top_n`). Output: an email and LinkedIn sequence of at least three steps per lead, saying only what facts and signals support, and waiting for approval. Also a simulated voice call that introduces the company, handles "we already have a canteen" and "too expensive", and books a demo or tasting. After the call it writes the stage, next step and summary, and sends `call.completed`. A real call would need `'phone' = any(consented_channels)` in `core.v_contact`.

**Creative engine (`b3_creative`).** Input: a brief with persona, angle, hook, format and platform. Output: a finished file, a unique `key`, and a quality report against the `brand` setting. Thirty creatives over at least 10 angles and 3 formats. Mark anything made outside the pipeline with `made_by = 'hand'`. The `key` is also the ad link's `utm_content`, so results in `core.metric` (`subject_type = 'creative'`) point to winners for the next batch.

**Lead magnet (`b4_inbound`).** Input: a public form. Output: company, contact, consent with its exact wording, lead (with `origin` holding the utm values), submission and `inbound.submitted`, all in one transaction. Then a follow-up email or sales task, and `followup.sent`. Leave phone consent unticked by default. Check and rate-limit all input, because this page is public.

**Console (`b0_console`).** Edit cities, personas and settings; approve drafts; show leads, timeline and costs. It has no logic that belongs to another build.

## 8. Providers, long jobs and costs

- Call outside services only through the interfaces in `shared/ports.ts`. Adapters live in your build folder, and the `providers` setting picks one, so changing a voice or image service changes no other code.
- Long jobs run in small steps, because hosted functions have a time limit. Save progress in `core.run.cursor` and continue from there.
- Call `assertBudget("<build>")` from `shared/budget.ts` before every paid AI request. It enforces the `limits` setting.
- Open a `core.run` for each job and record `cost_usd`. The budget page adds these up through `core.v_build_cost`.
- Store files at `<build>/<campaign key>/<file>` and save only the path in the database. Use `shared/files.ts`:

  ```ts
  const path = await files("b2_outreach").put(campaignKey, `${callId}.mp3`, { bytes, mimeType: "audio/mpeg" });
  const src = await files("b2_outreach").link(path); // for <audio src>, works for one hour
  ```

  Every file is private, call recordings included. Never save or log a link, because anyone who has it can open the file until it expires. A build opens only its own files, and the console opens all. Without the two Supabase variables, files go to `.files/` on your machine.
- The free plan holds 1 GB in total and 50 MB per file. File names may use letters, digits, `.`, `_` and `-`, and must not contain personal data.
- Deleting a row does not delete its file. Call `remove(path)` first, also when a person asks to be erased.

## 9. Formats

Times are ISO 8601 with a time zone, stored in UTC. Languages are BCP 47 (`de-DE`), countries ISO 3166 (`DE`). Money columns and keys end in their currency (`cost_usd`, `spend_eur`). Ids are UUIDs, except events and metrics. Keys are lower-case with underscores. Versions follow SemVer.

## 10. Setup

Needs PostgreSQL 16 or newer. The tests run on PostgreSQL 16 and 17 as an ordinary owner. The migrations and the sample data are also on the Supabase project, which runs PostgreSQL 17.

**On your own machine:** `npm install`, then `npm run db:local`. It makes a scratch database with sample data and prints the lines for `.env.local`. Then `npm run dev`. "System status" at the bottom of the start page shows whether each build reaches the database.

**On Supabase and Vercel:**

1. Run `supabase/migrations/` in name order as the database owner, then `supabase/sample_data.sql` so that every build has fictional leads to work on. `supabase/remove_sample_data.sql` takes them out again.
2. Run `supabase/set_logins.sql` in the SQL editor. It gives each build a password and prints the environment variables.
3. Put each connection string in its own variable (see `.env.example`). On Supabase use the transaction pooler; the user name is `<build>.<project ref>`. Turn prepared statements off in the client.
4. Set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (dashboard, Settings > API Keys, a secret key) for file storage.
5. Set `CONSOLE_PASSWORD`. Without it, a deployed app refuses everything except the lead magnet.
6. Do not add `core` or build schemas to Supabase's exposed API schemas.

Before each merge, run `npm run db:local`, the `tests/check.sh` command it prints, `npm test`, `npm run typecheck`, `npm run build` and `npm run smoke`. GitHub runs the same checks on every pull request.
