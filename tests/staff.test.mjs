import assert from "node:assert/strict";
import test from "node:test";
import { countWrongPassword, isLockedOut, isStaff, staffName } from "../shared/staff.ts";
import { overLimit } from "../shared/limits.ts";

const basic = (text) => `Basic ${Buffer.from(text).toString("base64")}`;

test("only the right password signs in", () => {
  process.env.CONSOLE_PASSWORD = "right";
  assert.equal(isStaff(basic("dana:right")), true);
  for (const header of [null, "", "Basic ", basic("dana:wrong"), basic("right:"), basic("dana:right "), "Bearer right"]) assert.equal(isStaff(header), false);
  delete process.env.CONSOLE_PASSWORD;
  assert.equal(isStaff(basic("dana:")), false, "a deployed app without a password is closed");
});
test("the name at sign-in is a label", () => {
  assert.equal(staffName(basic("Dana:x")), "Dana");
  assert.equal(staffName(null), "staff");
});
test("twenty wrong passwords lock one address for ten minutes", () => {
  for (let i = 0; i < 20; i++) { assert.equal(isLockedOut("a", 0), false); countWrongPassword("a", 0); }
  assert.equal(isLockedOut("a", 1000), true);
  assert.equal(isLockedOut("b", 1000), false);
  assert.equal(isLockedOut("a", 10 * 60_000), false);
});
test("the AI limits stop work", () => {
  assert.equal(overLimit({ usd: 14.99, jobs: 199 }, null), null);
  assert.match(overLimit({ usd: 15, jobs: 0 }, null), /budget/);
  assert.match(overLimit({ usd: 0, jobs: 200 }, null), /last hour/);
  assert.equal(overLimit({ usd: 20, jobs: 0 }, { ai_usd_per_month: 50 }), null);
  assert.match(overLimit({ usd: 0, jobs: 0 }, { ai_usd_per_month: 0 }), /budget/);
});
