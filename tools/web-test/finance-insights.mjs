import assert from "node:assert/strict";
import test from "node:test";
import { financialHealth, subscriptionReview, insightTotals, budgetLines, recurringSuggestions, recurringKey, recurringFingerprint,
  payeeKey, financeInsightsPlan, withFinanceInsightsDocuments, budgetRecordId, recurringRecordId, budgetFingerprint } from "../../web/finance-insights.mjs";
import { dateMillis, DAY } from "../../web/finance-tools.mjs";

const at = dateMillis, now = at("2026-11-10"), user = { uid: "alice", name: "Alice" };
const base = (changes = {}) => ({ user, familyId: "family", now, items: [], expenses: [], ...changes });
const spend = (id, date, amount = 649, changes = {}) => ({ id, type: "EXPENSE", title: "Netflix", category: "Entertainment", dateMillis: typeof date === "string" ? at(date) : date, amountInr: amount, ...changes });
const monthly = (privateScope = false) => ["2026-08-01", "2026-09-01", "2026-10-01"].map((date, index) => spend(`tx${index}`, date, 649, { _private: privateScope }));
const stateWithPattern = (privateScope = false) => base({ expenses: monthly(privateScope) });
const select = (row) => ({ id: row.id, private: row._private === true });
const budgetIntent = (changes = {}) => ({ kind: "budget", private: false, category: "Food", amount: "1200", period: "Monthly", operationId: "budget_operation_01", ...changes });
function recurringIntent(state, changes = {}) {
  const suggestion = recurringSuggestions(state)[0];
  assert.ok(suggestion);
  return { kind: "recurring", private: suggestion._private, key: suggestion.key, expected: recurringFingerprint(suggestion, state), title: "Netflix", amount: 649,
    frequency: suggestion.frequency.key, nextMillis: suggestion.nextMillis, operationId: "recurring_operation_01", ...changes };
}
function apply(state, plan) {
  return withFinanceInsightsDocuments(state, plan.mutations.map((change) => {
    const original = state[change.collection].find((row) => row.id === change.id && !!row._private === change.private);
    assert.ok(change.op === "set" ? !original : !!original);
    return { ...change, data: change.op === "update" ? { ...original, ...change.data } : change.data };
  }));
}

test("FinHealth native fixture: 86 score, 150k net worth, three-month reserve and 768 subscriptions", () => {
  const expenses = ["08", "09", "10"].flatMap((month) => [spend(`spend${month}`, `2026-${month}-01`, 40000, { title: "Monthly spending" }),
    spend(`income${month}`, `2026-${month}-02`, 100000, { type: "INCOME", title: "Salary" })]);
  expenses.push(spend("spotify", "2026-11-03", 119, { title: "Spotify India" }));
  const state = base({ expenses, items: [
    { id: "a1", type: "account", title: "Savings", openingBalance: 120000, openingDateMillis: at("2026-11-01") },
    { id: "g1", type: "goal", title: "Car", savedInr: 30000 },
    { id: "s1", type: "subscription", title: "Netflix", amountInr: 649, cycle: "Monthly", createdAt: at("2026-05-01") },
    { id: "s2", type: "subscription", title: "Spotify", amountInr: 119, cycle: "Monthly", createdAt: at("2026-05-01") }
  ] });
  const result = financialHealth(state, { monthlyBudget: 50000 });
  assert.equal(result.score, 86); assert.equal(result.maxKnown, 90); assert.equal(result.netWorth, 150000); assert.equal(result.usualSpend, 40000); assert.equal(result.usualIncome, 100000);
  assert.equal(result.liquid, 120000); assert.equal(result.emergencyTarget, 240000); assert.equal(result.emergencyMonths, 3); assert.equal(result.monthlyToTarget12, 10000);
  assert.deepEqual(result.parts.map((part) => [part.points, part.known]), [[30, true], [12, true], [20, true], [15, true], [0, false]]);
  assert.equal(result.subscriptions.monthly, 768); assert.deepEqual(result.subscriptions.noRecentPayment.map((row) => row.title), ["Netflix"]);
});

test("health leaves missing components unknown and excludes a partial first recorded month", () => {
  const empty = financialHealth(base()); assert.equal(empty.score, null); assert.equal(empty.netWorthKnown, false); assert.equal(empty.emergencyKnown, false);
  assert.ok(empty.parts.every((part) => !part.known));
  const partial = financialHealth(base({ expenses: [spend("late", "2026-10-15", 200), spend("now", "2026-11-01", 300)] }));
  assert.equal(partial.months.length, 0); assert.equal(partial.usualSpend, 0);
});

