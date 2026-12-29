import assert from "node:assert/strict";
import test from "node:test";
import { nameKey, pickCompany } from "./match.ts";

const known = [
  { id: "1", name: "Alpha Test GmbH", domain: "alpha.example", mail_domain: "alpha-mail.example", own: false },
  { id: "2", name: "Beta & Söhne GmbH & Co. KG", domain: null, mail_domain: null, own: true },
];
const pick = (name, domain) => { const m = pickCompany(known, name, domain); return m && `${m.id} ${m.by}`; };

test("the email domain decides before the name", () => {
  assert.equal(pick("Beta & Söhne", "alpha.example"), "1 domain");
  assert.equal(pick("Something", "mail.alpha.example"), "1 domain");
  assert.equal(pick("Something", "alpha-mail.example"), "1 domain");
  assert.equal(pick("Something", "notalpha.example"), null);
});
test("without a domain match, spellings of the same name meet", () => {
  assert.equal(pick("alpha test", null), "1 name");
  assert.equal(pick("Beta & Söhne", "beta.example"), "2 name");
  assert.equal(pick("Alpha", null), null);
  assert.equal(nameKey("DATEV e.G."), "datev");
});
