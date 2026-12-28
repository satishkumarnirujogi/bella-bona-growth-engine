# Console

You own the `b0_console` schema, `builds/b0_console/` and `app/b0_console/`. The full task is in `SPEC.md`, section 7.

- **Reads:** All of `core`
- **Writes in core:** Campaigns, settings, vocab, approval decisions, lead stage, tasks
- **Sends:** `approval.decided`, `stage.changed`
- **Listens for:** Nothing
- **Start with:** The `sample` campaign in `core.v_lead`

`/b0_console/settings` edits the default row (all cities) of three settings: prices in `brand`, `call` and `calendar` in `outreach`, and `company_facts` (`[{topic, answer, source_url}]`). An empty `answer` means that the company has not published it, so nobody may guess it.

The page also edits what only the call agent uses: `call.instructions` in `outreach` (tone, focus, questions to ask) and `call_documents` (`[{id, name, added, text}]`), the text of uploaded PDF, Word and text files. The file itself is not kept. Limits are in `document-limits.ts`: the text is part of every turn of a call.

`/b0_console/companies` is the CRM view: a board by stage, and a page per company. Messages come from `core.approval`, calls and updates from `core.event`, notes from `b0_console.note`. The general email address is the fact `general_email`, saved by the lead engine with its source page. Never guess one.
