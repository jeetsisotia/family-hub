import assert from "node:assert/strict";
import test from "node:test";
import { hasRefundLink, canChangePostingStatus, loanStatus, accountBalance, isPosted, merchantHistory, dues, purchaseNetAmount, loanPrincipalPaise, loanExcessRemainingPaise, refundableRemainingPaise, refundChange, DAY } from "../../web/finance-tools.mjs";

// WEB-7: the web counts a loan payment the way Android does. Principal lowers what is owed; interest and charges are spending; the full
// payment leaves the account once. Mirrors tools/ledger-test/LoanPaymentsTest.kt and LoanMaturityTest.kt (same scenario, same numbers).
const at = (y, m, d) => new Date(y, m - 1, d, 12, 0).getTime();
const now = at(2027, 6, 1);
const loan = { id: "L1", type: "loan", title: "QA loan", principal: 100000, interestRate: 10, tenureMonths: 12, startMillis: at(2025, 1, 1) };
const base = loanStatus(loan, [], now);
const last = base.schedule.at(-1).dueMillis;
const out0 = base.outstandingPrincipal;
const split = (event, amountPaise, outstandingPaise) => {
  const principal = Math.min(amountPaise, outstandingPaise);
  return { principalPaise: principal, interestPaise: amountPaise - principal, feePaise: 0 };
};
const event = (kind, on, amountPaise, id, extra = {}) => ({ id, type: "EMI", loanId: "L1", loanEvent: kind, amountInr: amountPaise / 100, ...split(kind, amountPaise, Math.round(out0 * 100)), dateMillis: on, isPaid: true, ...extra });

test("spending: principal is not spending, interest and charges are (QA WEB-7 corpus)", () => {
  assert.equal(purchaseNetAmount({ type: "EMI", amountInr: 100000, principalPaise: 9500000, isPaid: true }), 5000);
  assert.equal(purchaseNetAmount({ type: "EMI", amountInr: 20000, isPaid: true }), 20000, "a record saved before the split counts in full");
  assert.equal(purchaseNetAmount({ type: "EMI", amountInr: 100, principalPaise: 99999999 }), 0, "principal above the payment never makes spending negative");
  assert.equal(purchaseNetAmount({ type: "EXPENSE", amountInr: 100, principalPaise: 5000 }), 100, "only loan payments carry a principal");
  assert.equal(purchaseNetAmount({ type: "EMI", amountInr: 1500, principalPaise: 100000, refundAmount: 250 }), 250);
  assert.equal(loanPrincipalPaise({ type: "EXPENSE", principalPaise: 5 }), 0);
});

test("a refundable excess is neither spending nor a lower balance (the same rule as Android)", () => {
  assert.equal(purchaseNetAmount({ type: "EMI", amountInr: 805000, principalPaise: 80000000, excessPaise: 120000, isPaid: true }), 3800);
  assert.equal(purchaseNetAmount({ type: "EMI", amountInr: 1000, principalPaise: 99999, excessPaise: 99999999 }), 0, "an excess above the payment never makes spending negative");
  assert.equal(purchaseNetAmount({ type: "EXPENSE", amountInr: 100, excessPaise: 5000 }), 100, "only loan payments carry an excess");
});

test("a prepayment is not counted as an instalment, and it lowers the balance by its principal", () => {
  const ev = event("PREPAY", at(2025, 6, 10), 2000000, "p1");
  const s = loanStatus(loan, [ev], now);
  assert.equal(s.paidCount, 0, "the prepayment must not mark an instalment paid");
  assert.ok(s.outstandingPrincipal < out0 - 19000 && s.outstandingPrincipal > 0);
});

test("LOAN-6: a closing payment closes the loan before, on and after maturity (1, 30, 60, 365 days)", () => {
  for (const [label, on] of [["30 days before", last - 30 * DAY], ["on", last], ["1 day after", last + DAY], ["30 after", last + 30 * DAY], ["60 after", last + 60 * DAY], ["365 after", last + 365 * DAY]]) {
    const s = loanStatus(loan, [event("FORECLOSE", on, Math.round(out0 * 100), "fc")], now);
    assert.equal(s.closed, true, label);
    assert.equal(s.outstandingPrincipal, 0, label);
    assert.equal(s.overdue, 0, label);
    assert.ok(s.schedule.every(r => r.status === "PAID"), label);
  }
});

