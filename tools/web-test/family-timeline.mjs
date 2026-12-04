// Web family timeline must match Android Timeline.kt: the same fixtures as tools/phase1-test/Phase1Test.kt.
import assert from "node:assert/strict";
import test from "node:test";
import { buildTimeline, filterTimeline, sentence } from "../../web/family-timeline.mjs";

const t0 = 1_780_000_000_000, DAY = 86_400_000;
const data = {
  expenses: [
    { id: "e1", type: "EXPENSE", title: "Groceries", amountInr: 1200, category: "Groceries", createdAt: t0, memberName: "Asha", memberUid: "a" },
    { id: "e2", type: "EXPENSE", title: "Secret gift", amountInr: 5000, createdAt: t0 + 10, _private: true },
    { id: "e3", type: "EXPENSE", title: "Fuel", amountInr: 900, createdAt: t0 - DAY, updatedAt: t0 + 3600_000, createdByUid: "r", updatedByUid: "a" },
  ],
  tasks: [
    { id: "t1", type: "TASK", title: "Car service", createdAt: t0 - 2 * DAY, createdByName: "Ravi", isCompleted: true, completedAt: t0 + 7200_000, completedByName: "Asha" },
    { id: "t2", type: "TASK", title: "Private task", createdAt: t0, visibility: "Only me" },
  ],
  items: [
    { id: "d1", type: "document", title: "Passport", category: "Passport", number: "J1234567", notes: "locker", createdAtMillis: t0, createdByName: "Asha" },
    { id: "m1", type: "medicine", title: "Thyroxine", createdAt: t0 },
    { id: "r1", type: "reminder", title: "Pay school fees", createdAt: t0 - DAY, done: true, completedAt: t0, completedByUid: "r" },
  ],
  events: [{ id: "ev1", title: "PTM", startTimeMillis: t0 }],
};
const names = { a: "Asha", r: "Ravi" };
const tl = buildTimeline(data, names, { now: t0 + DAY });

test("same results as Android Timeline", () => {
  assert.equal(buildTimeline({ expenses: [{ id: "f", type: "EXPENSE", title: "Bill", createdAt: t0 + 9 * DAY }] }, names, { now: t0 }).length, 0, "future times never shown");
  assert.ok(tl.every((e, i) => i === 0 || tl[i - 1].at >= e.at), "newest first");
  assert.ok(!tl.some((e) => e.title === "Secret gift" || e.title === "Private task"), "Only me and private never shown");
  assert.ok(!tl.some((e) => e.title === "Thyroxine"), "health never shown");
  const docs = tl.filter((e) => e.kind === "DOCUMENT");
  assert.ok(docs.length && docs.every((e) => !e.detail.includes("J1234567") && !e.detail.includes("locker") && e.detail === "Passport"), "documents: name and type only");
  assert.ok(tl.some((e) => e.title === "Fuel" && e.action === "updated" && e.who === "Asha") && tl.some((e) => e.title === "Fuel" && e.action === "added" && e.who === "Ravi"), "names from uid");
  assert.ok(tl.some((e) => e.title === "Car service" && e.action === "completed" && e.who === "Asha") && tl.some((e) => e.title === "Pay school fees" && e.action === "completed" && e.who === "Ravi"), "completed with who");
  assert.ok(!tl.some((e) => e.title === "PTM"), "no time, not guessed");
  assert.equal(tl.find((e) => e.title === "Groceries").detail, "₹1,200 · Groceries");
  const tasks = filterTimeline(tl, "TASK", null);
  assert.ok(tasks.length && tasks.every((e) => e.kind === "TASK"));
  const ravi = filterTimeline(tl, null, "Ravi");
  assert.equal(ravi.length, 3); assert.ok(ravi.every((e) => e.who === "Ravi"));
  assert.equal(sentence(tl.find((e) => e.title === "Groceries")), "Asha added a money entry: Groceries");
});
test("Firestore timestamps are read as times", () => {
  const ts = { toMillis: () => t0 };
  assert.equal(buildTimeline({ tasks: [{ title: "X", createdAt: ts, createdByName: "Asha" }] }, {}, { now: t0 + 1 })[0].at, t0);
});
