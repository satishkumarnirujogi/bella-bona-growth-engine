import assert from "node:assert/strict";
import test from "node:test";
import { calculate, maxSubsidy, taxFreeSubsidy } from "./calc.ts";

const rule = {
  year: 2027, lunchValue: 4.7, topUp: 3.1, flatTax: 0.25, solidarity: 0.055,
  raiseNetShare: 0.55, employerSocial: 0.21, workWeeks: 44, sources: [],
};
const base = { headcount: 100, days: 3, participation: 0.5, price: 10, subsidy: 5 };

test("published example: price 10.00, subsidy 7.80 leaves 2.20 to pay and 2.50 taxable", () => {
  const r = calculate({ ...base, subsidy: 7.8 }, rule);
  assert.equal(r.employeePays, 2.2);
  assert.equal(r.taxable, 2.5);
  assert.equal(r.taxPerMeal, 0.66); // 2.50 x 25 % x 1.055
});
test("published example: price 13.00, subsidy 7.80 is free of tax", () => {
  assert.equal(calculate({ ...base, price: 13, subsidy: 7.8 }, rule).taxable, 0);
});
test("the taxable part is never more than a small subsidy", () => {
  assert.equal(calculate({ ...base, price: 4, subsidy: 1 }, rule).taxable, 1);
});
test("the tax-free subsidy has no tax, and ten cents more has some", () => {
  for (const price of [4, 7.9, 9.2, 10.4, 13, 20]) {
    const free = taxFreeSubsidy(price, rule);
    assert.equal(calculate({ ...base, price, subsidy: free }, rule).monthlyTax, 0, `price ${price}`);
    if (free < maxSubsidy(price, rule)) {
      assert.ok(calculate({ ...base, price, subsidy: free + 0.1 }, rule).monthlyTax > 0, `price ${price}`);
    }
  }
});
test("subsidy stops at 7.80 and at the price of the meal", () => {
  assert.equal(calculate({ ...base, price: 12, subsidy: 9 }, rule).subsidy, 7.8);
  assert.equal(calculate({ ...base, price: 5, subsidy: 9 }, rule).subsidy, 5);
});
test("totals", () => {
  const r = calculate(base, rule); // 100 x 0.5 x 3 x 44 = 6600 meals a year
  assert.equal(r.mealsPerMonth, 550);
  assert.equal(r.monthlyTotal, 2750);
  assert.equal(r.yearlyTotal, 33000);
  assert.equal(r.yearlyPerPerson, 660);
  assert.equal(r.yearlyRaise, 72600);
});
