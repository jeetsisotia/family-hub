import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  SPLIT_MODES, CHALLENGE_KINDS, BRIEF_SECTIONS, splitNames, splitDetails, splitShares,
  splitBalances, splitSettlements, settlementOverview, goalStatus, contributionFields,
  challengeStatus, noSpendStatus, familyTimeline, weeklyBrief, documentExpiry,
  coordinationPlan, withCoordinationDocuments,
} from "../../web/coordination-tools.mjs";

process.env.TZ = "Asia/Kolkata";
const at = (month, day, hour = 12) => new Date(2026, month - 1, day, hour).getTime();
const now = at(11, 27), people = ["Asha", "Ravi", "Dadi"];
const base = (items = [], extra = {}) => ({ user: { uid: "asha", name: "Asha" }, familyId: "family-a", space: "all", now, items,
  members: people.map((name) => ({ uid: name.toLowerCase(), name, status: "ACTIVE" })), expenses: [], tasks: [], events: [], ...extra });
const split = (id, amountInr, paidBy, extra = {}) => ({ id, type: "settle", amountInr, paidBy, splitMode: "Equally", splitWith: "", _private: false, ...extra });
const selector = (row) => ({ id: row.id, private: !!row._private });
function apply(state, plan) {
  let result = structuredClone(state);
  for (const mutation of plan.mutations) {
    const old = result.items.find((row) => row.id === mutation.id && !!row._private === mutation.private);
    result = withCoordinationDocuments(result, [{ ...mutation, data: mutation.op === "update" ? { ...old, ...mutation.data } : mutation.data }]);
  }
  return result;
}
function paymentIntent(state, changes = {}) {
  const overview = settlementOverview(state, { private: false });
  return { kind: "settlement", private: false, group: "", ...overview.suggestions[0], expectedAmount: overview.suggestions[0]?.amount,
    anchor: overview.anchor, operationId: "settlement_00001", ...changes };
}

test("native SplitTest fixtures preserve exact equal, selected, amount, percentage and share allocations", () => {
  assert.deepEqual(splitShares(split("equal", 100, "Asha"), people), { Asha: 33.34, Ravi: 33.33, Dadi: 33.33 });
  assert.deepEqual(splitShares(split("chosen", 90, "Asha", { splitWith: "asha, ravi" }), people), { Asha: 45, Ravi: 45 });
  assert.deepEqual(splitShares(split("exact", 800, "Ravi", { splitMode: "Exact amounts", splitDetail: "Asha 500, Ravi: 300" }), people), { Asha: 500, Ravi: 300 });
  assert.equal(splitShares(split("bad", 800, "Ravi", { splitMode: "Exact amounts", splitDetail: "Asha 500, Ravi 200" }), people), null);
  assert.deepEqual(splitShares(split("percent", 1000, "Asha", { splitMode: "Percentages", splitDetail: "Asha 60%, Ravi 40%" }), people), { Asha: 600, Ravi: 400 });
  assert.equal(splitShares(split("percent", 1000, "Asha", { splitMode: "Percentages", splitDetail: "Asha 60, Ravi 30" }), people), null);
  assert.deepEqual(splitShares(split("share", 300, "Asha", { splitMode: "Shares", splitDetail: "Asha 2, Ravi 1" }), people), { Asha: 200, Ravi: 100 });
  assert.deepEqual(splitDetails("Asha ₹1,200, Ravi=300.50"), { Asha: 1200, Ravi: 300.5 });
  assert.deepEqual(splitNames("asha, Ravi and dadi", people), people);
});

test("native balances settle to zero and repayment totals do not masquerade as shared spending", () => {
  const records = [split("a", 300, "Asha"), split("b", 150, "Ravi", { splitWith: "Ravi, Dadi" })];
  const before = splitBalances(records, people);
  assert.deepEqual(before.net, { Asha: 200, Ravi: -25, Dadi: -175 });
  assert.equal(before.total, 450);
  const suggestions = splitSettlements(before.net);
  assert.deepEqual(suggestions, [{ from: "Dadi", to: "Asha", amount: 175 }, { from: "Ravi", to: "Asha", amount: 25 }]);
  const payments = suggestions.map((entry, index) => split(`p${index}`, entry.amount, entry.from,
    { isPayment: true, splitWith: entry.to, splitMode: "Exact amounts", splitDetail: `${entry.to} ${entry.amount}` }));
  const after = splitBalances([...records, ...payments], people);
  assert.deepEqual(after.net, {});
  assert.equal(after.sharedCost, 450);
  assert.equal(after.repayments, 200);
  assert.deepEqual(splitBalances([split("bad", 10, "")], people).skipped, ["bad"]);
});

