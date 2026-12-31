/** Manual-health contracts from HealthScreen, PeriodScreen/PeriodMath, HealthMath
 * and GymScreens. Pure bookkeeping only: no sensors, network, AI or advice. */
import { recordDateToMillis, recordDateInput, normalizeRecordTime, canonicalMedicineTimes, pickedDayNumber } from "./record-catalog.mjs";

export const HEALTH_DAY = 86400000;
export const PERIOD_FLOWS = ["Light", "Medium", "Heavy"];
export const PERIOD_SYMPTOMS = ["Cramps", "Headache", "Mood swings", "Bloating", "Back pain", "Tired", "Acne", "Cravings"];
const own = (value, key) => Object.prototype.hasOwnProperty.call(value || {}, key);
const finite = (value) => typeof value === "number" && Number.isFinite(value);
const active = (row) => row && !row.isDeleted;
const validId = (value) => typeof value === "string" && value.length > 0 && value.length <= 700 && !value.includes("/") && value !== "." && value !== "..";
export const healthRecordKey = (row) => `${row?._private ? "private" : "family"}:${row?.id || ""}`;
export const healthDayKey = (value = Date.now()) => recordDateInput(value).replaceAll("-", "");
const startOfDay = (value) => { const date = new Date(value); date.setHours(0, 0, 0, 0); return date.getTime(); };
const calendarDay = (value) => { const date = new Date(value); return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / HEALTH_DAY); };
const addDays = (value, count) => { const date = new Date(value); date.setDate(date.getDate() + count); return date.getTime(); };

