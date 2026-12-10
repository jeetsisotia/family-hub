import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import {
  DAY, isPosted, postingStatusChange, accountBalance, cardStatus, loanStatus, emi, dues, dateMillis, dateInput, startOfDay, endOfDay,
  addMonthsKeepingDay, nextOccurrence, financePlan, withFinanceDocuments, generatedDueId, duePaymentInfo,
  financeOverview, paise, rupees, touchesAccount, touchesCard, purchaseNetAmount, refundChange, recurringSuggestions, cardCycleActivity, cardStatementBreakdown, matchImportedRenewal, renewalReviewOptions, renewalRefundPurchase, subscriptionPayments, reconcileTransfer, duplicateReviewChange, transactionNotesFields, transactionTagChange, transactionReviewGroups, merchantHistory, instrumentHasHistory
} from "../../web/finance-tools.mjs";

const at = (value) => dateMillis(value);
test("source type changes preserve same-space ledger links, including archived and legacy records", () => {
  const source = { id: "a", title: "Savings", _private: true };
  assert.equal(instrumentHasHistory(source, [{ accountId: "a", _private: false }]), false);
  assert.equal(instrumentHasHistory(source, [{ cardId: "b", card: "Savings", _private: true }]), false);
  assert.equal(instrumentHasHistory(source, [{ toAccountId: "a", isDeleted: true, _private: true }]), true);
  assert.equal(instrumentHasHistory(source, [{ account: "Savings", _private: true }]), true);
});
test("merchant history groups Unicode aliases and counts only posted purchases net of linked refunds", () => {
  const row = { id: "one", type: "EXPENSE", merchant: "Café नमस्ते", amountInr: 100.01, refundAmount: 1.01 };
  const alias = { ...row, id: "two", merchant: "CAFE\u0301 नमस्ते@upi", amountInr: 0.11, refundAmount: 0, dateMillis: at("2027-02-05") };
  const other = { ...row, merchant: "Café नमस्कार" };
  assert.deepEqual(merchantHistory([row, alias, other, { ...row, status: "PENDING" }, { ...row, type: "CARD_PAYMENT" }])
    .map(group => [group.key, group.rows.length, group.netPaise]),
    [["café नमस्ते", 2, 9911], ["café नमस्कार", 1, 9900]]);
});
const range = (month) => { const first = at(`${month}-01`), last = new Date(first); last.setMonth(last.getMonth() + 1, 0); return [startOfDay(first), endOfDay(last.getTime())]; };
const actor = { uid: "alice", name: "Alice" };
const scope = (row) => ({ id: row.id, private: !!row._private });
const account = { id: "a1", type: "account", title: "HDFC Savings", openingBalance: 50000, openingDateMillis: at("2026-11-01") };
const cash = { id: "a2", type: "account", title: "Cash", category: "Cash", openingBalance: 2000 };
const card = { id: "c1", type: "card", title: "HDFC Millennia", statementDay: 5, dueDay: 23, limitInr: 100000 };
const debit = { id: "d1", type: "debit_card", title: "HDFC Debit", accountId: "a1" };
const loan = { id: "l1", type: "loan", title: "Car loan", principal: 500000, interestRate: 9, tenureMonths: 60, startMillis: at("2026-06-10") };
const now = at("2026-11-26");
// Same scenario and expected totals as tools/ledger-test/LedgerTest.kt.
const expenses = [
  { id: "t1", type: "INCOME", amountInr: 100000, dateMillis: at("2026-11-01"), accountId: "a1" },
  { id: "t2", type: "EXPENSE", amountInr: 3000, dateMillis: at("2026-11-03"), paymentMethod: "UPI", accountId: "a1" },
  { id: "t3", type: "EXPENSE", amountInr: 8000, dateMillis: at("2026-11-02"), paymentMethod: "Credit card", card: "HDFC Millennia" },
  { id: "t4", type: "EXPENSE", amountInr: 1500, dateMillis: at("2026-11-20"), paymentMethod: "Credit card", cardId: "c1" },
  { id: "t5", type: "CARD_PAYMENT", amountInr: 5000, dateMillis: at("2026-11-15"), accountId: "a1", cardId: "c1" },
  { id: "t6", type: "TRANSFER", amountInr: 4000, dateMillis: at("2026-11-10"), accountId: "a1", toAccountId: "a2" },
  { id: "t7", type: "EXPENSE", amountInr: 2500, dateMillis: at("2026-11-12"), paymentMethod: "Debit card", card: "HDFC Debit" },
  { id: "t8", type: "BILL", title: "Electricity", amountInr: 1840, dateMillis: at("2026-11-30"), dueDateMillis: at("2026-11-30"), isPaid: false, accountId: "a1" },
  ...Array.from({ length: 5 }, (_, index) => ({ id: `e${index + 1}`, type: "EMI", amountInr: 10379, dateMillis: at(`2026-${String(index + 6).padStart(2, "0")}-10`), isPaid: true, loanId: "l1", installmentNo: index + 1, accountId: "a9" })),
  { id: "t9", type: "EXPENSE", amountInr: 999, dateMillis: at("2026-10-20"), accountId: "a1" },
  { id: "t10", type: "INCOME", amountInr: 1000, dateMillis: at("2026-11-21"), cardId: "c1", notExpense: true },
  { id: "t11", type: "EXPENSE", amountInr: 7777, dateMillis: at("2026-11-04"), accountId: "a1", isDeleted: true }
];
const base = () => ({ user: actor, familyId: "family", now, items: structuredClone([account, cash, card, debit, loan]), expenses: structuredClone(expenses) });
const dueFor = (state, key, month = "2026-11") => dues(state, ...range(month), state.now).find((row) => row.key === key);
function apply(state, plan) {
  return withFinanceDocuments(state, plan.mutations.map((mutation) => {
    const existing = state[mutation.collection].find((row) => row.id === mutation.id && !!row._private === mutation.private);
    assert.ok(mutation.op === "set" ? !existing : !!existing, "a write must respect its read existence");
    return { ...mutation, data: mutation.op === "update" ? { ...existing, ...mutation.data } : mutation.data };
  }));
}
const pay = (due, amount, paymentAccount = account, op = "payment_0001", date = now) => ({ kind: "pay", due, amount, account: scope(paymentAccount), operationId: op, dateMillis: date });

test("Android fixture: account balances include transfers, card payments and linked debit-card purchases", () => {
  assert.equal(accountBalance(account, expenses, [debit]).balance, 135500);
  assert.equal(accountBalance(cash, expenses, [debit]).balance, 6000);
  assert.equal(accountBalance(account, expenses, [debit], at("2026-11-02")).balance, 150000);
});

test("Android fixture: statement, refunds, partial card payment and available limit agree", () => {
  const status = cardStatus(card, expenses, now);
  assert.equal(status.statementAmount, 8000);
  assert.equal(status.outstanding, 3500);
  assert.equal(status.amountDue, 3000);
  assert.equal(status.minDue, 200);
  assert.equal(status.available, 96500);
  assert.equal(dateInput(status.dueMillis), "2026-11-23");
  assert.equal(status.history.length, 6);
});