test("malformed splits are excluded and no weighting loses a paise", () => {
  for (let cents = 1; cents <= 301; cents++) {
    const shares = splitShares(split("many", cents / 100, "Asha", { splitMode: "Shares", splitDetail: "Asha 2, Ravi 3, Dadi 5" }), people);
    assert.equal(Object.values(shares).reduce((sum, value) => sum + Math.round(value * 100), 0), cents);
  }
  assert.equal(splitShares(split("negative", 100, "Asha", { splitMode: "Shares", splitDetail: "Asha -1, Ravi 2" }), people), null);
  assert.equal(splitShares(split("unsafe", 1e25, "Asha"), people), null);
  assert.deepEqual(splitDetails("__proto__ 50, Ravi 50"), Object.fromEntries([["__proto__", 50], ["Ravi", 50]]));
});

test("scope and group filters keep colliding private/family split IDs separate", () => {
  const state = base([split("same", 90, "Asha", { trip: "Goa" }), split("same", 900, "Ravi", { _private: true, trip: "Goa" }),
    split("other", 60, "Ravi", { trip: "Delhi" }), split("closed", 999, "Dadi", { settled: true }), split("deleted", 888, "Dadi", { isDeleted: true })]);
  assert.equal(settlementOverview(state, { private: false, group: "goa" }).sharedCost, 90);
  assert.equal(settlementOverview(state, { private: true, group: "goa" }).sharedCost, 900);
  assert.equal(settlementOverview(state, { private: false }).sharedCost, 150);
  assert.deepEqual(settlementOverview(state, { private: false }).groups, ["Delhi", "Goa"]);
  assert.equal(settlementOverview({ ...state, user: { uid: "asha", name: "Asha renamed" } }, { private: false }).people.includes("Asha renamed"), false, "a profile rename must not add another split participant");
});

test("repayment writes native settle fields, an anchor revision, and no bank or expense record", () => {
  const state = base([split("a", 300, "Asha"), split("b", 150, "Ravi", { splitWith: "Ravi, Dadi" })]);
  const intent = paymentIntent(state), plan = coordinationPlan(intent, state);
  assert.equal(plan.mutations.length, 2);
  assert.ok(plan.reads.every((ref) => ref.collection === "items" && ref.private === false));
  const row = plan.mutations.find((mutation) => mutation.op === "set").data;
  assert.equal(row.type, "settle"); assert.equal(row.isPayment, true); assert.equal(row.settled, false);
  assert.equal(row.paidBy, "Dadi"); assert.equal(row.splitWith, "Asha"); assert.equal(row.splitMode, "Exact amounts");
  assert.equal(row.splitDetail, "Asha 175.00"); assert.equal(row.createdByUid, "asha");
  assert.equal(plan.mutations[0].data._settlementRevision, 1);
  const after = apply(state, plan);
  assert.deepEqual(settlementOverview(after, { private: false }).suggestions, [{ from: "Ravi", to: "Asha", amount: 25 }]);
  assert.equal(coordinationPlan(intent, after).alreadyRecorded, true);
  assert.equal(coordinationPlan(intent, after).mutations.length, 0);
});

test("concurrent repayments, stale amounts, deletion and mismatched operation references fail closed", () => {
  const state = base([split("a", 300, "Asha")]), first = paymentIntent(state), second = { ...first, operationId: "settlement_00002" };
  const committed = apply(state, coordinationPlan(first, state));
  assert.throws(() => coordinationPlan(second, committed), /balances changed/);
  const edited = withCoordinationDocuments(state, [{ collection: "items", id: "a", private: false, data: { ...state.items[0], amountInr: 600 } }]);
  assert.throws(() => coordinationPlan(first, edited), /amount changed/);
  assert.throws(() => coordinationPlan({ ...first, amount: first.amount + 1 }, state), /amount changed/);
  assert.throws(() => coordinationPlan({ ...first, amount: 1 }, committed), /already used/);
  const removed = withCoordinationDocuments(state, [{ collection: "items", id: "a", private: false, data: null }]);
  assert.throws(() => coordinationPlan(first, removed), /balances changed/);
  assert.throws(() => coordinationPlan({ ...first, private: "false" }, state), /unavailable/);
});