test("invalid loan schedules do not pretend debt-load or net-worth estimates are reliable", () => {
  const state = base({ expenses: [spend("salary", "2026-10-01", 50000, { type: "INCOME" })], items: [
    { id: "account", type: "account", openingBalance: 2000 }, { id: "loan", type: "loan", title: "Incomplete loan", principal: 500000, interestRate: 12, tenureMonths: 12, emiAmount: 100 }
  ] });
  const result = financialHealth(state);
  assert.ok(result.warnings.length); assert.equal(result.parts.find((row) => row.label === "Debt load").known, false); assert.equal(result.netWorthKnown, false);
});

test("Ledger totals use whole paise, paid dues and native merged/standalone refund semantics", () => {
  const expenses = [spend("a", now, .1, { category: "Food" }), spend("b", now, .2, { category: "Food" }), spend("refunded", now, 100, { refundAmount: 20, category: "Food" }),
    spend("refund", now, 10, { type: "INCOME", isRefund: true }), spend("merged-refund", now, 20, { type: "INCOME", isRefund: true, refundOf: "refunded" }),
    spend("due", now, 50, { type: "BILL", isPaid: false }), spend("paid", now, 30, { type: "EMI", isPaid: true, category: "Loan" }),
    spend("income", now, 200, { type: "INCOME" }), spend("saving", now, 5, { type: "SAVING" }), spend("move", now, 500, { type: "TRANSFER" }),
    spend("card", now, 500, { type: "CARD_PAYMENT" }), spend("deleted", now, 999, { isDeleted: true }), spend("hidden", now, 999, { notExpense: true })];
  const result = insightTotals(expenses, now, now);
  assert.equal(result.gross, 11030); assert.equal(result.refunds, 1000); assert.equal(result.spent, 10030); assert.equal(result.income, 20000); assert.equal(result.saved, 500);
  assert.deepEqual(result.byCategory, [["Food", 8030], ["Loan", 3000]]);
  assert.throws(() => insightTotals([spend("huge", now, 1e100)], now, now), /supported range/);
});

test("BudgetPlan native category normalization, yearly limits and Only me member spending agree", () => {
  const state = base({ items: [{ id: "family", type: "budget_limit", category: "Food", amountInr: 1200, period: "Monthly" },
    { id: "private", type: "budget_limit", category: " food ", amountInr: 12000, period: "Yearly", _private: true }],
  expenses: [spend("one", now, 800, { category: "FOOD", memberUid: "alice" }), spend("two", now, 200, { category: "Food", memberUid: "bob" }),
    spend("private", now, 100, { category: "food", _private: true }), spend("refund", now, 20, { type: "INCOME", isRefund: true, category: "Food" })] });
  const rows = budgetLines(state), family = rows.find((row) => !row.mine), mine = rows.find((row) => row.mine);
  assert.equal(family.planned, 1200); assert.equal(family.actual, 1100); assert.equal(family.state, "NEAR");
  assert.equal(mine.planned, 1000); assert.equal(mine.actual, 900); assert.equal(mine.remaining, 100);
  const familyView = budgetLines({ ...state, items: state.items.filter((row) => !row._private), expenses: state.expenses.filter((row) => !row._private) });
  assert.equal(familyView[0].actual, 1000);
});

test("subscription checks respect privacy, pause/cancel status and missing creation dates", () => {
  const items = [
    { id: "a", type: "subscription", title: "Netflix", amountInr: 649, createdAt: at("2026-01-01") },
    { id: "b", type: "subscription", title: "Unknown date", amountInr: 100 },
    { id: "c", type: "subscription", title: "Paused", amountInr: 999, status: "Paused" },
    { id: "d", type: "subscription", title: "Cancelled", amountInr: 999, status: "Cancelled" },
    { id: "e", type: "subscription", title: "Weekly", amountInr: 12, cycle: "Weekly", createdAt: now }
  ];
  const result = subscriptionReview(items, [spend("private", now, 649, { _private: true })], now);
  assert.equal(result.active, 3); assert.equal(result.monthly, 801); assert.deepEqual(result.noRecentPayment.map((row) => row.id), ["a"]);
  assert.equal(result.rows.find((row) => row.id === "b").known, false);
});

test("recurring native payee keys, median amounts, intervals and confidence agree", () => {
  assert.equal(payeeKey("UPI/NETFLIX.COM/12345"), "netflix com"); assert.equal(payeeKey("Payment to Netflix via UPI"), "netflix");
  const result = recurringSuggestions(stateWithPattern()); assert.equal(result.length, 1);
  assert.equal(result[0].key, "netflix|MONTHLY"); assert.equal(result[0].frequency.label, "Monthly"); assert.equal(result[0].count, 3); assert.equal(result[0].amount, 649);
  assert.ok(Math.abs(result[0].confidence - .95) < 1e-12); assert.equal(result[0].nextMillis, at("2026-10-01") + 30 * DAY);
});

