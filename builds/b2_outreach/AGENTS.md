# Outreach and voice call

You own the `b2_outreach` schema, `builds/b2_outreach/` and `app/b2_outreach/`. The full task is in `SPEC.md`, section 7.

- **Reads:** `core.v_lead`, `core.v_contact`; personas in `core.vocab`; settings `outreach`, `brand`, `company_facts` (calls only), `providers`
- **Writes in core:** Approval requests, lead stage, next step, summary, tasks, metrics
- **Sends:** `sequence.drafted`, `call.completed`
- **Listens for:** `lead.scored`, `inbound.submitted`, `approval.decided`
- **Start with:** The 12 fictional leads in the `sample` campaign

## Change it without code

| Setting | Keys | Default |
| --- | --- | --- |
| `outreach` | `top_n`, `min_steps`, `steps` (`[{"channel":"email","wait_days":0}]`), `call_languages`, `calendar`, `call` (both edited at `/b0_console/settings`) | 10, 3, email / LinkedIn / email / LinkedIn, campaign language and English, see `slots.ts` and `context.ts` |
| `brand` | `product` (list of product facts), next to the shared keys | Facts from the case study |
| `providers` | `text`, `speech`, `transcription`, each `{"adapter":"openrouter","model":"...","voice":"..."}` | See `providers.ts` |

A draft is written for the person we found (greeted by name), a persona, or any typed role, and may follow a brief (`sequence.role`, `sequence.brief`). The brief never counts as a source of facts.

A drafted or edited message that is not in English also gets an English reading version (`translate.ts`), saved in the approval `preview` as `english_subject` and `english_body`. The original stays the text that is approved. A failed translation never blocks a draft.

A campaign may set `time_zone` (default `Europe/Berlin`) and `state` (such as `"BY"`, for its public holidays) in its config. Without a state, a holiday in any German state counts as closed. A new persona is a `core.vocab` row.

## What is simulated

- Sending: "Send (simulated)" only marks approved messages. The one real email is "Send a test to our mailbox" (`test-mail.ts`): its recipient is always the sending mailbox itself (`SMTP_USER`) and never a parameter. LinkedIn is copy and paste, because its messaging API is for approved partners only and rules out automated messages.
- The call: it runs in the browser with a person playing the prospect. No phone line is attached. The voices and the languages they speak are listed in `VOICES` (`providers.ts`); a `speech` setting replaces that list.
- Call requests: `/b2_outreach` lists people who left a number and agreed to an AI call in the lunch calculator. Starting one checks that consent again and opens the browser call. A phone provider would go behind `startCall`, where the consent check already stands.
- The calendar: `slots.ts` treats every working day in its window as free. A time outside it is noted for a colleague to confirm, never booked.

`check.ts` rejects drafts with numbers, links or facts that are not in the data. It cannot catch every wrong claim, so a person approves each message.