test("Android fixture: EMI schedule preserves instalment numbering and remaining principal", () => {
  assert.ok(Math.abs(emi(500000, 9, 60) - 10379.18) < 0.01);
  const status = loanStatus(loan, expenses, now);
  assert.equal(status.paidCount, 5);
  assert.equal(status.remaining, 55);
  assert.equal(status.nextDue.no, 6);
  assert.equal(status.nextDue.status, "OVERDUE");
  assert.ok(status.outstandingPrincipal > 460000 && status.outstandingPrincipal < 470000);
  assert.equal(status.schedule.at(-1).balanceAfter, 0);
  assert.ok(Math.abs(status.totalInterest - 122750) < 60);
  const old = loanStatus({ id: "old", title: "Phone", amountInr: 12000, emiAmount: 2000, nextDueMillis: at("2026-12-05") }, [], now);
  assert.equal(old.tenure, 6);
  assert.equal(old.emi, 2000);
});

test("whole-paise totals do not drift and unsafe amounts fail closed", () => {
  const rows = [0.1, 0.2, -0.3].map((value, index) => ({ id: String(index), type: "ADJUSTMENT", amountInr: value, accountId: "tiny", dateMillis: now }));
  assert.equal(accountBalance({ id: "tiny", title: "Tiny" }, rows).balance, 0);
  assert.equal(rupees(paise(12.34)), 12.34);
  assert.throws(() => paise(Infinity), /supported range/);
  assert.throws(() => rupees(Number.MAX_SAFE_INTEGER + 1), /supported range/);
});

test("materialised card bills never charge the card or bank twice", () => {
  const bill = { id: "saved", type: "BILL", title: "HDFC bill", amountInr: 8000, dateMillis: at("2026-11-23"), dueDateMillis: at("2026-11-23"),
    isPaid: true, dueKey: "card:c1:2026-11", dueKind: "card", cardId: "c1", notExpense: true, accountId: "a1" };
  const tx = [...expenses, bill];
  assert.equal(cardStatus(card, tx, now).outstanding, 3500);
  assert.equal(accountBalance(account, tx, [debit]).balance, 135500);
  const ds = dues({ items: [card], expenses: tx }, ...range("2026-11"), now).filter((due) => due.kind === "card");
  assert.equal(ds.length, 1); assert.equal(ds[0].status, "PAID");
});

test("private and family rows with colliding IDs never mix balances, cards or due suppression", () => {
  const shared = { id: "same", title: "Same account", type: "account", openingBalance: 10 };
  const mine = { ...shared, openingBalance: 20, _private: true };
  const tx = [{ id: "x", type: "INCOME", amountInr: 5, accountId: "same", dateMillis: now },
    { id: "x", type: "EXPENSE", amountInr: 2, accountId: "same", dateMillis: now, _private: true }];
  assert.equal(accountBalance(shared, tx).balance, 15); assert.equal(accountBalance(mine, tx).balance, 18);
  const sub = { id: "s", title: "Subscription", type: "subscription", amountInr: 100, renewalMillis: at("2026-11-10") };
  const data = { items: [sub, { ...sub, _private: true }], expenses: [{ id: "skip", type: "BILL", dueKey: "sub:s:2026-11", isDeleted: true }] };
  const ds = dues(data, ...range("2026-11"), now); assert.equal(ds.length, 1); assert.equal(ds[0]._private, true);
});

test("month-end dates recover the 31st and invalid calendar dates are rejected", () => {
  const jan = at("2026-01-31");
  assert.equal(dateInput(addMonthsKeepingDay(jan, 1)), "2026-02-28");
  assert.equal(dateInput(addMonthsKeepingDay(jan, 2)), "2026-03-31");
  assert.equal(dateInput(nextOccurrence(jan, 1, at("2026-03-01"))), "2026-03-31");
  assert.throws(() => at("2027-02-30"), /valid date/);
  assert.equal(dateInput(at("2028-02-29")), "2028-02-29");
  const sub = { id: "monthly", type: "subscription", renewalMillis: jan, amountInr: 99, cycle: "Monthly" };
  const ds = dues({ items: [sub], expenses: [] }, at("2026-02-01"), endOfDay(at("2026-04-30")), now);
  assert.deepEqual(ds.map((due) => dateInput(due.dueMillis)), ["2026-02-28", "2026-03-31", "2026-04-30"]);
});

test("paused subscriptions and already paid numbered loan instalments do not generate payable duplicates", () => {
  const state = base();
  state.items.push({ id: "paused", type: "subscription", status: "Paused", renewalMillis: now, amountInr: 99 });
  const ds = dues(state, ...range("2026-11"), now);
  assert.ok(!ds.some((due) => due.sourceId === "paused"));
  state.expenses.push({ id: "paid6", type: "EMI", loanId: "l1", installmentNo: 6, isPaid: true, amountInr: 10379.18, dateMillis: now });
  const done = dueFor(state, "loan:l1:6"); assert.equal(done.status, "PAID");
  assert.throws(() => financePlan(pay(done, done.amount), state), /already recorded as paid/);
});

test("transfer plans use native money-movement fields and retry idempotently", () => {
  const state = base(), intent = { kind: "transfer", operationId: "transfer_0001", from: scope(account), to: scope(cash), amount: "123.45", dateMillis: now, notes: "ATM" };
  const plan = financePlan(intent, state), mutation = plan.mutations[0];
  assert.equal(mutation.data.type, "TRANSFER"); assert.equal(mutation.data.accountId, "a1"); assert.equal(mutation.data.toAccountId, "a2");
  assert.equal(mutation.data.amountInr, 123.45); assert.equal(mutation.createOnly, true);
  assert.deepEqual(plan.reads.map((ref) => ref.collection), ["items", "items", "expenses"]);
  const applied = apply(state, plan), repeat = financePlan(intent, applied);
  assert.equal(repeat.alreadyRecorded, true); assert.equal(repeat.mutations.length, 0);
  assert.equal(accountBalance(account, applied.expenses, [debit]).balance, 135376.55);
});

test("recording a transfer to a credit card produces CARD_PAYMENT, not EXPENSE", () => {
  const state = base(), plan = financePlan({ kind: "transfer", operationId: "card_move_01", from: scope(account), to: scope(card), amount: 3000, dateMillis: now }, state);
  const entry = plan.mutations[0].data;
  assert.equal(entry.type, "CARD_PAYMENT"); assert.equal(entry.cardId, card.id); assert.equal(entry.card, card.title);
  assert.equal(entry.category, "Credit card"); assert.equal(entry.toAccountId, undefined);
  assert.equal(cardStatus(card, apply(state, plan).expenses, now).amountDue, 0);
});

test("invalid, identical-account and cross-space transfers fail before any write", () => {
  const state = base(); state.items.push({ ...cash, _private: true });
  const intent = { kind: "transfer", operationId: "transfer_002", from: scope(account), to: scope(cash), amount: 10, dateMillis: now };
  for (const amount of [0, -1, Infinity, "abc", 0.001]) assert.throws(() => financePlan({ ...intent, amount }, state), /amount|range/);
  assert.throws(() => financePlan({ ...intent, to: scope(account) }, state), /different destination/);
  assert.throws(() => financePlan({ ...intent, to: { id: cash.id, private: true } }, state), /same privacy space/);
  assert.throws(() => financePlan({ ...intent, operationId: undefined }, state), /new form/);
  assert.throws(() => financePlan(intent, { ...state, familyId: "" }), /Select a family/);
});