test("a partial repayment lowers only its real scope and retains native group identity", () => {
  const shared = split("a", 300, "Asha", { trip: "Trip" }), state = base([shared, { ...shared, _private: true }]);
  const overview = settlementOverview(state, { private: false, group: "Trip" });
  const intent = { ...paymentIntent(state), group: "Trip", amount: 25, expectedAmount: 100, anchor: overview.anchor };
  const after = apply(state, coordinationPlan(intent, state));
  assert.equal(settlementOverview(after, { private: false, group: "Trip" }).net.Ravi, -75);
  assert.equal(settlementOverview(after, { private: true, group: "Trip" }).net.Ravi, -100);
  assert.equal(after.items.find((row) => row.isPayment).trip, "Trip");
});

test("goals use native target, completion, contribution and capped withdrawal semantics", () => {
  const goal = { id: "g", type: "goal", _private: true, amountInr: 1000, savedInr: 900, targetMillis: at(12, 27),
    contributions: [{ at: now - 1, by: "Ravi", amount: 100, note: "", extraNativeField: "keep" }] };
  const fields = contributionFields(goal, { at: now, by: "Asha", amount: 100, note: "Saved" });
  assert.equal(fields.savedInr, 1000); assert.equal(fields.done, true); assert.equal(fields.completedAt, now);
  assert.equal(fields.contributions[1].extraNativeField, "keep");
  const reached = { ...goal, ...fields }, withdrawn = contributionFields(reached, { at: now + 1, by: "Asha", amount: -2000 });
  assert.equal(withdrawn.savedInr, 0); assert.equal(Object.hasOwn(withdrawn, "done"), false, "Android retains its completion marker after a withdrawal");
  assert.equal(withdrawn.contributions[0].amount, -2000);
  assert.equal(goalStatus(reached, now).monthlyNeeded, null);
  assert.equal(goalStatus(goal, now).remaining, 100);
});

test("contribution plans preserve unknown fields and both scopes while preventing double recording", () => {
  const goal = { id: "g", type: "goal", _private: true, amountInr: 100, savedInr: 20, ownerUid: "owner", futureField: { value: true } };
  const state = base([goal, { ...goal, _private: false, savedInr: 999 }]);
  const intent = { kind: "contribution", record: selector(goal), operationId: "contribution_00001", amount: "25.50", note: "Weekly" };
  const plan = coordinationPlan(intent, state), after = apply(state, plan);
  assert.equal(after.items.find((row) => row._private).savedInr, 45.5);
  assert.equal(after.items.find((row) => !row._private).savedInr, 999);
  assert.equal(plan.mutations[0].data.ownerUid, undefined);
  assert.deepEqual(after.items.find((row) => row._private).futureField, { value: true });
  assert.equal(coordinationPlan(intent, after).alreadyRecorded, true);
  assert.throws(() => coordinationPlan({ ...intent, amount: "" }, state), /Enter the amount/);
  assert.throws(() => coordinationPlan({ ...intent, amount: .001 }, state), /decimal places/);
  const gone = withCoordinationDocuments(state, [{ collection: "items", ...selector(goal), data: null }]);
  assert.throws(() => coordinationPlan(intent, gone), /removed/);
  const switched = withCoordinationDocuments(state, [{ collection: "items", ...selector(goal), data: { type: "note" } }]);
  assert.throws(() => coordinationPlan(intent, switched), /no longer/);
});

test("goal archive/restore retains the actual savings history and restores contribution eligibility", () => {
  const goal = { id: "g", type: "goal", _private: true, savedInr: 50, contributions: [{ at: now, by: "Asha", amount: 50 }] };
  const archived = apply(base([goal]), coordinationPlan({ kind: "goal-archive", record: selector(goal), archived: true, expectedArchived: false }, base([goal])));
  assert.equal(archived.items[0].savedInr, 50); assert.equal(archived.items[0].contributions.length, 1);
  assert.throws(() => coordinationPlan({ kind: "contribution", record: selector(goal), amount: 1, operationId: "contribution_archive" }, archived), /Restore/);
  const restored = apply(archived, coordinationPlan({ kind: "goal-archive", record: selector(goal), archived: false, expectedArchived: true }, archived));
  assert.equal(restored.items[0].archived, false);
});

