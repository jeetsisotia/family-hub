import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  medicineInactive, medicineAsNeeded, asNeededMedicines, medicineNeedsReview, canonicalMedicineTimes,
  healthDayKey, healthDayMillis, medicineTimes, medicineDoses, medicineAdherence,
  habitStreak, foodSummary, periodPrediction, periodDayKind, currentPeriod,
  gymHistory, gymVolume, oneRepMax, healthOverview, isOwnEntry, healthPlan, withHealthDocuments,
  GYM_EXERCISES, GYM_PLANS, PERIOD_FLOWS, PERIOD_SYMPTOMS, medicineFrequency, MEDICINE_FREQUENCIES,
  medicineHistoryPatch, medicineScheduleChanged, medicineScheduleOn,
  medicineExpiryDay, medicinePackWarnings, medicineSupplyLabel, medicineNotes,
} from "../../web/health-tools.mjs";
import { pickedDateInput, serializeRecordValues, recordDateInput } from "../../web/record-catalog.mjs";

process.env.TZ = "Asia/Kolkata";
const at = (year, month, day, hour = 12, minute = 0) => new Date(year, month - 1, day, hour, minute).getTime();
const now = at(2026, 11, 27, 22, 30);
const base = (items = [], activity = []) => ({ user: { uid: "user-a", name: "Asha" }, familyId: "family-a", space: "all", items, activity, now });
const med = (extra = {}) => ({ id: "med", _private: true, type: "medicine", title: "Medicine", times: "08:00, 21:00", startMillis: at(2026, 11, 25), ...extra });
const select = (row) => ({ id: row.id, private: !!row._private });
const apply = (state, plan) => {
  let out = structuredClone(state);
  for (const mutation of plan.mutations) {
    const existing = out[mutation.collection].find((row) => row.id === mutation.id && !!row._private === mutation.private);
    const data = mutation.op === "update" ? { ...existing } : {};
    for (const [key, value] of Object.entries(mutation.data)) {
      const dot = key.indexOf(".");
      if (dot > 0) data[key.slice(0, dot)] = { ...data[key.slice(0, dot)], [key.slice(dot + 1)]: value };
      else data[key] = value;
    }
    out = withHealthDocuments(out, [{ ...mutation, data }]);
  }
  return out;
};

test("same native time parsing, local day and scheduled-dose keys", () => {
  assert.deepEqual(medicineTimes("8 am, 21:00 / 9:00 pm; bad\n20.15"), ["08:00", "20:15", "21:00"]);
  assert.equal(healthDayKey(at(2026, 1, 5)), "20260105");
  assert.equal(healthDayMillis("20261127"), at(2026, 11, 27));
  assert.throws(() => healthDayMillis("20260230"));
  assert.throws(() => healthDayMillis("2026-11-27"));
  const doses = medicineDoses([med({ taken: { "20261127_0800": true } })], now);
  assert.equal(doses.length, 2);
  assert.equal(doses[0].slot, "20261127_0800");
  assert.equal(doses[0].taken, true);
  assert.equal(medicineDoses([med({ endMillis: at(2026, 11, 26) })], now).length, 0);
  assert.equal(medicineDoses([med({ startMillis: at(2026, 11, 28) })], now).length, 0);
});

test("matches existing Kotlin HealthTest adherence fixture (6 due, 5 taken, 83%)", () => {
  const taken = Object.fromEntries(["20261125_0800", "20261125_2100", "20261126_0800", "20261127_0800", "20261127_2100"].map((slot) => [slot, true]));
  assert.deepEqual(medicineAdherence([med({ taken })], now), { scheduled: 6, taken: 5, missed: 1, percent: 83 });
  assert.deepEqual(medicineAdherence([med({ startMillis: at(2026, 11, 27), taken: { "20261127_0800": true } })], at(2026, 11, 27, 21, 30)), { scheduled: 1, taken: 1, missed: 0, percent: 100 });
  assert.equal(medicineAdherence([med({ endMillis: at(2026, 11, 19) })], now).percent, null);
  // No start date: counted from the day it was added; when that is not known, from today (MedicineHistoryTest.kt).
  assert.equal(medicineAdherence([med({ times: "09:00, 09:00", startMillis: null, createdAtMillis: at(2026, 11, 1, 15, 20) })], now).scheduled, 7);
  assert.equal(medicineAdherence([med({ times: "09:00, 09:00", startMillis: null })], now).scheduled, 1);
  // A dose marked skipped on the phone is not counted as missed.
  assert.deepEqual(medicineAdherence([med({ taken, skipped: { "20261126_2100": true } })], now), { scheduled: 5, taken: 5, missed: 0, percent: 100 });
});

test("food sums match native fixtures and distinguish missing calories", () => {
  const food = (dateMillis, kcal) => ({ type: "food", dateMillis, kcal });
  const summary = foodSummary([food(at(2026, 11, 27), 450), food(at(2026, 11, 27), 320.5), food(at(2026, 11, 27), null), food(at(2026, 11, 26), 1800), food(at(2026, 11, 19), 5000)], now);
  assert.equal(summary.todayKcal, 771);
  assert.equal(summary.weekAverageKcal, 1285);
  assert.equal(summary.loggedDays, 2);
  assert.equal(summary.todayWithoutKcal, 1);
  assert.equal(foodSummary([], now).weekAverageKcal, null);
  assert.equal(foodSummary([food(now, -50)], now).weekAverageKcal, null);
  assert.equal(foodSummary([food(at(2026, 12, 1), 600)], now).weekAverageKcal, null);
});

