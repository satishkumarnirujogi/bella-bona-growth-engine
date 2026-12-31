import "server-only";
import type { ChatMessage, Costed } from "@/shared/ports";
import type { Angle, Context, Format, Persona, Platform } from "./config";
import { LAYOUTS, type Card } from "./layouts";
import { askJson } from "./providers";

export type Brief = {
  id: string; campaign_id: string; batch: string; persona: string; angle: string; hook: string;
  format: Format; platform: Platform; inspired_by: string | null;
};
export type Slot = { persona: Persona; angle: Angle; format: Format; platform: Platform; winner?: { key: string; hook: string } };

/** What the writer returns. Fields a format does not need stay empty. */
export type Copy = {
  primary_text: string; headline: string; cta: string;
  card: Card;
  photo: string; // what the first photo shows
  slides: { title: string; text: string; photo: string }[]; // carousel, between the cover and the last slide
  scenes: { voice: string; photo: string }[]; // film
  motion: string; // how the first film scene moves
  lines: { speaker: "a" | "b" | "announcer"; text: string }[]; // audio
};

const text = { type: "string" };
const object = (properties: Record<string, object>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
const list = (items: object) => ({ type: "array", items });
const COPY_SCHEMA = object({
  primary_text: text, headline: text, cta: text,
  card: object({ kicker: text, title: text, items: list(object({ a: text, b: text })), footer: text }),
  photo: text,
  slides: list(object({ title: text, text, photo: text })),
  scenes: list(object({ voice: text, photo: text })),
  motion: text,
  lines: list(object({ speaker: { type: "string", enum: ["a", "b", "announcer"] }, text })),
});

function house(ctx: Context): string {
  const { kit, campaign, brand } = ctx;
  return `You write ads for Bella&Bona, a company that delivers office lunch. The readers decide about lunch at companies in ${campaign.city}. Write in ${campaign.language}, as a native speaker would, with that region in mind.

Tone: ${kit.tone}

The only things you may claim about Bella&Bona:
${kit.claims.map((c) => `- ${c}`).join("\n")}
- ${kit.served_cities.includes(campaign.city) ? `Bella&Bona delivers in ${campaign.city}.` : `Bella&Bona is about to start in ${campaign.city}. It has no customers there yet, so do not suggest any.`}

Never: ${(brand.forbidden as string[]).join("; ")}; ratings; studies; guarantees; superlatives; "free"; invented figures. Use a number only if it appears above, or 12:30 for lunchtime. Write prices like 7,90 € in German.
People in your scenes are roles ("Buchhaltung"), never names. Never mock a group of people or a diet.
Rules for every photo you describe: ${kit.image_style}
The look of an angle is an idea. Where it breaks a photo rule, the rule wins.
Always write the name as Bella&Bona. Good ads here are specific, observed from real office life, and funny because they are true. No puns that need explaining.`;
}

/** One hook per slot, written together so that they differ from each other. */
export async function writeHooks(ctx: Context, slots: Slot[], used: string[]): Promise<Costed<string[]>> {
  const messages: ChatMessage[] = [
    { role: "system", content: house(ctx) },
    {
      role: "user",
      content: `Write one hook for each of these ${slots.length} ads. A hook is the first thing people read or hear: at most 60 characters, a complete thought that makes this reader stop. Each hook must fit its angle and its reader, and no two hooks may share an idea, an opening or a sentence pattern.

${slots.map((s, i) => `${i + 1}. ${s.format} | reader: ${s.persona.label}, cares about ${s.persona.cares_about.join(", ")} | angle: ${s.angle.label}. ${s.angle.idea}${s.winner ? ` | This ad won: "${s.winner.hook}". Keep what made it work, but say it in a new way.` : ""}`).join("\n")}
${used.length ? `\nAlready used, do not repeat:\n${used.map((h) => `- ${h}`).join("\n")}` : ""}`,
    },
  ];
  const answer = await askJson<{ hooks: { slot: number; hook: string }[] }>(ctx.providers, "text", messages,
    object({ hooks: list(object({ slot: { type: "integer" }, hook: text })) }));
  const hooks = slots.map((_, i) => answer.value.hooks.find((h) => h.slot === i + 1)?.hook.trim());
  if (hooks.some((h) => !h)) throw new Error("The writer left out a hook");
  return { ...answer, value: hooks as string[] };
}

function formatGuide(angle: Angle, format: Format): string {
  const layout = LAYOUTS[angle.layout];
  const card = `card: ${layout.guide} title at most ${layout.titleMax} characters. ${layout.items[1] ? `${layout.items[0]} to ${layout.items[1]} items.` : ""}`;
  const photo = "photo: in English, one short plain sentence: the subject, where it stands, the light. It must keep to the photo rules above.";
  const none = (...fields: string[]) => `Leave empty: ${fields.join(", ")}.`;
  switch (format) {
    case "static":
      return `One image. The hook is the card's title, word for word if it fits, or shortened.
${card}
${layout.image ? photo : 'photo: "".'}
${none("slides", "scenes", "motion", "lines")}`;
    case "carousel":
      return `A carousel that tells one small story: cover, three slides, and a closing slide that we add. The cover carries the hook as the card's title.
${card}
${layout.image ? photo : 'photo: "".'}
slides: exactly 3. Each has a title (at most 38 characters) and text (at most 130 characters) and continues the story, so that people want to swipe. The second one also has a photo (English description as above), the others have photo "". The third explains the offer plainly.
${none("scenes", "motion", "lines")}`;
    case "video":
      return `A film of about 15 seconds with a voice-over that is also shown as subtitles. It works without sound too.
scenes: exactly 4. voice: one or two short spoken sentences, at most 85 characters each, 260 characters in total. The first is or paraphrases the hook. The last says what Bella&Bona does and is not a slogan. photo: in English, what the scene shows, each different, one simple subject.${layout.image ? "" : ' In the second scene we show the card, so its photo is "".'}
motion: in English, for the first scene: the camera stands still or moves back very slowly, never closer, so that every bowl stays whole in the picture, and one small natural movement. Nothing appears or changes shape.
${layout.image ? "card: only the title (the hook, at most 60 characters), everything else empty." : card}
photo: "".
${none("slides", "lines")}`;
    case "audio":
      return `An audio spot of about 25 seconds, for sound-first placements, shown with subtitles.
lines: 6 to 8 spoken lines, 380 characters in total at most. Speakers a and b play a tiny scene in the office (roles, no names). Then the announcer closes in one or two lines with what Bella&Bona does and that the subsidy can be calculated online. Write for the ear, without stage directions, sound effects in brackets or web addresses.
card: only the title (the hook, at most 60 characters), everything else empty.
photo: in English, one still picture for the background, dark and calm.
${none("slides", "scenes", "motion")}`;
  }
}

export async function writeCopy(ctx: Context, brief: Brief, angle: Angle, persona: Persona, notes: string[], previous?: Copy): Promise<Costed<Copy>> {
  return askJson<Copy>(ctx.providers, "text", [
    { role: "system", content: house(ctx) },
    {
      role: "user",
      content: `Make one ${brief.format} ad for ${brief.platform === "meta" ? "Facebook and Instagram" : "LinkedIn"}.
Reader: ${persona.label}, cares about ${persona.cares_about.join(", ")}. Speak to what they care about without naming their job as a label.
Angle: ${angle.label}. ${angle.idea}
Look of photos: ${angle.look}
Hook: ${brief.hook}

primary_text: the post text above the ad, 90 to 220 characters, adds something the picture does not say. ${brief.platform === "linkedin" ? "A little more matter-of-fact." : ""}
headline: the line below the ad, at most 40 characters.
cta: exactly one of ${ctx.ctas.map((c) => `"${c}"`).join(", ")}. It leads to an online calculator for lunch subsidies.
We add the logo, the button and the line "${ctx.place}" to the picture, so do not repeat that line there.
${formatGuide(angle, brief.format)}${previous ? `\n\nYour last version:\n${JSON.stringify(previous)}\nReturn it again with these problems fixed. Leave everything else as it is, above all the photo descriptions.` : ""}${notes.length ? `\n${previous ? "Problems" : "\nA reviewer rejected an earlier version of this ad. Avoid this"}:\n${notes.map((n) => `- ${n}`).join("\n")}` : ""}`,
    },
  ], COPY_SCHEMA);
}

/** Every word people will read or hear. */
export function wordsOf(copy: Copy): string[] {
  return [
    copy.primary_text, copy.headline, copy.cta, copy.card.kicker, copy.card.title, copy.card.footer,
    ...copy.card.items.flatMap((i) => [i.a, i.b]), ...copy.slides.flatMap((s) => [s.title, s.text]),
    ...copy.scenes.map((s) => s.voice), ...copy.lines.map((l) => l.text),
  ].filter(Boolean);
}