test("a saved unpaid bill is updated in place and retains its original due date", () => {
  const state = base(), due = dueFor(state, "exp:t8"), intent = pay(due, 1840);
  const plan = financePlan(intent, state);
  assert.equal(plan.mutations.length, 1); assert.equal(plan.mutations[0].id, "t8"); assert.equal(plan.mutations[0].op, "update");
  const applied = apply(state, plan), bill = applied.expenses.find((row) => row.id === "t8");
  assert.equal(bill.type, "BILL"); assert.equal(bill.isPaid, true); assert.equal(bill.dueDateMillis, at("2026-11-30"));
  assert.equal(bill.dateMillis, now); assert.equal(bill.accountId, "a1");
  assert.equal(financePlan(intent, applied).alreadyRecorded, true);
});

test("generated subscription payment uses a real Android expense and is applied once", () => {
  const state = base(), sub = { id: "s1", type: "subscription", title: "Music", amountInr: 149, renewalMillis: at("2026-11-20") };
  state.items.push(sub); const due = dueFor(state, "sub:s1:2026-11"), intent = pay(due, 149);
  const plan = financePlan(intent, state), entry = plan.mutations[0];
  assert.equal(entry.id, generatedDueId(due.key)); assert.equal(entry.data.type, "EXPENSE"); assert.equal(entry.data.subscriptionId, sub.id);
  assert.equal(entry.data.dueKey, due.key); assert.equal(entry.data.isPaid, true);
  const applied = apply(state, plan); assert.equal(dueFor(applied, due.key).status, "PAID");
  assert.equal(financePlan(intent, applied).mutations.length, 0);
  assert.throws(() => financePlan(pay(due, 149, account, "payment_other"), applied), /already recorded as paid/);
});

test("snoozing and moving generated dues materialises one bill without changing the repeating source", () => {
  const state = base(), sub = { id: "s", type: "subscription", title: "Gym", amountInr: 300, renewalMillis: at("2026-11-20") };
  state.items.push(sub); const due = dueFor(state, "sub:s:2026-11");
  const plan = financePlan({ kind: "snooze", due, dateMillis: now + 2 * DAY }, state);
  assert.equal(plan.mutations[0].data.type, "BILL"); assert.equal(plan.mutations[0].data.isPaid, false);
  const snoozed = apply(state, plan); assert.equal(snoozed.items.find((row) => row.id === "s").renewalMillis, sub.renewalMillis);
  const move = financePlan({ kind: "reschedule", due: dueFor(snoozed, due.key), dateMillis: at("2026-12-02") }, snoozed);
  assert.equal(move.mutations.length, 1); assert.equal(move.mutations[0].op, "update");
  const moved = apply(snoozed, move); assert.equal(dueFor(moved, due.key), undefined);
  assert.equal(dueFor(moved, due.key, "2026-12").dueMillis, at("2026-12-02"));
});

test("skip preserves a tombstone for only one occurrence and does not cancel the subscription", () => {
  const state = base(); state.items.push({ id: "s", type: "subscription", title: "Music", amountInr: 99, renewalMillis: at("2026-11-20") });
  const due = dueFor(state, "sub:s:2026-11"), plan = financePlan({ kind: "skip", due }, state), applied = apply(state, plan);
  assert.equal(plan.mutations[0].data.isDeleted, true); assert.equal(plan.mutations[0].data.amountInr, 99);
  assert.equal(dueFor(applied, due.key), undefined); assert.ok(dueFor(applied, "sub:s:2026-12", "2026-12"));
  assert.throws(() => financePlan(pay(due, 99), applied), /already been skipped/);
});

test("partial card payments create real CARD_PAYMENT records and update only a nonexpense bill", () => {
  const state = base(), due = dueFor(state, "card:c1:2026-11");
  assert.equal(duePaymentInfo(due, state).remaining, 3000);
  const first = financePlan(pay(due, 1000), state);
  assert.deepEqual(first.mutations.map((m) => m.data.type), ["CARD_PAYMENT", "BILL"]);
  const applied = apply(state, first), materialised = dueFor(applied, due.key);
  assert.equal(materialised.status, "OVERDUE"); assert.equal(duePaymentInfo(materialised, applied).remaining, 2000);
  const bill = applied.expenses.find((row) => row.id === generatedDueId(due.key));
  assert.equal(bill.notExpense, true); assert.equal(bill._webPaidAmountInr, 6000); assert.equal(bill.amountInr, 8000);
  assert.equal(accountBalance(account, applied.expenses, [debit]).balance, 134500);
  const second = financePlan(pay(materialised, 2000, account, "payment_0002"), applied), settled = apply(applied, second);
  assert.equal(dueFor(settled, due.key).status, "PAID"); assert.equal(cardStatus(card, settled.expenses, now).amountDue, 0);
  assert.equal(cardStatus(card, settled.expenses, now).outstanding, 500);
  assert.equal(financePlan(pay(due, 1000), settled).alreadyRecorded, true);
});

test("fresh deterministic due read prevents concurrent PWA partial payments from losing the recorded total", () => {
  const snapshot = base(), due = dueFor(snapshot, "card:c1:2026-11"), first = financePlan(pay(due, 1000), snapshot), firstState = apply(snapshot, first);
  const markerRef = first.reads.find((ref) => ref.id === generatedDueId(due.key));
  const freshMarker = firstState.expenses.find((row) => row.id === markerRef.id);
  // Another tab has not observed the first CARD_PAYMENT collection event yet.
  const transactionState = withFinanceDocuments(snapshot, [{ ...markerRef, data: freshMarker }]);
  const second = financePlan(pay(due, 2000, account, "concurrent_02"), transactionState);
  const markerWrite = second.mutations.find((mutation) => mutation.id === markerRef.id);
  assert.equal(markerWrite.data._webPaidAmountInr, 8000); assert.equal(markerWrite.data.isPaid, true);
  assert.throws(() => financePlan(pay(due, 3000, account, "concurrent_03"), transactionState), /exceeds the unrecorded balance/);
});

test("non-card partial payments and invalid card statement dates are rejected", () => {
  const state = base(); assert.throws(() => financePlan(pay(dueFor(state, "exp:t8"), 100), state), /full amount/);
  const due = dueFor(state, "card:c1:2026-11");
  assert.throws(() => financePlan(pay(due, 500, account, "outside_window", at("2026-11-01")), state), /outside this statement/);
  assert.throws(() => financePlan({ kind: "snooze", due, dateMillis: now - DAY }, state), /future/);
});

test("insurance premiums advance atomically with the paid expense and retain the month-end anchor", () => {
  let state = { user: actor, familyId: "family", now: at("2026-01-31"), items: [account,
    { id: "p", type: "policy", title: "Health", amountInr: 2500, premiumDueMillis: at("2026-01-31"), premiumCycle: "Monthly" }], expenses: [] };
  const due = dueFor(state, "policy:p:2026-01", "2026-01"), first = financePlan(pay(due, 2500, account, "premium_001", state.now), state);
  assert.equal(first.mutations.length, 2); assert.ok(first.reads.some((ref) => ref.collection === "items" && ref.id === "p"));
  state = apply(state, first); assert.equal(dateInput(state.items.find((row) => row.id === "p").premiumDueMillis), "2026-02-28");
  state.now = at("2026-02-28"); const next = dueFor(state, "policy:p:2026-02", "2026-02");
  state = apply(state, financePlan(pay(next, 2500, account, "premium_002", state.now), state));
  assert.equal(dateInput(state.items.find((row) => row.id === "p").premiumDueMillis), "2026-03-31");
});