test("native Phase3 challenge fixtures match 52-week targets and daily progress", () => {
  const weekly = { id: "w", type: "challenge", kind: "52-week challenge", stepInr: 10, startMillis: at(11, 2) };
  const status = challengeStatus(weekly, [], at(11, 27));
  assert.equal(status.target, 13780); assert.equal(status.step, 4); assert.equal(status.dueSoFar, 100); assert.equal(status.versusPlan, -100);
  assert.equal(challengeStatus(weekly, [], at(11, 2)).step, 1);
  assert.equal(challengeStatus(weekly, [], at(11, 9)).step, 2);
  assert.equal(challengeStatus(weekly, [], at(10, 30)).step, 0);
  const daily = { type: "challenge", kind: "Same amount every day", stepInr: 50, length: 30, startMillis: at(11, 2), savedInr: 300 };
  const dailyStatus = challengeStatus(daily, [], at(11, 7));
  assert.equal(dailyStatus.step, 6); assert.equal(dailyStatus.target, 1500); assert.equal(dailyStatus.versusPlan, 0);
  assert.equal(challengeStatus(daily, [], at(12, 2)).finished, true);
  assert.equal(challengeStatus(daily, [], at(11, 30)).finished, false);
  const plan = coordinationPlan({ kind: "contribution", record: { id: "w", private: false }, operationId: "challenge_save001", amount: 100 }, base([weekly]));
  assert.equal(plan.mutations[0].data.amountInr, 13780); assert.equal(plan.mutations[0].data.savedInr, 100);
});

test("no-spend counts only native spending predicates in the challenge's scope", () => {
  const challenge = { id: "n", type: "challenge", kind: "No-spend days", length: 10, startMillis: at(11, 2), _private: true };
  const expenses = [3, 6].map((day) => ({ type: "EXPENSE", dateMillis: at(11, day), amountInr: 100, _private: true }));
  expenses.push({ type: "EXPENSE", dateMillis: at(11, 7), amountInr: 1000, _private: false },
    ...["TRANSFER", "CARD_PAYMENT", "INCOME"].map((type) => ({ type, dateMillis: at(11, 8), amountInr: 100, _private: true })),
    { type: "BILL", isPaid: false, dateMillis: at(11, 8), amountInr: 100, _private: true });
  assert.deepEqual(noSpendStatus(challenge, expenses, at(11, 8)), { days: 5, goal: 10, streak: 2, spentDays: 2 });
  assert.equal(noSpendStatus(challenge, expenses, at(12, 25)).days, 8);
  assert.equal(noSpendStatus(challenge, expenses, at(11, 1)).days, 0);
  expenses.push({ type: "EXPENSE", dateMillis: at(11, 8), amountInr: 100, refundAmount: 100, _private: true });
  assert.equal(noSpendStatus(challenge, expenses, at(11, 8)).streak, 0, "Native counts a day with a purchase even when fully refunded");
  assert.throws(() => coordinationPlan({ kind: "contribution", record: selector(challenge), operationId: "nospend_save001", amount: 10 }, base([challenge])), /calculated/);
});

test("calendar-day challenge arithmetic does not lose a day at a daylight-saving boundary", () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = "America/New_York";
    const start = new Date(2026, 2, 7, 12).getTime(), today = new Date(2026, 2, 9, 12).getTime();
    const row = { kind: "No-spend days", startMillis: start, length: 4 };
    assert.equal(challengeStatus(row, [], today).step, 3);
    assert.equal(noSpendStatus(row, [], today).days, 3);
  } finally { process.env.TZ = previous; }
});