export function healthDayMillis(day) {
  if (!/^\d{8}$/.test(String(day))) throw new Error("Choose a valid day.");
  return recordDateToMillis(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`);
}

export function medicineTimes(text) {
  return [...new Set(String(text || "").split(/[,;/\n]/).map(normalizeRecordTime).filter(Boolean))].sort();
}

// Android-only medicine fields (status, frequency) are respected here without being edited: a paused, discontinued or archived
// medicine has no scheduled doses, and an as-needed one has none either (it stays listed separately, never reminded).
const INACTIVE_MEDICINE = new Set(["paused", "discontinued", "archived"]);
export function medicineInactive(medicine) { return medicine?.archived === true || INACTIVE_MEDICINE.has(String(medicine?.status ?? "").trim().toLowerCase()); }
export function medicineAsNeeded(medicine) { return /^as[ -]?needed$/i.test(String(medicine?.frequency ?? "").trim()); }
export function medicineScheduled(medicine) { return !medicineInactive(medicine) && !medicineAsNeeded(medicine); }
export function asNeededMedicines(items) { return items.filter((row) => active(row) && row.type === "medicine" && !medicineInactive(row) && medicineAsNeeded(row)); }

/** A saved text the browser cannot read the same way Android does (legacy space-separated or unreadable): shown for review, never rewritten. */
export function medicineNeedsReview(medicine) {
  const text = String(medicine?.times ?? "").trim();
  if (!text) return false;
  const { bad } = canonicalMedicineTimes(text);
  return bad.length > 0 || String(text).split(/[,;/\n]/).some((part) => /^\d{1,2}:\d{2}\s+\d{1,2}:\d{2}/.test(part.trim()));
}
/** Quantity for one dose time: the per-time amount when the counts line up, else 1. Exact to 6 decimals, in micro-units. */
export function medicineDoseMicros(medicine, time) {
  const times = medicineTimes(medicine?.times), qty = String(medicine?.doseQty ?? "").split(",").map((part) => part.trim());
  if (qty.length !== times.length) return 1_000_000;
  const text = qty[times.indexOf(time)];
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(text || "")) return 1_000_000;
  const micros = Math.round(Number(text) * 1_000_000);
  return micros > 0 ? micros : 1_000_000;
}

export const MEDICINE_FREQUENCIES = ["Every day", "Every other day", "Weekdays (Mon–Fri)", "Weekends", "Once a week", "As needed"];
/** An unknown or missing text means every day, as in MedicineModel.frequency on Android. */
export function medicineFrequency(medicine) {
  const text = String(medicine?.frequency ?? "").trim().toLowerCase();
  return MEDICINE_FREQUENCIES.find((name) => name.toLowerCase() === text) || "Every day";
}
const MONDAY_1970 = 4;                              // 5 January 1970, the day number Android counts from without a start date
/** Same days as MedicineModel.versions on Android. [day] is a day number (calendarDay). */
export function medicineDueOn(medicine, day) {
  const start = finite(medicine?.startMillis) ? pickedDayNumber(medicine.startMillis) : null, end = finite(medicine?.endMillis) ? pickedDayNumber(medicine.endMillis) : null;
  if ((start !== null && day < start) || (end !== null && day > end)) return false;
  const from = start ?? MONDAY_1970, weekday = (((day - MONDAY_1970) % 7) + 7) % 7;       // 0 = Monday
  switch (medicineFrequency(medicine)) {
    case "Every other day": return Math.abs(day - from) % 2 === 0;
    case "Weekdays (Mon–Fri)": return weekday < 5;
    case "Weekends": return weekday > 4;
    case "Once a week": return Math.abs(day - from) % 7 === 0;
    default: return true;
  }
}

export function medicineDoses(items, now = Date.now()) {
  const day = healthDayKey(now), today = startOfDay(now), out = [];
  for (const medicine of items.filter((row) => active(row) && row.type === "medicine" && medicineScheduled(row))) {
    if (!medicineDueOn(medicine, calendarDay(now))) continue;
    for (const time of medicineTimes(medicine.times)) {
      const [hour, minute] = time.split(":").map(Number), due = new Date(today);
      due.setHours(hour, minute, 0, 0);
      const slot = `${day}_${time.replace(":", "")}`;
      out.push({ medicine, time, slot, dueMillis: due.getTime(), taken: medicine.taken?.[slot] === true, skipped: medicine.skipped?.[slot] === true && medicine.taken?.[slot] !== true });
    }
  }
  return out.sort((a, b) => a.dueMillis - b.dueMillis || String(a.medicine.title).localeCompare(String(b.medicine.title)));
}

// ---- packs and stock: the same rules and words as MedicineExpiry, MedicinePacks and MedicineModel.supply on Android. Shown only, never saved. ----
/** Day number of the date copied from a pack, or null when it cannot be read. A month and year means the last day of that month. */
export function medicineExpiryDay(value) {
  const written = typeof value === "string" ? value.trim() : "", month = /^(0?[1-9]|1[0-2])\s*[/.-]\s*(\d{4})$/.exec(written), full = /^(\d{4})-(\d{2})-(\d{2})$/.exec(written);
  if (month) return Date.UTC(Number(month[2]), Number(month[1]), 0) / HEALTH_DAY;
  if (!full) return null;
  const day = Date.UTC(Number(full[1]), Number(full[2]) - 1, Number(full[3])) / HEALTH_DAY;
  return dateKey(day) === written ? day : null;
}
/** Packs past or near their date, soonest first: the pack in use and every spare pack. */
export function medicinePackWarnings(medicine, now = Date.now()) {
  const spare = Object.values(plainMap(medicine?.packs) ? medicine.packs : {}).filter((pack) => plainMap(pack) && pack.s === "spare").map((pack) => ({ expiry: pack.exp, spare: true }));
  return [{ expiry: medicine?.expiry, spare: false }, ...spare].map((pack) => ({ ...pack, day: medicineExpiryDay(pack.expiry) }))
    .filter((pack) => pack.day !== null && pack.day - calendarDay(now) <= 30).sort((a, b) => a.day - b.day)
    .map((pack) => ({ expiry: pack.expiry.trim(), spare: pack.spare, expired: pack.day < calendarDay(now),
      text: (pack.spare ? "Spare pack: " : "") + (pack.day < calendarDay(now) ? "Past the expiry date on the pack. Do not rely on it: check the pack and ask a pharmacist." : "Expires soon. Check the date on the pack.") }));
}
/** "Out of stock", "About 2 days left" and so on, or null when there is nothing to say. Counted from the real schedule; an estimate only. */
export function medicineSupplyLabel(medicine, now = Date.now()) {
  if (!finite(medicine?.stock) || medicineInactive(medicine)) return null;
  const today = calendarDay(now), start = finite(medicine.startMillis) ? pickedDayNumber(medicine.startMillis) : null, end = finite(medicine.endMillis) ? pickedDayNumber(medicine.endMillis) : null;
  if (end !== null && end < today) return null;
  const times = medicineAsNeeded(medicine) || (start !== null && end !== null && end < start) ? [] : medicineTimes(medicine.times);
  if (!times.length) return medicine.stock <= 0 ? "Out of stock" : medicine.stock <= 5 && !medicineAsNeeded(medicine) ? `${Math.trunc(medicine.stock)} left` : null;
  const doses = times.map((time) => ({ slot: `${healthDayKey(now)}_${time.replace(":", "")}`, micros: medicineDoseMicros(medicine, time) }));
  let left = Math.round(medicine.stock * 1_000_000);
  const span = end === null ? 400 : Math.min(3650, end - today + 1);
  for (let i = 0; i < span; i++) {
    if (!medicineDueOn(medicine, today + i)) continue;
    for (const dose of doses) {
      if (i === 0 && (medicine.taken?.[dose.slot] === true || medicine.skipped?.[dose.slot] === true)) continue;
      if (left >= dose.micros) { left -= dose.micros; continue; }
      if (medicine.stock <= 0) return "Out of stock";
      return i === 0 ? "Less than a day left" : i === 1 ? "About 1 day left" : i <= 3 ? `About ${i} days left` : null;
    }
  }
  return null;
}
/** Every medicine in use with something to say about its packs or stock, also one that is not due today or only taken when needed. */
export function medicineNotes(items, now = Date.now()) {
  return items.filter((row) => active(row) && row.type === "medicine" && !medicineInactive(row))
    .map((medicine) => ({ medicine, supply: medicineSupplyLabel(medicine, now), packs: medicinePackWarnings(medicine, now) }))
    .filter((note) => note.supply || note.packs.length).sort((a, b) => String(a.medicine.title).localeCompare(String(b.medicine.title)));
}

// ---- schedule history: an earlier day is judged by the schedule in force on it. Same rules as MedicineModel on Android. ----
const MEDICINE_STATUSES = ["Active", "Paused", "Discontinued", "Archived"], HISTORY_BASE = "0000-00-00";
const text = (value) => typeof value === "string" ? value : "";
const moment = (value) => finite(value) ? Math.trunc(value) : null;
const plainMap = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const dateKey = (day) => new Date(day * 86400000).toISOString().slice(0, 10);
const medicineStatus = (medicine) => MEDICINE_STATUSES.find((name) => name.toLowerCase() === text(medicine?.status).trim().toLowerCase()) || "Active";
const medicineUnit = (medicine) => text(medicine?.unit).trim() || "dose";
/** Each time with its quantity and food instruction; lists count only when they have one part for each time. */
function medicineRows(medicine) {
  const times = medicineTimes(medicine?.times), parts = (value) => value.split(",").map((part) => part.trim());
  const qty = text(medicine?.doseQty).trim() ? parts(medicine.doseQty) : [], food = typeof medicine?.doseFood === "string" ? parts(medicine.doseFood) : [];
  const one = text(medicine?.food).trim(), general = one.toLowerCase() === "any time" ? "" : one;
  const amount = (value) => /^\d{1,12}(\.\d{1,6})?$/.test(value) && Number(value) > 0 ? value : null;
  return times.map((time, i) => [time, qty.length === times.length ? amount(qty[i]) : null, food.length === times.length ? food[i] : general]);
}
function medicineSnapshot(medicine) {
  return {
    times: text(medicine?.times), doseQty: text(medicine?.doseQty), doseFood: text(medicine?.doseFood), food: text(medicine?.food),
    frequency: medicineFrequency(medicine), status: medicineStatus(medicine), startMillis: moment(medicine?.startMillis) ?? -1, endMillis: moment(medicine?.endMillis) ?? -1, unit: medicineUnit(medicine),
  };
}
export function medicineScheduleChanged(before, after) {
  const parts = (medicine) => JSON.stringify([medicineRows(medicine), medicineFrequency(medicine), medicineStatus(medicine), medicineUnit(medicine), moment(medicine?.startMillis), moment(medicine?.endMillis)]);
  return parts(before) !== parts(after);
}
/** What to save with an edited medicine so that earlier days keep their schedule; nothing when the schedule is the same. */
export function medicineHistoryPatch(before, values, now = Date.now()) {
  const after = { ...before, ...values };
  if (!medicineScheduleChanged(before, after)) return {};
  const history = {};
  for (const [key, entry] of Object.entries(plainMap(before.scheduleHistory) ? before.scheduleHistory : {})) {
    // Entries of earlier app versions have no last day and no unit: they keep the ones known just before this edit.
    if (plainMap(entry)) history[key] = { endMillis: moment(before.endMillis) ?? -1, unit: medicineUnit(before), ...entry };
  }
  if (!Object.keys(history).length && before.scheduleFrom == null) history[HISTORY_BASE] = medicineSnapshot(before);
  history[dateKey(calendarDay(now))] = medicineSnapshot(after);
  return { scheduleHistory: history };
}
/** The medicine as it was scheduled on a day number, or null when that is not known: then no dose is counted. */
export function medicineScheduleOn(medicine, day) {
  const history = Object.entries(plainMap(medicine.scheduleHistory) ? medicine.scheduleHistory : {}).filter(([, entry]) => plainMap(entry));
  if (!history.length) return finite(medicine.scheduleFrom) && day < calendarDay(medicine.scheduleFrom) ? null : medicine;
  const key = dateKey(day), entry = history.filter(([from]) => from <= key).sort(([a], [b]) => a < b ? 1 : -1)[0]?.[1];
  if (!entry) return null;
  const then = { ...medicine, ...entry };
  for (const bound of ["startMillis", "endMillis"]) if (then[bound] === -1) then[bound] = null;
  return then;
}

/** Same one-hour grace, skipped doses and denominator as native HealthMath.adherence with MedicineModel.adherenceTimesOn. */
export function medicineAdherence(items, now = Date.now(), days = 7) {
  let scheduled = 0, taken = 0;
  for (const medicine of items.filter((row) => active(row) && row.type === "medicine")) {
    for (let i = 0; i < days; i++) {
      const date = addDays(now, -i), day = calendarDay(date), then = medicineScheduleOn(medicine, day);
      // Without a start date a medicine counts from the day it was added; when that is not known either, from today.
      if (!then || day < (finite(then.startMillis) ? pickedDayNumber(then.startMillis) : calendarDay(finite(medicine.createdAtMillis) ? medicine.createdAtMillis : now))) continue;
      for (const dose of medicineDoses([then], date)) {
        if (dose.dueMillis + 3600000 > now || medicine.skipped?.[dose.slot] === true && !dose.taken) continue;
        scheduled++;
        if (dose.taken) taken++;
      }
    }
  }
  return { scheduled, taken, missed: scheduled - taken, percent: scheduled ? Math.floor((taken * 100 + scheduled / 2) / scheduled) : null };
}

export function habitStreak(doneDays, now = Date.now()) {
  const days = new Set(Array.isArray(doneDays) ? doneDays : []);
  let day = now, total = 0;
  if (!days.has(healthDayKey(day))) day = addDays(day, -1);
  while (days.has(healthDayKey(day)) && total < days.size) { total++; day = addDays(day, -1); }
  return total;
}

/** Average uses only days with calories entered, never an invented zero-day. */
export function foodSummary(items, now = Date.now()) {
  const today = calendarDay(now), byDay = new Map();
  const rows = items.filter((row) => active(row) && row.type === "food" && finite(row.dateMillis));
  const todayRows = rows.filter((row) => calendarDay(row.dateMillis) === today);
  for (const row of rows) {
    const day = calendarDay(row.dateMillis);
    if (day >= today - 6 && day <= today && finite(row.kcal) && row.kcal > 0) byDay.set(day, (byDay.get(day) || 0) + row.kcal);
  }
  const todayKcal = Math.round(todayRows.reduce((sum, row) => sum + (finite(row.kcal) && row.kcal > 0 ? row.kcal : 0), 0));
  return {
    todayKcal, todayRows,
    todayWithoutKcal: todayRows.filter((row) => !finite(row.kcal) || row.kcal <= 0).length,
    weekAverageKcal: byDay.size ? Math.round([...byDay.values()].reduce((sum, value) => sum + value, 0) / byDay.size) : null,
    loggedDays: byDay.size,
  };
}

export function periodPrediction(items, now = Date.now()) {
  const rows = items.filter((row) => active(row) && row.type === "period" && row._private === true && finite(row.startMillis)).sort((a, b) => a.startMillis - b.startMillis);
  if (!rows.length) return null;
  const starts = [...new Set(rows.map((row) => startOfDay(row.startMillis)))];
  const gaps = starts.slice(1).map((value, i) => calendarDay(value) - calendarDay(starts[i])).filter((days) => days >= 18 && days <= 60).slice(-6);
  const lengths = rows.filter((row) => finite(row.endMillis) && row.endMillis >= row.startMillis)
    .map((row) => calendarDay(row.endMillis) - calendarDay(row.startMillis) + 1).filter((days) => days >= 1 && days <= 12).slice(-6);
  const average = (values, fallback) => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : fallback;
  const avgCycle = average(gaps, 28), avgLength = average(lengths, 5), lastStart = starts.at(-1);
  let nextStart = addDays(lastStart, avgCycle);
  const distance = calendarDay(now) - calendarDay(nextStart);
  if (distance > 10) nextStart = addDays(nextStart, Math.ceil((distance - 10) / avgCycle) * avgCycle);
  const ovulation = addDays(nextStart, -14);
  return { lastStart, avgCycle, avgLength, nextStart, ovulation, fertileStart: addDays(ovulation, -5), fertileEnd: addDays(ovulation, 1),
    cycleDay: calendarDay(now) - calendarDay(lastStart) + 1, loggedCycles: starts.length, usedDefaultCycle: !gaps.length, usedDefaultLength: !lengths.length };
}

export function periodDayKind(day, items, prediction = periodPrediction(items, day)) {
  const value = calendarDay(day);
  for (const row of items.filter((row) => active(row) && row.type === "period" && row._private === true && finite(row.startMillis))) {
    const start = calendarDay(row.startMillis), end = finite(row.endMillis) ? calendarDay(row.endMillis) : start + (prediction?.avgLength || 5) - 1;
    if (value >= start && value <= end) return "period";
  }
  if (!prediction) return "";
  if (value >= calendarDay(prediction.nextStart) && value < calendarDay(prediction.nextStart) + prediction.avgLength) return "predicted";
  if (value === calendarDay(prediction.ovulation)) return "ovulation";
  if (value >= calendarDay(prediction.fertileStart) && value <= calendarDay(prediction.fertileEnd)) return "fertile";
  return "";
}

export function currentPeriod(items, now = Date.now()) {
  const today = calendarDay(now);
  return items.filter((row) => active(row) && row.type === "period" && row._private === true && finite(row.startMillis))
    .sort((a, b) => b.startMillis - a.startMillis).find((row) => {
      const start = calendarDay(row.startMillis);
      return start <= today && today - start < 12 && (!finite(row.endMillis) || calendarDay(row.endMillis) >= today);
    }) || null;
}

export const oneRepMax = (weight, reps) => reps <= 1 ? weight : weight * (1 + reps / 30);
export const gymVolume = (sets) => sets.reduce((sum, set) => sum + set.weight * set.reps, 0);
/** Every session you may see; bests only from the sessions that are [mine]. */
export function gymHistory(items, mine = () => true) {
  const history = items.filter((row) => active(row) && row.type === "workout" && Array.isArray(row.gymSets)).sort((a, b) => (b.dateMillis || 0) - (a.dateMillis || 0));
  const bests = new Map();
  for (const row of history.filter(mine)) for (const set of row.gymSets) {
    if (!set || !finite(set.weight) || !finite(set.reps) || set.weight <= 0 || set.reps <= 0) continue;
    const estimate = oneRepMax(set.weight, Math.trunc(set.reps));
    if (Number.isFinite(estimate)) bests.set(String(set.exercise || "Exercise"), Math.max(bests.get(set.exercise) || 0, estimate));
  }
  return { history, bests: [...bests].map(([exercise, value]) => ({ exercise, value: Math.round(value * 10) / 10 })).sort((a, b) => b.value - a.value) };
}

/** HealthMath.isOwnEntry on the phone, for workouts and meals: named for this person, or without a name and logged by them. */
export function isOwnEntry(row, state) {
  const uid = state.user?.uid, text = (value) => typeof value === "string" ? value.trim() : "", same = (a, b) => a.toLowerCase() === b.toLowerCase();
  if (!uid || !active(row) || !["workout", "food"].includes(row.type)) return false;
  if (text(row.memberUid)) return text(row.memberUid) === uid;
  const name = text(row.memberName);
  if (name) return same(name, text(state.user.name)) && !(state.members || []).some((member) => member.uid !== uid && same(name, text(member.name)));
  return row.createdByUid === uid || row._private === true && !text(row.createdByUid);
}

export function healthOverview(state, now = state.now ?? Date.now()) {
  const rows = (state.items || []).filter(active), day = healthDayKey(now), mine = (row) => isOwnEntry(row, state);
  const water = (state.activity || []).find((row) => row.id === day && row._private === true);
  return { day, water: water && finite(water.water) ? { value: water.water, recorded: true } : { value: null, recorded: false },
    doses: medicineDoses(rows, now), medicineNotes: medicineNotes(rows, now), asNeeded: asNeededMedicines(rows), needsReview: rows.filter((row) => active(row) && row.type === "medicine" && medicineScheduled(row) && medicineNeedsReview(row)), adherence: medicineAdherence(rows, now),
    habits: rows.filter((row) => row.type === "habit").map((row) => ({ ...row, done: Array.isArray(row.doneDays) && row.doneDays.includes(day), streak: habitStreak(row.doneDays, now) })),
    food: { ...foodSummary(rows.filter(mine), now), todayRows: foodSummary(rows, now).todayRows }, gym: gymHistory(rows, mine), periods: rows.filter((row) => row.type === "period" && row._private === true).sort((a, b) => (b.startMillis || 0) - (a.startMillis || 0)),
    currentPeriod: currentPeriod(rows, now), prediction: periodPrediction(rows, now),
    activeMinutes: rows.filter((row) => row.type === "workout" && isOwnEntry(row, state) && finite(row.dateMillis) && calendarDay(row.dateMillis) >= calendarDay(now) - 6 && calendarDay(row.dateMillis) <= calendarDay(now))
      .reduce((sum, row) => sum + (finite(row.minutes) && row.minutes > 0 ? row.minutes : 0), 0) };
}

function reference(collection, id, privateScope) {
  if (!["items", "activity"].includes(collection) || !validId(id) || typeof privateScope !== "boolean" || (collection === "activity" && !privateScope)) throw new Error("This health record is unavailable.");
  return { collection, id, private: privateScope };
}
const refKey = (ref) => `${ref.collection}:${ref.private ? "private" : "family"}:${ref.id}`;
const find = (state, ref) => (state[ref.collection] || []).find((row) => row.id === ref.id && !!row._private === ref.private) || null;
export function withHealthDocuments(state, documents) {
  const out = { ...state, items: [...(state.items || [])], activity: [...(state.activity || [])] };
  for (const document of documents) {
    const ref = reference(document.collection, document.id, document.private);
    out[ref.collection] = out[ref.collection].filter((row) => !(row.id === ref.id && !!row._private === ref.private));
    if (document.data != null) out[ref.collection].push({ ...document.data, id: ref.id, _private: ref.private });
  }
  return out;
}
function validateOperationId(value) {
  if (!/^[a-zA-Z0-9_-]{8,100}$/.test(String(value || ""))) throw new Error("Reopen the form before saving this log.");
  return value;
}
function validateLoggedDate(value, now) {
  const millis = recordDateToMillis(value);
  if (millis == null || calendarDay(millis) > calendarDay(now)) throw new Error("Choose today or an earlier date for a completed log.");
  return millis;
}
function validateSets(sets) {
  if (!Array.isArray(sets) || !sets.length || sets.length > 500) throw new Error("Log between 1 and 500 sets before saving.");
  return sets.map((set) => {
    const exercise = String(set?.exercise || "").trim(), weight = set?.weight, reps = set?.reps;
    if (!exercise || exercise.length > 160 || !finite(weight) || weight < 0 || !finite(reps) || !Number.isInteger(reps) || reps <= 0 || reps > 100000) throw new Error("Each set needs an exercise, a non-negative weight and a positive whole number of repetitions.");
    return { exercise, weight, reps };
  });
}

/**
 * Pure plan, compatible with finance: re-read .reads in a Firestore transaction,
 * overlay via withHealthDocuments, recompute, then apply .mutations atomically.
 * New period/gym logs and activity are always private. Existing medicine/habit
 * actions retain the record's intentional scope. canWrite is an adapter gate.
 */
export function healthPlan(intent, state) {
  if (!state.user?.uid) throw new Error("Sign in before saving a health log.");
  const kinds = ["water", "medicine-taken", "medicine-skip", "habit-done", "period-save", "period-remove", "gym-save"];
  if (!intent || !kinds.includes(intent.kind)) throw new Error("Choose a supported health action.");
  const now = state.now ?? Date.now(), reads = new Map(), mutations = [];
  const read = (ref) => { reads.set(refKey(ref), ref); return find(state, ref); };
  const write = (ref, data, type) => { const current = read(ref); mutations.push({ op: current ? "update" : "set", ...ref, data, recordType: type, ...(current ? {} : { createOnly: true }) }); };
  const finish = (result, alreadyRecorded = false) => ({ reads: [...reads.values()], mutations, result, alreadyRecorded });
  const audit = { updatedAt: now, updatedByUid: state.user.uid, updatedByName: state.user.name || state.user.displayName || "" };
  const actor = { ...audit, createdAt: now, createdByUid: state.user.uid, createdByName: audit.updatedByName, isDeleted: false };
  if (intent.kind === "water") {
    const op = validateOperationId(intent.operationId), day = intent.day || healthDayKey(now);
    validateLoggedDate(healthDayMillis(day), now);
    if (intent.delta !== 1 && intent.delta !== -1) throw new Error("Add or remove one logged glass at a time.");
    const ref = reference("activity", day, true), current = read(ref);
    const operations = current?._waterOperations && typeof current._waterOperations === "object" && !Array.isArray(current._waterOperations) ? current._waterOperations : {};
    if (own(operations, op)) return finish("This glass is already recorded.", true);
    const previous = finite(current?.water) ? current.water : 0;
    const water = Math.max(0, Math.min(30, Math.trunc(previous) + intent.delta));
    if (water === previous && current) return finish(`Water log is already at ${water} glasses.`, true);
    // One bounded map per day makes retries safe without a new collection/type.
    const recent = Object.entries(operations).filter(([, value]) => finite(value)).sort((a, b) => a[1] - b[1]).slice(-499);
    write(ref, { day, water, ...audit, _waterOperations: { ...Object.fromEntries(recent), [op]: now } }, "activity");
    return finish(`Water saved: ${water} ${water === 1 ? "glass" : "glasses"}.`);
  }
  if (intent.kind === "medicine-skip") {
    // The same mark as Skip on the phone (MedicineLedger.skip): no stock change, not counted as missed, and no more reminder for this dose.
    const ref = reference("items", intent.record?.id, intent.record?.private), current = read(ref);
    if (!active(current) || current.type !== "medicine") throw new Error("This record changed or was removed. Refresh before logging.");
    const date = validateLoggedDate(healthDayMillis(intent.day || healthDayKey(now)), now), time = normalizeRecordTime(intent.time);
    const dose = medicineDoses([current], date).find((row) => row.time === time);
    if (!dose) throw new Error("That dose is not scheduled on this day.");
    if (dose.taken) return finish("This dose is already marked taken. Nothing was changed.", true);
    if (dose.skipped) return finish("Dose already marked skipped.", true);
    write(ref, { [`skipped.${dose.slot}`]: true, ...audit }, "medicine");
    return finish("Dose marked skipped.");
  }
  if (intent.kind === "medicine-taken" || intent.kind === "habit-done") {
    const selected = intent.record, type = intent.kind === "medicine-taken" ? "medicine" : "habit";
    const ref = reference("items", selected?.id, selected?.private), current = read(ref);
    if (!active(current) || current.type !== type) throw new Error("This record changed or was removed. Refresh before logging.");
    const day = intent.day || healthDayKey(now), date = validateLoggedDate(healthDayMillis(day), now);
    const desired = intent.kind === "medicine-taken" ? intent.taken : intent.done;
    if (typeof desired !== "boolean") throw new Error("Choose the intended completed state.");
    if (type === "medicine") {
      const time = normalizeRecordTime(intent.time);
      const dose = medicineDoses([current], date).find((row) => row.time === time);
      if (!dose) throw new Error("That dose is not scheduled on this day.");
      if (dose.taken === desired) return finish(desired ? "Dose already marked taken." : "Dose already unmarked.", true);
      const data = { [`taken.${dose.slot}`]: desired, ...audit };
      if (desired && current.skipped?.[dose.slot] === true) data[`skipped.${dose.slot}`] = false;      // as MedicineLedger.take
      if (finite(current.stock)) {
        // Exact micro-unit arithmetic. A take never drives the count below zero; an undo gives back only what that take removed.
        const micros = medicineDoseMicros(current, time), have = Math.max(0, Math.round(current.stock * 1_000_000));
        if (desired) {
          const used = Math.min(micros, have);
          data.stock = (have - used) / 1_000_000;
          data[`stockUsed.${dose.slot}`] = used > 0; data[`stockShort.${dose.slot}`] = used < micros; data[`stockDeducted.${dose.slot}`] = used / 1_000_000;
        } else {
          const known = current.stockDeducted?.[dose.slot], flagged = current.stockUsed?.[dose.slot];
          // Never guess what a short dose took: with no recorded amount, a dose flagged short gives back nothing here (WEB-2b).
          const short = current.stockShort?.[dose.slot] === true;
          const back = finite(known) ? Math.round(known * 1_000_000) : flagged === false || short ? 0 : micros;
          data.stock = (have + back) / 1_000_000;
          data[`stockUsed.${dose.slot}`] = false; data[`stockShort.${dose.slot}`] = false; data[`stockDeducted.${dose.slot}`] = 0;
        }
      }
      write(ref, data, type);
      return finish(desired ? "Dose marked taken." : "Dose unmarked; stock restored when tracked.");
    }
    const days = Array.isArray(current.doneDays) ? current.doneDays.filter((value) => typeof value === "string") : [];
    if (days.includes(day) === desired) return finish(desired ? "Habit already checked for this day." : "Habit already unchecked.", true);
    write(ref, { doneDays: desired ? [...new Set([...days, day])] : days.filter((value) => value !== day), ...audit }, type);
    return finish(desired ? "Habit checked for this day." : "Habit unchecked for this day.");
  }
  if (intent.kind === "period-save" || intent.kind === "period-remove") {
    if (intent.record && intent.record.private !== true) throw new Error("Period logs must remain Only me.");
    const op = intent.record ? null : validateOperationId(intent.operationId);
    const ref = reference("items", intent.record?.id || `web_period_${op}`, true), current = read(ref);
    if (current && (!active(current) || current.type !== "period")) throw new Error("This period log is unavailable.");
    if (intent.record && !current) throw new Error("This period log was removed. Refresh before saving.");
    if (!intent.record && current) {
      if (current._healthOperationId === op) return finish("This period is already recorded.", true);
      throw new Error("Open a new period form before saving.");
    }
    if (intent.kind === "period-remove") {
      if (!current) throw new Error("Select an existing period log.");
      write(ref, { isDeleted: true, deletedAt: now, deletedByUid: state.user.uid, ...audit }, "period");
      return finish("Period log removed.");
    }
    const values = intent.values || {}, data = {};
    if (!current || own(values, "startMillis")) data.startMillis = validateLoggedDate(values.startMillis, now);
    if (!current || own(values, "endMillis")) data.endMillis = values.endMillis == null || values.endMillis === "" ? null : validateLoggedDate(values.endMillis, now);
    const start = data.startMillis ?? current?.startMillis, end = own(data, "endMillis") ? data.endMillis : current?.endMillis;
    if (!finite(start) || (end != null && end < start)) throw new Error("The end date must be on or after the start date.");
    if (!current || own(values, "flow")) {
      const flow = String(values.flow || "");
      if (flow && !PERIOD_FLOWS.includes(flow)) throw new Error("Choose a listed flow or leave it blank.");
      data.flow = flow;
    }
    if (!current || own(values, "symptoms")) {
      const symptoms = values.symptoms || [];
      if (!Array.isArray(symptoms) || symptoms.some((value) => !PERIOD_SYMPTOMS.includes(value))) throw new Error("Choose symptoms from the listed options.");
      data.symptoms = [...new Set(symptoms)];
    }
    write(ref, { ...(current ? audit : { ...actor, type: "period", title: "Period", _healthOperationId: op }), ...data }, "period");
    return finish(current ? "Period log updated." : "Period saved privately.");
  }
  const op = validateOperationId(intent.operationId), ref = reference("items", `web_gym_${op}`, true), previous = read(ref);
  if (previous) {
    if (previous._healthOperationId === op && previous.type === "workout") return finish("This workout is already recorded.", true);
    throw new Error("Start a new session before saving.");
  }
  const sets = validateSets(intent.sets), minutes = intent.minutes;
  if (!finite(minutes) || minutes < 1 || minutes > 1440) throw new Error("Enter a workout duration between 1 and 1440 minutes.");
  const dateMillis = validateLoggedDate(intent.dateMillis, now), volumeKg = gymVolume(sets);
  if (!Number.isFinite(volumeKg)) throw new Error("The logged set volume is too large.");
  const planName = String(intent.name || "Gym").trim().slice(0, 160);
  write(ref, { ...actor, type: "workout", activity: "Gym", minutes, minutesText: `${Math.trunc(minutes)} min`, dateMillis,
    memberName: actor.createdByName, notes: `${planName}: ${[...new Set(sets.map((set) => set.exercise))].join(", ")}`,
    gymSets: sets, volumeKg, _healthOperationId: op }, "workout");
  return finish("Workout saved privately.");
}

// Existing Android exercise library and preset plans; no generated training advice.
export const GYM_EXERCISES = [
  {"name": "Bench press", "muscle": "Chest", "equipment": "Barbell", "how": "Lie on the bench, lower the bar to mid-chest, press up with elbows about 45° from the body."},
  {"name": "Incline dumbbell press", "muscle": "Chest", "equipment": "Dumbbells", "how": "Bench at 30°, press the dumbbells up and slightly together."},
  {"name": "Push-up", "muscle": "Chest", "equipment": "Body weight", "how": "Hands under shoulders, body straight, lower the chest to just above the floor."},
  {"name": "Chest fly", "muscle": "Chest", "equipment": "Dumbbells or cable", "how": "Soft elbows, open the arms wide, squeeze back together."},
  {"name": "Overhead press", "muscle": "Shoulders", "equipment": "Barbell or dumbbells", "how": "Brace the core, press overhead until arms are straight, head through at the top."},
  {"name": "Lateral raise", "muscle": "Shoulders", "equipment": "Dumbbells", "how": "Raise to shoulder height with a slight bend in the elbows."},
  {"name": "Face pull", "muscle": "Shoulders", "equipment": "Cable", "how": "Pull the rope towards the face, elbows high, squeeze the shoulder blades."},
  {"name": "Pull-up", "muscle": "Back", "equipment": "Bar", "how": "Hang with straight arms, pull until the chin passes the bar."},
  {"name": "Lat pulldown", "muscle": "Back", "equipment": "Cable", "how": "Pull the bar to the upper chest, keep the chest up."},
  {"name": "Barbell row", "muscle": "Back", "equipment": "Barbell", "how": "Hinge forward with a flat back, row the bar to the lower ribs."},
  {"name": "Seated cable row", "muscle": "Back", "equipment": "Cable", "how": "Sit tall, pull the handle to the stomach, shoulders back."},
  {"name": "Deadlift", "muscle": "Back", "equipment": "Barbell", "how": "Bar over mid-foot, flat back, push the floor away and stand tall."},
  {"name": "Squat", "muscle": "Legs", "equipment": "Barbell", "how": "Bar on upper back, sit down between the heels, knees track over toes."},
  {"name": "Goblet squat", "muscle": "Legs", "equipment": "Dumbbell or kettlebell", "how": "Hold the weight at the chest and squat deep with a tall chest."},
  {"name": "Leg press", "muscle": "Legs", "equipment": "Machine", "how": "Lower until knees are near 90°, press through the whole foot."},
  {"name": "Romanian deadlift", "muscle": "Legs", "equipment": "Barbell or dumbbells", "how": "Soft knees, push the hips back until hamstrings stretch, stand up."},
  {"name": "Lunge", "muscle": "Legs", "equipment": "Body weight or dumbbells", "how": "Step forward, lower the back knee towards the floor, push back up."},
  {"name": "Leg curl", "muscle": "Legs", "equipment": "Machine", "how": "Curl the pad towards you, control it back."},
  {"name": "Leg extension", "muscle": "Legs", "equipment": "Machine", "how": "Straighten the knees fully, lower slowly."},
  {"name": "Calf raise", "muscle": "Legs", "equipment": "Machine or body weight", "how": "Rise onto the toes, pause, lower below level."},
  {"name": "Hip thrust", "muscle": "Glutes", "equipment": "Barbell", "how": "Upper back on a bench, drive the hips up, squeeze at the top."},
  {"name": "Biceps curl", "muscle": "Arms", "equipment": "Dumbbells or barbell", "how": "Elbows at the sides, curl up, lower slowly."},
  {"name": "Hammer curl", "muscle": "Arms", "equipment": "Dumbbells", "how": "Palms facing each other, curl without swinging."},
  {"name": "Triceps pushdown", "muscle": "Arms", "equipment": "Cable", "how": "Elbows fixed at the sides, push down until arms are straight."},
  {"name": "Dips", "muscle": "Arms", "equipment": "Parallel bars", "how": "Lower until upper arms are level, press back up."},
  {"name": "Plank", "muscle": "Core", "equipment": "Body weight", "how": "Forearms down, body in a straight line, hold. Log seconds as reps."},
  {"name": "Hanging knee raise", "muscle": "Core", "equipment": "Bar", "how": "Hang and lift the knees towards the chest without swinging."},
  {"name": "Crunch", "muscle": "Core", "equipment": "Body weight", "how": "Curl the shoulders off the floor, lower slowly."},
  {"name": "Russian twist", "muscle": "Core", "equipment": "Body weight or plate", "how": "Lean back slightly and rotate side to side."},
  {"name": "Kettlebell swing", "muscle": "Full body", "equipment": "Kettlebell", "how": "Hinge and snap the hips forward to swing the bell to chest height."},
  {"name": "Burpee", "muscle": "Full body", "equipment": "Body weight", "how": "Squat, jump the feet back, push-up, jump the feet in, jump up."},
  {"name": "Treadmill", "muscle": "Cardio", "equipment": "Machine", "how": "Log minutes as reps and speed as weight if you like."},
  {"name": "Cycling (stationary)", "muscle": "Cardio", "equipment": "Machine", "how": "Log minutes as reps."},
  {"name": "Rowing machine", "muscle": "Cardio", "equipment": "Machine", "how": "Legs, then body, then arms; reverse on the way back."},
];
export const GYM_PLANS = [
  {"name": "Beginner full body", "about": "3 days a week. Good first 8 weeks.", "items": [{"exercise": "Goblet squat", "target": "3×10"}, {"exercise": "Push-up", "target": "3×8–12"}, {"exercise": "Lat pulldown", "target": "3×10"}, {"exercise": "Romanian deadlift", "target": "3×10"}, {"exercise": "Plank", "target": "3×30 s"}]},
  {"name": "Push", "about": "Chest, shoulders, triceps.", "items": [{"exercise": "Bench press", "target": "4×6–8"}, {"exercise": "Overhead press", "target": "3×8"}, {"exercise": "Incline dumbbell press", "target": "3×10"}, {"exercise": "Lateral raise", "target": "3×12–15"}, {"exercise": "Triceps pushdown", "target": "3×12"}]},
  {"name": "Pull", "about": "Back and biceps.", "items": [{"exercise": "Deadlift", "target": "3×5"}, {"exercise": "Pull-up", "target": "3×AMRAP"}, {"exercise": "Barbell row", "target": "3×8"}, {"exercise": "Face pull", "target": "3×15"}, {"exercise": "Biceps curl", "target": "3×12"}]},
  {"name": "Legs", "about": "Quads, hamstrings, glutes, calves.", "items": [{"exercise": "Squat", "target": "4×6–8"}, {"exercise": "Romanian deadlift", "target": "3×8"}, {"exercise": "Leg press", "target": "3×10"}, {"exercise": "Leg curl", "target": "3×12"}, {"exercise": "Calf raise", "target": "4×15"}]},
  {"name": "Home, no equipment", "about": "Anywhere, 25 minutes.", "items": [{"exercise": "Push-up", "target": "4×AMRAP"}, {"exercise": "Lunge", "target": "3×12 each"}, {"exercise": "Burpee", "target": "3×10"}, {"exercise": "Plank", "target": "3×45 s"}, {"exercise": "Crunch", "target": "3×15"}]},
];
export { canonicalMedicineTimes };
