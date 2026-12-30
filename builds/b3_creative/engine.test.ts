import assert from "node:assert/strict";
import { test } from "node:test";
import { checkText, numbersIn, overlap } from "./check";
import type { Angle, Format, Persona } from "./config";
import { judge, readResults, type Result } from "./results";
import { zipSync } from "fflate";
import { openFiles } from "./zip";
import { pickSlots, shareOut, type Past } from "./slots";

const mix = { static: 12, carousel: 7, video: 7, audio: 4 };
const kit = { mix, explore_share: 0.4 };
const angle = (key: string, more: Partial<Angle> = {}): Angle => ({ key, label: key, idea: "", look: "", layout: "photo", music: "playful", personas: [], formats: [], ...more });
const angles = [...Array.from({ length: 14 }, (_, i) => angle(`a${i}`, { personas: i % 2 ? ["hr"] : ["finance", "ceo"] })), angle("sound", { formats: ["audio", "video"] })];
const personas: Persona[] = ["office_manager", "hr", "facility_manager", "finance", "ceo", "procurement"].map((key) => ({ key, label: key, cares_about: [] }));
const past = (more: Partial<Past>): Past => ({ key: "x", angle: "a1", persona: "hr", format: "static", platform: "meta", hook: "h", ...more });

test("a batch of 30 covers many angles, all readers and all formats", () => {
  const slots = pickSlots({ count: 30, angles, personas, kit, past: [], winners: [] });
  assert.equal(slots.length, 30);
  assert.ok(new Set(slots.map((s) => s.angle.key)).size >= 14);
  assert.equal(new Set(slots.map((s) => s.persona.key)).size, 6);
  for (const [format, count] of Object.entries(mix)) assert.equal(slots.filter((s) => s.format === format).length, count);
  assert.ok(slots.filter((s) => s.angle.key === "sound").every((s) => s.format === "audio" || s.format === "video"));
  assert.equal(new Set(slots.map((s) => `${s.angle.key} ${s.persona.key} ${s.format}`)).size, 30);
});

test("a persona added today is used in the next batch", () => {
  const history = Array.from({ length: 30 }, (_, i) => past({ angle: `a${i % 14}`, persona: personas[i % 6].key }));
  const slots = pickSlots({ count: 12, angles, personas: [...personas, { key: "works_council", label: "", cares_about: [] }], kit, past: history, winners: [] });
  assert.ok(slots.some((s) => s.persona.key === "works_council"));
});

test("winners get variations that change one thing, the rest explores", () => {
  const winner = past({ key: "w1", angle: "a1", persona: "hr", format: "static" });
  const slots = pickSlots({ count: 10, angles, personas, kit, past: [winner], winners: [winner] });
  const varied = slots.filter((s) => s.winner);
  assert.equal(varied.length, 6);
  for (const s of varied) {
    assert.equal(s.angle.key, "a1");
    assert.ok(Number(s.format !== "static") + Number(s.persona.key !== "hr") <= 1);
  }
  assert.ok(varied.some((s) => s.format !== "static") && varied.some((s) => s.persona.key !== "hr"));
});

test("types in one batch keep their own number, reader and format, and do not repeat each other", () => {
  const hr = personas.filter((p) => p.key === "hr");
  const first = pickSlots({ count: 10, angles, personas: hr, kit, past: [], winners: [], formats: ["static"] });
  const second = pickSlots({ count: 5, angles, personas: hr, kit, past: [], winners: [], formats: ["static"], already: first });
  const third = pickSlots({ count: 6, angles, personas, kit, past: [], winners: [past({ key: "w1" })], already: [...first, ...second] });
  assert.deepEqual([first.length, second.length, third.length], [10, 5, 6]);
  assert.ok([...first, ...second].every((s) => s.persona.key === "hr" && s.format === "static"));
  assert.ok(second.filter((s) => first.some((f) => f.angle.key === s.angle.key)).length <= 1); // 14 angles allow images
  assert.equal(third.filter((s) => s.winner).length, 4);
});

test("shares add up to the count", () => {
  for (const count of [1, 2, 7, 13, 30, 60]) assert.equal(shareOut(count, mix, Object.keys(mix) as Format[]).length, count);
});

test("numbers must come from the brand facts", () => {
  assert.deepEqual(numbersIn("7,90 € bis 10.40 €, um 12:30, 25 Gerichte"), ["7.90", "10.40", "12:30", "25"]);
  const facts = '{"meal_price_min_eur":7.9,"meal_price_max_eur":10.4} about 25 dishes';
  assert.ok(checkText(["Ab 7,90 € und 25 Gerichte um 12:30"], facts, ["12:30"]).every((c) => c.passed));
  assert.equal(checkText(["Spart 40 % der Zeit"], facts, [])[0].passed, false);
});

test("invented customers, ratings and guarantees are refused", () => {
  for (const bad of ["Unsere Kunden lieben es", "4,8 von 5", "★★★★★", "Studien zeigen es", "garantiert pünktlich", "Kostenloses Probeessen", "Bella & Bona kocht", "Mittagessen 🍝"]) {
    assert.ok(checkText([bad], "4,8 5", []).some((c) => !c.passed), bad);
  }
  for (const good of ["Bella&Bona liefert ins Büro.", "Jeder bestellt selbst.", "Der Bildschirm bleibt aus."]) {
    assert.ok(checkText([good], "", []).every((c) => c.passed), good);
  }
});

test("overlap finds hooks that say the same", () => {
  assert.ok(overlap("Mittag ohne Diskussion, jeden Tag", "Jeden Tag Mittag ohne Diskussion") > 0.8);
  assert.ok(overlap("Tatort Kühlschrank", "Der Obstkorb ist müde") < 0.2);
});

test("only clear differences count as winners or losers", () => {
  const ad = (key: string, impressions: number, clicks: number): Result => ({ ...past({ key }), impressions, clicks, leads: 0, spend: 0 });
  const judged = new Map(judge([ad("good", 5000, 100), ad("same", 5000, 50), ad("bad", 5000, 15), ad("lucky", 200, 10), ad("same2", 5000, 52)]).map((r) => [r.key, r.verdict]));
  assert.deepEqual([judged.get("good"), judged.get("bad"), judged.get("lucky")], ["winner", "stop", "wait"]);
  assert.equal(judge([ad("only", 5000, 50)])[0].verdict, "wait");
});

test("results files are read with commas or semicolons, and bad lines are named", () => {
  assert.deepEqual(readResults("utm_content,day,impressions,clicks\nk1,2027-01-31,100,3"), [
    { key: "k1", day: "2027-01-31", metric: "impressions", value: 100 }, { key: "k1", day: "2027-01-31", metric: "clicks", value: 3 },
  ]);
  assert.equal(readResults("creative_key;day;impressions;clicks;spend_eur\nk1;2027-01-31;100;3;1,5")[2].value, 1.5);
  assert.throws(() => readResults("creative_key,day,impressions,clicks\nk1,31.01.2027,1,1"), /Line 2/);
});

test("a zip opens like the files inside it, whatever folder they are in", async () => {
  const zip = zipSync({ "ads/": new Uint8Array(), "ads/creatives.json": new TextEncoder().encode("[]"), "ads/a.jpg": new Uint8Array([1, 2, 3]) });
  const found = await openFiles([new File([zip], "ads.ZIP"), new File(["x"], "b.jpg")]);
  assert.deepEqual([...found.keys()].sort(), ["a.jpg", "b.jpg", "creatives.json"]);
  assert.equal(await found.get("creatives.json")!.text(), "[]");
});