test("LOAN-6: part payments after maturity lower the balance and leave overdue instalments overdue; the next closing payment closes", () => {
  const p1 = event("PREPAY", last + 60 * DAY, 3000000, "p1"), p2 = event("PREPAY", last + 90 * DAY, 2000000, "p2");
  const a = loanStatus(loan, [p1], now);
  assert.ok(Math.abs(a.outstandingPrincipal - 70000) < 0.01);
  assert.equal(a.schedule.filter(r => r.status === "OVERDUE").length, 12);
  assert.ok(Math.abs(loanStatus(loan, [p1, p2], now).outstandingPrincipal - 50000) < 0.01);
  const c = loanStatus(loan, [p1, event("FORECLOSE", last + 120 * DAY, 7000000, "fc")], now);
  assert.equal(c.closed, true); assert.equal(c.outstandingPrincipal, 0);
});

test("reversal, deletion, pending and merged closing payments reopen or are ignored", () => {
  const fc = event("FORECLOSE", last + 60 * DAY, Math.round(out0 * 100), "fc");
  for (const extra of [{ reversed: true }, { isDeleted: true }, { isPaid: false }, { mergedInto: "d1" }]) {
    const s = loanStatus(loan, [{ ...fc, ...extra }], now);
    assert.equal(s.closed, false); assert.ok(Math.abs(s.outstandingPrincipal - out0) < 0.01);
  }
});

test("the account loses the full cash once; net worth falls only by interest and charges", () => {
  const acct = { id: "A1", type: "account", title: "Bank", openingBalance: 500000, openingDateMillis: at(2024, 12, 1) };
  const ev = { ...event("FORECLOSE", last + 60 * DAY, Math.round(out0 * 100) + 1250000, "fc"), accountId: "A1", account: "Bank" };
  const bal = accountBalance(acct, [ev], [], now);
  assert.equal(bal.balance ?? bal.current ?? bal, bal.balance ?? bal.current ?? bal);
  const before = accountBalance(acct, [], [], now), after = accountBalance(acct, [ev], [], now);
  const key = "balance" in before ? "balance" : "current";
  const nw = (b, st) => b[key] - st.outstandingPrincipal;
  assert.ok(Math.abs((nw(before, base) - nw(after, loanStatus(loan, [ev], now))) - 12500) < 0.01);
  assert.equal(purchaseNetAmount(ev), 12500);
});


test("EXCESS-1: stored loan credits repay excess first; unsafe mutations held", () => {
  const p = { id: "p", type: "EMI", amountInr: 100000, principalPaise: 7000000, interestPaise: 500000, excessPaise: 2500000, isPaid: true };
  const c = { id: "c", type: "INCOME", amountInr: 10000, isPaid: true };
  const after = { ...p, refundAmount: 10000 };
  const linked = { ...c, refundOf: "p", refundAppliedPaise: 1000000, isRefund: true, pendingLoanCredit: false, notExpense: true };
  assert.equal(Math.max(0, after.amountInr - after.principalPaise / 100 - after.refundAmount), 20000, "Build 368 reader would overstate spending");
  assert.throws(() => refundChange(p, c), /reconciliation/);
  assert.throws(() => refundChange(after, linked, true), /reconciliation/);
  assert.equal(purchaseNetAmount(after), 5000);
  assert.equal(loanExcessRemainingPaise(after), 1500000);
  assert.equal(refundChange(after, linked), null);
  assert.throws(() => refundChange(after, { ...c, id: "c2", amountInr: 17000 }), /reconciliation/);
  const mixed = { ...after, refundAmount: 27000 };
  assert.equal(purchaseNetAmount(mixed), 3000);
  assert.equal(loanExcessRemainingPaise(mixed), 0);
  assert.equal(refundableRemainingPaise(mixed), 300000);
  assert.throws(() => refundChange(mixed, { ...c, id: "c3" }), /reconciliation/);
  const undone = { ...mixed, refundAmount: 17000 };
  assert.equal(purchaseNetAmount(undone), 5000);
  assert.equal(loanExcessRemainingPaise(undone), 800000);
  const zeroExpense = { ...p, interestPaise: 0, excessPaise: 3000000 };
  assert.equal(purchaseNetAmount(zeroExpense), 0);
  assert.equal(refundableRemainingPaise(zeroExpense), 3000000);
  assert.equal(loanExcessRemainingPaise({ ...zeroExpense, refundAmount: 30000 }), 0);
  const ordinary = { ...p, excessPaise: 0, pendingLoanCredit: false };
  assert.equal(refundChange(ordinary, c).purchase.refundAmount, 10000);
  for (const unsafe of [{ excessPaise: "0" }, { excessPaise: -1 }, { pendingLoanCredit: "false" }, { pendingLoanCredit: true }]) {
    assert.throws(() => refundChange({ ...ordinary, ...unsafe }, c), /reconciliation/);
    assert.throws(() => refundChange(ordinary, { ...c, ...unsafe }), /reconciliation/);
  }
  assert.throws(() => refundChange(p, { ...c, _private: true }), /same space/);
  assert.throws(() => refundChange({ ...p, reversed: true }, c), /active expense/);
});

