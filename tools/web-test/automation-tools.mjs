import assert from "node:assert/strict";
import test from "node:test";
import { AUTOMATION_TEMPLATES, AUTOMATION_TRIGGERS, normalizeAutomationRule, automationItems, automationMatches, automationDailyDue, automationNextOccurrence, evaluateAutomations, validateAutomationPending, withAutomationDocuments, automationPlan } from "../../web/automation-tools.mjs";
import { generatedDueId } from "../../web/finance-tools.mjs";

const DAY = 86400000, NOW = new Date(2026, 11, 1, 12).getTime();
const state = (extra = {}) => ({ user: { uid: "alice", name: "Alice" }, familyId: "family", space: "all", now: NOW, items: [], tasks: [], expenses: [], ...extra });
const rule = (id) => normalizeAutomationRule(AUTOMATION_TEMPLATES.find((row) => row.id === id));
const document = (extra = {}) => ({ id: "passport", type: "document", title: "Passport", expiryDateMillis: NOW + 20 * DAY, createdAt: NOW - 50 * DAY, _private: true, ...extra });
const pending = (data, selected = rule("tpl_docs")) => evaluateAutomations({ rules: [selected], done: new Set(), recentRuns: [] }, data)[0];
const intent = (approval) => ({ kind: "approve-automation", confirmed: true, private: true, pending: approval });
const applyPlan = (data, plan) => withAutomationDocuments(data, plan.mutations.map((mutation) => ({ ...mutation, data: mutation.data })));

test("browser templates and all four trigger boundaries match native Automations", () => {
  assert.deepEqual(Object.keys(AUTOMATION_TRIGGERS), ["RECORD_SAVED", "DUE_SOON", "OVERDUE", "DAILY"]); assert.equal(AUTOMATION_TEMPLATES.length, 7);
  assert.equal(rule("tpl_docs").withinDays, 30); assert.equal(rule("tpl_subs").askFirst, false); assert.equal(rule("tpl_policy").act, "CREATE_REMINDER"); assert.equal(rule("tpl_return").withinDays, 2); assert.equal(rule("tpl_morning").hour, 7);
  const doc = { type: "document", title: "Passport", dueMillis: NOW + 20 * DAY, amount: null, done: false, createdAt: NOW - 50 * DAY, source: "" };
  assert.equal(automationMatches(rule("tpl_docs"), doc, NOW), true);
  for (const patch of [{ dueMillis: NOW + 31 * DAY }, { done: true }, { source: "automation" }, { type: "note" }]) assert.equal(automationMatches(rule("tpl_docs"), { ...doc, ...patch }, NOW), false);
  const old = rule("tpl_overdue"), task = { ...doc, type: "TASK", dueMillis: NOW - DAY / 2 };
  assert.equal(automationMatches(old, task, NOW), false); assert.equal(automationMatches(old, { ...task, dueMillis: task.dueMillis - 1 }, NOW), true);
  const big = rule("tpl_big"), expense = { ...doc, type: "EXPENSE", amount: 10000, createdAt: NOW - 2 * DAY };
  assert.equal(automationMatches(big, expense, NOW), true); assert.equal(automationMatches(big, { ...expense, createdAt: expense.createdAt - 1 }, NOW), false); assert.equal(automationMatches(big, { ...expense, createdAt: NOW + 1 }, NOW), false);
});