test("habit streak includes yesterday when today is unchecked and survives DST", () => {
  assert.equal(habitStreak(["20261125", "20261126"], now), 2);
  assert.equal(habitStreak(["20261124", "20261126", "20261127"], now), 2);
  assert.equal(habitStreak(["20261128"], now), 0);
  const original = process.env.TZ; process.env.TZ = "America/New_York";
  assert.equal(habitStreak(["20260307", "20260308", "20260309"], at(2026, 3, 9)), 3);
  process.env.TZ = original;
});

test("water transactions preserve sensors, add to fresh remote counts, and are retry-safe", () => {
  const intent = { kind: "water", day: "20261127", delta: 1, operationId: "water_operation_1" };
  const state = base([], [{ id: "20261127", _private: true, day: "20261127", water: 3, steps: 7654, goal: 9000, futureSensorField: 9 }]);
  const plan = healthPlan(intent, state);
  assert.deepEqual(plan.reads, [{ collection: "activity", id: "20261127", private: true }]);
  assert.equal(plan.mutations[0].data.water, 4);
  assert.ok(!("steps" in plan.mutations[0].data));
  const fresh = withHealthDocuments(state, [{ collection: "activity", id: "20261127", private: true, data: { water: 9, steps: 8000 } }]);
  assert.equal(healthPlan(intent, fresh).mutations[0].data.water, 10);
  const saved = apply(state, plan);
  assert.equal(saved.activity[0].steps, 7654);
  assert.equal(saved.activity[0].futureSensorField, 9);
  assert.equal(healthPlan(intent, saved).alreadyRecorded, true);
  assert.equal(healthPlan(intent, saved).mutations.length, 0);
  assert.throws(() => healthPlan({ ...intent, delta: 2 }, state));
  assert.throws(() => healthPlan({ ...intent, day: "20261128" }, state));
  const maximum = base([], [{ id: "20261127", _private: true, water: 30 }]);
  assert.equal(healthPlan(intent, maximum).mutations.length, 0);
});

test("medicine taken state and stock change atomically without duplicating a retry", () => {
  const row = med({ stock: 10, taken: { "20261126_2100": true }, futureField: "kept" });
  const intent = { kind: "medicine-taken", record: select(row), day: "20261127", time: "08:00", taken: true };
  const plan = healthPlan(intent, base([row]));
  assert.equal(plan.mutations.length, 1);
  assert.equal(plan.mutations[0].data["taken.20261127_0800"], true);
  assert.equal(plan.mutations[0].data.stock, 9);
  const saved = apply(base([row]), plan);
  assert.equal(saved.items[0].taken["20261126_2100"], true);
  assert.equal(saved.items[0].futureField, "kept");
  assert.equal(healthPlan(intent, saved).mutations.length, 0);
  const undone = healthPlan({ ...intent, taken: false }, saved);
  assert.equal(undone.mutations[0].data.stock, 10);
  assert.throws(() => healthPlan({ ...intent, time: "09:00" }, base([row])));
  assert.throws(() => healthPlan({ ...intent, day: "20261124" }, base([row])));
  const remote = withHealthDocuments(base([row]), [{ collection: "items", id: row.id, private: true, data: { ...row, stock: 4 } }]);
  assert.equal(healthPlan(intent, remote).mutations[0].data.stock, 3);
});

test("skipping a dose writes only the phone's mark, once, and Mark taken clears it", () => {
  const slot = "20261127_0800", row = med({ stock: 10, skipped: { "20261126_0800": true }, futureField: "kept" });
  const skip = { kind: "medicine-skip", record: select(row), day: "20261127", time: "08:00" };
  const plan = healthPlan(skip, base([row]));
  assert.deepEqual(Object.keys(plan.mutations[0].data).sort(), [`skipped.${slot}`, "updatedAt", "updatedByName", "updatedByUid"]);
  assert.equal(plan.mutations[0].recordType, "medicine");
  const saved = apply(base([row]), plan), after = saved.items[0];
  assert.equal(after.stock, 10); assert.equal(after.futureField, "kept"); assert.equal(after.skipped["20261126_0800"], true);
  assert.equal(medicineDoses([after], now)[0].skipped, true); assert.equal(medicineDoses([after], now)[1].skipped, false);
  assert.equal(healthPlan(skip, saved).mutations.length, 0, "a second tap writes nothing");
  const taken = apply(saved, healthPlan({ ...skip, kind: "medicine-taken", taken: true }, saved));
  assert.equal(taken.items[0].skipped[slot], false); assert.equal(taken.items[0].stock, 9);
  assert.equal(healthPlan(skip, taken).mutations.length, 0, "a dose taken meanwhile, for example on the phone, stays taken");
  const undone = apply(taken, healthPlan({ ...skip, kind: "medicine-taken", taken: false }, taken));
  assert.equal(medicineDoses(undone.items, now)[0].skipped, false); assert.equal(undone.items[0].stock, 10);
  assert.ok(!Object.keys(healthPlan({ ...skip, kind: "medicine-taken", taken: true }, base([med()])).mutations[0].data).some((key) => key.startsWith("skipped")));
  assert.throws(() => healthPlan({ ...skip, time: "09:00" }, base([row])), /not scheduled/);
  assert.throws(() => healthPlan({ ...skip, day: "20261128" }, base([row])));
  assert.throws(() => healthPlan(skip, base([{ ...row, isDeleted: true }])));
  assert.throws(() => healthPlan(skip, base([{ ...row, type: "note" }])));
  assert.throws(() => healthPlan(skip, { ...base([row]), user: null }));
});

