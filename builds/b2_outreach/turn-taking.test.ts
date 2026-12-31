import assert from "node:assert/strict";
import { test } from "node:test";
import { Ear } from "./ear";
import { addHeard, isNoInterruption, isUnfinished, withoutEcho } from "./turn-taking";

test("a pause in the middle of a sentence is not an answer", () => {
  for (const text of ["Or", "O, o.", "Or else, so", "Um...", "Uh, or", "Mm.", "Yes, but", "I mean", "We have a canteen, and", "Ähm, oder", ""]) assert.ok(isUnfinished(text), text);
  for (const text of ["Yes.", "No, nothing else.", "I think so.", "Uh, yeah, that's all.", "40.", "That sounds too expensive.", "Ja, gerne."]) assert.ok(!isUnfinished(text), text);
});

test("a nod or the agent's own voice does not interrupt it", () => {
  const agent = "Meals cost between 7.90 and 10.40 euros each. Would a tasting suit you?";
  for (const text of ["Mhm.", "Yeah, okay.", "Right.", "Ja, genau.", "7.90 and 10.40 euros"]) assert.ok(isNoInterruption(text, agent), text);
  for (const text of ["Stop, wait a second.", "That is too expensive.", "No."]) assert.ok(!isNoInterruption(text, agent), text);
});

test("the agent's own words are not taken for the prospect's", () => {
  assert.equal(withoutEcho("Cost is a concern. Stop. Wait a second.", "I understand that cost is a concern."), "Stop. Wait a second.");
  assert.equal(withoutEcho("Stop. Cost is a concern.", "I understand that cost is a concern."), "Stop. Cost is a concern.");
});

test("the transcript keeps only what the prospect heard", () => {
  const at = "2026-12-31T00:00:00Z";
  const lines = [{ role: "agent" as const, text: "Hello.", at }, { role: "prospect" as const, text: "We have a canteen.", at }, { role: "agent" as const, text: "That is good to hear. What do people miss there?", at, no_recording: true as const }];
  assert.deepEqual(addHeard(lines, "Wait.", 24, at).slice(2).map((l) => l.text), ["That is good to hear.…", "Wait."]);
  const merged = addHeard(lines, "But it is closed on Fridays.", 0, at);
  assert.deepEqual(merged.map((l) => l.text), ["Hello.", "We have a canteen. But it is closed on Fridays."]);
  assert.ok(merged[1].no_recording); // the objection to the recording is not lost with the line
  assert.equal(addHeard(lines, "Yes.", undefined, at).length, 4);
});

test("the ear notices speech, pauses and interruptions", () => {
  const rate = 48_000, ear = new Ear(rate);
  const feed = (ms: number, level: number) => {
    for (let t = 0; t < ms; t += 2048 / 48) {
      const event = ear.push(new Float32Array(2048).fill(level));
      if (event) return event;
    }
    return null;
  };
  ear.interrupt();
  assert.equal(feed(3000, 0.01), null); // what is left of the agent's own voice
  assert.equal(feed(150, 0.2), null); // a cough
  assert.equal(feed(500, 0.001), null);
  assert.equal(feed(1000, 0.1), "interrupted");
  assert.equal(feed(700, 0.1), null);
  assert.equal(feed(600, 0.001), null); // a short pause
  assert.equal(feed(500, 0.1), null);
  assert.equal(feed(2000, 0.001), "ended");
  const wav = ear.take();
  const seconds = (wav.length - 44) / 32_000;
  assert.ok(seconds > 2.8 && seconds < 4, `${seconds}`);
  ear.listen(2500);
  assert.equal(feed(4000, 0.001), "timeout");
});
