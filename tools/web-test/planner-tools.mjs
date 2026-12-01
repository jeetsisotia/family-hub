import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  SHOPPING_CATEGORIES, EVENT_ALERTS, shoppingQuantity, shoppingEstimate, shoppingSummaries, shoppingState, shoppingSearch,
  calendarMinutes, calendarOccurrences, calendarConflicts, calendarPeople, calendarOverview, calendarRange,
  plannerDraft, plannerPlan, withPlannerDocuments, tasksOverview
} from "../../web/planner-tools.mjs";

process.env.TZ = "Asia/Kolkata";
const at = (year, month, day, hour = 0, minute = 0) => new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
const now = at(2026, 12, 1, 12);
const state = (extra = {}) => ({ events: [], tasks: [], items: [], user: { uid: "alice", name: "Alice" }, familyId: "family", space: "all", now, ...extra });
const task = (extra = {}) => ({ id: "task", type: "TASK", _private: false, title: "Water plants", subtitle: "Back balcony", assignedToName: "Alice", isCompleted: false, updatedAt: 10, ...extra });
const event = (extra = {}) => ({ id: "event", _private: false, title: "Appointment", startTimeMillis: now, category: "Appointment", time: "10:00", endTime: "11:00", recurrence: "NONE", alert: "No alert", notes: "Original note", updatedAt: 10, ...extra });

test("shopping quantities, states, estimates, names and search match the native fixtures", () => {
  const items = [
    { title: "Milk", qty: "2 L", estPrice: 60, listName: "Groceries", isCompleted: false },
    { title: "Atta", qty: "1", estPrice: 300, listName: "Groceries", isCompleted: false, assignedToName: "Ravi" },
    { title: "Bulb", estPrice: 120, listName: "Household", status: "Unavailable", isCompleted: false },
    { title: "Soap", subtitle: "3 bars", estPrice: 40, isCompleted: false },
    { title: "Eggs", estPrice: 90, listName: "Groceries", isCompleted: true }
  ];
  assert.equal(shoppingQuantity(items[0]), 2); assert.equal(shoppingQuantity(items[3]), 3); assert.equal(shoppingQuantity(items[2]), 1);
  assert.equal(shoppingQuantity({ qty: "1.5 kg" }), 1.5);
  assert.equal(shoppingEstimate(items), 540);
  const summaries = shoppingSummaries(items);
  assert.equal(summaries.find((row) => row.name === "Groceries").pending, 2);
  assert.equal(summaries.find((row) => row.name === "Main list").estimate, 120);
  assert.equal(shoppingState(items[2]), "UNAVAILABLE"); assert.equal(shoppingState(items[4]), "BOUGHT");
  assert.deepEqual(shoppingSearch(items, " ravi ").map((row) => row.title), ["Atta"]);
  const native = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/family/Phase2Logic.kt", import.meta.url), "utf8");
  assert.deepEqual(SHOPPING_CATEGORIES, [...native.match(/val CATEGORIES = listOf\(([^)]+)\)/)[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]));
});

test("calendar recurrence, all-day entries and overlaps match native calendar examples", () => {
  const events = [
    { id: "dentist", title: "Dentist", startTimeMillis: at(2026, 12, 3), time: "10:00", endTime: "11:00", ownerName: "Asha" },
    { id: "school", title: "School PTM", startTimeMillis: at(2026, 12, 3), time: "10:30", participants: "Ravi, Asha" },
    { id: "lunch", title: "Lunch", startTimeMillis: at(2026, 12, 3), time: "11:00" },
    { id: "birthday", title: "Birthday", startTimeMillis: at(1990, 12, 5), recurrence: "YEARLY" },
    { id: "yoga", title: "Yoga", startTimeMillis: at(2026, 11, 2), time: "07:00", recurrence: "WEEKLY" },
    { id: "old", title: "Old", startTimeMillis: at(2026, 12, 3), time: "10:15", isDeleted: true }
  ];
  const occurrences = calendarOccurrences(events, at(2026, 12, 1), at(2026, 12, 31, 23, 59));
  assert.equal(occurrences.filter((row) => row.rec.id === "yoga").length, 4);
  assert.equal(occurrences.find((row) => row.rec.id === "birthday").start, at(2026, 12, 5));
  assert.equal(occurrences.find((row) => row.rec.id === "birthday").allDay, true);
  assert.ok(!occurrences.some((row) => row.rec.id === "old"));
  const pairs = calendarConflicts(occurrences).map((pair) => pair.map((row) => row.rec.id).sort().join("/"));
  assert.ok(pairs.includes("dentist/school")); assert.ok(!pairs.includes("dentist/lunch"));
  assert.ok(!pairs.some((pair) => pair.includes("birthday")));
  assert.deepEqual(calendarPeople(events[1]), ["ravi", "asha"]);
  assert.equal(calendarMinutes("18:30"), 1110); assert.equal(calendarMinutes("25:00"), null); assert.equal(calendarMinutes(""), null);
});

