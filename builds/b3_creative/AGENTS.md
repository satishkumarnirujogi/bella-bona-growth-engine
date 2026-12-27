# Creative engine

You own the `b3_creative` schema, `builds/b3_creative/` and `app/b3_creative/`. The full task is in `SPEC.md`, section 7.

- **Reads:** Personas and formats in `core.vocab`; settings `brand`, `providers`; `core.metric` for past winners. No access to contacts
- **Writes in core:** Approval requests, metrics
- **Sends:** `creative.ready`
- **Listens for:** `approval.decided`
- **Start with:** Personas and brand settings; no leads needed
