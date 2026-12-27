# Lead engine

Turns one `core.campaign` row into a ranked list of companies.

1. **Find.** Web searches and job ads name companies. The searches are rows in `b1_leads.search_term`.
2. **Sort.** A model puts likely fits first by name and drops obvious misses such as universities and staffing agencies.
3. **Check.** For each company it reads the website, legal notice, career pages and news. A model picks out facts with a word-for-word quote. Code drops any fact whose quote is not in the source. Buying signals get a second, stricter model check against the rules in `b1_leads.signal_rule`.
4. **Score.** `scoring.ts` gives 0 to 100 points and a reason for each part. It uses saved data only, so weights can be changed and tried for free ("Score again").

Companies that do not fit stay in `b1_leads.candidate` with the reason.

| Run it | How |
| --- | --- |
| By click | `/b1_leads`, "Find and rank companies" |
| From a terminal | `npm run leads -w builds/b1_leads -- run nuremberg` |
| On a schedule | `POST /b1_leads/run?campaign=nuremberg&every_days=7` every few minutes, with the console password (basic auth). Not set up yet. |
| For another city | Add a `core.campaign` row and run it |

Campaign `config` keys it reads: `nearby_towns`, `radius_km`, `city_aliases`, `postcode_prefixes` (such as `["90","91"]`, because town names repeat), `target_leads` (60), `max_companies` (160).
Extra keys in the `icp` setting: `hq_share` (0.4), `group_min` (2500), `signal_max_age_days` (540), `persona_order`.

The job board matches employer names exactly, so the open-jobs signal mostly appears for companies found through a job ad.

Needs `DATABASE_URL_B1_LEADS`, `OPENROUTER_API_KEY` and `FIRECRAWL_API_KEY`. Test with `npm test -w builds/b1_leads` after `npm run db:local`.

Limits: headcount on site is often an estimate (marked as such, with 20% fewer size points). "Canteen not stated" is not proof that there is none. The job board interface of the Bundesagentur für Arbeit is public but not officially documented.
