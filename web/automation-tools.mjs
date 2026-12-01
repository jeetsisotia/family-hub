import { RECORD_SPECS } from "./record-catalog.mjs";
import { DAY, startOfDay, dues, generatedDueId, touchesCard } from "./finance-tools.mjs";
import { periodPrediction } from "./health-tools.mjs";

/** Browser counterpart of core/platform/PlatformLogic.Automations and
 * AutomationEngine. Evaluation has no side effects; even a rule whose native
 * askFirst flag is false can only propose a write for explicit approval. */
export const AUTOMATION_LIMITS = Object.freeze({ rules: 50, pending: 100, perHour: 20, rememberedRuns: 2000, dependencies: 200 });
export const AUTOMATION_TRIGGERS = Object.freeze({ RECORD_SAVED: "When a record is added", DUE_SOON: "When something is due soon", OVERDUE: "When a task is overdue", DAILY: "Every day at a time" });
export const AUTOMATION_ACTIONS = Object.freeze({ NOTIFY: "Show a notice in this tab", CREATE_REMINDER: "Create a personal reminder", CREATE_TASK: "Create a personal task", ADD_TO_PLANNER: "Add to this tab’s day focus" });
export const AUTOMATION_TYPES = Object.freeze({ document: "Documents", subscription: "Subscriptions", policy: "Insurance", bill: "Bills", order: "Orders", TASK: "Tasks", EXPENSE: "Expenses", vehicle: "Vehicles", maintenance: "Maintenance", birthday: "Birthdays" });
const template = (id, name, trigger, types, act, extra = {}) => Object.freeze({ id, name, trigger, types: Object.freeze(types), withinDays: 7, minAmount: null, keyword: "", hour: 8, act, askFirst: true, enabled: true, ...extra });
export const AUTOMATION_TEMPLATES = Object.freeze([
  template("tpl_docs", "Document expiring → reminder", "DUE_SOON", ["document"], "CREATE_REMINDER", { withinDays: 30 }),
  template("tpl_subs", "Subscription renewing → notify me", "DUE_SOON", ["subscription"], "NOTIFY", { withinDays: 3, askFirst: false }),
  template("tpl_policy", "Insurance renewal → reminder", "DUE_SOON", ["policy"], "CREATE_REMINDER", { withinDays: 30 }),
  template("tpl_overdue", "Overdue task → nudge me", "OVERDUE", ["TASK"], "NOTIFY", { askFirst: false }),
  template("tpl_big", "Big expense (₹10,000+) → notify me", "RECORD_SAVED", ["EXPENSE"], "NOTIFY", { minAmount: 10000, askFirst: false }),
  template("tpl_return", "Return window closing → task", "DUE_SOON", ["order"], "CREATE_TASK", { withinDays: 2 }),
  template("tpl_morning", "Every morning → day focus from due items", "DAILY", [], "ADD_TO_PLANNER", { hour: 7 }),
]);
const str = (value) => typeof value === "string" ? value : "";
const numeric = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;
const date = (value) => numeric(value) !== null && Number.isFinite(new Date(value).getTime());
const live = (row) => !!row && row.isDeleted !== true;
const allowedCollections = new Set(["items", "tasks", "expenses"]);
const validId = (value) => typeof value === "string" && value.length > 0 && value.length <= 1000 && !/[\/\u0000-\u001f]/.test(value) && value !== "." && value !== "..";
export const automationContextKey = (state) => JSON.stringify([state.user?.uid || "", state.familyId || "", state.space || "all"]);
export const automationRefKey = (reference) => `${reference.collection}:${reference.private ? "private" : "family"}:${reference.id}`;
function reference(collection, rowOrId, privateScope) {
  const id = typeof rowOrId === "object" ? rowOrId.id : rowOrId, personal = typeof rowOrId === "object" ? !!rowOrId._private : privateScope;
  if (!allowedCollections.has(collection) || !validId(id) || typeof personal !== "boolean") throw new Error("This automation source is not a supported record.");
  return { collection, id, private: personal };
}
function uniqueRefs(refs) { return [...new Map(refs.map((ref) => [automationRefKey(ref), ref])).values()].sort((a, b) => automationRefKey(a).localeCompare(automationRefKey(b))); }
function scoped(state, collection) {
  return (state[collection] || []).filter((row) => validId(row.id) && (state.space === "personal" ? row._private === true : state.space === "family" ? row._private !== true : true));
}
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}
// Two independent 64-bit FNV passes create stable, compact identifiers. The
// transaction still checks the full run identity and expected record type.
function digest(value) {
  const bytes = new TextEncoder().encode(value), mask = (1n << 64n) - 1n;
  const hash = (seed) => { let n = seed; for (const byte of bytes) n = ((n ^ BigInt(byte)) * 1099511628211n) & mask; return n.toString(16).padStart(16, "0"); };
  return hash(14695981039346656037n) + hash(7809847782465536322n);
}
function sourceFingerprint(item, state) {
  const sources = item.refs.map((ref) => ({ ...ref, data: (state[ref.collection] || []).find((row) => row.id === ref.id && !!row._private === ref.private) || null }));
  return digest(canonical({ identity: item.identity, type: item.type, title: item.title, dueMillis: item.dueMillis, amount: item.amount, done: item.done, createdAt: item.createdAt, source: item.source, detail: item.detail, sources }));
}
function frozen(value) { if (value && typeof value === "object") { Object.values(value).forEach(frozen); Object.freeze(value); } return value; }
export function normalizeAutomationRule(value) {
  if (!value || !validId(value.id) || !str(value.name).trim() || str(value.name).length > 120 || !Object.hasOwn(AUTOMATION_TRIGGERS, value.trigger) || !Object.hasOwn(AUTOMATION_ACTIONS, value.act)) throw new Error("Give the rule a name, trigger and action.");
  const types = [...new Set(value.types || [])];
  if (types.some((type) => !Object.hasOwn(AUTOMATION_TYPES, type))) throw new Error("Choose supported record types, or leave them all unchecked for any type.");
  const withinDays = Number(value.withinDays ?? 7), hour = Number(value.hour ?? 8), minAmount = value.minAmount === "" || value.minAmount == null ? null : Number(value.minAmount);
  if (!Number.isInteger(withinDays) || withinDays < 0 || withinDays > 365 || !Number.isInteger(hour) || hour < 0 || hour > 23 || minAmount !== null && (!Number.isFinite(minAmount) || minAmount < 0 || minAmount > 50000000) || str(value.keyword).length > 200) throw new Error("Check the days (0–365), hour (0–23), amount and title filter.");
  return { id: value.id, name: value.name.trim(), trigger: value.trigger, types, withinDays, minAmount, keyword: str(value.keyword).trim(), hour, act: value.trigger === "DAILY" ? "ADD_TO_PLANNER" : value.act, askFirst: value.askFirst !== false, enabled: value.enabled !== false };
}

