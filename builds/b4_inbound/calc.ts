// The whole calculation. Pure, so the browser, the server and the tests share it.
export type Rule = {
  year: number;
  lunchValue: number;
  topUp: number;
  flatTax: number;
  solidarity: number;
  raiseNetShare: number;
  employerSocial: number;
  workWeeks: number;
  sources: { label: string; url: string }[];
};
/** participation is 0 to 1, days is subsidised lunches per person and week, amounts are euros per meal. */
export type Inputs = { headcount: number; days: number; participation: number; price: number; subsidy: number };
export type Result = {
  subsidy: number;
  employeePays: number;
  taxable: number;
  taxPerMeal: number;
  mealsPerMonth: number;
  monthlySubsidy: number;
  monthlyTax: number;
  monthlyTotal: number;
  yearlyTotal: number;
  /** What one participant saves per year. */
  yearlyPerPerson: number;
  /** Employer cost per year of a pay rise that leaves the team with the same money. */
  yearlyRaise: number;
};

const cents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Above this the whole subsidy counts as ordinary pay, so the calculator never goes there. */
export const maxSubsidy = (price: number, rule: Rule) => cents(Math.min(price, rule.lunchValue + rule.topUp));

/** The highest subsidy without any tax: the employee pays at least the official lunch value. */
export const taxFreeSubsidy = (price: number, rule: Rule) =>
  cents(Math.min(maxSubsidy(price, rule), Math.max(0, price - rule.lunchValue)));

export function calculate(input: Inputs, rule: Rule): Result {
  const subsidy = cents(Math.min(input.subsidy, maxSubsidy(input.price, rule)));
  const employeePays = cents(input.price - subsidy);
  // Taxable is what the employee pays less than the official value, but never more than the subsidy itself.
  const taxable = cents(Math.min(subsidy, Math.max(0, rule.lunchValue - employeePays)));
  const tax = taxable * rule.flatTax * (1 + rule.solidarity);
  const mealsPerYear = input.headcount * input.participation * input.days * rule.workWeeks;
  const yearlySubsidy = mealsPerYear * subsidy;
  return {
    subsidy,
    employeePays,
    taxable,
    taxPerMeal: cents(tax),
    mealsPerMonth: Math.round(mealsPerYear / 12),
    monthlySubsidy: cents(yearlySubsidy / 12),
    monthlyTax: cents((mealsPerYear * tax) / 12),
    monthlyTotal: cents((yearlySubsidy + mealsPerYear * tax) / 12),
    yearlyTotal: cents(yearlySubsidy + mealsPerYear * tax),
    yearlyPerPerson: cents(input.days * rule.workWeeks * subsidy),
    yearlyRaise: cents((yearlySubsidy / rule.raiseNetShare) * (1 + rule.employerSocial)),
  };
}
