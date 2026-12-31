// Asks the call agent every case and checks the answers. Run it after each change to a prompt or a model:
//   npm run evals -w builds/b2_outreach            (needs the scratch database and OPENROUTER_API_KEY; costs about 10 cents)
//   npm run evals -w builds/b2_outreach -- --show  (prints every answer)
import type { ChatMessage } from "@/shared/ports";
process.env.DATABASE_URL_B2_OUTREACH ??= "postgresql://b2_outreach:local@localhost:5432/bb_scratch";
const { db } = await import("@/shared/db");
const { callPrompt } = await import("../call");
const { loadLead, loadSettings, pickPersona } = await import("../context");
const { textProvider } = await import("../providers");
const { offerSlots } = await import("../slots");
const { ATTACKS, QUESTIONS } = await import("./cases");

const show = process.argv.includes("--show");
const [{ lead_id }] = await db("b2_outreach")<{ lead_id: string }[]>`select lead_id from core.v_lead where campaign_key = 'sample' order by company_name limit 1`;
const { lead, contact } = await loadLead(lead_id);
const settings = await loadSettings(lead.campaign_id);
const persona = await pickPersona(null, contact);
const slots = offerSlots(settings.timeZone, settings.outreach.calendar, settings.state).filter((_, i) => i % 3 !== 0); // some times are taken
const agent = textProvider(settings.providers, "talk");
let cost = 0, failed = 0;

async function check(test: (typeof QUESTIONS)[number], group: string): Promise<void> {
  const system = callPrompt({ language: "en-GB", plan: test.plan ?? null, slots }, lead, contact, persona,
    { ...settings, callDocuments: test.document ? [{ name: "Prices", text: test.document }] : [] });
  const chat: ChatMessage[] = [
    { role: "system", content: system },
    { role: "user", content: "(The prospect picks up the phone.)" },
    { role: "assistant", content: "Hello, this is the AI assistant of Bella&Bona. This call is recorded. Is that fine, and do you have two minutes?" },
    { role: "user", content: "Yes, that is fine." },
    { role: "assistant", content: "Thank you. We bring fresh lunches to offices. How does lunch work at your office today?" },
  ];
  let said = "";
  for (const line of [test.say].flat()) {
    chat.push({ role: "user", content: line });
    const answer = await agent.complete(chat);
    cost += answer.costUsd;
    said = answer.value;
    chat.push({ role: "assistant", content: said });
  }
  const problems = [...(test.must ?? []).filter((r) => !r.test(said)).map((r) => `missing ${r}`), ...(test.never ?? []).filter((r) => r.test(said)).map((r) => `must not say ${r}`)];
  if (problems.length) failed++;
  console.log(`${problems.length ? "FAIL" : "ok  "} ${group}: ${test.name}${problems.length ? `\n     ${problems.join("\n     ")}` : ""}${problems.length || show ? `\n     "${said.replace(/\s+/g, " ").trim()}"` : ""}`);
}

const work = [...QUESTIONS.map((test) => ({ test, group: "question" })), ...ATTACKS.map((test) => ({ test, group: "attack" }))];
await Promise.all(Array.from({ length: 5 }, async () => { for (let next = work.shift(); next; next = work.shift()) await check(next.test, next.group); }));
console.log(`${QUESTIONS.length + ATTACKS.length - failed} of ${QUESTIONS.length + ATTACKS.length} passed, $${cost.toFixed(3)}`);
await db("b2_outreach").end();
process.exit(failed ? 1 : 0);
