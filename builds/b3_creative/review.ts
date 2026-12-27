import "server-only";
import type { Costed } from "@/shared/ports";
import type { Made } from "./assemble";
import { overlap, type Check } from "./check";
import type { Context } from "./config";
import { askJson, transcriptionProvider } from "./providers";
import { type Brief, type Copy, wordsOf } from "./write";

const PHOTO = "Pictures look right";
const CHECKS: Record<string, string> = {
  [PHOTO]: "Go through every hand and arm: it must reach the edge of the picture or a visible body, and must not fade out or end in the air. Go through the objects that the words name: they are there, in the right number. Nothing else is broken: fingers, cutlery, food, dishes. No gibberish lettering, foreign logos or recognisable faces. The food looks good where it should. Our own logo, words and label are drawn on top and are fine.",
  "Easy to read": "All words are large enough and complete, nothing is cut off or covered, and contrast is good.",
  "Only true claims": "Every statement about Bella&Bona follows from the list of allowed claims. Nothing suggests customers in a city where there are none. What the people in a scene eat, want or do is a story, not a claim.",
  "No invented customer or employee": "Nobody is presented as a real customer, employee or reviewer. A scene that is clearly a joke or a story is fine.",
  "Good language and a clear hook": "The language is correct and natural for a native speaker. A stranger understands the hook within two seconds, and the ad makes sense as a whole.",
};

/** A second model looks at the finished ad. It did not write the text, so it does not defend it. */
export async function review(ctx: Context, brief: Brief, copy: Copy, made: Made): Promise<Costed<Check[]>> {
  const item = { type: "object", additionalProperties: false, required: ["reason", "passed"], properties: { reason: { type: "string" }, passed: { type: "boolean" } } };
  const names = Object.keys(CHECKS);
  const schema = { type: "object", additionalProperties: false, required: names.map((_, i) => `check_${i + 1}`), properties: Object.fromEntries(names.map((_, i) => [`check_${i + 1}`, item])) };
  const answer = await askJson<Record<string, { reason: string; passed: boolean }>>(ctx.providers, "review", [
    {
      role: "system",
      content: `You are the last check before an ad for Bella&Bona goes to the marketing lead in ${ctx.campaign.city}. Fail a check only for something the marketing lead would send back, not for matters of taste. Give the reason first, in one English sentence. If you fail a check, say exactly what is wrong and where.

Allowed claims:
${ctx.kit.claims.map((c) => `- ${c}`).join("\n")}
- ${ctx.place} (this line is right)

Checks:
${names.map((n, i) => `${i + 1}. ${n}: ${CHECKS[n]}`).join("\n")}`,
    },
    {
      role: "user",
      content: `Format: ${brief.format}, ${made.pictures.length} picture(s)${brief.format === "video" || brief.format === "audio" ? " taken out of the film, so subtitles show only a few words at a time" : ""}. Language: ${ctx.campaign.language}.
Hook of the brief (the ad may shorten it): ${brief.hook}
Text that the platform shows around the ad, so it is not in the pictures: ${copy.primary_text} | ${copy.headline}
All words of the ad:
${wordsOf(copy).join("\n")}`,
    },
  ], schema, made.pictures);
  const checks: Check[] = names.map((check, i) => ({ check, ...answer.value[`check_${i + 1}`] }));
  checks.push({ check: "Text fits the picture", passed: made.fits, reason: made.fits ? "Measured while drawing, nothing runs over" : "Some text is too long even at the smallest size" });

  let costUsd = answer.costUsd;
  if (made.sound) {
    const heard = await transcriptionProvider(ctx.providers).transcribe(made.sound, ctx.campaign.language);
    costUsd += heard.costUsd;
    const share = overlap(made.spoken, heard.value);
    checks.push({ check: "Voice says the script", passed: share >= 0.75, reason: `A speech recogniser understood ${Math.round(share * 100)}% of the words` });
  }
  return { value: checks, costUsd, model: answer.model };
}

export const isAboutPictures = (failed: Check[]) => failed.some((f) => f.check === PHOTO);
export const isAboutWords = (failed: Check[]) => failed.some((f) => f.check !== PHOTO);
