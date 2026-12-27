# Console

You own the `b0_console` schema, `builds/b0_console/` and `app/b0_console/`. The full task is in `SPEC.md`, section 7.

- **Reads:** All of `core`
- **Writes in core:** Campaigns, settings, vocab, approval decisions, lead stage, tasks
- **Sends:** `approval.decided`
- **Listens for:** Nothing
- **Start with:** The `sample` campaign in `core.v_lead`

`/b0_console/settings` edits the default row (all cities) of three settings: prices in `brand`, `call` and `calendar` in `outreach`, and `company_facts` (`[{topic, answer, source_url}]`). An empty `answer` means that the company has not published it, so nobody may guess it.
