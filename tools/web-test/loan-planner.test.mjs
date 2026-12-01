import test from "node:test";
import assert from "node:assert/strict";
import {loanPlan, comparePrepayment} from "../../web/loan-planner.mjs";

test("zero interest divides principal, pays off exactly, and rounds in paise", () => {
  const result = loanPlan({principalInr: 100, annualRatePercent: 0, tenureMonths: 3});
  assert.equal(result.regularEmiInr, 33.34);
  assert.equal(result.totalInterestInr, 0);
  assert.equal(result.totalRepaymentInr, 100);
  assert.deepEqual(result.schedule.map(x => x.paymentInr), [33.34, 33.34, 33.32]);
  assert.equal(result.schedule.at(-1).balanceInr, 0);
});

test("monthly prepayment reduces term and interest, without charging beyond payoff", () => {
  const input = {principalInr: 100000, annualRatePercent: 9, tenureMonths: 60, extraMonthlyInr: 2500};
  const {standard, accelerated, interestSavedInr, monthsSaved} = comparePrepayment(input);
  assert.ok(interestSavedInr > 0);
  assert.ok(monthsSaved > 0);
  assert.equal(standard.monthsToPayoff, 60);
  assert.equal(standard.schedule.at(-1).balanceInr, 0);
  assert.equal(accelerated.schedule.at(-1).balanceInr, 0);
  assert.equal(accelerated.totalRepaymentInr, accelerated.principalInr + accelerated.totalInterestInr);
  assert.ok(accelerated.schedule.at(-1).paymentInr <= accelerated.regularEmiInr + 2500);
});

test("no extra payment produces the same forecast for standard and accelerated", () => {
  const comparison = comparePrepayment({principalInr: 500000, annualRatePercent: 10, tenureMonths: 120});
  assert.equal(comparison.interestSavedInr, 0);
  assert.equal(comparison.monthsSaved, 0);
});

test("input validation rejects malformed, negative, fractional-paise and extreme terms", () => {
  const base = {principalInr: 10000, annualRatePercent: 8, tenureMonths: 12};
  for (const bad of [
    null, {}, {...base, principalInr: -1}, {...base, principalInr: "10000"},
    {...base, principalInr: 10000.001}, {...base, annualRatePercent: -2},
    {...base, annualRatePercent: Infinity}, {...base, annualRatePercent: 101},
    {...base, tenureMonths: 0}, {...base, tenureMonths: 601},
    {...base, tenureMonths: 12.5}, {...base, extraMonthlyInr: -1},
    {...base, extraMonthlyInr: 0.001}
  ]) assert.throws(() => loanPlan(bad));
});

test("single-month loan includes monthly interest and closes balance", () => {
  const result = loanPlan({principalInr: 1200, annualRatePercent: 12, tenureMonths: 1});
  assert.equal(result.regularEmiInr, 1212);
  assert.equal(result.totalInterestInr, 12);
  assert.equal(result.totalRepaymentInr, 1212);
  assert.equal(result.schedule.length, 1);
});