test("weekly minutes are the person's own, today and six days before, as on the phone", () => {
  const walk = (extra) => ({ id: "w", type: "workout", _private: false, createdByUid: "user-a", minutes: 10, dateMillis: now, ...extra });
  const sum = (...rows) => healthOverview({ ...base(rows), members: [{ uid: "user-a", name: "Asha" }, { uid: "user-b", name: "Ravi" }] }, now).activeMinutes;
  assert.equal(sum(walk(), walk({ memberName: "asha ", createdByUid: "user-b" }), walk({ memberUid: "user-a", createdByUid: "user-b" }), walk({ _private: true, createdByUid: undefined })), 40);
  assert.equal(sum(walk({ createdByUid: "user-b" }), walk({ memberName: "Ravi" }), walk({ memberUid: "user-b" }), walk({ isDeleted: true }), walk({ createdByUid: undefined })), 0);
  assert.equal(sum(walk({ dateMillis: at(2026, 11, 21) }), walk({ dateMillis: at(2026, 11, 20) }), walk({ dateMillis: at(2026, 11, 28) })), 10);
  assert.equal(isOwnEntry(walk({ memberName: "Asha" }), { ...base(), members: [{ uid: "user-b", name: "Asha" }] }), false, "two people with one name: not guessed");
  assert.equal(isOwnEntry(walk(), { ...base(), user: null }), false);
});

test("calories and personal bests are the person's own; the lists still show everyone's", () => {
  const meal = (extra) => ({ id: "f", type: "food", title: "Dal", _private: false, createdByUid: "user-a", kcal: 300, dateMillis: now, ...extra });
  const lift = (extra) => ({ id: "g", type: "workout", _private: false, createdByUid: "user-a", minutes: 5, dateMillis: now, gymSets: [{ exercise: "Press", weight: 40, reps: 1 }], ...extra });
  const seen = healthOverview(base([meal(), meal({ createdByUid: "user-b", memberName: "Ravi", kcal: 900 }), lift(), lift({ memberName: "Ravi", gymSets: [{ exercise: "Press", weight: 100, reps: 1 }] })]), now);
  assert.equal(seen.food.todayKcal, 300); assert.equal(seen.food.weekAverageKcal, 300); assert.equal(seen.food.todayRows.length, 2);
  assert.equal(seen.gym.history.length, 2); assert.deepEqual(seen.gym.bests, gymHistory([lift()]).bests);
});

test("same IDs in different scopes never mix medicine or habit state", () => {
  const mine = med({ stock: 7 }), family = med({ _private: false, stock: 100 });
  const plan = healthPlan({ kind: "medicine-taken", record: select(mine), time: "08:00", taken: true }, base([family, mine]));
  assert.equal(plan.mutations[0].private, true);
  assert.equal(plan.mutations[0].data.stock, 6);
  const habit = { id: "habit", _private: false, type: "habit", doneDays: ["20261125"] };
  const state = base([habit]);
  const intent = { kind: "habit-done", record: select(habit), day: "20261127", done: true };
  assert.deepEqual(healthPlan(intent, state).mutations[0].data.doneDays, ["20261125", "20261127"]);
  const fresh = withHealthDocuments(state, [{ collection: "items", id: habit.id, private: false, data: { ...habit, doneDays: ["20261125", "20261126"] } }]);
  assert.deepEqual(healthPlan(intent, fresh).mutations[0].data.doneDays, ["20261125", "20261126", "20261127"]);
  assert.equal(healthPlan(intent, apply(state, healthPlan(intent, state))).mutations.length, 0);
});

test("source deletion/type changes and unauthenticated writes fail closed", () => {
  const row = med();
  const intent = { kind: "medicine-taken", record: select(row), time: "08:00", taken: true };
  assert.throws(() => healthPlan(intent, { ...base([row]), user: null }));
  assert.throws(() => healthPlan(intent, base([{ ...row, type: "note" }])));
  assert.throws(() => healthPlan(intent, base([{ ...row, isDeleted: true }])));
  assert.throws(() => healthPlan({ ...intent, record: { id: "a/b", private: true } }, base([row])));
  assert.throws(() => withHealthDocuments(base(), [{ collection: "activity", id: "20261127", private: false, data: {} }]));
});

