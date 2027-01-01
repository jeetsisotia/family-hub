// A repeating reminder on the web: one tick finishes one day, as on the phone (RecurrenceEdit.kt).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isRepeating, nextDay, doneSlot, tickFields, shownReminder } from "../../web/reminder-days.mjs";

const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const daily = { id: "r", title: "Water the plants", type: "reminder", dateMillis: at(2026, 12, 1, 12), time: "10:30", repeat: "Daily", done: false };
const now = at(2027, 1, 1, 9);

test("a tick on a repeating reminder finishes the day, never the reminder", () => {
  assert.deepEqual(tickFields(daily, true, now), { lastDoneSlot: "20270101_1030", updatedAt: now });
  const after = { ...daily, lastDoneSlot: "20270101_1030" }, shown = shownReminder(after, now);
  assert.equal(shown.done, false); assert.equal(shown.ticked, true); assert.equal(shown.dateMillis, at(2027, 1, 2, 12));
  assert.deepEqual(tickFields(after, false, now), { lastDoneSlot: "", updatedAt: now });
});
test("a one-time reminder is ticked as before, and one that is done can be opened again", () => {
  assert.deepEqual(tickFields({ ...daily, repeat: "None" }, true, now), { done: true, updatedAt: now });
  assert.deepEqual(tickFields({ ...daily, done: true }, false, now), { done: false, updatedAt: now });
  assert.equal(isRepeating({ ...daily, repeat: "Once" }), false);
});
test("it is shown on its next day, so a long-running one is not overdue", () => assert.equal(shownReminder(daily, now).dateMillis, at(2027, 1, 1, 12)));
test("a skipped day is passed over, and a changed day shows its own text and time", () => {
  const r = { ...daily, exceptions: { 20270101: { deleted: true }, 20270102: { title: "Only roses", time: "18:00" } } };
  const shown = shownReminder(r, now);
  assert.equal(shown.title, "Only roses"); assert.equal(shown.dateMillis, at(2027, 1, 2, 12));
  assert.equal(doneSlot(nextDay(r, now)), "20270102_1800"); assert.equal(r.title, "Water the plants");
});
test("after its last day it has ended and cannot be ticked", () => {
  const r = { ...daily, repeatUntil: at(2026, 12, 31) };
  assert.equal(shownReminder(r, now).ended, true); assert.equal(tickFields(r, true, now), null);
});
test("every few days counts from the first date", () => assert.equal(nextDay({ ...daily, repeat: "Every few days", everyDays: 4 }, now).key, "20270102"));
test("the page uses these rules for the list, the tick, the notice and a whole-list change", () => {
  const app = readFileSync(new URL("../../web/app.js", import.meta.url), "utf8");
  assert.match(app, /const fields = tickFields\(saved \|\| \{\}, e\.target\.checked\)/);
  assert.match(app, /const rems = remindersShown\(\);/);
  assert.match(app, /for \(const r of remindersShown\(now\)\)/);
  assert.match(app, /a\.verb !== "done" \|\| !r\.done && !isRepeating\(r\)/);
});