test("family timeline excludes private/sensitive/deleted records, secrets and guessed timestamps", () => {
  const state = base([
    { id: "document", type: "document", title: "Passport", category: "Travel", number: "secret-number", notes: "secret-note", createdAt: now - 1 },
    { id: "health", type: "health", title: "private diagnosis", createdAt: now - 1 },
    { id: "hidden", type: "document", title: "private doc", visibility: "Only me", createdAt: now - 1 },
    { id: "private", type: "document", title: "personal title", _private: true, createdAt: now - 1 },
    { id: "missing", type: "reminder", title: "unknown time" },
    { id: "deleted", type: "document", title: "removed", isDeleted: true, done: true, completedAt: now - 1 },
  ], { tasks: [{ id: "t", title: "Groceries", createdAt: now - 600000, updatedAt: now - 500000, completedAt: now - 1000, isCompleted: true, completedByUid: "ravi" }],
    expenses: [{ id: "future", title: "Future", amountInr: 10, createdAt: now + 600000 }] });
  const entries = familyTimeline(state);
  assert.equal(entries.length, 3);
  assert.equal(entries.find((entry) => entry.title === "Passport").detail, "Travel");
  assert.equal(entries.find((entry) => entry.action === "completed").who, "Ravi");
  assert.doesNotMatch(JSON.stringify(entries), /secret-|private doc|private diagnosis|personal title|unknown time|removed|Future/);
  assert.deepEqual(familyTimeline({ ...state, space: "personal" }), []);
  assert.equal(familyTimeline(state, { kind: "Tasks", who: "ravi" }).length, 1);
});

test("weekly brief uses real recurring events, deadlines and separately scoped money", () => {
  const state = base([
    { id: "doc", type: "document", title: "Permit", expiryMillis: at(11, 29) },
    { id: "maint", type: "vehicle", title: "Car", serviceDueMillis: at(11, 26) },
  ], { family: { monthlyBudget: 1000 }, events: [
    { id: "repeat", title: "Meeting", startTimeMillis: at(10, 27), time: "10:00", endTime: "11:00", recurrence: "MONTHLY" },
    { id: "clash", title: "Call", startTimeMillis: at(11, 27), time: "10:30", endTime: "11:30" },
  ], tasks: [{ id: "t", title: "Book service", dueDateMillis: at(11, 28), type: "TASK" }, { id: "s", title: "Milk", type: "SHOPPING" }],
  expenses: [{ type: "EXPENSE", amountInr: 200, refundAmount: 25, dateMillis: at(11, 20), category: "Home" },
    { type: "INCOME", isRefund: true, amountInr: 25, dateMillis: at(11, 21) },
    { type: "EXPENSE", amountInr: 300, _private: true, dateMillis: at(11, 20) },
    { type: "TRANSFER", amountInr: 9000, dateMillis: at(11, 20) }] });
  const brief = weeklyBrief(state);
  assert.equal(brief.eventCount, 2); assert.equal(brief.conflicts, 1);
  assert.equal(brief.tasks.open, 1); assert.equal(brief.tasks.shopping, 1); assert.equal(brief.tasks.due.length, 1);
  assert.equal(brief.documents.soon, 1); assert.equal(brief.maintenance[0].overdue, true);
  assert.equal(brief.money.find((row) => !row.private).spent, 150);
  assert.equal(brief.money.find((row) => !row.private).budget, 1000);
  assert.equal(brief.money.find((row) => row.private).spent, 300);
  assert.equal(brief.money.find((row) => row.private).budget, null);
  assert.equal(weeklyBrief({ ...state, space: "personal" }).eventCount, 0);
  assert.equal(documentExpiry({ expiryMillis: at(11, 1), renewalStatus: "Renewed" }, now).status, "Renewed");
});

test("native mode/kind/brief definitions remain a paired feature contract", () => {
  const read = (path) => readFileSync(new URL(`../../app/src/main/java/com/familyhub/app/${path}`, import.meta.url), "utf8");
  const splitSource = read("money/Split.kt"), challengeSource = read("money/Challenges.kt"), briefSource = read("family/Phase4Logic.kt");
  for (const value of SPLIT_MODES) assert.ok(splitSource.includes(`"${value}"`), value);
  for (const value of CHALLENGE_KINDS) assert.ok(challengeSource.includes(`"${value}"`), value);
  for (const value of BRIEF_SECTIONS) assert.ok(briefSource.includes(`"${value}"`), value);
  assert.equal(SPLIT_MODES.length, [...splitSource.matchAll(/const val (?:EQUAL|EXACT|PERCENT|SHARES) =/g)].length);
  assert.equal(CHALLENGE_KINDS.length, [...challengeSource.matchAll(/const val (?:WEEK52|DAILY|WEEKLY|NO_SPEND) =/g)].length);
});