test("period creates, updates, history removal and imported extra fields stay private", () => {
  const intent = { kind: "period-save", operationId: "period_operation_1", values: { startMillis: "2026-11-23", endMillis: "2026-11-27", flow: "Medium", symptoms: ["Cramps", "Tired"], createdByUid: "attacker" } };
  const plan = healthPlan(intent, base()), data = plan.mutations[0].data;
  assert.equal(plan.mutations[0].private, true);
  assert.equal(data.type, "period");
  assert.equal(data.createdByUid, "user-a");
  assert.equal(data.startMillis, at(2026, 11, 23));
  assert.deepEqual(data.symptoms, ["Cramps", "Tired"]);
  const saved = apply(base(), plan);
  assert.equal(healthPlan(intent, saved).alreadyRecorded, true);
  const row = { ...saved.items[0], futureField: { keep: true } };
  const edited = healthPlan({ kind: "period-save", record: select(row), values: { flow: "Light" } }, base([row]));
  assert.ok(!("startMillis" in edited.mutations[0].data));
  assert.deepEqual(apply(base([row]), edited).items[0].futureField, { keep: true });
  assert.throws(() => healthPlan({ kind: "period-save", record: { id: row.id, private: false }, values: { flow: "Heavy" } }, base([{ ...row, _private: false }])));
  assert.throws(() => healthPlan({ ...intent, values: { ...intent.values, endMillis: "2026-11-22" } }, base()));
  assert.throws(() => healthPlan({ ...intent, values: { ...intent.values, startMillis: "2027-01-01" } }, base()));
  assert.throws(() => healthPlan({ ...intent, values: { ...intent.values, symptoms: ["unknown"] } }, base()));
  assert.equal(healthPlan({ kind: "period-remove", record: select(row) }, base([row])).mutations[0].data.isDeleted, true);
});

test("period estimates use actual private logs and label native defaults", () => {
  const period = (start, end, extra = {}) => ({ type: "period", _private: true, startMillis: start, endMillis: end, ...extra });
  const rows = [period(at(2026, 9, 30), at(2026, 10, 4)), period(at(2026, 10, 28), at(2026, 11, 1)), period(at(2026, 11, 25), null)];
  const prediction = periodPrediction(rows, now);
  assert.equal(prediction.avgCycle, 28);
  assert.equal(prediction.avgLength, 5);
  assert.equal(prediction.nextStart, at(2026, 12, 23, 0));
  assert.equal(prediction.usedDefaultCycle, false);
  assert.equal(prediction.usedDefaultLength, false);
  assert.equal(prediction.cycleDay, 3);
  assert.equal(periodDayKind(now, rows, prediction), "period");
  assert.equal(periodDayKind(at(2026, 12, 23), rows, prediction), "predicted");
  assert.equal(periodDayKind(at(2026, 12, 9), rows, prediction), "ovulation");
  assert.equal(periodDayKind(at(2026, 12, 4), rows, prediction), "fertile");
  assert.equal(currentPeriod(rows, now), rows[2]);
  assert.equal(periodPrediction([], now), null);
  assert.equal(periodPrediction([period(at(2026, 11, 25), null, { _private: false })], now), null);
  assert.equal(periodPrediction([rows[2]], now).usedDefaultCycle, true);
  assert.equal(periodPrediction([rows[2]], now).usedDefaultLength, true);
});

test("calendar-day period intervals do not drift across daylight saving", () => {
  const original = process.env.TZ; process.env.TZ = "America/New_York";
  const rows = [{ type: "period", _private: true, startMillis: at(2026, 2, 9) }, { type: "period", _private: true, startMillis: at(2026, 3, 9) }];
  const prediction = periodPrediction(rows, at(2026, 3, 10));
  assert.equal(prediction.avgCycle, 28);
  assert.equal(healthDayKey(prediction.nextStart), "20260406");
  process.env.TZ = original;
});

test("gym records match native fields, volume and estimated personal-best math", () => {
  const sets = [{ exercise: "Bench press", weight: 40, reps: 10 }, { exercise: "Push-up", weight: 0, reps: 20 }];
  const intent = { kind: "gym-save", operationId: "gym_operation_01", name: "My workout", dateMillis: "2026-11-27", minutes: 35, sets };
  const plan = healthPlan(intent, base()), mutation = plan.mutations[0], data = mutation.data;
  assert.equal(mutation.private, true);
  assert.equal(data.type, "workout");
  assert.equal(data.activity, "Gym");
  assert.equal(data.memberName, "Asha");
  assert.equal(data.minutesText, "35 min");
  assert.deepEqual(data.gymSets, sets);
  assert.equal(data.volumeKg, 400);
  assert.equal(gymVolume(sets), 400);
  assert.equal(oneRepMax(50, 1), 50);
  const saved = apply(base(), plan);
  assert.equal(gymHistory(saved.items).bests[0].value, 53.3);
  assert.equal(healthPlan(intent, saved).alreadyRecorded, true);
  assert.throws(() => healthPlan({ ...intent, sets: [{ exercise: "Squat", weight: -2, reps: 5 }] }, base()));
  assert.throws(() => healthPlan({ ...intent, sets: [{ exercise: "Squat", weight: 2, reps: 1.5 }] }, base()));
  assert.throws(() => healthPlan({ ...intent, sets: [] }, base()));
  assert.throws(() => healthPlan({ ...intent, minutes: NaN }, base()));
});

test("empty health views do not manufacture sensor readings or calorie values", () => {
  const overview = healthOverview(base());
  assert.equal(overview.water.value, null);
  assert.equal(overview.water.recorded, false);
  assert.equal(overview.prediction, null);
  assert.equal(overview.food.weekAverageKcal, null);
  assert.equal(overview.adherence.percent, null);
  assert.ok(!("steps" in overview));
  assert.ok(!("heartRate" in overview));
});

