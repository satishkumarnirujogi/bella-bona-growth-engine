# Lunch subsidy calculator

| Address | What it is |
| --- | --- |
| `/b4_inbound` | The calculator for the first real city in `core.campaign` |
| `/b4_inbound/<campaign key>` | The same for one city |
| `/b4_inbound/memo/<id>` | The proposal, for anyone with the link |
| `/b4_inbound/inbox` | Submissions and follow-ups, behind `CONSOLE_PASSWORD` |

Link parameters: `persona=hr` changes the headline, `lang=en` the language, `test=1` marks a test submission, and `utm_*` is saved with the lead.

**Changing it without code:** a new city is a row in `core.campaign`. A new persona is a row in `core.vocab`, plus a row in `b4_inbound.persona_copy` for its own headline. New tax values are a row in `b4_inbound.tax_rule`.

**Call request:** a phone number is saved only together with the tick for a call by an AI assistant. The consent is saved with its wording and time, and `inbound.submitted` then carries `call_consent: true` and the `language`. Outreach runs the call as a simulation, and its `call.completed` shows in the inbox. Nothing here dials a number.

**Which company:** `match.ts` compares the email domain, then the name, with the companies of the city, so a known company keeps its one page. The inbox links to that page and says when only the name matched. A new company is created and looked up by the lead engine.

**Follow-up:** every submission creates a sales task in the same transaction. The email goes out when `SMTP_USER` and `SMTP_PASSWORD` are set; for Gmail that is the address and an app password. Until then the inbox shows "No mail login yet" with a button to send it later.

Tests of the calculation: `npm test -w builds/b4_inbound`.