/** Same local-calendar recurrence as ReminderRules.nextOccurrence, counted
 * from the original date so a 31st or leap birthday never drifts. */
export function automationNextOccurrence(start, repeat, now, everyDays = 1) {
  const rep = str(repeat).trim().toUpperCase(), today = startOfDay(now);
  if (!date(start) || start >= today || !["DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "EVERY FEW DAYS", "CUSTOM"].includes(rep)) return start;
  const nth = (index) => {
    const d = new Date(start), day = d.getDate();
    if (["MONTHLY", "QUARTERLY", "YEARLY"].includes(rep)) { d.setDate(1); d.setMonth(d.getMonth() + index * (rep === "YEARLY" ? 12 : rep === "QUARTERLY" ? 3 : 1)); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }
    else d.setDate(d.getDate() + index * (rep === "WEEKLY" ? 7 : rep === "DAILY" ? 1 : Math.max(1, Math.trunc(Number(everyDays) || 1))));
    return d.getTime();
  };
  const divisor = rep === "YEARLY" ? 366 : rep === "QUARTERLY" ? 92 : rep === "MONTHLY" ? 31 : rep === "WEEKLY" ? 7 : rep === "DAILY" ? 1 : Math.max(1, Math.trunc(Number(everyDays) || 1));
  let k = Math.max(1, Math.floor((today - start) / DAY / divisor) - 1);
  for (let tries = 0; tries < 10000; tries++, k++) { const at = nth(k); if (at >= today) { while (k > 0 && nth(k - 1) >= today) k--; return nth(k); } }
  return start;
}
function dayDistance(at, now) { return Math.trunc((startOfDay(at) - startOfDay(now)) / DAY); }
const noon = (at) => { const d = new Date(at); d.setHours(12, 0, 0, 0); return d.getTime(); };

/** Materialize exactly the portable sources available to the native engine:
 * record alerts, paid-aware finance dues, tasks, expenses and return windows.
 * Identity includes the real path instead of a potentially duplicate title. */
export function automationItems(state, now = state.now ?? Date.now()) {
  if (!date(now)) throw new Error("The current date is invalid.");
  const output = [], items = scoped(state, "items"), tasks = scoped(state, "tasks"), expenses = scoped(state, "expenses"); let omittedSources = 0;
  const add = (item) => {
    item.refs = uniqueRefs(item.refs);
    if (item.refs.length > AUTOMATION_LIMITS.dependencies) { omittedSources++; return; }
    item.fingerprint = sourceFingerprint(item, state); output.push(item);
  };
  const basic = (collection, row, detail = "record") => ({ identity: `${automationRefKey(reference(collection, row))}:${detail}`, refs: [reference(collection, row)], detail, source: str(row.source) });
  for (const row of items.filter(live)) {
    const spec = RECORD_SPECS[row.type];
    // Order return windows are added once below with their terminal status.
    // A delivery alert must not become a "return window closing" action.
    if (!spec || row.type === "order" || spec.col !== "items" || spec.alerts === false || ["finance", "loan", "subscription"].includes(spec.kind) || spec.doneKey && row[spec.doneKey] === true || (numeric(row.snoozedUntilMillis) ?? 0) > now || ["renewed", "not renewing"].includes(str(row.renewalStatus).toLowerCase())) continue;
    for (const key of spec.dateKeys || []) {
      if (spec.kind === "policy" && key.key === "premiumDueMillis" || !date(row[key.key])) continue;
      const dueMillis = automationNextOccurrence(row[key.key], row[spec.repeatKey], now, row.everyDays), days = dayDistance(dueMillis, now), windowText = str(row.remindBefore).replace(/\D/g, ""), window = windowText ? Number(windowText) : spec.alertDays ?? 30;
      if (days > window || days < 0 && (spec.alertOverdue === false || days < -30)) continue;
      add({ ...basic("items", row, `alert:${key.key}`), type: row.type, title: str(row[spec.titleKey || "title"]), dueMillis, amount: null, done: false, createdAt: 0 });
    }
  }
  for (const row of items.filter((row) => live(row) && row.type === "medicine" && numeric(row.stock) !== null && row.stock <= 5 && (!date(row.endMillis) || dayDistance(row.endMillis, now) >= 0))) {
    // Native refills are due "now". A stable local day preserves that match
    // without invalidating a reviewed approval on every clock tick.
    add({ ...basic("items", row, "refill"), type: "medicine", title: `Refill ${str(row.title)}`, dueMillis: startOfDay(now), amount: null, done: false, createdAt: 0 });
  }
  const periods = items.filter((row) => live(row) && row.type === "period" && row._private === true), prediction = periodPrediction(periods, now);
  if (prediction && dayDistance(prediction.nextStart, now) >= -10 && dayDistance(prediction.nextStart, now) <= 3) {
    const refs = periods.map((row) => reference("items", row));
    add({ identity: "items:private:period-prediction", refs, detail: "period-prediction", source: "", type: "period", title: prediction.nextStart < startOfDay(now) ? "Period is late" : "Period expected", dueMillis: prediction.nextStart, amount: null, done: false, createdAt: 0 });
  }
  const ledger = { items, expenses };
  for (const due of dues(ledger, now - 30 * DAY, now + 30 * DAY, now)) {
    if (due.status === "PAID" || (due.snoozedUntil || 0) > now || dayDistance(due.dueMillis, now) > (due.kind === "subscription" ? 7 : due.kind === "card" ? 10 : 30)) continue;
    const source = ledger[due.sourceCollection].find((row) => row.id === due.sourceId && !!row._private === due._private);
    if (!source) continue;
    const dependencies = expenses.filter((row) => !!row._private === due._private && (row.dueKey === due.key || due.sourceCollection === "items" && (source.type === "card" && touchesCard(row, source) || source.type === "loan" && (row.loanId === source.id || !row.loanId && row.loan === source.title))));
    add({ ...basic(due.sourceCollection, source, `due:${due.key}`), refs: [reference(due.sourceCollection, source), reference("expenses", generatedDueId(due.key), due._private), ...dependencies.map((row) => reference("expenses", row))],
      type: due.kind === "subscription" ? "subscription" : due.kind === "policy" ? "policy" : "bill", title: due.title, dueMillis: due.dueMillis, amount: null, done: false, createdAt: 0 });
  }
  output.sort((a, b) => a.dueMillis - b.dueMillis || a.identity.localeCompare(b.identity));
  for (const row of tasks.filter((row) => live(row) && row.type === "TASK")) add({ ...basic("tasks", row), type: "TASK", title: str(row.title), dueMillis: date(row.dueDateMillis) ? row.dueDateMillis : null, amount: null, done: row.isCompleted === true, createdAt: numeric(row.createdAt) ?? 0 });
  for (const row of expenses.filter(live)) add({ ...basic("expenses", row), type: str(row.type) || "EXPENSE", title: str(row.title), dueMillis: null, amount: numeric(row.amountInr) ?? numeric(row.amount), done: false, createdAt: numeric(row.createdAt) ?? 0 });
  for (const row of items.filter((row) => live(row) && row.type === "order")) add({ ...basic("items", row, "return"), type: "order", title: `Return ${str(row.title)}`, dueMillis: date(row.returnByMillis) ? row.returnByMillis : null, amount: numeric(row.amountInr) ?? numeric(row.amount), done: ["Returned", "Refunded", "Cancelled"].includes(row.status), createdAt: numeric(row.createdAt) ?? 0 });
  Object.defineProperty(output, "omittedSources", { value: omittedSources }); return output;
}
export function automationMatches(rule, item, now) {
  if (!rule.enabled || item.source === "automation" || rule.types.length && !rule.types.includes(item.type) || rule.keyword && !item.title.toLowerCase().includes(rule.keyword.toLowerCase()) || rule.minAmount !== null && (item.amount ?? 0) < rule.minAmount) return false;
  if (rule.trigger === "RECORD_SAVED") return now - item.createdAt >= 0 && now - item.createdAt <= 2 * DAY;
  if (rule.trigger === "DUE_SOON") return item.dueMillis !== null && !item.done && item.dueMillis >= now - DAY && item.dueMillis <= now + rule.withinDays * DAY;
  if (rule.trigger === "OVERDUE") return item.dueMillis !== null && !item.done && item.dueMillis < now - DAY / 2;
  return false;
}
export const automationRunKey = (rule, item) => `${rule.id}|${item.identity}|${item.dueMillis === null ? 0 : Math.trunc(item.dueMillis / DAY)}`;
export function automationDailyDue(rule, lastRunDay, now, hourNow = new Date(now).getHours()) { return rule.enabled && rule.trigger === "DAILY" && hourNow >= rule.hour && lastRunDay !== Math.trunc(now / DAY); }
function dailyItem(items, state, now) {
  const due = items.filter((item) => item.dueMillis !== null && !item.done && item.source !== "automation" && item.dueMillis >= now - DAY && item.dueMillis <= now + DAY).slice(0, 6);
  const item = { identity: `daily:${Math.trunc(now / DAY)}`, refs: uniqueRefs(due.flatMap((item) => item.refs)), detail: due.map((item) => item.identity), type: "daily", title: due.length ? `Due today: ${due.map((item) => item.title).join(", ")}` : "Nothing due today.", dueMillis: noon(now), amount: null, done: false, createdAt: 0, source: "" };
  if (item.refs.length > AUTOMATION_LIMITS.dependencies) return null;
  item.fingerprint = sourceFingerprint(item, state); return item;
}
function pendingFor(rule, item, state, now) {
  const runKey = automationRunKey(rule, item), contextKey = automationContextKey(state), id = digest(`${contextKey}|${runKey}|${item.fingerprint}|${canonical(rule)}`);
  return frozen({ version: 1, id, ownerUid: state.user.uid, contextKey, rule: { ...rule, types: [...rule.types] }, runKey, item: { ...item, refs: item.refs.map((ref) => ({ ...ref })) }, at: now });
}
/** Returns proposed approvals only. Caller remembers returned run keys and times
 * in memory, with no localStorage or persistence of source records. */
export function evaluateAutomations(session, state, now = state.now ?? Date.now()) {
  if (!state.user?.uid || session.paused) return [];
  const budget = Math.min(AUTOMATION_LIMITS.pending - (session.pending?.length || 0), Math.max(0, AUTOMATION_LIMITS.perHour - (session.recentRuns || []).filter((at) => now - at < 3600000).length));
  if (budget <= 0) return [];
  if ((session.rules || []).length > AUTOMATION_LIMITS.rules) throw new Error("Keep at most 50 rules in this tab.");
  const items = automationItems(state, now), done = new Set(session.done || []), output = [], rules = (session.rules || []).map(normalizeAutomationRule);
  Object.defineProperty(output, "omittedSources", { value: items.omittedSources });
  const add = (rule, item) => { if (output.length < budget && !done.has(automationRunKey(rule, item))) { const pending = pendingFor(rule, item, state, now); output.push(pending); done.add(pending.runKey); } };
  for (const rule of rules) for (const item of items) if (automationMatches(rule, item, now)) { add(rule, item); if (output.length >= budget) return output; }
  for (const rule of rules) if (automationDailyDue(rule, session.lastDaily?.[rule.id], now)) { const item = dailyItem(items, state, now); if (item) add(rule, item); }
  return output;
}

/** Reconstruct the shown immutable proposal from fresh source documents. This
 * check also rejects a completed/deleted/snoozed source or an elapsed trigger. */
export function validateAutomationPending(pending, state, now = state.now ?? Date.now()) {
  if (pending?.version !== 1 || pending.ownerUid !== state.user?.uid || pending.contextKey !== automationContextKey(state)) throw new Error("The account or space changed. Check the rule again.");
  const rule = normalizeAutomationRule(pending.rule), items = automationItems(state, now), item = rule.trigger === "DAILY" ? dailyItem(items, state, now) : items.find((entry) => entry.identity === pending.item?.identity);
  if (!item || !rule.enabled || rule.trigger === "DAILY" && !automationDailyDue(rule, null, now) || rule.trigger !== "DAILY" && !automationMatches(rule, item, now) || item.fingerprint !== pending.item?.fingerprint || automationRunKey(rule, item) !== pending.runKey || canonical(item.refs) !== canonical(pending.item.refs)) throw new Error("The source changed or no longer matches this rule. Dismiss and recheck before approving.");
  const expected = pendingFor(rule, item, state, pending.at);
  if (expected.id !== pending.id || pending.item.title !== item.title || pending.item.dueMillis !== item.dueMillis) throw new Error("This approval no longer matches the preview. Check the rule again.");
  return { rule, item };
}
export function withAutomationDocuments(state, documents) {
  const result = { ...state, items: [...(state.items || [])], tasks: [...(state.tasks || [])], expenses: [...(state.expenses || [])] };
  for (const document of documents) {
    const ref = reference(document.collection, document.id, document.private);
    if (document.data !== null && (!document.data || typeof document.data !== "object" || Array.isArray(document.data))) throw new Error("A source read returned an invalid record.");
    result[ref.collection] = result[ref.collection].filter((row) => row.id !== ref.id || !!row._private !== ref.private);
    if (document.data !== null) result[ref.collection].push({ ...document.data, id: ref.id, _private: ref.private });
  }
  return result;
}
export function automationPlan(intent, state) {
  if (intent?.kind !== "approve-automation" || intent.confirmed !== true || intent.private !== true) throw new Error("Review this automation and approve its personal destination.");
  const pending = intent.pending;
  if (!state.user?.uid || pending?.ownerUid !== state.user.uid || pending.contextKey !== automationContextKey(state)) throw new Error("The account or space changed. Check the rule again.");
  const act = pending.rule?.act;
  if (!["CREATE_REMINDER", "CREATE_TASK"].includes(act)) throw new Error("Notices and day focus remain local to this tab.");
  const collection = act === "CREATE_TASK" ? "tasks" : "items", type = act === "CREATE_TASK" ? "TASK" : "reminder";
  // The approval is pinned to its visible space; the saved run is pinned to the
  // actual source path. Reopening a private source through Everything/Personal
  // or another family must not create a second copy of the same template run.
  const sourceContext = JSON.stringify([state.user.uid, pending.item?.refs?.some((ref) => !ref.private) ? state.familyId || "" : ""]);
  const target = reference(collection, `web_auto_${digest(`${sourceContext}|${pending.runKey}|${act}`)}`, true);
  const reads = uniqueRefs([target, ...(pending.item?.refs || []).map((ref) => reference(ref.collection, ref.id, ref.private))]);
  if (reads.length > AUTOMATION_LIMITS.dependencies + 1) throw new Error("This rule has too many source records to approve in one action.");
  const existing = (state[collection] || []).find((row) => row.id === target.id && row._private === true);
  if (existing) {
    if (existing._automationRunKey !== pending.runKey || existing._automationContext !== sourceContext || existing._automationAction !== act || existing.createdByUid !== state.user.uid || existing.type !== type) throw new Error("The destination already contains another record. Nothing was overwritten.");
    return { reads, mutations: [], alreadyRecorded: true, result: "This automation was already saved. No duplicate was created." };
  }
  const { item } = validateAutomationPending(pending, state), now = state.now ?? Date.now(), reminderDay = item.dueMillis === null ? noon(now) : Math.max(noon(now), noon(item.dueMillis) - DAY);
  const data = { type, title: item.title.slice(0, 500), createdAt: now, createdByUid: state.user.uid, createdByName: state.user.name || state.user.displayName || "", source: "automation", isDeleted: false,
    _automationRunKey: pending.runKey, _automationContext: sourceContext, _automationAction: act, _automationSource: item.identity, _automationFingerprint: item.fingerprint };
  if (act === "CREATE_REMINDER") Object.assign(data, { dateMillis: reminderDay, time: "09:00", repeat: "Once" });
  else Object.assign(data, { isCompleted: false, status: "Pending", dueDateMillis: item.dueMillis ?? reminderDay });
  return { reads, mutations: [{ ...target, op: "set", createOnly: true, recordType: type, data }], result: act === "CREATE_TASK" ? "Created a personal task. It will sync with Android." : "Created a personal reminder. It will sync with Android." };
}