test("credit-card EMI records stay excluded from spending after snooze then payment", () => {
  const state = base(); state.items = [account, { id: "cl", type: "loan", title: "Card EMI", loanType: "Credit card EMI", principal: 1200, tenureMonths: 12, interestRate: 0, startMillis: at("2026-11-15") }]; state.expenses = [];
  const due = dueFor(state, "loan:cl:1"), snoozed = apply(state, financePlan({ kind: "snooze", due, dateMillis: now + DAY }, state));
  const bill = snoozed.expenses[0]; assert.equal(bill.notExpense, true); assert.equal(bill.loanId, "cl"); assert.equal(bill.installmentNo, 1);
  const paidState = apply(snoozed, financePlan(pay(dueFor(snoozed, due.key), 100), snoozed));
  assert.equal(paidState.expenses[0].notExpense, true); assert.equal(paidState.expenses[0].isPaid, true);
});

test("transaction-source deletion, amount changes and private-account mismatch fail closed", () => {
  const state = base(), due = dueFor(state, "exp:t8"), intent = pay(due, 1840);
  const deleted = withFinanceDocuments(state, [{ collection: "expenses", id: "t8", private: false, data: null }]);
  assert.throws(() => financePlan(intent, deleted), /no longer available/);
  const changed = withFinanceDocuments(state, [{ collection: "expenses", id: "t8", private: false, data: { ...state.expenses.find((row) => row.id === "t8"), amountInr: 1900 } }]);
  assert.throws(() => financePlan(intent, changed), /amount or date changed/);
  state.items.push({ ...account, _private: true });
  assert.throws(() => financePlan({ ...intent, account: { id: account.id, private: true } }, state), /same privacy space/);
  assert.throws(() => withFinanceDocuments(state, [{ collection: "expenses", id: "t8", private: false }]), /valid record/);
});

test("plans and overview never mutate their input snapshots", () => {
  const state = base(), before = structuredClone(state);
  financeOverview(state, ...range("2026-11"));
  financePlan(pay(dueFor(state, "exp:t8"), 1840), state);
  assert.deepEqual(state, before);
});

test("non-amortising loans show a warning and cannot silently create payment plans", () => {
  const state = base(); state.items = [account, { id: "bad", type: "loan", title: "Review loan", principal: 100000, interestRate: 12, emiAmount: 500, tenureMonths: 24, startMillis: at("2026-11-10") }]; state.expenses = [];
  const status = loanStatus(state.items[1], [], now); assert.match(status.warning, /Confirm/);
  const due = dueFor(state, "loan:bad:1"); assert.throws(() => financePlan(pay(due, due.amount), state), /Confirm/);
});

// D08 (owner recording 5 Dec 2026): same KIA Seltos case as Android LedgerTest.
test("D08: EMI history typed as an amount never marks EMIs paid", () => {
  const now = new Date(2026, 11, 5, 10).getTime();
  const kia = { id: "kia", type: "loan", title: "KIA Seltos", principal: 1268000, interestRate: 9.4, tenureMonths: 84,
    startMillis: new Date(2024, 11, 5).getTime(), emiAmount: 20660, paidInstallments: 495840, amountInr: 1239600 };
  const k1 = loanStatus(kia, [], now);
  assert.equal(k1.paidCount, 0);
  assert.ok(k1.schedule.every((row) => row.status !== "PAID"));
  assert.match(k1.historyProblem, /looks like an amount/);
  assert.equal(k1.suggestedPaidCount, 24);
  assert.equal(k1.schedule[24].status, "DUE");
  const k2 = loanStatus({ ...kia, paidInstallments: 24 }, [], now);
  assert.equal(k2.paidCount, 24); assert.equal(k2.remaining, 60); assert.equal(k2.historyProblem, null);
  assert.equal(k2.schedule[24].status, "DUE"); assert.equal(k2.schedule[25].status, "UPCOMING");
  assert.ok(Math.abs(k2.scheduledLeft - 60 * 20660) < 200);
  assert.ok(k2.outstandingPrincipal < k2.scheduledLeft && k2.outstandingPrincipal > 900000);
  const k3 = loanStatus({ ...kia, paidInstallments: 30 }, [], now);
  assert.equal(k3.paidCount, 25); assert.ok(k3.historyProblem);
  const advance = [{ id: "adv", type: "EMI", title: "KIA EMI", amountInr: 20660, loanId: "kia", isPaid: true, installmentNo: 26, dateMillis: now }];
  const k4 = loanStatus({ ...kia, paidInstallments: 24 }, advance, now);
  assert.equal(k4.schedule[25].status, "PAID", "a recorded advance payment still counts");
});

// UAT of build 244 (5 Dec 2026): a bank debit linked as EMI 25 on the phone, the app's own entry merged into it.
test("UAT244 D08: merged EMI entries are not payments or dues, part payments stay open", () => {
  const now = new Date(2026, 11, 5, 10).getTime();
  const kia = { id: "kia", type: "loan", title: "KIA Seltos", principal: 1268000, interestRate: 9.4, tenureMonths: 84,
    startMillis: new Date(2024, 11, 5).getTime(), emiAmount: 20660, paidInstallments: 24 };
  const app25 = { id: "app25", type: "EMI", title: "KIA Seltos EMI 25/84", amountInr: 20660, loanId: "kia", installmentNo: 25, isPaid: true,
    dateMillis: now, dueKey: "loan:kia:25", mergedInto: "ach", notExpense: true };
  const ach = { id: "ach", type: "EMI", title: "ACH D- Racpc II Gurugram", amountInr: 20660, loanId: "kia", installmentNo: 25, isPaid: true,
    dateMillis: now, dueKey: "loan:kia:25", emiLinkedAt: now };
  const linked = loanStatus(kia, [app25, ach], now);
  assert.equal(linked.schedule[24].status, "PAID"); assert.equal(linked.paidCount, 25);
  const [from, to] = range("2026-12");
  assert.equal(dues({ items: [kia], expenses: [app25, ach] }, from, to, now).filter((d) => d.key === "loan:kia:25").length, 1, "one due, not two");
  const onlyMerged = loanStatus(kia, [app25], now);
  assert.equal(onlyMerged.schedule[24].status, "DUE", "a merged entry alone never pays the EMI");
  const part = loanStatus(kia, [{ ...ach, amountInr: 10000 }], now);
  assert.equal(part.schedule[24].status, "PARTIAL"); assert.equal(part.paidCount, 24);
  const both = loanStatus(kia, [{ ...ach, amountInr: 10000 }, { ...ach, id: "ach2", amountInr: 10660 }], now);
  assert.equal(both.schedule[24].status, "PAID", "two part payments that add up pay it");
});

