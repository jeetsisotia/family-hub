import { recordDateToMillis, recordDateInput, normalizeRecordTime } from "./record-catalog.mjs";

/** Shared contracts from Phase2Logic.kt, Phase2Screens.kt and ModuleDefs.kt. */
export const PLANNER_DAY = 86400000;
export const EVENT_CATEGORIES = Object.freeze(["Family", "Birthday", "Anniversary", "Appointment", "Doctor", "School", "Office", "Function", "Festival", "Other"]);
export const EVENT_ALERTS = Object.freeze(["No alert", "At the time", "15 minutes before", "30 minutes before", "1 hour before", "1 day before"]);
export const EVENT_REPEATS = Object.freeze(["NONE", "YEARLY", "MONTHLY", "WEEKLY"]);
export const SHOPPING_CATEGORIES = Object.freeze(["Grocery", "Household", "Medicines", "Electronics", "Personal care", "Other"]);
export const DEFAULT_SHOPPING_LIST = "Main list";
const string = (value) => typeof value === "string" ? value.trim() : "";
const number = (value, fallback = 0) => typeof value === "number" && Number.isFinite(value) ? value : fallback;
const active = (row) => row && row.isDeleted !== true;
const inSpace = (row, space) => !space || space === "all" || (space === "personal") === (row._private === true);
export const plannerRecordKey = (row, collection = "tasks") => `${collection}:${row?._private ? "private" : "family"}:${row?.id || ""}`;
const dayStart = (value) => { const date = new Date(value); date.setHours(0, 0, 0, 0); return date.getTime(); };
const plusDays = (value, days) => { const date = new Date(value); date.setDate(date.getDate() + days); return date.getTime(); };
const calendarDay = (value) => { const date = new Date(value); return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / PLANNER_DAY); };
export { recordDateInput as plannerDateInput };

