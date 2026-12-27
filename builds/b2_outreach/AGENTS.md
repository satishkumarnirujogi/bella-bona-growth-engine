# Outreach and voice call

You own the `b2_outreach` schema, `builds/b2_outreach/` and `app/b2_outreach/`. The full task is in `SPEC.md`, section 7.

- **Reads:** `core.v_lead`, `core.v_contact`; personas in `core.vocab`; settings `outreach`, `brand`, `providers`
- **Writes in core:** Approval requests, lead stage, next step, summary, tasks, metrics
- **Sends:** `sequence.drafted`, `call.completed`
- **Listens for:** `lead.scored`, `inbound.submitted`, `approval.decided`
- **Start with:** The 12 fictional leads in the `sample` campaign

## Change it without code

| Setting | Keys | Default |
| --- | --- | --- |
| `outreach` | `top_n`, `min_steps`, `steps` (`[{"channel":"email","wait_days":0}]`), `call_languages` | 10, 3, email / LinkedIn / email / LinkedIn, campaign language and English |
| `brand` | `product` (list of product facts), next to the shared keys | Facts from the case study |
| `providers` | `text`, `speech`, `transcription`, each `{"adapter":"openrouter","model":"...","voice":"..."}` | See `providers.ts` |

A drafted or edited message that is not in English also gets an English reading version (`translate.ts`), saved in the approval `preview` as `english_subject` and `english_body`. The original stays the text that is approved. A failed translation never blocks a draft.

A campaign may set `time_zone` in its config (default `Europe/Berlin`). A new persona is a `core.vocab` row.

## What is simulated

- Sending: "Simulate sending" only marks approved messages. No code here can send.
- The call: it runs in the browser with a person playing the prospect. No phone line is attached. The voices and the languages they speak are listed in `VOICES` (`providers.ts`); a `speech` setting replaces that list.
- The calendar: `slots.ts` makes up free times.

`check.ts` rejects drafts with numbers, links or facts that are not in the data. It cannot catch every wrong claim, so a person approves each message.