test("native library, plans and period choice contracts cannot silently drift", () => {
  const root = new URL("../../", import.meta.url);
  const source = readFileSync(new URL("app/src/main/java/com/familyhub/app/ui/fitness/GymScreens.kt", root), "utf8");
  const strings = (line) => [...line.matchAll(/"(?:\\.|[^"\\])*"/g)].map(([value]) => JSON.parse(value));
  const exercises = source.split("\n").filter((line) => line.trim().startsWith("Exercise(")).map((line) => {
    const [name, muscle, equipment, how] = strings(line); return { name, muscle, equipment, how };
  });
  const plans = source.split("\n").filter((line) => line.trim().startsWith("Plan(")).map((line) => {
    const [name, about, ...rest] = strings(line), items = [];
    for (let i = 0; i < rest.length; i += 2) items.push({ exercise: rest[i], target: rest[i + 1] });
    return { name, about, items };
  });
  assert.deepEqual(GYM_EXERCISES, exercises);
  assert.deepEqual(GYM_PLANS, plans);
  const period = readFileSync(new URL("app/src/main/java/com/familyhub/app/ui/health/PeriodScreen.kt", root), "utf8");
  assert.deepEqual(PERIOD_FLOWS, strings(period.split("\n").find((line) => line.includes("val FLOWS ="))));
  assert.deepEqual(PERIOD_SYMPTOMS, strings(period.split("\n").find((line) => line.includes("val SYMPTOMS ="))));
});

test("WEB-6: paused, discontinued and archived medicines have no doses; as-needed has none and is listed separately", () => {
  const rows = [med({ id: "a" }), med({ id: "p", status: "Paused" }), med({ id: "d", status: "discontinued" }), med({ id: "r", status: "Archived" }), med({ id: "n", frequency: "As needed" }), med({ id: "x", status: "Active" })];
  assert.deepEqual([...new Set(medicineDoses(rows, now).map((dose) => dose.medicine.id))].sort(), ["a", "x"]);
  assert.deepEqual(asNeededMedicines(rows).map((row) => row.id), ["n"]);
  assert.equal(healthOverview(base(rows), now).doses.every((dose) => ["a", "x"].includes(dose.medicine.id)), true);
  assert.ok(medicineInactive(rows[1]) && medicineAsNeeded(rows[4]));
});

test("WEB-1/2: stock never goes negative, partial amounts are exact, undo gives back only what was taken", () => {
  const intent = (time, taken) => ({ kind: "medicine-taken", record: { id: "m", private: true }, day: "20261127", time, taken });
  let state = base([med({ id: "m", times: "08:00, 21:00", doseQty: "0.25, 1.5", stock: 1.5 })]);
  state = apply(state, healthPlan(intent("08:00", true), state));
  assert.equal(state.items[0].stock, 1.25);
  state = apply(state, healthPlan(intent("21:00", true), state));            // wants 1.5, only 1.25 left: short
  assert.equal(state.items[0].stock, 0);
  assert.equal(state.items[0].stockShort["20261127_2100"], true);
  assert.equal(state.items[0].stockDeducted["20261127_2100"], 1.25);
  state = apply(state, healthPlan(intent("21:00", false), state));            // gives back exactly 1.25
  assert.equal(state.items[0].stock, 1.25);
  state = apply(state, healthPlan(intent("08:00", false), state));
  assert.equal(state.items[0].stock, 1.5);
  // nothing in stock: the dose is recorded, stock stays 0, and undo does not invent a unit
  let zero = base([med({ id: "m", times: "08:00", stock: 0 })]);
  zero = apply(zero, healthPlan(intent("08:00", true), zero));
  assert.equal(zero.items[0].stock, 0); assert.equal(zero.items[0].taken["20261127_0800"], true);
  zero = apply(zero, healthPlan(intent("08:00", false), zero));
  assert.equal(zero.items[0].stock, 0);
  // an Android short dose (stockUsed false) is undone on the web without adding stock
  const android = base([med({ id: "m", times: "08:00", stock: 0, taken: { "20261127_0800": true }, stockUsed: { "20261127_0800": false } })]);
  assert.equal(apply(android, healthPlan(intent("08:00", false), android)).items[0].stock, 0);
  // legacy dose ticked before these fields existed: one unit comes back, as before
  const legacy = base([med({ id: "m", times: "08:00", stock: 4, taken: { "20261127_0800": true } })]);
  assert.equal(apply(legacy, healthPlan(intent("08:00", false), legacy)).items[0].stock, 5);
  // 1,000 take/undo pairs of 0.1 leave exactly the start
  let drift = base([med({ id: "m", times: "08:00", doseQty: "0.1", stock: 3 })]);
  for (let i = 0; i < 1000; i++) { drift = apply(drift, healthPlan(intent("08:00", true), drift)); drift = apply(drift, healthPlan(intent("08:00", false), drift)); }
  assert.equal(drift.items[0].stock, 3);
});