test("native source fields, scope and amountInr fallback produce correct matches", () => {
  const data = state({ items: [document(), document({ id: "far", expiryDateMillis: NOW + 60 * DAY }), document({ id: "renewed", renewalStatus: "Renewed" }), document({ id: "snoozed", snoozedUntilMillis: NOW + DAY }), document({ id: "deleted", isDeleted: true }), document({ id: "family", _private: false })],
    expenses: [{ id: "current", type: "EXPENSE", amountInr: 25000, createdAt: NOW, title: "Laptop", _private: true }, { id: "legacy", amount: 12000, createdAt: NOW, title: "TV", _private: true }, { id: "zero", amountInr: 0, amount: 25000, createdAt: NOW, _private: true }, { id: "automated", source: "automation", amountInr: 25000, createdAt: NOW, _private: true }] });
  assert.equal(evaluateAutomations({ rules: [rule("tpl_docs")] }, data).length, 2);
  assert.equal(evaluateAutomations({ rules: [rule("tpl_docs")] }, { ...data, space: "personal" }).length, 1);
  assert.equal(evaluateAutomations({ rules: [rule("tpl_docs")] }, { ...data, space: "family" }).length, 1);
  assert.deepEqual(evaluateAutomations({ rules: [rule("tpl_big")] }, data).map((entry) => entry.item.title), ["Laptop", "TV"]);
});

test("matching titles and document IDs stay separate across actual source paths", () => {
  const data = state({ items: [document(), document({ _private: false }), document({ id: "second" })] });
  const proposals = evaluateAutomations({ rules: [rule("tpl_docs")] }, data);
  assert.equal(proposals.length, 3); assert.equal(new Set(proposals.map((row) => row.runKey)).size, 3);
  assert.equal(new Set(proposals.map((row) => automationPlan(intent(row), data).mutations[0].id)).size, 3);
});

test("return-window templates ignore delivery alerts and terminal order states", () => {
  const order = { id: "shoes", type: "order", title: "Shoes", amount: 1200, deliveryMillis: NOW + DAY, returnByMillis: NOW + 2 * DAY, status: "Delivered", _private: true }, data = state({ items: [order] });
  const approvals = evaluateAutomations({ rules: [rule("tpl_return")] }, data);
  assert.equal(approvals.length, 1); assert.equal(approvals[0].item.title, "Return Shoes"); assert.equal(approvals[0].item.amount, 1200);
  for (const status of ["Returned", "Refunded", "Cancelled"]) {
    const changed = { ...data, items: [{ ...order, status }] }; assert.equal(pending(changed, rule("tpl_return")), undefined); assert.throws(() => automationPlan(intent(approvals[0]), changed), /changed|matches/);
  }
  assert.equal(pending(state({ items: [{ ...order, returnByMillis: null }] }), rule("tpl_return")), undefined);
});

test("hourly budget includes queued approvals and daily summaries; checks never write", () => {
  const data = state({ items: Array.from({ length: 40 }, (_, i) => document({ id: `doc-${i}` })) });
  const queued = evaluateAutomations({ rules: [rule("tpl_docs"), rule("tpl_morning")], recentRuns: Array(15).fill(NOW - 1000) }, data);
  assert.equal(queued.length, 5); assert.equal(data.items.length, 40);
  assert.equal(evaluateAutomations({ rules: [rule("tpl_docs")], recentRuns: Array(20).fill(NOW - 1000) }, data).length, 0);
  assert.equal(evaluateAutomations({ rules: [rule("tpl_docs")], recentRuns: Array(20).fill(NOW - 3600000) }, data).length, 20);
  assert.equal(evaluateAutomations({ rules: [rule("tpl_docs")], done: new Set(queued.map((row) => row.runKey)), recentRuns: Array(19).fill(NOW) }, data).length, 1);
  assert.equal(evaluateAutomations({ rules: [rule("tpl_docs")], paused: true }, data).length, 0);
  assert.equal(evaluateAutomations({ rules: [rule("tpl_docs")], pending: Array(100) }, data).length, 0);
});

test("daily rules run after their hour once per native day and never create cloud records", () => {
  const daily = rule("tpl_morning"), day = Math.trunc(NOW / DAY);
  assert.equal(automationDailyDue(daily, null, NOW, 6), false); assert.equal(automationDailyDue(daily, null, NOW, 7), true); assert.equal(automationDailyDue(daily, day, NOW, 9), false);
  const data = state({ tasks: [{ id: "today", type: "TASK", title: "Check school bag", dueDateMillis: NOW, _private: true }] }), approval = pending(data, daily);
  assert.match(approval.item.title, /Due today: Check school bag/); assert.equal(approval.rule.act, "ADD_TO_PLANNER");
  assert.throws(() => automationPlan(intent(approval), data), /remain local/);
  assert.throws(() => validateAutomationPending(approval, { ...data, now: NOW + DAY }), /changed|matches/);
  assert.equal(evaluateAutomations({ rules: [daily], lastDaily: { tpl_morning: day } }, data).length, 0);
});