test("stored instrument IDs override names and stay in the same space", () => {
  const otherAccount = { ...account, id: "other-account" }, otherCard = { ...card, id: "other-card" };
  const bankLink = { accountId: account.id, account: account.title }, cardLink = { cardId: card.id, card: card.title };
  assert.equal(touchesAccount(bankLink, account), true);
  assert.equal(touchesAccount(bankLink, otherAccount), false);
  assert.equal(touchesCard(cardLink, card), true);
  assert.equal(touchesCard(cardLink, otherCard), false);
  assert.equal(touchesCard(cardLink, { ...card, _private: true }), false);
  const row = { type: "TRANSFER", amountInr: 30, dateMillis: now, toAccountId: account.id, toAccount: account.title };
  assert.equal(accountBalance(account, [row]).moneyIn, 30);
  assert.equal(accountBalance(otherAccount, [row]).moneyIn, 0);
  assert.equal(accountBalance({ ...account, _private: true }, [row]).moneyIn, 0);
});

test("linked refunds display net spending in paise and preserve the original purchase", () => {
  const purchase = { amountInr: 0.30, refundAmount: 0.20 };
  assert.equal(purchaseNetAmount(purchase), 0.10);
  assert.equal(purchaseNetAmount({ ...purchase, refundAmount: 0.30 }), 0);
  assert.equal(purchase.amountInr, 0.30);
});

test("separate cards keep independent cycles through leap month-end and ignore future charges", () => {
  const second = { ...card, id: "second-card", statementDay: 20 };
  const rows = [
    { cardId: card.id, amountInr: 100, dateMillis: at("2028-02-29") },
    { cardId: card.id, amountInr: 25, dateMillis: at("2028-03-05") },
    { cardId: card.id, amountInr: 999, dateMillis: at("2028-03-06") },
    { cardId: second.id, amountInr: 80, dateMillis: at("2028-02-24") },
  ];
  const firstCycle = cardStatus({ ...card, statementDay: 31 }, rows, at("2028-03-05"));
  const secondCycle = cardStatus(second, rows, at("2028-03-05"));
  assert.equal(dateInput(firstCycle.lastStatementMillis), "2028-02-29");
  assert.equal(firstCycle.statementAmount, 100);
  assert.equal(firstCycle.unbilled, 25);
  assert.equal(dateInput(secondCycle.lastStatementMillis), "2028-02-20");
  assert.equal(secondCycle.unbilled, 80);
});

test("refund changes retry safely, account for partial credits in paise and unlink just one credit", () => {
  const purchase = { id: "purchase", type: "EXPENSE", amountInr: 640 };
  const credit = { id: "credit", type: "INCOME", amountInr: 140.05 };
  const second = { ...credit, id: "second", amountInr: 499.95 };
  const first = refundChange(purchase, credit);
  assert.deepEqual(refundChange(purchase, credit), first);
  const afterFirst = { ...purchase, ...first.purchase }, linked = { ...credit, ...first.credit };
  assert.equal(refundChange(afterFirst, linked), null);
  assert.equal(purchaseNetAmount(afterFirst), 499.95);
  const fullyRefunded = { ...afterFirst, ...refundChange(afterFirst, second).purchase };
  assert.equal(purchaseNetAmount(fullyRefunded), 0);
  const undone = refundChange(fullyRefunded, { ...linked, amountInr: 1 }, true);
  assert.equal(purchaseNetAmount({ ...fullyRefunded, ...undone.purchase }), 140.05);
  assert.equal(undone.credit.isRefund, true);
  assert.equal(refundChange(fullyRefunded, { ...linked, ...undone.credit }, true), null);
  assert.throws(() => refundChange(purchase, { ...credit, _private: true }), /same space/);
  assert.throws(() => refundChange(purchase, { ...credit, status: "pending" }), /confirmed/);
  assert.throws(() => refundChange({ ...purchase, id: "another" }, linked), /another purchase/);
  assert.throws(() => refundChange(afterFirst, { ...second, amountInr: 499.96 }), /remaining/);
  assert.deepEqual(refundChange(purchase, { ...credit, refundOf: purchase.id }), first);
});

test("recurring suggestions use confirmed net amounts and never mix privacy spaces", () => {
  const rows = Array.from({length:3}, (_,i) => ({id:"r"+i,title:"Music plan",type:"EXPENSE",amountInr:299,refundAmount:99,dateMillis:now+i*30*DAY,_private:true}));
  assert.equal(recurringSuggestions(rows)[0].amount,200);
  assert.equal(recurringSuggestions(rows)[0].cycle,"Monthly");
  for (const status of ["pending","Failed"," Declined ","Void","reversed","cancelled","canceled"]) assert.deepEqual(recurringSuggestions(rows.map(r=>({...r,status}))),[]);
  assert.deepEqual(recurringSuggestions(rows.map(r=>({...r,refundAmount:299}))),[]);
  assert.deepEqual(recurringSuggestions(rows.map(r=>({...r,isPaid:false}))),[]);
  assert.deepEqual(recurringSuggestions(rows.map((r,i)=>({...r,_private:i===0}))),[]);
  assert.deepEqual(recurringSuggestions(rows,[{title:"Music plan",type:"subscription",_private:true}]),[]);
  assert.equal(recurringSuggestions(rows,[{title:"Music plan",type:"subscription",_private:false}]).length,1);
  assert.equal(recurringSuggestions([...rows, {...rows[0],id:"duplicate"}])[0].count,3);
});

test("Android and Web recurring fixtures agree on scope, frequency and amount", () => {
  const input = readFileSync(new URL("../fixtures/recurring.tsv", import.meta.url), "utf8");
  const expected = new Map();
  const records = input.trimEnd().split("\n").slice(1).flatMap(line => {
    const [title, space, first, interval, count, gross, refund, status, paid, cycle] = line.split("\t");
    if (cycle !== "-") expected.set(`${space}:${title}`, { cycle, amount: Number(gross) - Number(refund) });
    const [year, month, day] = first.split("-").map(Number);
    return Array.from({ length: Number(count) }, (_, i) => ({
      id: `${title}-${i}`, title, dateMillis: new Date(year, month - 1, day + i * Number(interval), 12).getTime(),
      amountInr: gross, refundAmount: refund, status, isPaid: paid === "true", _private: space === "personal",
    }));
  });
  const rows = recurringSuggestions(records);
  assert.equal(rows.length, expected.size);
  for (const row of rows) {
    const match = expected.get(`${row._private ? "personal" : "family"}:${row.title}`);
    assert.equal(row.cycle, match?.cycle);
    assert.ok(Math.abs(row.amount - match?.amount) < 0.001);
  }
  const personal = rows.find(row => row._private);
  for (const type of ["subscription", "reminder", "bill"]) {
    const tracked = { title: "Renamed", type, sourceKey: "recurring:" + personal.key, _private: true };
    assert.ok(recurringSuggestions(records, [tracked]).every(row => !row._private));
    assert.ok(recurringSuggestions(records, [{ ...tracked, _private: false }]).some(row => row._private));
  }
  const linked = records.filter(row => row._private && row.title === personal.title).map(row => ({ ...row, subscriptionId: "saved" }));
  const tracked = { id: "saved", title: "Renamed", type: "subscription", _private: true };
  assert.deepEqual(recurringSuggestions(linked, [tracked]), []);
  assert.equal(recurringSuggestions(linked, [{ ...tracked, _private: false }]).length, 1);
});

