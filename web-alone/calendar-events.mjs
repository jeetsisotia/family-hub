// Calendar events: repeat rules shared with Android (ReminderRules.kt) and a month grid. Pure functions only.
// Monthly and yearly repeats are counted from the original date, so an event on the 31st falls on the last
// day of shorter months and returns to the 31st; a 29 February birthday is on 28 February in other years.

export const REPEATS = Object.freeze([
  ["NONE", "Does not repeat"], ["DAILY", "Every day"], ["WEEKLY", "Every week"],
  ["MONTHLY", "Every month"], ["QUARTERLY", "Every 3 months"], ["YEARLY", "Every year"],
]);
const KNOWN = new Set(REPEATS.map(([key]) => key));
export const DAY_MS = 86400000;

export function normRepeat(repeat) {
  const value = String(repeat ?? "").trim().toUpperCase();
  return !value || value === "NONE" ? "NONE" : KNOWN.has(value) ? value : "NONE";
}
export function startOfDay(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }

// Java Calendar.add(MONTH/YEAR) keeps the day when it exists, otherwise the month's last day.
function addMonths(t, months) {
  const d = new Date(t), day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1, d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, last));
  return target.getTime();
}
function addDays(t, days) { const d = new Date(t); d.setDate(d.getDate() + days); return d.getTime(); }

/** The k-th repeat of start (k = 0 is the start itself), or null when the event does not repeat. */
export function nth(start, repeat, k) {
  switch (normRepeat(repeat)) {
    case "YEARLY": return addMonths(start, 12 * k);
    case "QUARTERLY": return addMonths(start, 3 * k);
    case "MONTHLY": return addMonths(start, k);
    case "WEEKLY": return addDays(start, 7 * k);
    case "DAILY": return addDays(start, k);
    default: return k === 0 ? start : null;
  }
}

/** First occurrence on or after the start of now's day (the original start when it is still ahead). */
export function nextOccurrence(start, repeat, now = Date.now()) {
  const rep = normRepeat(repeat), today0 = startOfDay(now);
  if (rep === "NONE" || start >= today0) return start;
  const approxDays = Math.floor((today0 - start) / DAY_MS);
  let k = Math.max(1, { DAILY: approxDays - 1, WEEKLY: Math.floor(approxDays / 7) - 1, MONTHLY: Math.floor(approxDays / 31) - 1,
    QUARTERLY: Math.floor(approxDays / 92) - 1, YEARLY: Math.floor(approxDays / 366) - 1 }[rep]);
  for (let guard = 0; guard < 10000; guard++, k++) {
    const d = nth(start, rep, k);
    if (d >= today0) {
      let best = d;
      for (let back = k - 1; back >= 1; back--) { const p = nth(start, rep, back); if (p >= today0) best = p; else break; }
      return best;
    }
  }
  return start;
}

/** Start times of an event that fall in [from, to), at most limit of them. */
export function occurrencesBetween(start, repeat, from, to, limit = 62) {
  const rep = normRepeat(repeat), out = [];
  if (rep === "NONE") return start >= from && start < to ? [start] : [];
  // Jump near `from`, then step back to the first index at or after it.
  const days = Math.max(0, Math.floor((from - start) / DAY_MS));
  let k = Math.max(0, { DAILY: days - 1, WEEKLY: Math.floor(days / 7) - 1, MONTHLY: Math.floor(days / 31) - 1,
    QUARTERLY: Math.floor(days / 92) - 1, YEARLY: Math.floor(days / 366) - 1 }[rep]);
  while (k > 0 && nth(start, rep, k - 1) >= from) k--;
  for (let guard = 0; guard < 10000 && out.length < limit; guard++, k++) {
    const t = nth(start, rep, k);
    if (t >= to) break;
    if (t >= from) out.push(t);
  }
  return out;
}

/** 42 day starts (6 weeks) covering the month, weeks starting on Monday. */
export function monthGrid(year, month) {
  const first = new Date(year, month, 1), offset = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, i) => new Date(year, month, 1 - offset + i).getTime());
}

/** Validated event fields from the editor, or an error message. Times are local. */
export function eventFromForm({ title, date, time, minutes, repeat, category, reminder }) {
  const name = String(title ?? "").trim().slice(0, 200);
  if (!name) return { error: "Give the event a name." };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date ?? ""));
  if (!m) return { error: "Choose a date." };
  const length = Number(minutes);
  if (!Number.isFinite(length) || length < 5 || length > 1440) return { error: "Choose how long it lasts." };
  const allDay = length >= 1440;
  const [hh, mm] = allDay ? [0, 0] : (/^\d{2}:\d{2}$/.test(String(time ?? "")) ? time.split(":").map(Number) : [9, 0]);
  const start = new Date(+m[1], +m[2] - 1, +m[3], hh, mm).getTime();
  if (!Number.isFinite(start)) return { error: "Choose a valid date." };
  const before = Number(reminder);
  return { value: {
    title: name, category: String(category ?? "").trim().slice(0, 40) || "Family", startTimeMillis: start, endTimeMillis: start + length * 60000,
    recurrence: normRepeat(repeat), reminderMinutesBefore: Number.isFinite(before) && before >= 0 && before <= 10080 ? Math.round(before) : 30,
  } };
}

/** Read-only calendar entries for birthday/anniversary records (same rules as Android OccasionProjection). */
export function occasionsFromItems(items) {
  const out = [];
  for (const item of items || []) {
    if (item?.type !== "birthday" || item.isDeleted === true) continue;
    const date = typeof item.dateMillis === "number" ? item.dateMillis : typeof item.dobMillis === "number" ? item.dobMillis : null;
    if (date == null) continue;
    const title = String(item.title ?? "").trim() || String(item.name ?? "").trim();
    if (!title) continue;
    const kind = String(item.category ?? "").trim().toLowerCase();
    const repeat = String(item.repeat ?? "").trim().toUpperCase();
    out.push({ id: "occ:" + (item.id || title), title, category: kind === "" || kind === "birthday" ? "Birthday" : kind === "anniversary" ? "Anniversary" : "Other",
      startTimeMillis: date, endTimeMillis: date + DAY_MS, recurrence: repeat === "" || repeat === "YEARLY" ? "YEARLY" : "NONE",
      sourceRecordId: item.id || "", _private: item._private === true, _occasion: true });
  }
  return out;
}

/** Existing Calendar events shown in Birthdays. The caller supplies only authorized events. */
export function occasionsFromCalendar(events, now = Date.now()) {
  const today = startOfDay(now);
  return (events || []).flatMap(event => {
    if (event?.isDeleted || typeof event?.startTimeMillis !== "number" || !Number.isFinite(event.startTimeMillis)) return [];
    const kind = String(event.category || "").trim().toLowerCase();
    const category = kind === "birthday" ? "Birthday" : kind === "anniversary" ? "Anniversary" : null;
    const title = typeof event.title === "string" ? event.title.trim() : "";
    if (!category || !title) return [];
    return [{ title, category, date: nextOccurrence(event.startTimeMillis, event.recurrence, today), _private: event._private === true }];
  }).sort((a, b) => Number(a.date < today) - Number(b.date < today) || a.date - b.date);
}