test("calendar recurrences preserve month-end, leap years and native custom intervals", () => {
  const at = (year, month, day) => new Date(year, month - 1, day, 12).getTime();
  assert.equal(automationNextOccurrence(at(2026, 1, 31), "Monthly", at(2026, 2, 1)), at(2026, 2, 28));
  assert.equal(automationNextOccurrence(at(2026, 1, 31), "Monthly", at(2026, 3, 2)), at(2026, 3, 31));
  assert.equal(automationNextOccurrence(at(2024, 2, 29), "Yearly", at(2027, 1, 1)), at(2027, 2, 28));
  assert.equal(automationNextOccurrence(at(2026, 11, 1), "Every few days", at(2026, 11, 8), 3), at(2026, 11, 10));
  assert.equal(automationNextOccurrence(at(2026, 1, 1), "Once", at(2026, 12, 1)), at(2026, 1, 1));
});

test("paid and snoozed renewals disappear and absent due markers are transaction reads", () => {
  const data = state({ items: [{ id: "sub", type: "subscription", title: "Service", renewalMillis: NOW + DAY, cycle: "Monthly", amountInr: 800, _private: true }] });
  const selected = { ...rule("tpl_subs"), act: "CREATE_REMINDER" }, approval = pending(data, selected), key = "sub:sub:2026-12";
  assert.ok(approval); const plan = automationPlan(intent(approval), data);
  assert.ok(plan.reads.some((ref) => ref.collection === "expenses" && ref.id === generatedDueId(key) && ref.private));
  const paid = withAutomationDocuments(data, [{ collection: "expenses", id: generatedDueId(key), private: true, data: { type: "EXPENSE", title: "Service", dueKey: key, dueKind: "subscription", dueDateMillis: NOW + DAY, dateMillis: NOW, amountInr: 800, isPaid: true } }]);
  assert.equal(pending(paid, selected), undefined); assert.throws(() => automationPlan(intent(approval), paid), /changed|matches/);
  const snoozed = { ...data, items: data.items.map((row) => ({ ...row, snoozedUntilMillis: NOW + 2 * DAY })) };
  assert.equal(pending(snoozed, selected), undefined);
});

test("explicit approvals write native reminder/task schemas only to Personal", () => {
  const data = state({ items: [document({ _private: false })] }), approval = pending(data), plan = automationPlan(intent(approval), data), record = plan.mutations[0];
  assert.equal(record.collection, "items"); assert.equal(record.private, true); assert.equal(record.createOnly, true); assert.equal(record.data.type, "reminder"); assert.equal(record.data.time, "09:00"); assert.equal(record.data.repeat, "Once"); assert.equal(record.data.dateMillis, NOW + 19 * DAY); assert.equal(record.data.createdByUid, "alice"); assert.equal(record.data.source, "automation");
  assert.ok(plan.reads.some((ref) => ref.id === "passport" && !ref.private));
  const taskPlan = automationPlan(intent(pending(data, { ...rule("tpl_docs"), act: "CREATE_TASK" })), data);
  assert.equal(taskPlan.mutations[0].collection, "tasks"); assert.deepEqual([taskPlan.mutations[0].data.type, taskPlan.mutations[0].data.status, taskPlan.mutations[0].data.isCompleted, taskPlan.mutations[0].data.dueDateMillis], ["TASK", "Pending", false, NOW + 20 * DAY]);
  assert.throws(() => automationPlan({ ...intent(approval), private: false }, data), /personal destination/); assert.throws(() => automationPlan({ ...intent(approval), confirmed: false }, data), /approve/);
});