test("imported renewals share dates, eligibility and net refunds with Android", () => {
  const fixture = readFileSync(new URL("../fixtures/renewal-import.tsv", import.meta.url), "utf8").trim().split("\n").slice(1);
  for (const row of fixture) {
    const [label, anchor, date, expected] = row.split("\t");
    const sub = { id: "video", type: "subscription", title: "Música", renewalMillis: at(anchor),
      amountInr: 299, cycle: label === "annual" ? "Yearly" : "Monthly", _private: true };
    const expense = { title: "UPI MÚSICA", type: "EXPENSE", isPaid: true, dateMillis: at(date), amountInr: 299, _private: true };
    const match = matchImportedRenewal(expense, [sub], at(date));
    assert.equal(match?.dueDateMillis, expected === "-" ? undefined : at(expected), label);
    assert.equal(matchImportedRenewal(expense, [sub, { ...sub, id: "other" }], at(date)), null);
    assert.equal(matchImportedRenewal(expense, [{ ...sub, _private: false }], at(date)), null);
    assert.equal(matchImportedRenewal({ ...expense, status: "Failed" }, [sub], at(date)), null);
    if (!match) continue;
    const purchase = { ...expense, ...match, id: "charge", refNo: "VALID123" };
    const credit = { ...expense, id: "credit", type: "INCOME", title: "Refund from Música", isRefund: true, amountInr: 99, refNo: "VALID123" };
    assert.equal(renewalRefundPurchase(credit, [purchase]), purchase);
    assert.equal(renewalRefundPurchase({ ...credit, refNo: "DIFFERENT" }, [purchase]), null);
    assert.equal(renewalRefundPurchase({ ...credit, _private: false }, [purchase]), null);
    const patch = refundChange(purchase, credit);
    const due = dues({ items: [sub], expenses: [{ ...purchase, ...patch.purchase }] }, match.dueDateMillis, match.dueDateMillis, at(date));
    assert.equal(due.length, 1);
    assert.equal(due[0].status, "PAID");
    assert.equal(due[0].amount, 200);
    assert.equal(due[0].renewalRefund, 99);
  }
});

test("card credit carries into the next cycle and reported account balances use their original date", () => {
  const credit = { id: "credit", type: "card", statementDay: 5, limitInr: 5000 };
  const rows = [
    { type: "CARD_PAYMENT", cardId: credit.id, dateMillis: at("2026-11-03"), amountInr: 800 },
    { type: "EXPENSE", cardId: credit.id, dateMillis: at("2026-11-08"), amountInr: 500 },
  ];
  const result = cardStatus(credit, rows, at("2026-11-09"));
  assert.equal(result.outstanding, 0);
  assert.equal(result.amountDue, 0);
  assert.equal(result.unbilled, 500);
  assert.equal(result.creditBalance, 300);
  const reported = { ...account, lastSeenBalance: 49000, lastSeenBalanceAt: at("2026-11-03"), lastSeenBalanceFrom: "Statement" };
  const expenses = [
    { type: "EXPENSE", accountId: account.id, amountInr: 1000, dateMillis: at("2026-11-02") },
    { type: "EXPENSE", accountId: account.id, amountInr: 500, dateMillis: at("2026-11-05") },
    { type: "EXPENSE", accountId: account.id, amountInr: 200, dateMillis: at("2026-12-10") },
  ];
  const balance = financeOverview({ items: [reported], expenses }, ...range("2026-11"), at("2026-11-09")).accounts[0];
  assert.equal(balance.balance, 48500);
  assert.equal(balance.reportedDifference, 0);
  assert.equal(balance.reportedSource, "Statement");
});

test("the statement drill-down uses the exact same scope, postings and boundaries as the summary", () => {
  const card = { id: "cycle", type: "card", statementDay: 5, _private: true };
  const posting = (type, amountInr, date, _private = true) =>
    ({ type, amountInr, dateMillis: at(date), _private, cardId: card.id });
  const rows = [
    posting("EXPENSE", 300, "2026-11-02"), posting("INCOME", 50, "2026-11-03"), posting("CARD_PAYMENT", 100, "2026-11-04"),
    posting("EXPENSE", 999, "2026-11-04", false), posting("EXPENSE", 888, "2026-10-05"), posting("EXPENSE", 777, "2026-11-06"),
    { ...posting("EXPENSE", 666, "2026-11-01"), dueKind: "card" },
  ];
  const cycle = cardStatus(card, rows, at("2026-11-10")).history[0];
  const activity = cardCycleActivity(card, rows, cycle.statementMillis);
  assert.deepEqual(activity.map(({ kind, amount }) => [kind, amount]), [["Payment", 10000], ["Credit", 5000], ["Charge", 30000]]);
  assert.equal(cycle.spent, 250);
  assert.equal(cycle.paid, 100);
});

test("card history only shows cycles closing on or after the opening balance date", () => {
  const card = { id: "cutoff", type: "card", statementDay: 5, openingOutstanding: 700, openingDateMillis: at("2026-11-10") };
  const oldCharge = { type: "EXPENSE", cardId: "cutoff", amountInr: 100, dateMillis: at("2026-11-07") };
  const nextCharge = { ...oldCharge, dateMillis: at("2026-11-12") };
  const rows = [oldCharge, nextCharge];
  assert.equal(cardStatus(card, rows, at("2026-11-09")).outstanding, 0);
  const afterOpening = cardStatus(card, rows, at("2026-11-15"));
  assert.equal(afterOpening.outstanding, 800);
  assert.deepEqual(afterOpening.history, []);
  const lastClosed = cardStatus(card, rows, at("2026-12-06")).history;
  assert.deepEqual(lastClosed, [{ statementMillis: endOfDay(at("2026-12-05")), spent: 100, paid: 0, closing: 800, credit: 0 }]);
  assert.deepEqual(cardCycleActivity(card, rows, lastClosed[0].statementMillis).map(({ row }) => row), [nextCharge]);
});

test("card panels preserve issuer bill figures and date-stamped available credit independently of the ledger", () => {
  const row = { ...card, bankBillAmount: 499.99, bankMinDue: 75, bankDueMillis: at("2026-11-23"), bankBillFrom: "SMS",
    lastSeenAvailable: 12001.5, lastSeenAvailableAt: at("2026-11-05") };
  const report = financeOverview({ items: [row], expenses }, ...range("2026-11"), now).cards[0];
  assert.equal(report.statementAmount, 8000);
  assert.deepEqual(report.issuerBill, { amount: 499.99, minimum: 75, dueMillis: at("2026-11-23"), source: "SMS" });
  assert.deepEqual(report.issuerCredit, { available: 12001.5, seenAt: at("2026-11-05") });
  const undated = { ...row, bankMinDue: 500, lastSeenAvailableAt: null };
  const invalid = financeOverview({ items: [undated], expenses }, ...range("2026-11"), now).cards[0];
  assert.equal(invalid.issuerBill.minimum, null);
  assert.equal(invalid.issuerCredit, null);
});