export function shoppingListName(row) { return string(row?.listName) || DEFAULT_SHOPPING_LIST; }
export function shoppingState(row) { return row?.isCompleted === true ? "BOUGHT" : string(row?.status).toLowerCase() === "unavailable" ? "UNAVAILABLE" : "PENDING"; }
export function shoppingQuantity(row) {
  if (typeof row?.qty === "number") return Math.max(0, number(row.qty));
  const value = string(row?.qty) || string(row?.subtitle), match = /^\s*(\d+(?:\.\d+)?)/.exec(value);
  return match ? Number(match[1]) : 1;
}
export function shoppingEstimate(rows) {
  return rows.filter((row) => shoppingState(row) === "PENDING").reduce((sum, row) => sum + number(row.estPrice) * shoppingQuantity(row), 0);
}
export function shoppingSummaries(rows) {
  const groups = new Map();
  for (const row of rows) { const key = shoppingListName(row); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(row); }
  return [...groups].map(([name, items]) => ({ name,
    pending: items.filter((row) => shoppingState(row) === "PENDING").length,
    unavailable: items.filter((row) => shoppingState(row) === "UNAVAILABLE").length,
    bought: items.filter((row) => shoppingState(row) === "BOUGHT").length, estimate: shoppingEstimate(items) }))
    .sort((a, b) => b.pending - a.pending || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}
export function shoppingSearch(rows, value) {
  const query = string(value).toLowerCase();
  return !query ? rows : rows.filter((row) => ["title", "listName", "category", "assignedToName", "qty", "subtitle"].some((key) => string(row[key]).toLowerCase().includes(query)));
}
export function tasksOverview(state, { kind = "TASK", list = "", search = "", showCompleted = true } = {}) {
  const all = (state.tasks || []).filter((row) => active(row) && inSpace(row, state.space));
  const shopping = all.filter((row) => row.type === "SHOPPING");
  let rows = kind === "SHOPPING" ? shopping : all.filter((row) => !row.type || row.type === "TASK");
  if (kind === "SHOPPING" && list) rows = rows.filter((row) => shoppingListName(row) === list);
  rows = shoppingSearch(rows, search);
  const summary = { total: rows.length, pending: rows.filter((row) => !row.isCompleted && shoppingState(row) !== "UNAVAILABLE").length,
    unavailable: rows.filter((row) => shoppingState(row) === "UNAVAILABLE").length, completed: rows.filter((row) => row.isCompleted).length,
    estimate: shoppingEstimate(rows) };
  if (!showCompleted) rows = rows.filter((row) => !row.isCompleted);
  rows = [...rows].sort((a, b) => Number(!!a.isCompleted) - Number(!!b.isCompleted) ||
    Number(shoppingState(a) === "UNAVAILABLE") - Number(shoppingState(b) === "UNAVAILABLE") ||
    (a.isCompleted ? number(b.completedAt, number(b.updatedAt)) - number(a.completedAt, number(a.updatedAt))
      : number(a.dueDateMillis, Infinity) - number(b.dueDateMillis, Infinity)) || string(a.title).localeCompare(string(b.title)));
  return { rows, summary, lists: shoppingSummaries(shopping) };
}

export function calendarMinutes(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(string(value));
  return match && Number(match[1]) < 24 && Number(match[2]) < 60 ? Number(match[1]) * 60 + Number(match[2]) : null;
}
function repeatedDay(base, repeat, index) {
  const date = new Date(base), day = date.getDate();
  if (repeat === "MONTHLY" || repeat === "YEARLY") {
    date.setDate(1);
    if (repeat === "MONTHLY") date.setMonth(date.getMonth() + index);
    else date.setFullYear(date.getFullYear() + index);
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(day, last));
  } else if (repeat === "WEEKLY" || repeat === "DAILY") date.setDate(date.getDate() + index * (repeat === "WEEKLY" ? 7 : 1));
  return date.getTime();
}
/** Native local-calendar recurrence; jump near the visible range so old daily/weekly series remain visible. */
export function calendarOccurrences(events, from, to) {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from > to || to - from > 370 * PLANNER_DAY) throw new Error("Choose a calendar range of at most a year.");
  const out = [];
  for (const event of events) {
    if (!active(event) || !Number.isFinite(event.startTimeMillis)) continue;
    const base = dayStart(event.startTimeMillis), baseDate = new Date(base), fromDate = new Date(from);
    const startMin = calendarMinutes(event.time), endMin = calendarMinutes(event.endTime), repeat = string(event.recurrence).toUpperCase();
    let first = repeat === "YEARLY" ? fromDate.getFullYear() - baseDate.getFullYear()
      : repeat === "MONTHLY" ? (fromDate.getFullYear() - baseDate.getFullYear()) * 12 + fromDate.getMonth() - baseDate.getMonth()
      : repeat === "WEEKLY" || repeat === "DAILY" ? Math.floor((calendarDay(from) - calendarDay(base)) / (repeat === "WEEKLY" ? 7 : 1)) : 0;
    first = Math.max(0, first - 1);
    const repeating = ["YEARLY", "MONTHLY", "WEEKLY", "DAILY"].includes(repeat);
    for (let index = first, attempts = 0; attempts < 800; index++, attempts++) {
      if (!repeating && index > 0) break;
      const day = repeatedDay(base, repeat, index);
      if (day > to) break;
      if (day + PLANNER_DAY > from) {
        const start = startMin === null ? day : day + startMin * 60000;
        const end = startMin === null ? day + PLANNER_DAY : endMin !== null && endMin > startMin ? day + endMin * 60000 : start + 3600000;
        out.push({ rec: event, start, end, allDay: startMin === null,
          key: `${event._fromBirthday ? "birthday" : "event"}:${event._private ? "private" : "family"}:${event.id}:${start}` });
      }
      if (!repeating) break;
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
export function calendarConflicts(occurrences) {
  const timed = occurrences.filter((entry) => !entry.allDay).sort((a, b) => a.start - b.start), out = [];
  for (let i = 0; i < timed.length; i++) for (let j = i + 1; j < timed.length && timed[j].start < timed[i].end; j++) out.push([timed[i], timed[j]]);
  return out;
}
export function calendarPeople(event) {
  return [...new Set([string(event.ownerName), string(event.memberName), ...string(event.participants).split(/[,&;]/).map((name) => name.trim())].filter(Boolean).map((name) => name.toLowerCase()))];
}
export function calendarRange(view = "Month", now = Date.now(), offset = 0) {
  const date = new Date(dayStart(now));
  if (view === "Month") { date.setDate(1); date.setMonth(date.getMonth() + offset); const from = date.getTime(); date.setMonth(date.getMonth() + 1); return { from, to: date.getTime() - 1 }; }
  const from = view === "Week" ? plusDays(date.getTime(), 7 * offset) : date.getTime();
  return { from, to: plusDays(from, view === "Week" ? 7 : 30) - 1 };
}
export function calendarOverview(state, { view = "Month", offset = 0, member = "", category = "" } = {}) {
  const now = state.now ?? Date.now(), { from, to } = calendarRange(view, now, offset);
  const birthdays = (state.items || []).filter((row) => active(row) && row.type === "birthday" && Number.isFinite(row.dateMillis ?? row.dobMillis)).map((row) => ({ ...row,
    title: string(row.title) || string(row.name), startTimeMillis: row.dateMillis ?? row.dobMillis, recurrence: "YEARLY", category: "Birthday", ownerName: string(row.title), _fromBirthday: true }));
  const events = [...(state.events || []), ...birthdays].filter((row) => active(row) && inSpace(row, state.space));
  const matches = (entry) => (!category || string(entry.rec.category).toLowerCase() === category.toLowerCase()) &&
    (!member || calendarPeople(entry.rec).includes(member.toLowerCase()) || string(entry.rec.createdByName).toLowerCase() === member.toLowerCase());
  const all = calendarOccurrences(events, from, to), shown = all.filter(matches);
  // Check the visible period and upcoming 30 days without making an unbounded expansion for distant months.
  const upcoming = calendarOccurrences(events, dayStart(now), plusDays(dayStart(now), 30) - 1).filter(matches);
  const combined = [...new Map([...shown, ...upcoming].map((entry) => [entry.key, entry])).values()];
  const conflicts = calendarConflicts(combined), clashKeys = new Set(conflicts.flatMap((pair) => pair.map((entry) => entry.key)));
  const cells = [];
  if (view === "Month") {
    const start = new Date(from), leading = (start.getDay() + 6) % 7, count = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    const total = Math.ceil((leading + count) / 7) * 7;
    for (let index = 0; index < total; index++) {
      if (index < leading || index >= leading + count) { cells.push(null); continue; }
      const date = plusDays(from, index - leading), key = recordDateInput(date);
      const occurrences = shown.filter((entry) => recordDateInput(entry.start) === key);
      cells.push({ date, key, day: index - leading + 1, occurrences, clash: occurrences.some((entry) => clashKeys.has(entry.key)) });
    }
  }
  return { from, to, shown, conflicts, clashKeys, cells, categories: [...new Set(all.map((entry) => string(entry.rec.category)).filter(Boolean))] };
}

export function plannerDraft(kind, row = {}, now = Date.now()) {
  if (kind === "event") return { title: string(row.title), category: string(row.category) || "Family", startTimeMillis: recordDateInput(row.startTimeMillis) || recordDateInput(now),
    time: normalizeRecordTime(row.time), endTime: normalizeRecordTime(row.endTime), ownerName: string(row.ownerName), participants: string(row.participants),
    alert: string(row.alert) || "No alert", recurrence: string(row.recurrence).toUpperCase() || "NONE", notes: string(row.notes) };
  if (kind === "SHOPPING") return { title: string(row.title), qty: row.qty == null ? string(row.subtitle) : String(row.qty), listName: shoppingListName(row),
    category: string(row.category) || SHOPPING_CATEGORIES[0], estPrice: row.estPrice ?? "", assignedToName: string(row.assignedToName),
    status: string(row.status).toLowerCase() === "unavailable" ? "Unavailable" : "Pending", subtitle: string(row.subtitle) === string(row.qty) ? "" : string(row.subtitle) };
  return { title: string(row.title), subtitle: string(row.subtitle), assignedToName: string(row.assignedToName), dueDateMillis: recordDateInput(row.dueDateMillis) };
}
function cleanFields(kind, input, validate = true) {
  const title = string(input.title);
  if (validate && (!title || title.length > (kind === "SHOPPING" ? 80 : 500))) throw new Error("Enter a short title for this entry.");
  if (kind === "event") {
    const startTimeMillis = recordDateToMillis(input.startTimeMillis), time = normalizeRecordTime(input.time), endTime = normalizeRecordTime(input.endTime);
    if (startTimeMillis === null) throw new Error("Choose the event date.");
    if (validate && ((string(input.time) && !time) || (string(input.endTime) && !endTime))) throw new Error("Use a valid event time.");
    if (validate && time && endTime && calendarMinutes(endTime) <= calendarMinutes(time)) throw new Error("The end time must be later than the start time, or left blank.");
    const recurrence = string(input.recurrence).toUpperCase() || "NONE", alert = string(input.alert) || "No alert";
    if (validate && (![...EVENT_REPEATS, "DAILY"].includes(recurrence) || !EVENT_ALERTS.includes(alert))) throw new Error("Choose a supported repeat and alert option.");
    return { title, category: string(input.category), startTimeMillis, time, endTime: time ? endTime : "", ownerName: string(input.ownerName),
      participants: string(input.participants), alert, recurrence, notes: string(input.notes), endTimeMillis: startTimeMillis + 3600000 };
  }
  if (kind === "SHOPPING") {
    const qty = string(input.qty), listName = string(input.listName) || DEFAULT_SHOPPING_LIST;
    const estPrice = input.estPrice === "" || input.estPrice == null ? null : Number(input.estPrice);
    if (validate && (qty.length > 30 || listName.length > 30 || (estPrice !== null && (!Number.isFinite(estPrice) || estPrice < 0 || estPrice > 100000000)))) throw new Error("Use a short quantity/list name and a valid non-negative price.");
    if (validate && !["Pending", "Unavailable"].includes(input.status || "Pending")) throw new Error("Choose Pending or Unavailable.");
    return { title, qty, listName, category: string(input.category), estPrice, assignedToName: string(input.assignedToName), status: input.status || "Pending", subtitle: string(input.subtitle) || qty };
  }
  return { title, subtitle: string(input.subtitle), assignedToName: string(input.assignedToName), dueDateMillis: recordDateToMillis(input.dueDateMillis) };
}
function reference(collection, id, isPrivate) {
  if (!["events", "tasks"].includes(collection) || typeof isPrivate !== "boolean" || typeof id !== "string" || !id || id.length > 700 || /[\/\u0000-\u001f]/.test(id) || [".", ".."].includes(id)) throw new Error("This planner record is unavailable.");
  return { collection, id, private: isPrivate };
}
const refKey = (ref) => `${ref.collection}:${ref.private ? "private" : "family"}:${ref.id}`;
const find = (state, ref) => (state[ref.collection] || []).find((row) => row.id === ref.id && (row._private === true) === ref.private) || null;
export function withPlannerDocuments(state, documents) {
  const out = { ...state, events: [...(state.events || [])], tasks: [...(state.tasks || [])] };
  for (const document of documents) {
    const ref = reference(document.collection, document.id, document.private);
    if (document.data !== null && (typeof document.data !== "object" || Array.isArray(document.data))) throw new Error("The planner record could not be read.");
    out[ref.collection] = out[ref.collection].filter((row) => !(row.id === ref.id && (row._private === true) === ref.private));
    if (document.data !== null) out[ref.collection].push({ ...document.data, id: ref.id, _private: ref.private });
  }
  return out;
}

/** Same transaction plan shape as finance/health/life. Edit only changed fields; preserve concurrent unrelated changes. */
export function plannerPlan(intent, state) {
  if (!state.user?.uid || !["event-save", "task-save", "task-toggle", "shopping-status", "planner-delete"].includes(intent?.kind)) throw new Error("Sign in and choose a planner action.");
  const now = state.now ?? Date.now(), reads = new Map(), mutations = [], audit = { updatedAt: now, updatedByUid: state.user.uid, updatedByName: state.user.name || state.user.displayName || "" };
  const read = (ref) => { reads.set(refKey(ref), ref); return find(state, ref); };
  const finish = (result, alreadyRecorded = false) => ({ reads: [...reads.values()], mutations, result, alreadyRecorded });
  if (intent.kind === "event-save" || intent.kind === "task-save") {
    const type = intent.kind === "event-save" ? "event" : intent.taskType, collection = type === "event" ? "events" : "tasks";
    if (!["event", "TASK", "SHOPPING"].includes(type)) throw new Error("Choose a task or shopping item.");
    const isNew = !intent.record;
    if (isNew && !/^[A-Za-z0-9_-]{8,100}$/.test(String(intent.operationId || ""))) throw new Error("Reopen the editor before saving.");
    const ref = isNew ? reference(collection, `web_${type.toLowerCase()}_${intent.operationId}`, intent.private) : reference(intent.record.collection, intent.record.id, intent.record.private);
    if (ref.collection !== collection || (!ref.private && !state.familyId) || (intent.private !== undefined && intent.private !== ref.private)) throw new Error("The entry's space changed. Reopen its editor.");
    const current = read(ref);
    if (isNew && current) {
      if (current.createdByUid !== state.user.uid || (collection === "tasks" && (current.type || "TASK") !== type)) throw new Error("This entry ID is already in use.");
      return finish("This entry is already saved.", true);
    }
    if (!isNew && (!active(current) || (collection === "tasks" && (current.type || "TASK") !== type))) throw new Error("This entry changed or was removed. Reopen the editor.");
    const fields = cleanFields(type, intent.fields || {});
    let data = fields;
    if (!isNew) {
      if (!intent.base) throw new Error("Reopen this entry before editing.");
      const baseline = cleanFields(type, intent.base, false), latest = cleanFields(type, plannerDraft(type, current, now), false);
      const changed = Object.keys(fields).filter((key) => JSON.stringify(fields[key]) !== JSON.stringify(baseline[key]));
      if (!string(current.title) && !changed.includes("title")) changed.push("title");
      if (type === "event" && !Number.isFinite(current.startTimeMillis)) for (const key of ["startTimeMillis", "endTimeMillis"]) if (!changed.includes(key)) changed.push(key);
      for (const key of changed) if (JSON.stringify(latest[key]) !== JSON.stringify(baseline[key]) && JSON.stringify(latest[key]) !== JSON.stringify(fields[key])) {
        throw new Error("This entry changed on another device. Reopen it to review the latest values before saving.");
      }
      if (!changed.length) return finish("No changes to save.", true);
      data = Object.fromEntries(changed.map((key) => [key, fields[key]]));
    }
    mutations.push({ ...ref, op: isNew ? "set" : "update", recordType: type, ...(isNew ? { createOnly: true } : {}), data: { ...data, ...audit,
      ...(isNew ? { isDeleted: false, createdAt: now, createdByUid: state.user.uid, createdByName: audit.updatedByName,
        ...(type === "event" ? { reminderMinutesBefore: 30 } : { type, isCompleted: false }) } : {}) } });
    return finish(type === "event" ? "Event saved. Its alert preference is synced with Android." : type === "SHOPPING" ? "Shopping item saved." : "Task saved.");
  }
  const ref = reference(intent.record?.collection, intent.record?.id, intent.record?.private), current = read(ref);
  if (!active(current)) return intent.kind === "planner-delete" ? finish("This entry is already removed.", true) : (() => { throw new Error("This entry was removed. Refresh before continuing."); })();
  if (!ref.private && !state.familyId) throw new Error("Choose the family this entry belongs to.");
  const type = ref.collection === "events" ? "event" : current.type || "TASK";
  if (intent.kind === "planner-delete") {
    if (Object.hasOwn(intent, "expectedUpdatedAt") && (current.updatedAt ?? null) !== intent.expectedUpdatedAt) throw new Error("This entry changed on another device. Reopen it before deleting.");
    mutations.push(ref.private ? { ...ref, op: "delete", recordType: type, data: {} } : { ...ref, op: "update", recordType: type,
      data: { isDeleted: true, deletedAt: now, deletedByUid: state.user.uid, ...audit } });
    return finish(ref.private ? "Personal entry deleted." : "Entry moved to recently deleted.");
  }
  if (ref.collection !== "tasks" || !["TASK", "SHOPPING"].includes(type)) throw new Error("Choose a task or shopping item.");
  if (intent.kind === "task-toggle") {
    if (typeof intent.completed !== "boolean") throw new Error("Choose the intended completed state.");
    if ((current.isCompleted === true) === intent.completed) return finish("This entry is already in that state.", true);
    mutations.push({ ...ref, op: "update", recordType: type, data: { isCompleted: intent.completed, completedAt: intent.completed ? now : null, ...audit,
      ...(intent.completed ? { completedByUid: state.user.uid, completedByName: audit.updatedByName, ...(type === "SHOPPING" ? { status: "Pending" } : {}) } : {}) } });
    return finish(intent.completed ? type === "SHOPPING" ? "Marked bought." : "Task completed." : "Marked incomplete.");
  }
  if (type !== "SHOPPING" || !["Pending", "Unavailable"].includes(intent.status) || current.isCompleted === true) throw new Error("Choose an unbought shopping item and its availability.");
  if ((shoppingState(current) === "UNAVAILABLE") === (intent.status === "Unavailable")) return finish("Availability is already saved.", true);
  mutations.push({ ...ref, op: "update", recordType: type, data: { status: intent.status, ...audit } });
  return finish(intent.status === "Unavailable" ? "Marked unavailable." : "Marked available again.");
}