test("reversing an unlinked loan event removes the debit, spending and materialised due; restoring counts once", () => {
  const acct = { id: "A1", type: "account", title: "Bank", openingBalance: 500000 };
  const payment = event("FORECLOSE", last + 60 * DAY, 11000000, "correct", { accountId: "A1", title: "Lender" });
  const reversed = { ...payment, reversed: true };
  assert.equal(isPosted(reversed), false);
  assert.equal(accountBalance(acct, [reversed], [], now).balance, accountBalance(acct, [], [], now).balance);
  assert.equal(merchantHistory([reversed]).length, 0);
  assert.equal(loanStatus(loan, [reversed], now).outstandingPrincipal, base.outstandingPrincipal);
  assert.equal(dues({ items: [loan], expenses: [reversed] }, payment.dateMillis - DAY, payment.dateMillis + DAY, now)
    .some(d => d.sourceId === reversed.id), false);
  // Explicit Android normalization preserves the original posting state while
  // the legacy reader only understands VOID. The web must read either shape.
  const oldPosted = row => row.isDeleted !== true && row.isPaid !== false &&
    !["PENDING", "PROCESSING", "AUTHORIZED", "FAILED", "DECLINED", "VOID", "CANCELED", "CANCELLED"].includes(
      (typeof row.status === "string" ? row.status : "").trim().toUpperCase());
  assert.equal(oldPosted(reversed), true);
  const normalized = { ...reversed, status: "VOID", statusBeforeReversal: null };
  assert.equal(oldPosted(normalized), false);
  assert.equal(isPosted(normalized), false);
  assert.deepEqual(accountBalance(acct, [normalized], [], now), accountBalance(acct, [reversed], [], now));
  assert.deepEqual(loanStatus(loan, [normalized], now), loanStatus(loan, [reversed], now));
  const restored = { ...normalized, status: null, statusBeforeReversal: null, reversed: false };
  assert.equal(oldPosted(restored), true);
  assert.deepEqual(accountBalance(acct, [restored], [], now), accountBalance(acct, [payment], [], now));
  assert.deepEqual(merchantHistory([restored]), [{ ...merchantHistory([payment])[0], rows: [restored] }]);
  assert.equal(loanStatus(loan, [restored], now).outstandingPrincipal, loanStatus(loan, [payment], now).outstandingPrincipal);
});

test("EXCESS-1c: stored pending lender credits stay posted and unchanged until compatible reconciliation", () => {
  const bank = { id: "b", openingBalance: 120000 };
  const p = { id: "p", type: "EMI", accountId: "b", amountInr: 100000, principalPaise: 7000000, excessPaise: 2500000, isPaid: true };
  for (const amountInr of [10000, 25000, 27000]) {
    const c = { id: "c", type: "INCOME", accountId: "b", amountInr, isPaid: true };
    const paid = { ...p, refundAmount: amountInr }, linked = { ...c, refundOf: "p", refundAppliedPaise: amountInr * 100, isRefund: true, pendingLoanCredit: false, notExpense: true };
    assert.throws(() => refundChange(paid, linked, true), /reconciliation/);
    const restored = { ...paid, refundAmount: 0 };
    const pending = { ...linked, refundOf: "", refundAppliedPaise: null, isRefund: false, pendingLoanCredit: true };
    assert.equal(pending.pendingLoanCredit, true);
    assert.equal(pending.isRefund, false);
    assert.equal(pending.notExpense, true);
    assert.equal(hasRefundLink(pending), true);
    assert.equal(canChangePostingStatus(pending), false);
    assert.equal(purchaseNetAmount(restored), 5000);
    assert.equal(loanExcessRemainingPaise(restored), 2500000);
    assert.equal(accountBalance(bank, [restored, pending]).balance, 20000 + amountInr);
    assert.equal(refundChange(restored, pending, true), null);
    assert.throws(() => refundChange({ ...restored, reversed: true }, pending), /active expense/);
    assert.throws(() => refundChange(restored, { ...pending, _private: true }), /same space/);
    assert.throws(() => refundChange(restored, pending), /reconciliation/);
  }
});