test("renewal matching uses local calendar days even at a daylight-saving boundary", () => {
  const original = process.env.TZ;
  try {
    process.env.TZ = "America/Los_Angeles";
    const paidAt = new Date(2027, 2, 15, 0, 30).getTime();
    const sub = { id: "music", type: "subscription", title: "Music Plus", amountInr: 300 };
    const charge = { type: "EXPENSE", title: "Music Plus", amountInr: 300, dateMillis: paidAt, isPaid: true };
    assert.ok(matchImportedRenewal(charge, [{ ...sub, renewalMillis: at("2027-03-12") }], paidAt));
    assert.equal(matchImportedRenewal(charge, [{ ...sub, renewalMillis: at("2027-03-11") }], paidAt), null);
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test("owners can review an existing payment against unclaimed occurrences without changing spending", () => {
  const paidAt = at("2027-02-28");
  const payment = { id: "charge", type: "EXPENSE", title: "New provider descriptor", amountInr: 339.45,
    dateMillis: paidAt, refundAmount: 40, _private: true };
  const plan = { id: "music", type: "subscription", title: "Music Plus", amountInr: 300,
    renewalMillis: at("2027-01-31"), _private: true };
  const shared = { ...plan, title: "Family copy", _private: false };
  const options = renewalReviewOptions(payment, [plan, shared], [], paidAt);
  assert.equal(options[0].match.dueKey, "sub:music:2027-02");
  assert.equal(options[0].match.dueDateMillis, paidAt);
  assert.equal(options[0].scheduledAmount, 300);
  assert.ok(options.every(row => row.title === "Music Plus"));
  assert.equal(purchaseNetAmount({ ...payment, ...options[0].match }), 299.45);
  const previous = { ...options[0].match, isDeleted: true, _private: true };
  assert.ok(!renewalReviewOptions(payment, [plan], [previous], paidAt).some(row => row.match.dueKey === previous.dueKey));
  const claimed = { ...plan, renewalClaims: { "2027-02": "other" } };
  assert.ok(!renewalReviewOptions(payment, [claimed], [], paidAt).some(row => row.match.dueKey === previous.dueKey));
  assert.deepEqual(renewalReviewOptions({ ...payment, status: "Failed" }, [plan], [], paidAt), []);
  assert.deepEqual(renewalReviewOptions({ ...payment, loanId: "loan" }, [plan], [], paidAt), []);
});

test("recognized existing and issuer-reported bills count only posted card payments in their own space", () => {
  const dueDate = at("2027-01-31"), statement = endOfDay(at("2027-01-26"));
  const card = { id: "issuer-card", type: "card", statementDay: 26, dueDay: 2 };
  const bill = { id: "notice", type: "BILL", sourceKey: "sms-due-notice", notExpense: true, cardId: card.id,
    amountInr: 500, isPaid: false, dateMillis: dueDate, issuerDueMillis: dueDate, cardStatementMillis: statement,
    dueKey: "card:issuer-card:2027-02" };
  const part = { type: "CARD_PAYMENT", cardId: card.id, dateMillis: at("2027-01-30"), amountInr: 499.5 };
  const items = [card], expenses = [bill, part, { ...part, amountInr: 50, _private: true },
    { ...part, amountInr: 50, dateMillis: at("2027-02-01") }];
  const [due] = dues({ items, expenses }, ...range("2027-01"), dueDate);
  assert.equal(due.kind, "card");
  assert.equal(duePaymentInfo(due, { items, expenses }, dueDate).remaining, 0.5);
  assert.equal(due.status, "UNPAID");
  assert.equal(dues({ items, expenses: [...expenses, { ...part, amountInr: 0.5 }] }, ...range("2027-01"), dueDate)[0].status, "PAID");
});

test("matching an issuer report records one scoped adjustment at the original report cutoff", () => {
  const reportAt = at("2026-11-03");
  const row = { id: "report-bank", type: "account", title: "Savings", openingBalance: 1000,
    openingDateMillis: at("2026-11-01"), lastSeenBalance: 925, lastSeenBalanceAt: reportAt, lastSeenBalanceFrom: "SMS", _private: true };
  const before = { id: "before", type: "EXPENSE", accountId: row.id, dateMillis: reportAt - 3600000, amountInr: 100, _private: true };
  const after = { ...before, id: "after", dateMillis: reportAt + 3600000 };
  const family = { ...before, id: "family", amountInr: 500, _private: false };
  const state = { user: actor, familyId: "family", now, items: [row, { ...row, _private: false }], expenses: [before, after, family] };
  const intent = { kind: "match-balance", account: scope(row), reportAt, reportedAmount: 925, difference: 25 };
  const plan = financePlan(intent, state);
  assert.equal(plan.mutations.length, 1);
  const [change] = plan.mutations;
  assert.equal(change.private, true);
  assert.equal(change.id, `balance_adjustment_report-bank%3Areport%3A${reportAt}%3A92500`);
  assert.equal(change.data.type, "ADJUSTMENT");
  assert.equal(change.data.dateMillis, reportAt);
  assert.equal(change.data.amountInr, 25);
  assert.equal(change.data.notExpense, true);
  const applied = apply(state, plan);
  assert.equal(accountBalance(row, applied.expenses, [], reportAt).balance, 925);
  assert.ok(financePlan(intent, applied).alreadyRecorded);
  assert.throws(() => financePlan({ ...intent, reportedAmount: 930 }, state), /reported balance changed/);
  assert.throws(() => financePlan({ ...intent, difference: 20 }, state), /recorded balance changed/);
});

test("transaction review preserves scope, excludes pending credits and only flags repeated references", () => {
  const sample = { type: "EXPENSE", title: "Coffee", category: "Food", amountInr: 109.95, dateMillis: now,
    isPaid: true, refNo: "ref123", paymentMethod: "Cash" };
  const refund = { ...sample, id: "refund", type: "INCOME", isRefund: true, refNo: "refund1" };
  const same = { ...sample, id: "same" };
  const separate = { ...sample, id: "different", refNo: "ref456" };
  const groups = new Map(transactionReviewGroups([
    same, { ...same, id: "cross", _private: true }, separate, { ...same, id: "copy" }, refund,
    { ...refund, id: "pending", status: "PENDING" }, { ...refund, id: "linked", refundOf: "same" },
    { ...sample, id: "uncategorized", category: "Other", refNo: "ref999" },
    { ...sample, id: "chosen", category: "Other", categoryConfirmed: true, refNo: "ref1000" },
    { ...sample, id: "transfer", type: "TRANSFER", accountId: "a1", refNo: "transfer1" }
  ], [], now));
  assert.deepEqual(groups.get("Possible duplicates").map(row => row.id), ["same", "copy"]);
  assert.deepEqual(groups.get("Unmatched refunds").map(row => row.id), ["refund"]);
  assert.deepEqual(groups.get("Needs a category").map(row => row.id), ["uncategorized"]);
  assert.deepEqual(groups.get("Transfers to reconcile").map(row => row.id), ["transfer"]);
});

test("transfer reconciliation fills missing endpoints and rejects reassignment or cross-space accounts", () => {
  const move = { type: "TRANSFER", accountId: "a1" };
  assert.deepEqual(reconcileTransfer(move, account, cash), {
    accountId: "a1", account: account.title, toAccountId: "a2", toAccount: cash.title
  });
  assert.throws(() => reconcileTransfer(move, account, { ...cash, _private: true }), /same|space/);
  assert.throws(() => reconcileTransfer(move, cash, account), /endpoint changed/);
});

test("duplicate confirmation preserves original data and scoped undo requires the same retained entry", () => {
  const keep = { id: "a", refNo: "ref-123", amountInr: 101.25, dateMillis: now };
  const copy = { ...keep, id: "b", notes: "Original bank memo" };
  const deleted = { ...copy, ...duplicateReviewChange(keep, copy, now) };
  assert.equal(deleted.notes, copy.notes);
  assert.equal(deleted.duplicateOf, keep.id);
  assert.equal(duplicateReviewChange(keep, deleted, now, true).isDeleted, false);
  assert.throws(() => duplicateReviewChange(keep, { ...copy, _private: true }, now), /changed/);
  assert.throws(() => duplicateReviewChange({ ...keep, id: "c" }, deleted, now, true), /changed/);
});

test("unposted card payments, charges and refund authorizations never affect recorded balances", () => {
  const pending = { id: "p", type: "EXPENSE", amountInr: 89, dateMillis: now,
    accountId: account.id, status: " Processing " };
  const failed = { ...pending, id: "f", type: "CARD_PAYMENT", cardId: card.id, status: "FAILED" };
  const refund = { ...pending, id: "r", type: "INCOME", cardId: card.id, status: "AUTHORIZED", isRefund: true };
  assert.equal([pending, failed, refund].some(isPosted), false);
  assert.equal(accountBalance(account, [pending, failed, refund]).balance, account.openingBalance);
  assert.equal(cardStatus(card, [pending, failed, refund], now).outstanding, 0);
  assert.throws(() => refundChange({ ...pending, id: "charged", status: "POSTED", amountInr: 100 }, refund), /confirmed/);
  assert.throws(() => refundChange(pending, { ...refund, status: "POSTED" }), /active expense/);
  assert.equal(new Map(transactionReviewGroups([pending, failed, refund], [], now)).get("Unposted transactions").length, 3);
});

test("a statement explains its recorded fees, interest, taxes and credits without changing its closing amount", () => {
  const date = at("2026-11-02");
  const cardRow = (id, amountInr, extra = {}) => ({
    id, type: "EXPENSE", cardId: card.id, cardKind: "credit", amountInr, dateMillis: date, ...extra
  });
  const rows = [
    cardRow("purchase", 1000), cardRow("fee", 150, { cardStatementKind: "fee" }),
    cardRow("interest", 34.25, { category: "Finance charges" }),
    cardRow("tax", 27, { cardStatementKind: "tax" }),
    cardRow("cashback", 50, { type: "INCOME", cardStatementKind: "cashback" }),
    cardRow("refund", 25, { type: "INCOME", isRefund: true }),
    cardRow("paid", 600, { type: "CARD_PAYMENT" }),
    cardRow("same-id-in-personal", 700, { _private: true, cardStatementKind: "fee" })
  ];
  const status = cardStatus(card, rows, now);
  assert.equal(status.statementAmount, 536.25);
  const result = Object.fromEntries(cardStatementBreakdown(cardCycleActivity(card, rows, status.lastStatementMillis)));
  assert.deepEqual(result, { "Purchases and other charges": 1000, Fees: 150, Interest: 34.25, GST: 27,
    Cashback: 50, Refunds: 25, Payments: 600 });
});

test("only unlinked expenses and credits can change posting status", () => {
  const entry = { type: "EXPENSE", amountInr: 101, accountId: "bank" };
  assert.deepEqual(postingStatusChange(entry, "PENDING"), { status: "PENDING", isPaid: false });
  assert.equal(isPosted({ ...entry, ...postingStatusChange(entry, "FAILED") }), false);
  assert.equal(isPosted({ ...entry, ...postingStatusChange({ ...entry, status: "FAILED" }, "POSTED") }), true);
  for (const linked of [{ refundAmount: 0.01 }, { importedRenewal: true }, { dueKey: "renewal" }, { type: "TRANSFER" }]) {
    assert.throws(() => postingStatusChange({ ...entry, ...linked }, "PENDING"), /linked/);
  }
});

test("private note fields keep the remark and notes separate and normalize reusable tags", () => {
  assert.deepEqual(transactionNotesFields(" Receipt checked ", " First line\nSecond line ", "Tax, tax, Home   office, "), {
    remark: "Receipt checked", notes: "First line\nSecond line", tags: ["Tax", "Home office"]
  });
  assert.throws(() => transactionNotesFields("x".repeat(161), "", ""), /160/);
  assert.throws(() => transactionNotesFields("", "", "x".repeat(33)), /32/);
});

test("renaming into an existing tag merges while preserving unrelated labels", () => {
  assert.deepEqual(transactionTagChange(["Taxes", "Office", "travel"], "Taxes", "office"), ["Office", "travel"]);
  assert.deepEqual(transactionTagChange(["Taxes"], "Taxes", "Tax"), ["Tax"]);
  assert.equal(transactionTagChange(["Tax"], null, "tax"), null);
  assert.equal(transactionTagChange(["Tax"], "Missing", "Travel"), null);
  assert.throws(() => transactionTagChange([], null, "One, two"), /comma/);
});

test("subscription history uses recorded renewals and forecast dates keep the original month-end", () => {
  const date = at("2027-02-28");
  const sub = { id: "same", title: "Music", type: "subscription", status: "Active", renewalMillis: at("2027-01-31"),
    amountInr: 299, cycle: "Monthly" };
  const payment = { id: "paid", type: "EXPENSE", dueKind: "subscription", subscriptionId: sub.id,
    dueDateMillis: date, dueKey: "sub:same:2027-02", dateMillis: date, amountInr: 319, refundAmount: 20 };
  const foreign = { ...payment, id: "private", _private: true, amountInr: 500 };
  const skipped = { ...payment, id: "skipped", dateMillis: at("2027-03-31"), dueDateMillis: at("2027-03-31"),
    dueKey: "sub:same:2027-03", skipped: true, isDeleted: true };
  const pending = { ...payment, id: "pending", status: "PENDING" };
  const summary = subscriptionPayments(sub, [payment, foreign, skipped, pending], date);
  assert.deepEqual(summary.recent, [payment]);
  assert.equal(summary.priceDifference, 20, "refunds do not change the recorded gross charge");
  assert.equal(purchaseNetAmount(summary.recent[0]), 299);
  assert.equal(dateInput(summary.nextRenewal), "2027-04-30");
  assert.equal(subscriptionPayments({ ...sub, status: "Paused" }, [payment], date).nextRenewal, null);
});

test("EMI due: a part payment leaves only the rest due instead of marking the instalment paid", () => {
  const loanRow = { id: "kia", type: "loan", title: "KIA Seltos", principal: 1268000, interestRate: 9.4, tenureMonths: 84, startMillis: at("2024-12-05"), emiAmount: 20660 };
  const today = at("2026-12-05") + 10 * 3600_000;
  const part = { id: "p1", type: "EMI", title: "ACH", amountInr: 2000, dateMillis: today, loanId: "kia", installmentNo: 25, isPaid: true, dueKey: "loan:kia:25", isDeleted: false };
  const list = dues({ items: [loanRow], expenses: [part] }, today - DAY, today + DAY, today);
  const row = list.find((d) => d.key === "loan:kia:25");
  assert.ok(row && row.status !== "PAID", "instalment 25 stays open");
  assert.ok(Math.abs(row.amount - (loanStatus(loanRow, [part], today).schedule[24].emi - 2000)) < 0.01);
  const full = { ...part, amountInr: loanStatus(loanRow, [], today).schedule[24].emi };
  assert.equal(dues({ items: [loanRow], expenses: [full] }, today - DAY, today + DAY, today).find((d) => d.key === "loan:kia:25").status, "PAID");
});
