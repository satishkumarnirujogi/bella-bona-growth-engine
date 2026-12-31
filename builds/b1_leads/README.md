# Lead engine

Turns one `core.campaign` row into a ranked list of companies.

1. **Find.** Web searches name companies. The searches are rows in `b1_leads.search_term`. A search with a `signal_type`, such as office-lease news, keeps the article as proof for that signal.
2. **Sort.** A model puts likely fits first by name and drops obvious misses such as universities and staffing agencies.
3. **Check.** For each company it reads the website, legal notice, career pages and news. A model picks out facts with a word-for-word quote. Code drops any fact whose quote is not in the source. Buying signals get a second, stricter model check against the rules in `b1_leads.signal_rule`.
4. **Score.** `scoring.ts` gives 0 to 100 points and a reason for each part. It uses saved data only, so weights can be changed and tried for free ("Score again").

## Batches

Every search for new companies is a batch (`b1_leads.batch`, one per `core.run` of kind `find_leads`) with a number, date, source, keywords and credits. A name that is already known, by website first and then by name, is only counted. Names a batch had no credits left for wait, and the next batch checks them. Each lead's `core.lead.origin` holds `batch` and `batch_at` for other builds.

- Your own keywords and search terms always run, for up to half of the credits. Next come the terms marked `runs_first`, which look for news such as moves, new offices, growth awards and closed canteens. They stop once the batch has found three times as many new names as it should check. The other standard terms run only while fewer than that are waiting.
- Within each group, the search not used for longest goes first, so repeated batches do not send the same searches again.
- `{year}` is the current year, but until the end of March the year before, because there is little news about a new year yet.
- The credit limit is never exceeded: a call that could go over it is refused, and the company goes back to waiting. Only two people pressing "Continue" on the same batch at once could exceed it slightly.
- Each batch has its own page, `/b1_leads/batches/<campaign>/<number>`: searches with the pages they returned, credits, and every company it kept, turned down, found or left waiting.
- "Check known companies again" is a separate run (`check_again`), those not checked for longest first.

## Companies from the lunch calculator

`inbound.submitted` events are read by `checkInbound` (`app/inbound-check.ts` calls it after each submission). A company that is already on the list is left alone. Any other gets a `core.run` of kind `check_inbound`: its website is read, facts are saved on the row the form created, and it is scored. If it does not fit, the lead and the facts stay and the reason shows in the inbox. Test submissions are skipped.

Reading a website is free unless it only works through Firecrawl. `INBOUND` in `engine.ts` caps this at 5 credits per submission, 30 credits in 30 days and 20 companies a day, because the form is public. News is not searched; "Check known companies again" adds it.

## Where names come from

`b1_leads.source` lists the sources. Firecrawl searches the web. Dealfront and Cognism are company databases (`databases.ts`), written from their public documentation and not yet tried with a real account. Any other tool works through a CSV export: "+ Upload a list" saves it under a label, for use in any batch. Only company names and websites are read from the file. Removing a list deletes them; the label stays in the database, hidden, if a batch used it. Whatever the source, each company is then checked on public pages, which uses Firecrawl credits.

Keys for Dealfront and Cognism are entered under `/b1_leads/connections`, tested, and stored encrypted in `b1_leads.connection`. The encryption key comes from the password in `DATABASE_URL_B1_LEADS`, so after changing that password the services have to be connected again.

`german-towns.json` has 2,492 German towns of 5,000 people or more, with position and postcode area. Places and people: GeoNames (CC BY 4.0), some figures are old. Postcodes: OpenStreetMap contributors (ODbL), through suche-postleitzahl.org. A city picked for the first time becomes a `core.campaign` row with its larger neighbours within 25 km.

Companies that do not fit stay in `b1_leads.candidate` with the reason.

| Run it | How |
| --- | --- |
| Only new job ads | `npm run leads -w builds/b1_leads -- hiring nuremberg` reads the career pages of the ranked companies, without web searches |
| General email addresses | `npm run leads -w builds/b1_leads -- emails nuremberg` takes them from the pages already saved, for free. A normal run does this too |
| By click | `/b1_leads`, "New batch" |
| From a terminal | `npm run leads -w builds/b1_leads -- run nuremberg 8 100 software, insurance` (companies, credits, keywords; all optional) |
| Known companies again | `npm run leads -w builds/b1_leads -- again nuremberg 8 100` |
| On a schedule | `POST /b1_leads/run?campaign=nuremberg&every_days=7&companies=8&credits=100` every few minutes, with the console password (basic auth). Not set up yet. |
| For another city | Pick it in the "New batch" form, or add a `core.campaign` row |

Costs: `core.run` holds the total of a run. `b1_leads.cost_entry` splits it into each search and each checked company (`booked` in `engine.ts`). Runs before 28 December 2026 have only the total. The Costs page shows both.

Campaign `config` keys it reads: `nearby_towns`, `radius_km`, `city_aliases`, `postcode_prefixes` (such as `["90","91"]`, because town names repeat), `target_leads` (60), `max_companies` (160).
Extra keys in the `icp` setting: `hq_share` (0.4), `group_min` (2500), `signal_max_age_days` (540), `persona_order`.

## Sources

Sites in `b1_leads.blocked_site` (kununu, LinkedIn, XING, StepStone, Indeed, the Bundesagentur für Arbeit) rule out automated use in their terms, so they are neither read nor quoted. Hiring signals come from each company's own career pages. A licensed job feed can be plugged in as `JobsProvider`. A company's LinkedIn address is saved only when its own website links to it.

Firecrawl credits: 2 per search, 1 per page it reads. A PDF costs 1 per page, so only its first 3 are read. The same search within 7 days is answered from the last run.

Needs `DATABASE_URL_B1_LEADS`, `OPENROUTER_API_KEY` and `FIRECRAWL_API_KEY`. Test with `npm test -w builds/b1_leads` after `npm run db:local`.

Limits: headcount on site is often an estimate (marked as such, with 20% fewer size points). "Canteen not stated" is not proof that there is none. Career portals that load their list by script are often missed, so "no hiring signal" is not proof either.
