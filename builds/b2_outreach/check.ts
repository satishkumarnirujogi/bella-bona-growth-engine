import type { Grounding, Step } from "./context";

export type DraftMessage = { step: number; subject: string | null; body: string; facts_used: string[] };

export const numbersIn = (text: string) =>
  (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => {
    // "1.000" and "1,000" are thousands, "7,90" and "7.90" are decimals.
    const thousands = /^\d{1,3}([.,]\d{3})+$/.test(n);
    return Number(thousands ? n.replace(/[.,]/g, "") : n.replace(",", "."));
  });

/** Hard rules that do not depend on the model behaving. Returns what is wrong, in words the model can act on. */
export function checkMessages(
  messages: DraftMessage[],
  known: { steps: (Step & { step?: number })[]; items: Grounding[]; brand: object; hasContact: boolean; companyName: string },
): string[] {
  const problems: string[] = [];
  const channels = new Map(known.steps.map((s, i) => [s.step ?? i + 1, s.channel]));
  if (messages.length !== channels.size || [...channels.keys()].some((step) => messages.filter((m) => m.step === step).length !== 1)) {
    return [`Return exactly one message for each of these steps: ${[...channels.keys()].join(", ")}`];
  }
  const allowedNumbers = new Set([
    15,
    ...numbersIn(JSON.stringify(known.brand)),
    ...numbersIn(known.companyName),
    ...known.items.filter((i) => i.quotable).flatMap((i) => numbersIn(i.text)),
  ]);
  const refs = new Map(known.items.map((i) => [i.ref, i]));
  for (const message of messages) {
    const where = `Step ${message.step}`;
    const channel = channels.get(message.step);
    const text = `${message.subject ?? ""}\n${message.body}`;
    for (const n of numbersIn(text)) if (!allowedNumbers.has(n)) problems.push(`${where}: the number ${n} is not in the facts`);
    for (const ref of message.facts_used) if (!refs.has(ref)) problems.push(`${where}: "${ref}" is not a known fact`);
    if (/https?:|www\./i.test(text)) problems.push(`${where}: remove the link`);
    if (/\[[^\]]+\]/.test(text)) problems.push(`${where}: remove the text in square brackets`);
    const tokens = text.match(/\{\{[^}]*\}\}/g) ?? [];
    if (tokens.some((t) => t !== "{{name}}")) problems.push(`${where}: the only allowed token is {{name}}`);
    if (known.hasContact && channel === "email" && !message.body.includes("{{name}}")) problems.push(`${where}: greet the person with {{name}}`);
    if (!known.hasContact && tokens.length) problems.push(`${where}: there is no contact, so do not use {{name}}`);
    if (channel === "email" && !message.subject) problems.push(`${where}: the subject is missing`);
    if (channel === "linkedin" && message.subject) problems.push(`${where}: LinkedIn messages have no subject`);
    if (channel === "linkedin" && message.body.length > 300) problems.push(`${where}: ${message.body.length} characters, LinkedIn allows 300`);
    if (channel === "phone") {
      if (message.subject) problems.push(`${where}: a call plan has no subject`);
      if (tokens.length) problems.push(`${where}: a call plan names no person, so do not use {{name}}`);
      if (message.body.length > 1600) problems.push(`${where}: ${message.body.length} characters, a call plan may have 1600`);
    }
  }
  if (!messages.some((m) => m.facts_used.length)) problems.push("No message uses anything we know about the company");
  return problems;
}