test("WEB-3: a duplicate web tap changes nothing; a stale view is re-read", () => {
  const intent = { kind: "medicine-taken", record: { id: "m", private: true }, day: "20261127", time: "08:00", taken: true };
  let state = base([med({ id: "m", times: "08:00", stock: 5 })]);
  state = apply(state, healthPlan(intent, state));
  const again = healthPlan(intent, state);
  assert.equal(again.mutations.length, 0);
  assert.equal(state.items[0].stock, 4);
  assert.ok(healthPlan(intent, base([med({ id: "m", times: "08:00", stock: 5 })])).reads.length > 0);   // the adapter re-reads these in a transaction
});

test("WEB-5: a web dose write leaves Android-only fields untouched", () => {
  const androidOnly = { unit: "mL", frequency: "Every day", status: "Active", doseQty: "10, 5", doseFood: "Before food, ", ledgerBase: 100, ledger: { a: { k: "take" } }, markedBy: { x: "a" }, ledgerMirror: 100, scheduleFrom: 1 };
  const intent = { kind: "medicine-taken", record: { id: "m", private: true }, day: "20261127", time: "08:00", taken: true };
  const state = base([med({ id: "m", times: "08:00, 21:00", stock: 100, ...androidOnly })]);
  const plan = healthPlan(intent, state);
  for (const key of Object.keys(androidOnly)) assert.ok(!(key in plan.mutations[0].data), `${key} not written by the web dose update`);
  const next = apply(state, plan).items[0];
  for (const [key, value] of Object.entries(androidOnly)) assert.deepEqual(next[key], value);
});

test("WEB-4: canonical times; ambiguous legacy text is flagged and left alone", () => {
  assert.deepEqual(canonicalMedicineTimes("8am; 20:30 /21:15").times, ["08:00", "20:30", "21:15"]);
  assert.deepEqual(canonicalMedicineTimes("08:00 20:00").times, ["08:00", "20:00"]);
  assert.deepEqual(canonicalMedicineTimes("0800, soon").bad, ["0800", "soon"]);
  assert.equal(medicineNeedsReview({ times: "08:00 20:00" }), true);
  assert.equal(medicineNeedsReview({ times: "08:00, 20:00" }), false);
  assert.deepEqual(medicineDoses([med({ id: "l", times: "08:00 20:00" })], now).map((dose) => dose.time), ["08:20"]);      // the established (legacy) reading is kept, as on Android; it is only flagged
  assert.equal(healthOverview(base([med({ id: "l", times: "08:00 20:00" })]), now).needsReview.length, 1);
});

test("WEB-2b: undoing a short dose with no recorded amount gives back nothing, and never guesses a full dose", () => {
  const slot = "20261127_0800";
  const short = med({ times: "08:00", doseQty: "2", stock: 0.5, taken: { [slot]: true }, stockUsed: { [slot]: true }, stockShort: { [slot]: true } });
  const undo = (row) => apply(base([row]), healthPlan({ kind: "medicine-taken", record: select(row), day: "20261127", time: "08:00", taken: false }, base([row]))).items[0];
  assert.equal(undo(short).stock, 0.5, "no amount was recorded, so none is invented");
  const withAmount = med({ times: "08:00", doseQty: "2", stock: 0.5, taken: { [slot]: true }, stockUsed: { [slot]: true }, stockShort: { [slot]: true }, stockDeducted: { [slot]: 1.5 } });
  assert.equal(undo(withAmount).stock, 2, "with the amount Android recorded, the undo gives back exactly 1.5");
});

const listed = (row, year, month, first, count) => Array.from({ length: count }, (_, i) => at(year, month, first + i)).filter((day) => medicineDoses([row], day).length).map(recordDateInput);
test("a medicine is listed only on the days of its frequency, as in the Android app", () => {
  const days = (frequency, startMillis = at(2026, 12, 7)) => listed(med({ times: "08:00", frequency, startMillis }), 2026, 12, 14, 14).map((day) => Number(day.slice(8)));      // 7 and 14 December are Mondays
  assert.deepEqual(days("Once a week"), [14, 21]);
  assert.deepEqual(days("Once a week", at(2026, 12, 9)), [16, 23]);
  assert.deepEqual(days("Once a week", null), [14, 21]);                 // without a start: Mondays, as on Android
  assert.deepEqual(days("Every other day"), [15, 17, 19, 21, 23, 25, 27]);
  assert.deepEqual(days("Weekdays (Mon–Fri)"), [14, 15, 16, 17, 18, 21, 22, 23, 24, 25]);
  assert.deepEqual(days("weekends "), [19, 20, 26, 27]);
  assert.deepEqual(days("As needed"), []);
  for (const text of [undefined, "", "Daily", "something else"]) assert.equal(days(text).length, 14);
  const kotlin = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/health/MedicineModel.kt", import.meta.url), "utf8");
  assert.deepEqual([...kotlin.match(/val FREQUENCIES = listOf\((.*)\)/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]), MEDICINE_FREQUENCIES);
  assert.equal(medicineFrequency({ frequency: "ONCE A WEEK" }), "Once a week");
});
test("adherence counts only the days a medicine is due, and a dose cannot be recorded on another day", () => {
  const weekly = med({ times: "08:00", frequency: "Once a week", startMillis: at(2026, 11, 2), stock: 4, taken: { "20261123_0800": true } });
  assert.deepEqual(medicineAdherence([weekly], now), { scheduled: 1, taken: 1, missed: 0, percent: 100 });
  const intent = (day) => ({ kind: "medicine-taken", record: select(weekly), day, time: "08:00", taken: true });
  assert.throws(() => healthPlan(intent("20261127"), base([weekly])), /not scheduled/);
  assert.equal(apply(base([{ ...weekly, taken: {} }]), healthPlan(intent("20261123"), base([{ ...weekly, taken: {} }]))).items[0].stock, 3);
});
test("a course day picked in India is the same day in a browser abroad, and saving there does not move it", () => {
  const home = process.env.TZ, start = at(2026, 12, 21), end = at(2027, 1, 11);
  const row = med({ times: "08:00", frequency: "Once a week", startMillis: start, endMillis: end });
  try {
    for (const zone of ["Asia/Kolkata", "Asia/Dubai", "Europe/London", "America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Asia/Tokyo", "Australia/Sydney", "Pacific/Auckland"]) {
      process.env.TZ = zone;
      assert.deepEqual(listed(row, 2026, 12, 16, 41), ["2026-12-21", "2026-12-28", "2027-01-04", "2027-01-11"], zone);
      assert.deepEqual([pickedDateInput(start), pickedDateInput(end), pickedDateInput(null), pickedDateInput("")], ["2026-12-21", "2027-01-11", "", ""], zone);
      const saved = serializeRecordValues("medicine", { startMillis: pickedDateInput(start), endMillis: pickedDateInput(end) }, { existing: row });
      process.env.TZ = home;
      assert.deepEqual([pickedDateInput(saved.startMillis), pickedDateInput(saved.endMillis)], ["2026-12-21", "2027-01-11"], "saved in " + zone);
    }
    // A real moment (with seconds) stays a moment of this place.
    assert.equal(pickedDateInput(Date.parse("2026-12-21T20:15:31Z")), "2026-12-22");
  } finally { process.env.TZ = home; }
});

