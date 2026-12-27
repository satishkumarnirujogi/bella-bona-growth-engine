# Lead magnet

You own the `b4_inbound` schema, `builds/b4_inbound/` and `app/b4_inbound/`. The full task is in `SPEC.md`, section 7.

- **Reads:** `core.campaign`; settings `brand`, `providers`
- **Writes in core:** Companies, facts from the form, contacts, consent, leads, lead stage, tasks, metrics
- **Sends:** `inbound.submitted`, `followup.sent`
- **Listens for:** Nothing
- **Start with:** A test submission in the `sample` campaign