test("all four native recurrence thresholds work and same-day duplicates never establish a pattern", () => {
  for (const [frequency, days, count] of [["WEEKLY", 7, 4], ["MONTHLY", 30, 3], ["QUARTERLY", 91, 3], ["YEARLY", 365, 2]]) {
    const expenses = Array.from({ length: count }, (_, index) => spend(`pattern${index}`, now - (count - index) * days * DAY));
    assert.equal(recurringSuggestions(base({ expenses }))[0].frequency.key, frequency);
    assert.equal(recurringSuggestions(base({ expenses: expenses.slice(1) })).length, 0);
  }
  assert.equal(recurringSuggestions(base({ expenses: Array.from({ length: 5 }, (_, index) => spend(`duplicate${index}`, now)) })).length, 0);
});

test("private/shared records with colliding IDs never combine recurring evidence or suppress one another", () => {
  const insufficient = base({ expenses: [...monthly().slice(0, 2), monthly(true)[2]] }); assert.equal(recurringSuggestions(insufficient).length, 0);
  const all = base({ expenses: [...monthly(), ...monthly(true)], items: [{ id: "native", type: "subscription", title: "Netflix" }] });
  const found = recurringSuggestions(all); assert.equal(found.length, 1); assert.equal(found[0]._private, true);
  const dismissed = new Set(["family:netflix|MONTHLY"]); assert.equal(recurringSuggestions({ ...all, items: [] }, { dismissed }).length, 1);
  assert.equal(recurringKey(found[0]), "private:netflix|MONTHLY");
});

test("outlier payments, deleted rows, movements and unpaid bills do not manufacture patterns", () => {
  const state = stateWithPattern(); state.expenses.push(spend("outlier", "2026-11-01", 5000));
  assert.equal(recurringSuggestions(state)[0].count, 3);
  for (const changes of [{ isDeleted: true }, { type: "BILL", isPaid: false }, { type: "TRANSFER" }, { notExpense: true }]) {
    assert.equal(recurringSuggestions(base({ expenses: monthly().map((row) => ({ ...row, ...changes })) })).length, 0);
  }
});

test("budget create plans use native fields, deterministic per-category scope IDs and retry safely", () => {
  const state = base(), intent = budgetIntent(), plan = financeInsightsPlan(intent, state), change = plan.mutations[0];
  assert.deepEqual(plan.reads, [{ collection: "items", id: budgetRecordId("Food"), private: false }]);
  assert.equal(change.recordType, "budget_limit"); assert.equal(change.data.amountInr, 1200); assert.equal(change.data.createdByUid, "alice"); assert.equal(change.createOnly, true);
  assert.equal(change.data.period, "Monthly"); assert.equal(change.data.type, "budget_limit");
  const retried = financeInsightsPlan(intent, apply(state, plan)); assert.equal(retried.alreadyRecorded, true); assert.equal(retried.mutations.length, 0);
  const privatePlan = financeInsightsPlan(budgetIntent({ private: true }), base({ familyId: "" })); assert.equal(privatePlan.reads[0].private, true);
});

test("editing a budget preserves original audit fields and rejects stale changes or privacy moves", () => {
  const row = { id: "legacy", type: "budget_limit", category: "Food", amountInr: 1000, period: "Monthly", updatedAt: 1, createdByUid: "bob", custom: "keep" };
  const state = base({ items: [row] }), intent = budgetIntent({ record: select(row), expected: budgetFingerprint(row), amount: 2000 });
  const plan = financeInsightsPlan(intent, state), result = apply(state, plan).items[0];
  assert.equal(plan.mutations[0].op, "update"); assert.equal(result.createdByUid, "bob"); assert.equal(result.custom, "keep"); assert.equal(result.amountInr, 2000);
  assert.throws(() => financeInsightsPlan(intent, { ...state, items: [{ ...row, amountInr: 3000 }] }), /changed/);
  assert.throws(() => financeInsightsPlan({ ...intent, private: true }, state), /privacy space/);
  assert.throws(() => financeInsightsPlan(intent, { ...state, items: [] }), /removed/);
});

test("budget saves cannot overwrite another category/type, resurrect tombstones or silently duplicate legacy limits", () => {
  const id = budgetRecordId("Food");
  for (const row of [{ id, type: "goal", title: "Goal" }, { id, type: "budget_limit", category: "Different" }, { id, type: "budget_limit", category: "Food", isDeleted: true }]) {
    assert.throws(() => financeInsightsPlan(budgetIntent(), base({ items: [row] })), /changed|deleted/);
  }
  assert.throws(() => financeInsightsPlan(budgetIntent(), base({ items: [{ id: "random-native-id", type: "budget_limit", category: " food ", amountInr: 500 }] })), /already exists/);
  for (const value of [0, -1, NaN, Infinity, .001]) assert.throws(() => financeInsightsPlan(budgetIntent({ amount: value }), base()), /amount/);
});

