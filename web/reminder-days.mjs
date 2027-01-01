// The days of a repeating reminder: the same rules as RecurrenceEdit.kt and ReminderRules.kt on the phone. Pure functions only.
// A tick finishes one day (`lastDoneSlot`), `exceptions.<yyyyMMdd>` skips or changes one day, `repeatUntil` is the last day.

import { nextOccurrence, startOfDay } from "./calendar-events.mjs";

const RULES = new Set(["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "EVERY FEW DAYS", "CUSTOM"]);
const ALL_DAY_HOUR = 9;
const ms = (v) => typeof v === "number" ? v : v && typeof v.toMillis === "function" ? v.toMillis() : Number(v) || 0;
const two = (n) => String(n).padStart(2, "0");
const ruleOf = (r) => String(r?.recurrence || r?.repeat || "").trim().toUpperCase();
const startOf = (r) => ms(r?.dateMillis) || ms(r?.date);
const plusDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
const dayNumber = (t) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000; };

export const isRepeating = (r) => RULES.has(ruleOf(r)) && startOf(r) > 0;
export function dayKey(t) { const d = new Date(t); return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}`; }

/** First day of the repeat on or after the day of `from`. */
function dayFrom(r, from) {
  const start = startOf(r), rule = ruleOf(r), today = startOfDay(from);
  if (rule !== "CUSTOM" && rule !== "EVERY FEW DAYS") return startOfDay(nextOccurrence(start, rule, from));
  if (start >= today) return startOfDay(start);
  const every = Math.max(1, Math.trunc(ms(r.everyDays)) || 1), passed = dayNumber(today) - dayNumber(start);
  return startOfDay(plusDays(start, Math.ceil(passed / every) * every));
}

/** The day that lists show and a tick finishes: the first from today on that is neither skipped nor done. Null when none is left. */
export function nextDay(r, now = Date.now()) {
  if (!isRepeating(r) || r.isDeleted === true) return null;
  const until = ms(r.repeatUntil) ? startOfDay(ms(r.repeatUntil)) : Infinity, doneKey = String(r.lastDoneSlot || "").slice(0, 8);
  let from = now;
  for (let guard = 0; guard < 2000; guard++) {
    const day = dayFrom(r, from), key = dayKey(day);
    if (day > until) return null;
    const own = r.exceptions && typeof r.exceptions === "object" ? r.exceptions[key] : null;
    if (own?.deleted !== true && key > doneKey) return { day, key, fields: own && typeof own === "object" ? { ...r, ...own } : r };
    from = plusDays(day, 1);
  }
  return null;
}

/** What marks one day as done, the same text as "Done" on the phone's notification. */
export function doneSlot(next) {
  const m = /^\s*(\d{1,2})[:.](\d{2})\s*([ap])?\.?m?/i.exec(String(next.fields.time || ""));
  let h = m ? Number(m[1]) : ALL_DAY_HOUR;
  if (m?.[3]) h = h % 12 + (m[3].toLowerCase() === "p" ? 12 : 0);
  return `${next.key}_${two(h)}${m ? m[2] : "00"}`;
}

/** The day it was ticked for, when that is today or later; "" = none. */
export function doneFor(r, now = Date.now()) { const key = String(r.lastDoneSlot || "").slice(0, 8); return isRepeating(r) && key >= dayKey(now) ? key : ""; }

/** What a tick (or taking it back) writes. A repeating reminder goes on; only the day is finished. Null = no day left to tick. */
export function tickFields(r, checked, now = Date.now()) {
  if (!isRepeating(r) || r.done) return { done: checked, updatedAt: now };
  if (!checked) return { lastDoneSlot: "", updatedAt: now };
  const next = nextDay(r, now);
  return next && { lastDoneSlot: doneSlot(next), updatedAt: now };
}

/** The reminder as lists and notices show it: on its next day, with that day's own text and time. The saved record is not changed. */
export function shownReminder(r, now = Date.now()) {
  if (!isRepeating(r) || r.done) return r;
  const next = nextDay(r, now);
  if (!next) return { ...r, ended: true, done: true };
  return { ...next.fields, id: r.id, _private: r._private, done: false, dateMillis: new Date(next.day).setHours(12, 0, 0, 0), ticked: doneFor(r, now) !== "" };
}