test("a medicine changed in the browser keeps the schedule of the days before (same cases as MedicineHistoryTest.kt)", () => {
  const day = (value) => Math.floor(Date.UTC(new Date(value).getFullYear(), new Date(value).getMonth(), new Date(value).getDate()) / 86400000);
  const hours = (medicine, value) => { const then = medicineScheduleOn(medicine, day(value)); return then ? medicineDoses([then], value).map((dose) => dose.time) : null; };
  const change = (before, values, when = now) => ({ ...before, ...values, ...medicineHistoryPatch(before, values, when) });
  const taken = { "20261124_0800": true, "20261125_0800": true, "20261126_0800": true };
  const syrup = med({ times: "08:00", doseQty: "5", unit: "mL", startMillis: at(2026, 11, 24), taken });
  assert.equal(medicineAdherence([syrup], now).taken, 3);
  // 08:00 moved to 09:00 today: the three earlier doses stay taken. Before this change the web counted all of them as missed.
  const moved = change(syrup, { times: "09:00" });
  assert.deepEqual(Object.keys(moved.scheduleHistory), ["0000-00-00", "2026-11-27"]);
  assert.deepEqual(moved.scheduleHistory["2026-11-27"], { times: "09:00", doseQty: "5", doseFood: "", food: "", frequency: "Every day", status: "Active", startMillis: at(2026, 11, 24), endMillis: -1, unit: "mL" });
  assert.deepEqual(medicineAdherence([moved], now), { scheduled: 4, taken: 3, missed: 1, percent: 75 });
  assert.deepEqual([hours(moved, at(2026, 11, 26)), hours(moved, now)], [["08:00"], ["09:00"]]);
  // Another change keeps every earlier entry and adds its own day.
  const third = change(moved, { times: "08:00, 20:00" }, at(2026, 11, 28));
  assert.deepEqual([hours(third, at(2026, 11, 26)), hours(third, now), hours(third, at(2026, 11, 28))], [["08:00"], ["09:00"], ["08:00", "20:00"]]);
  // A shorter course does not remove doses already taken.
  assert.deepEqual(medicineAdherence([change(syrup, { endMillis: at(2026, 11, 24) })], now), { scheduled: 3, taken: 3, missed: 0, percent: 100 });
  // Paused on the phone: the days before still count, today has no dose.
  const paused = change(syrup, { status: "Paused" });
  assert.deepEqual(medicineAdherence([paused], now), { scheduled: 3, taken: 3, missed: 0, percent: 100 });
  // Name, notes or stock are no schedule.
  assert.deepEqual(medicineHistoryPatch(syrup, { title: "Syrup B", notes: "x", stock: 4 }, now), {});
  // An old cut-off: the days before it stay unknown and get no invented schedule.
  const old = { ...syrup, scheduleFrom: at(2026, 11, 26) }, oldChanged = change(old, { times: "10:00" });
  assert.equal(hours(old, at(2026, 11, 25)), null);
  assert.deepEqual([Object.keys(oldChanged.scheduleHistory), hours(oldChanged, at(2026, 11, 26))], [["2026-11-27"], null]);
  // An entry without last day and unit (earlier app versions) keeps those known before the edit and is not changed in place.
  const early = { ...syrup, endMillis: at(2026, 11, 28), scheduleHistory: { "0000-00-00": { times: "08:00" } } }, edited = change(early, { endMillis: null });
  assert.deepEqual(edited.scheduleHistory["0000-00-00"], { times: "08:00", endMillis: at(2026, 11, 28), unit: "mL" });
  assert.deepEqual(early.scheduleHistory["0000-00-00"], { times: "08:00" });
});