test("recurring subscriptions verify all source reads and write only a native subscription", () => {
  const state = stateWithPattern(), intent = recurringIntent(state), plan = financeInsightsPlan(intent, state), change = plan.mutations[0];
  assert.equal(plan.mutations.length, 1); assert.equal(change.collection, "items"); assert.equal(change.data.type, "subscription"); assert.equal(change.recordType, "subscription");
  assert.equal(change.data.cycle, "Monthly"); assert.equal(change.data.amountInr, 649); assert.equal(change.data.sourceKey, "recurring:netflix|MONTHLY");
  assert.equal(change.data.renewalMillis, intent.nextMillis); assert.equal(change.createOnly, true);
  assert.deepEqual(plan.reads.filter((ref) => ref.collection === "expenses").map((ref) => ref.id).sort(), ["tx0", "tx1", "tx2"]);
  const retried = financeInsightsPlan(intent, apply(state, plan)); assert.equal(retried.alreadyRecorded, true); assert.equal(retried.mutations.length, 0);
});

test("weekly confirmation uses native Tasks reminder fields and preserves source privacy", () => {
  const state = base({ familyId: "", expenses: Array.from({ length: 4 }, (_, index) => spend(`weekly${index}`, now - (4 - index) * 7 * DAY, 100, { _private: true })) });
  const intent = recurringIntent(state, { amount: 100 }), plan = financeInsightsPlan(intent, state), change = plan.mutations[0];
  assert.equal(change.data.type, "reminder"); assert.equal(change.recordType, "reminder"); assert.equal(change.private, true); assert.equal(change.data.repeat, "Weekly");
  assert.equal(change.data.done, false); assert.equal(change.data.time, ""); assert.equal(change.data.amountInr, undefined); assert.equal(change.data.dateMillis, intent.nextMillis);
  assert.ok(plan.reads.every((ref) => ref.private)); assert.throws(() => financeInsightsPlan({ ...intent, private: false }, state), /family/);
});

test("changed transaction reads cannot silently reapprove a recurring suggestion", () => {
  const state = stateWithPattern(), intent = recurringIntent(state);
  const updated = withFinanceInsightsDocuments(state, [{ collection: "expenses", id: "tx1", private: false, data: { ...state.expenses[1], amountInr: 660 } }]);
  assert.throws(() => financeInsightsPlan(intent, updated), /source payments changed/);
  const deleted = withFinanceInsightsDocuments(state, [{ collection: "expenses", id: "tx1", private: false, data: null }]);
  assert.throws(() => financeInsightsPlan(intent, deleted), /pattern changed/);
  const crossScope = withFinanceInsightsDocuments(state, [{ collection: "expenses", id: "tx1", private: true, data: { ...state.expenses[1], amountInr: 4000 } }]);
  assert.equal(financeInsightsPlan(intent, crossScope).mutations[0].private, false);
});

test("existing native tracking suppresses new patterns and deleted deterministic targets are never resurrected", () => {
  const state = stateWithPattern(), intent = recurringIntent(state);
  assert.throws(() => financeInsightsPlan(intent, { ...state, items: [{ id: "native", type: "subscription", title: "Netflix", sourceKey: "recurring:netflix|MONTHLY" }] }), /already tracked/);
  assert.throws(() => financeInsightsPlan(intent, { ...state, items: [{ id: recurringRecordId(intent.key), type: "subscription", sourceKey: `recurring:${intent.key}`, isDeleted: true }] }), /deleted/);
  assert.throws(() => financeInsightsPlan(intent, { ...state, items: [{ id: recurringRecordId(intent.key), type: "goal" }] }), /already in use/);
});

test("plan source identifiers, operation tokens, selected scopes and unsupported intents fail closed", () => {
  const state = stateWithPattern(), intent = recurringIntent(state);
  assert.throws(() => financeInsightsPlan({ ...intent, operationId: "../bad" }, state), /new form/);
  assert.throws(() => financeInsightsPlan({ ...intent, private: undefined }, state), /explicitly/);
  assert.throws(() => financeInsightsPlan({ ...intent, kind: "bank-transfer" }, state), /supported/);
  assert.throws(() => financeInsightsPlan(intent, { ...state, user: null }), /Sign in/);
  const invalid = stateWithPattern(); invalid.expenses[0].id = "other/path";
  assert.throws(() => financeInsightsPlan(recurringIntent(invalid), invalid), /identifier/);
});
