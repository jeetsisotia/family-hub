// Calendar repeat rules must match Android ReminderRules.kt; month grid and editor validation.
import assert from "node:assert/strict";
import test from "node:test";
import { nextOccurrence, occurrencesBetween, monthGrid, eventFromForm, normRepeat, nth } from "../../web/calendar-events.mjs";

process.env.TZ ||= "Asia/Kolkata";
const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();

test("one-off events keep their date; unknown repeats are treated as one-off", () => {
  assert.equal(nextOccurrence(at(2026, 1, 5, 18), "NONE", at(2026, 12, 4)), at(2026, 1, 5, 18));
  assert.equal(normRepeat("FORTNIGHTLY"), "NONE");
  assert.equal(normRepeat(" weekly "), "WEEKLY");
});
test("future events are returned unchanged", () => {
  assert.equal(nextOccurrence(at(2027, 3, 1, 9), "YEARLY", at(2026, 12, 4)), at(2027, 3, 1, 9));
});
test("a birthday from years ago shows on its next date, keeping the time", () => {
  assert.equal(nextOccurrence(at(1990, 12, 10, 8), "YEARLY", at(2026, 12, 4, 15)), at(2026, 12, 10, 8));
  assert.equal(nextOccurrence(at(1990, 12, 1, 8), "YEARLY", at(2026, 12, 4, 15)), at(2027, 12, 1, 8));
});
test("an event earlier today still counts as today", () => {
  assert.equal(nextOccurrence(at(2026, 11, 27, 7), "WEEKLY", at(2026, 12, 4, 20)), at(2026, 12, 4, 7));
});
test("monthly on the 31st clamps to short months and returns to the 31st", () => {
  const start = at(2026, 1, 31, 10);
  assert.equal(nth(start, "MONTHLY", 1), at(2026, 2, 28, 10));
  assert.equal(nth(start, "MONTHLY", 2), at(2026, 3, 31, 10));
  assert.equal(nextOccurrence(start, "MONTHLY", at(2026, 4, 5)), at(2026, 4, 30, 10));
});
test("29 February birthdays fall on 28 February in other years", () => {
  assert.equal(nextOccurrence(at(2024, 2, 29), "YEARLY", at(2026, 1, 10)), at(2026, 2, 28));
  assert.equal(nextOccurrence(at(2024, 2, 29), "YEARLY", at(2027, 3, 1)), at(2028, 2, 29));
});
test("daily, weekly and quarterly repeats", () => {
  assert.equal(nextOccurrence(at(2020, 1, 1, 6), "DAILY", at(2026, 12, 4, 12)), at(2026, 12, 4, 6));
  assert.equal(nextOccurrence(at(2026, 1, 15, 9), "QUARTERLY", at(2026, 12, 4)), at(2027, 1, 15, 9));
});
test("occurrences in a month, fast even for long-running daily events", () => {
  const dec1 = at(2026, 12, 1), jan1 = at(2027, 1, 1);
  assert.deepEqual(occurrencesBetween(at(2026, 11, 3, 18), "WEEKLY", dec1, jan1), [1, 8, 15, 22, 29].map(d => at(2026, 12, d, 18)));
  assert.deepEqual(occurrencesBetween(at(2026, 12, 9, 18), "NONE", dec1, jan1), [at(2026, 12, 9, 18)]);
  assert.deepEqual(occurrencesBetween(at(2026, 11, 9, 18), "NONE", dec1, jan1), []);
  const t0 = performance.now();
  const daily = occurrencesBetween(at(2000, 1, 1, 7), "DAILY", dec1, jan1);
  assert.equal(daily.length, 31);
  assert.ok(performance.now() - t0 < 50, "no slow scan from the year 2000");
  assert.deepEqual(occurrencesBetween(at(2026, 1, 31), "MONTHLY", at(2026, 2, 1), at(2026, 3, 1)), [at(2026, 2, 28)]);
});
test("month grid: 6 Monday-first weeks covering the month", () => {
  const grid = monthGrid(2026, 11); // December 2026 starts on a Tuesday
  assert.equal(grid.length, 42);
  assert.equal(new Date(grid[0]).getDay(), 1);
  assert.equal(grid[0], at(2026, 11, 30));
  assert.ok(grid.includes(at(2026, 12, 31)));
});
test("editor validation", () => {
  assert.match(eventFromForm({ title: " ", date: "2026-12-10", minutes: 60 }).error, /name/);
  assert.match(eventFromForm({ title: "Dinner", date: "", minutes: 60 }).error, /date/);
  const v = eventFromForm({ title: " Dinner ", date: "2026-12-10", time: "19:30", minutes: "120", repeat: "weekly", category: "", reminder: "15" }).value;
  assert.deepEqual(v, { title: "Dinner", category: "Family", startTimeMillis: at(2026, 12, 10, 19, 30), endTimeMillis: at(2026, 12, 10, 21, 30), recurrence: "WEEKLY", reminderMinutesBefore: 15 });
  const allDay = eventFromForm({ title: "Holiday", date: "2026-12-25", time: "19:30", minutes: 1440 }).value;
  assert.equal(allDay.startTimeMillis, at(2026, 12, 25));
});
test("birthday records appear as yearly occasions, matching Android OccasionProjection", async () => {
  const { occasionsFromItems } = await import("../../web/calendar-events.mjs");
  const birthday = { id: "b1", type: "birthday", title: "Asha", dateMillis: 123, repeat: "Yearly", notes: "private notes", _private: true };
  const one = (item) => occasionsFromItems([item])[0];
  assert.equal(one(birthday).category, "Birthday");
  assert.equal(one(birthday).recurrence, "YEARLY");
  assert.equal(one(birthday)._private, true);
  assert.ok(!("notes" in one(birthday)), "notes never reach the calendar");
  assert.equal(one({ ...birthday, category: "Anniversary", repeat: "None" }).recurrence, "NONE");
  assert.equal(one({ type: "birthday", name: "Legacy", dobMillis: -123 }).title, "Legacy");
  assert.equal(one({ ...birthday, repeat: "unexpected" }).recurrence, "NONE");
  assert.equal(occasionsFromItems([{ ...birthday, isDeleted: true }]).length, 0);
  assert.equal(occasionsFromItems([{ ...birthday, type: "note" }]).length, 0);
  assert.equal(occasionsFromItems([{ ...birthday, title: " " }]).length, 0);
});

test("Birthdays lists existing Calendar occasions and keeps their scope", async () => {
  const { occasionsFromCalendar } = await import("../../web/calendar-events.mjs");
  const birthday = { title: " Asha ", category: " birthday ", startTimeMillis: at(2024, 2, 29), recurrence: "YEARLY", _private: true, notes: "private detail" };
  const anniversary = { title: "Anniversary dinner", category: "Anniversary", startTimeMillis: at(2026, 2, 26, 19) };
  assert.deepEqual(occasionsFromCalendar([birthday, anniversary,
    { ...birthday, isDeleted: true }, { ...birthday, category: "Appointment" }, { ...birthday, startTimeMillis: null }
  ], at(2026, 2, 22)), [
    { title: "Anniversary dinner", category: "Anniversary", date: at(2026, 2, 26, 19), _private: false },
    { title: "Asha", category: "Birthday", date: at(2026, 2, 28), _private: true }
  ]);
});