test("month-end and leap-day recurrences stay anchored; old daily series still appear", () => {
  const monthly = calendarOccurrences([{ id: "month", startTimeMillis: at(2026, 1, 31), recurrence: "MONTHLY" }], at(2026, 2, 1), at(2026, 3, 31, 23, 59));
  assert.deepEqual(monthly.map((row) => new Date(row.start).getDate()), [28, 31]);
  const yearly = calendarOccurrences([{ id: "leap", startTimeMillis: at(2024, 2, 29), recurrence: "YEARLY" }], at(2027, 2, 1), at(2027, 2, 28, 23, 59));
  assert.equal(yearly[0].start, at(2027, 2, 28));
  const daily = calendarOccurrences([{ id: "old-daily", startTimeMillis: at(2000, 1, 1), recurrence: "DAILY" }], at(2026, 12, 1), at(2026, 12, 31, 23, 59));
  assert.equal(daily.length, 31);
});

test("month grids, people/category filters and birthdays keep their actual visibility scope", () => {
  const input = state({ events: [event({ ownerName: "Asha", participants: "Ravi; Meera" })], items: [
    { id: "birthday", type: "birthday", _private: true, title: "Asha", dateMillis: at(1990, 12, 5) },
    { id: "deleted", type: "birthday", title: "Deleted", dateMillis: now, isDeleted: true }
  ] });
  const overview = calendarOverview(input, { view: "Month" });
  assert.equal(overview.cells.length, 35);
  assert.equal(overview.cells[0], null);
  assert.equal(overview.cells[1].day, 1);
  assert.equal(calendarOverview(input, { member: "ravi" }).shown.length, 1);
  assert.equal(calendarOverview(input, { category: "Birthday" }).shown.length, 1);
  assert.equal(calendarOverview({ ...input, space: "family" }, { category: "Birthday" }).shown.length, 0);
  assert.equal(calendarRange("Week", now).from, at(2026, 12, 1));
});

test("new events use native date/time/alert fields, with deterministic create-only retry IDs", () => {
  const fields = { ...plannerDraft("event", {}, now), title: "Family lunch", startTimeMillis: "2026-12-03", time: "12:30", endTime: "14:00", recurrence: "WEEKLY", alert: "30 minutes before", participants: "Asha, Ravi" };
  const intent = { kind: "event-save", operationId: "event_001", private: true, fields };
  const plan = plannerPlan(intent, state()), change = plan.mutations[0];
  assert.equal(change.collection, "events"); assert.equal(change.private, true); assert.equal(change.createOnly, true);
  assert.equal(change.data.startTimeMillis, at(2026, 12, 3, 12));
  assert.equal(change.data.endTimeMillis, at(2026, 12, 3, 13));
  assert.equal(change.data.time, "12:30"); assert.equal(change.data.endTime, "14:00");
  assert.equal(change.data.reminderMinutesBefore, 30); assert.equal(change.data.alert, "30 minutes before");
  assert.equal(plannerPlan(intent, state({ events: [{ ...change.data, id: change.id, _private: true }] })).alreadyRecorded, true);
  assert.throws(() => plannerPlan({ ...intent, fields: { ...fields, endTime: "11:00" } }, state()), /end time/);
  assert.throws(() => plannerPlan({ ...intent, fields: { ...fields, startTimeMillis: "2026-02-30" } }, state()), /calendar date/);
  const native = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/work/ReminderRules.kt", import.meta.url), "utf8");
  const labels = [...native.match(/val EVENT_ALERTS[^=]*= listOf\(([\s\S]*?)\n    \)/)[1].matchAll(/"([^"]+)" to/g)].map((match) => match[1]);
  assert.deepEqual(EVENT_ALERTS, labels);
});

test("editing merges only changed fields and rejects a concurrent edit to that same field", () => {
  const original = event(), base = plannerDraft("event", original, now);
  const intent = { kind: "event-save", record: { collection: "events", id: "event", private: false }, private: false,
    base, fields: { ...base, title: "New title" } };
  const fresh = withPlannerDocuments(state({ events: [original] }), [{ collection: "events", id: "event", private: false, data: { ...original, notes: "Another member's notes", updatedAt: 20 } }]);
  const change = plannerPlan(intent, fresh).mutations[0];
  assert.equal(change.data.title, "New title");
  assert.equal(change.data.notes, undefined, "untouched live notes must survive the update");
  assert.equal(change.data.startTimeMillis, undefined);
  const conflicting = withPlannerDocuments(fresh, [{ collection: "events", id: "event", private: false, data: { ...original, title: "Someone else's new title" } }]);
  assert.throws(() => plannerPlan(intent, conflicting), /another device/);
  assert.equal(plannerPlan({ ...intent, fields: base }, state({ events: [original] })).mutations.length, 0);
});

