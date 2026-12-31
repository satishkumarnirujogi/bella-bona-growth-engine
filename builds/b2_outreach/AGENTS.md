# Outreach and voice call

You own the `b2_outreach` schema, `builds/b2_outreach/` and `app/b2_outreach/`. The full task is in `SPEC.md`, section 7.

- **Reads:** `core.v_lead`, `core.v_contact`; personas in `core.vocab`; settings `outreach`, `brand`, `company_facts` and `call_documents` (calls only), `providers`
- **Writes in core:** Approval requests, lead stage, next step, summary, tasks, metrics
- **Sends:** `sequence.drafted`, `call.completed`
- **Listens for:** `lead.scored`, `inbound.submitted`, `approval.decided`
- **Start with:** The 12 fictional leads in the `sample` campaign

## Change it without code

| Setting | Keys | Default |
| --- | --- | --- |
| `outreach` | `top_n`, `min_steps`, `steps` (`[{"channel":"email","wait_days":0}]`), `call_languages`, `calendar`, `call`, `linkedin` (all edited at `/b0_console/settings`) | 10, 3, email / LinkedIn / email / LinkedIn / phone, campaign language and English, see `slots.ts` and `context.ts` |
| `brand` | `product` (list of product facts), next to the shared keys | Facts from the case study |
| `providers` | `text`, `speech`, `transcription`, each `{"adapter":"openrouter","model":"...","voice":"..."}`; `call` (`{"adapter":"browser"}`) | See `providers.ts` |

A draft is written for the person we found (greeted by name), a persona, or any typed role, and may follow a brief (`sequence.role`, `sequence.brief`). The brief never counts as a source of facts.

A drafted or edited message that is not in English also gets an English reading version (`translate.ts`), saved in the approval `preview` as `english_subject` and `english_body`. The original stays the text that is approved. A failed translation never blocks a draft.

A campaign may set `time_zone` (default `Europe/Berlin`) and `state` (such as `"BY"`, for its public holidays) in its config. Without a state, a holiday in any German state counts as closed. A new persona is a `core.vocab` row.

## What is simulated

- Sending: `/messages?view=ready` lists approved messages (`overview.ts`; `/b2_outreach/send` redirects there), and `sendEmail` (`mail.ts`) sends one through the mailbox in `SMTP_USER`. During the case study it always delivers to that same mailbox and names the chosen address in the subject. Only the environment variable `OUTREACH_SENDS_TO_COMPANIES=yes` changes that, and then only for addresses with a recorded consent to emails. Every email ends with a text link to the LinkedIn page from the settings (`emailFooter`, also in the preview); drafts themselves never hold a link, and a raw address is never shown. Leave the variable unset: `SPEC.md` rule 6 has to be changed by the project owner first. Microsoft 365 needs its own adapter with OAuth in `deliver`. LinkedIn is copy and paste, because its messaging API is for approved partners only and rules out automated messages.
- The call: it runs in the browser with a person playing the prospect. No phone line is attached. The voices and the languages they speak are listed in `VOICES` (`providers.ts`); a `speech` setting replaces that list.
- Turn-taking: `ear.ts` (in the browser) finds the start and end of speech, `turn-taking.ts` (on the server) decides if it was an answer. Half a sentence is kept and joined with what follows. Speech over the agent stops it, and the transcript keeps only what was heard; after a nod it goes on. The opening cannot be interrupted, because everybody has to hear that this is an AI and that the call is recorded.
- Call requests: `/b2_outreach` lists people who left a number and agreed to an AI call in the lunch calculator. Starting one checks that consent again and opens the browser call. 
- The call step: a sequence step with the channel `phone` holds a plan for the AI caller instead of a text to send. It is a `b2_outreach.message` and is approved, edited and rejected like one. The agent follows only an approved plan (`call.plan` keeps the text it used), and a call that led to a conversation marks the step as done. A call somebody asked for has no plan, because it has its own reason. `draftSequence(leadId, {}, true)` adds the steps that an older sequence lacks and leaves its other texts and approvals alone.

## Connecting a phone service later

Decided on 2026-12-31: calls stay simulated, and call data has to stay in the EU. Candidate for later: Famulor (EUR 49 a month; select its EU region). Retell AI is out, because it processes data in the US. Nothing is connected.

1. Change `SPEC.md` rule 6 with the project owner. Advertising calls by a machine need express consent, also between businesses (UWG §7), so `startCall` must refuse a person without a recorded consent to `phone`.
2. Add a `CallProvider` with `dial` in `providers.ts` and choose it with `providers.call.adapter`. `callPrompt()` gives it the same rules, facts and plan as the browser call.
3. Its webhook checks the signature, saves the transcript in `b2_outreach.call` and calls `finishCall()`, which fills in the CRM, the task and the appointment.

## LinkedIn

- `/b2_outreach/linkedin` is a list of connection notes that a colleague sends by hand (`notes.ts`). The app never contacts LinkedIn, because its terms forbid automated requests. A note waits on the Messages page (`/messages`) like any draft (`subject_type = 'connection_note'`, the subject is the lead), and only an approved one can be copied or ticked off. A note has at most 200 characters with the real name, and `outreach.linkedin.daily_limit` (default 15, all cities together) caps how many can be ticked off per day.
- A company links to its LinkedIn page only if the fact `linkedin_page` exists, taken from a link on the company's own website. Otherwise the link is a search with the name filled in.

## The calendar and the booking form

- `availability.ts` is the one answer to "when are we free?". The call and the page `/b2_outreach/calendar` both use it: the times of `slots.ts` (rules from the settings), less the busy times of the connected Google account (`google.ts`, `calendar.ts`), less the appointments booked in this app. If Google can't be read, the call goes on without its busy times and `call.calendar` says `simulated`.
- The agent gets the free times, the taken times and the closed days with their reason, so it can offer the nearest free time.
- Every change of a booking sends `appointment.changed`. The company page of `b0_console` shows the newest one of each booking.
- The OAuth client and the lasting access are stored encrypted in `b2_outreach.google_account`, one row for the whole app. When Google ends the access, the row loses its token and the page offers to connect again.
- Another calendar, such as Outlook, is one more `CalendarProvider`, chosen with `providers.calendar.adapter`.
- A call that ends with a time fills a `booking`. A free time is booked at once. Any other time is a wish (`status = 'open'`) until a person confirms the form. Nothing is stored before the calendar has accepted the time.
- A colleague can also book by hand on `/b2_outreach/calendar` (`addBooking`, a booking without `call_id`). It settles an open wish of the same company, and a refused time leaves nothing behind.
- Calendar entries hold the company, number of people and food wishes, never a person's name, notes or attendees, so no company gets an invitation.

`check.ts` rejects drafts with numbers, links or facts that are not in the data. It cannot catch every wrong claim, so a person approves each message.
