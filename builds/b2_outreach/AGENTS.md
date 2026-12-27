# Outreach and voice call

You own the `b2_outreach` schema, `builds/b2_outreach/` and `app/b2_outreach/`. The full task is in `SPEC.md`, section 7.

- **Reads:** `core.v_lead`, `core.v_contact`; personas in `core.vocab`; settings `outreach`, `brand`, `providers`
- **Writes in core:** Approval requests, lead stage, next step, summary, tasks, metrics
- **Sends:** `sequence.drafted`, `call.completed`
- **Listens for:** `lead.scored`, `inbound.submitted`, `approval.decided`
- **Start with:** The 12 fictional leads in the `sample` campaign