test("rich shopping creation, completion and availability use Android field names and states", () => {
  const fields = { ...plannerDraft("SHOPPING"), title: "Milk", qty: "2 L", listName: "Groceries", category: "Grocery", estPrice: "60.50", assignedToName: "Alice", subtitle: "Full cream" };
  const created = plannerPlan({ kind: "task-save", taskType: "SHOPPING", private: true, operationId: "shop_001", fields }, state()).mutations[0];
  assert.equal(created.data.type, "SHOPPING"); assert.equal(created.data.qty, "2 L"); assert.equal(created.data.estPrice, 60.5);
  assert.equal(created.data.subtitle, "Full cream"); assert.equal(created.data.isCompleted, false);
  const row = { ...created.data, id: created.id, _private: true, status: "Unavailable" };
  const selected = { collection: "tasks", id: row.id, private: true };
  const complete = plannerPlan({ kind: "task-toggle", record: selected, completed: true }, state({ tasks: [row] })).mutations[0];
  assert.equal(complete.data.status, "Pending"); assert.equal(complete.data.completedAt, now); assert.equal(complete.data.completedByUid, "alice");
  const completed = { ...row, ...complete.data };
  assert.equal(plannerPlan({ kind: "task-toggle", record: selected, completed: true }, state({ tasks: [completed] })).alreadyRecorded, true);
  const undo = plannerPlan({ kind: "task-toggle", record: selected, completed: false }, state({ tasks: [completed] })).mutations[0];
  assert.equal(undo.data.completedAt, null);
  assert.equal(plannerPlan({ kind: "shopping-status", record: selected, status: "Pending" }, state({ tasks: [row] })).mutations[0].data.status, "Pending");
  assert.throws(() => plannerPlan({ kind: "shopping-status", record: selected, status: "Unavailable" }, state({ tasks: [completed] })), /unbought/);
});

test("private deletion and shared recently-deleted behavior require the reviewed source", () => {
  const personal = task({ _private: true }), shared = task();
  let plan = plannerPlan({ kind: "planner-delete", record: { collection: "tasks", id: "task", private: true }, expectedUpdatedAt: 10 }, state({ tasks: [personal, shared] }));
  assert.equal(plan.mutations[0].op, "delete"); assert.equal(plan.mutations[0].private, true);
  plan = plannerPlan({ kind: "planner-delete", record: { collection: "tasks", id: "task", private: false }, expectedUpdatedAt: 10 }, state({ tasks: [personal, shared] }));
  assert.equal(plan.mutations[0].op, "update"); assert.equal(plan.mutations[0].data.isDeleted, true); assert.equal(plan.mutations[0].data.deletedByUid, "alice");
  assert.throws(() => plannerPlan({ kind: "planner-delete", record: { collection: "tasks", id: "task", private: false }, expectedUpdatedAt: 5 }, state({ tasks: [shared] })), /before deleting/);
  const removed = withPlannerDocuments(state({ tasks: [shared] }), [{ collection: "tasks", id: "task", private: false, data: null }]);
  assert.equal(plannerPlan({ kind: "planner-delete", record: { collection: "tasks", id: "task", private: false } }, removed).alreadyRecorded, true);
});

test("task views include legacy default TASK records and respect privacy, list and completion filters", () => {
  const input = state({ tasks: [task({ type: undefined }), task({ id: "private", _private: true }), task({ id: "done", isCompleted: true }),
    task({ id: "shop", type: "SHOPPING", listName: "Party", estPrice: 10, qty: "3" })] });
  assert.equal(tasksOverview(input, { kind: "TASK", showCompleted: false }).rows.length, 2);
  assert.equal(tasksOverview({ ...input, space: "family" }, { kind: "TASK", showCompleted: false }).rows.length, 1);
  assert.equal(tasksOverview(input, { kind: "SHOPPING", list: "Party" }).summary.estimate, 30);
  const fields = plannerDraft("TASK", task());
  assert.throws(() => plannerPlan({ kind: "task-save", taskType: "TASK", record: { collection: "tasks", id: "task", private: false }, private: true, fields, base: fields }, input), /space changed/);
});
