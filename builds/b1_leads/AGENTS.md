# Lead engine

You own the `b1_leads` schema, `builds/b1_leads/` and `app/b1_leads/`. The full task is in `SPEC.md`, section 7.

- **Reads:** `core.campaign`; settings `icp`, `scoring`, `providers`; signal types and fact keys in `core.vocab`
- **Writes in core:** Companies, facts, signals, contacts, leads, scores
- **Sends:** `lead.scored`
- **Listens for:** `inbound.submitted`, to look up companies that are not on the list yet
- **Start with:** The `nuremberg` campaign row