test("fresh source changes, deleted sources and elapsed triggers reject the shown approval", () => {
  const data = state({ items: [document()] }), approval = pending(data);
  for (const patch of [{ title: "Changed passport" }, { expiryDateMillis: NOW + 21 * DAY }, { isDeleted: true }, { source: "automation" }, { renewalStatus: "Renewed" }]) {
    const changed = withAutomationDocuments(data, [{ collection: "items", id: "passport", private: true, data: { ...data.items[0], ...patch } }]);
    assert.throws(() => automationPlan(intent(approval), changed), /changed|matches/);
  }
  assert.throws(() => automationPlan(intent(approval), { ...data, items: [] }), /changed|matches/);
  const expenses = state({ expenses: [{ id: "exp", type: "EXPENSE", title: "Laptop", amountInr: 20000, createdAt: NOW, _private: true }] }), expenseApproval = pending(expenses, { ...rule("tpl_big"), act: "CREATE_TASK" });
  assert.throws(() => automationPlan(intent(expenseApproval), { ...expenses, now: NOW + 2 * DAY + 1 }), /changed|matches/);
});

test("pending intent is immutable, scope-bound and resistant to substituted display fields", () => {
  const data = state({ items: [document()] }), approval = pending(data);
  assert.ok(Object.isFrozen(approval)); assert.ok(Object.isFrozen(approval.item.refs[0])); assert.throws(() => { approval.item.title = "Bad"; }, TypeError);
  for (const changed of [{ ...data, user: { uid: "bob" } }, { ...data, familyId: "other" }, { ...data, space: "family" }]) assert.throws(() => automationPlan(intent(approval), changed), /account or space/);
  const forged = JSON.parse(JSON.stringify(approval)); forged.item.title = "Unreviewed title"; assert.throws(() => automationPlan(intent(forged), data), /preview/);
  forged.item.title = approval.item.title; forged.item.refs[0].private = false; assert.throws(() => automationPlan(intent(forged), data), /changed|matches/);
});

test("retry IDs are deterministic, never overwrite a collision and never revive a deleted result", () => {
  const data = state({ items: [document()] }), approval = pending(data), plan = automationPlan(intent(approval), data);
  assert.equal(automationPlan(intent(approval), data).mutations[0].id, plan.mutations[0].id);
  const saved = applyPlan(data, plan); assert.equal(automationPlan(intent(approval), saved).mutations.length, 0);
  const tombstoned = withAutomationDocuments(saved, [{ ...plan.mutations[0], data: { ...plan.mutations[0].data, isDeleted: true } }, { collection: "items", id: "passport", private: true, data: null }]);
  assert.equal(automationPlan(intent(approval), tombstoned).alreadyRecorded, true);
  const collision = withAutomationDocuments(data, [{ ...plan.mutations[0], data: { type: "knowledge", title: "Another record" } }]);
  assert.throws(() => automationPlan(intent(approval), collision), /destination already/);
  const familySameId = withAutomationDocuments(data, [{ ...plan.mutations[0], private: false, data: { type: "knowledge", title: "Family record" } }]);
  assert.equal(automationPlan(intent(approval), familySameId).mutations.length, 1);
  for (const changedView of [{ ...saved, space: "personal" }, { ...saved, familyId: "other-family" }]) {
    const newlyReviewed = pending(changedView); assert.equal(automationPlan(intent(newlyReviewed), changedView).alreadyRecorded, true);
  }
});

test("transaction overlays force the actual path and protect similarly named scopes", () => {
  const data = state({ items: [document(), document({ _private: false, title: "Family passport" })] });
  const overlaid = withAutomationDocuments(data, [{ collection: "items", id: "passport", private: true, data: { ...document(), id: "other", _private: false, title: "Server passport" } }]);
  assert.equal(overlaid.items.find((row) => row._private).id, "passport"); assert.equal(overlaid.items.find((row) => !row._private).title, "Family passport");
  assert.throws(() => withAutomationDocuments(data, [{ collection: "users", id: "alice", private: true, data: {} }]), /not a supported/);
  assert.equal(automationItems(overlaid).length, 2);
});