test("saving the medicine form without a change is no new schedule, and a new medicine records when it was added", () => {
  for (const start of [at(2026, 11, 20), at(2026, 11, 20, 9, 41) + 12345]) {
    const row = med({ startMillis: start, endMillis: null, food: "", stock: 4 });
    const values = serializeRecordValues("medicine", { title: row.title, times: row.times, food: "", startMillis: pickedDateInput(start), endMillis: "", stock: "4" }, { existing: row });
    assert.equal(values.startMillis, start);
    assert.equal(medicineScheduleChanged(row, { ...row, ...values }), false);
    assert.equal("createdAtMillis" in values, false);
  }
  assert.equal(serializeRecordValues("medicine", { title: "New", times: "08:00" }, { now }).createdAtMillis, now);
});

test("the medicine form saves the history and never fills in a food instruction", () => {
  const app = readFileSync(new URL("../../web/app.js", import.meta.url), "utf8");
  assert.match(app, /if \(type === "medicine"\) values = \{ \.\.\.values, \.\.\.medicineHistoryPatch\(fresh, values\) \};/);
  assert.match(app, /type === "medicine" && key === "food" && rec \? draft\[key\] \?\? "" : draft\[key\]/);
});

test("pack dates are read as on the phone and never guessed", () => {
  const day = (y, m, d) => Date.UTC(y, m - 1, d) / 86400000;
  assert.equal(medicineExpiryDay("08/2027"), day(2027, 8, 31)); assert.equal(medicineExpiryDay("2-2028"), day(2028, 2, 29)); assert.equal(medicineExpiryDay(" 2026-08-15 "), day(2026, 8, 15));
  for (const bad of ["", "13/2027", "08/27", "2026-02-30", "Aug 2027", null, 82027]) assert.equal(medicineExpiryDay(bad), null, String(bad));
  const state = (expiry) => medicinePackWarnings(med({ expiry }), now).map((row) => row.expired);
  assert.deepEqual(state("2026-11-26"), [true]); assert.deepEqual(state("2026-11-27"), [false]); assert.deepEqual(state("2026-12-27"), [false]); assert.deepEqual(state("2026-12-28"), []); assert.deepEqual(state("soon"), []);
  const packs = { a: { exp: "2026-12-05", s: "spare" }, b: { exp: "10/2026", s: "gone" }, c: { exp: "10/2026", s: "open" }, d: { exp: "", s: "spare" }, e: null };
  assert.deepEqual(medicinePackWarnings(med({ expiry: "11/2026", packs }), now).map((row) => row.text), ["Expires soon. Check the date on the pack.", "Spare pack: Expires soon. Check the date on the pack."]);
});

test("the stock warning follows the real schedule, as on the phone", () => {
  const label = (extra) => medicineSupplyLabel(med(extra), now), today = { "20261127_0800": true, "20261127_2100": true };
  assert.equal(label({}), null); assert.equal(label({ stock: 0 }), "Out of stock"); assert.equal(label({ stock: 1 }), "Less than a day left");
  assert.equal(label({ stock: 2 }), "About 1 day left"); assert.equal(label({ stock: 7 }), "About 3 days left"); assert.equal(label({ stock: 8 }), null);
  assert.equal(label({ stock: 2, taken: today }), "About 2 days left"); assert.equal(label({ stock: 2, skipped: today }), "About 2 days left");
  assert.equal(label({ stock: 4, doseQty: "2, 2" }), "About 1 day left"); assert.equal(label({ stock: 0.5, doseQty: "0.5, 0.5" }), "Less than a day left");
  assert.equal(label({ stock: 2, endMillis: at(2026, 11, 27) }), null, "enough to finish the course"); assert.equal(label({ stock: 0, endMillis: at(2026, 11, 26) }), null, "the course is over");
  assert.equal(label({ stock: 2, frequency: "Once a week" }), null, "next due in five days"); assert.equal(label({ stock: 0, status: "Paused" }), null);
  assert.equal(label({ stock: 3, frequency: "As needed" }), null); assert.equal(label({ stock: 0, frequency: "As needed" }), "Out of stock"); assert.equal(label({ stock: 4, times: "" }), "4 left");
});

test("medicines with something to say are listed even when not due today, and a skipped dose says so", () => {
  const rows = [med({ id: "a", title: "B", expiry: "10/2026", frequency: "Once a week" }), med({ id: "b", title: "A", stock: 0, frequency: "As needed" }), med({ id: "c", expiry: "10/2026", status: "Discontinued" }), med({ id: "d", expiry: "10/2026", isDeleted: true }), med({ id: "e" })];
  assert.deepEqual(healthOverview(base(rows)).medicineNotes.map((note) => note.medicine.id), ["b", "a"]);
  const dose = (extra) => medicineDoses([med(extra)], now)[0];
  assert.equal(dose({ skipped: { "20261127_0800": true } }).skipped, true); assert.equal(dose({ skipped: { "20261127_0800": true }, taken: { "20261127_0800": true } }).skipped, false); assert.equal(dose({}).skipped, false);
});
