import { paise, rupees, dues, startOfDay } from "./finance-tools.mjs";
import { calendarOccurrences, calendarConflicts } from "./planner-tools.mjs";

/** Portable contracts from Split.kt, Goals/Challenges and Timeline.kt. No network,
 * bank or AI calls. A repayment or contribution is bookkeeping, never a transfer.
 */
export const SPLIT_MODES = Object.freeze(["Equally", "Exact amounts", "Percentages", "Shares"]);
export const CHALLENGE_KINDS = Object.freeze(["52-week challenge", "Same amount every day", "Same amount every week", "No-spend days"]);
export const BRIEF_SECTIONS = Object.freeze(["Events", "Tasks", "Bills", "Documents", "Maintenance", "Activity", "Money"]);
const DAY = 86400000;
const str = (value) => typeof value === "string" ? value.trim() : "";
const num = (value, fallback = 0) => typeof value === "number" && Number.isFinite(value) ? value : fallback;
const live = (row) => row && row.isDeleted !== true;
const sameScope = (row, isPrivate) => (row?._private === true) === isPrivate;
const visible = (row, space) => !["personal", "family"].includes(space) || sameScope(row, space === "personal");
const normalize = (value) => str(value).toLowerCase();
const plusDays = (value, days) => { const date = new Date(value); date.setDate(date.getDate() + days); return date.getTime(); };
const calendarDay = (value) => { const date = new Date(value); return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY); };
const sumPaise = (values) => values.reduce((sum, value) => { const next = sum + value; if (!Number.isSafeInteger(next)) throw new Error("This amount is too large to calculate safely."); return next; }, 0);
const amount = (value) => rupees(paise(num(value)));
const objectMap = (entries) => Object.fromEntries(entries);
function timestamp(value) {
  const at = typeof value?.toMillis === "function" ? value.toMillis() : typeof value === "object" && value !== null && Number.isFinite(value.seconds) ? value.seconds * 1000 : value;
  return typeof at === "number" && Number.isFinite(at) && Number.isFinite(new Date(at).getTime()) ? at : null;
}
export const coordinationRecordKey = (row) => `${row?._private ? "private" : "family"}:${row?.id || ""}`;

// Splits use whole paise, including largest-remainder rounding for equal/weighted shares.
export function splitNames(value, people = []) {
  const seen = new Set();
  return str(value).split(/[,;\n]|\s+and\s+/i).map((name) => name.trim()).filter(Boolean)
    .map((name) => people.find((known) => normalize(known) === normalize(name)) || name)
    .filter((name) => { const key = normalize(name); if (seen.has(key)) return false; seen.add(key); return true; });
}
export function splitDetails(value, people = []) {
  const out = new Map();
  for (const part of str(value).split(/(?<!\d),|,(?!\d)|[;\n]/)) {
    const match = /^\s*(.+?)\s*[:=]?\s*₹?\s*(-?[0-9][0-9,]*(?:\.[0-9]+)?)\s*%?\s*$/.exec(part);
    if (!match) continue;
    const name = people.find((known) => normalize(known) === normalize(match[1])) || match[1].trim();
    const value = Number(match[2].replaceAll(",", ""));
    if (!Number.isFinite(value)) continue;
    out.set(name, (out.get(name) || 0) + value);
  }
  return objectMap(out);
}
function byWeights(total, weights) {
  const entries = Object.entries(weights), sum = entries.reduce((sum, [, value]) => sum + value, 0);
  if (!entries.length || !Number.isFinite(sum) || sum <= 0 || entries.some(([, value]) => !Number.isFinite(value) || value < 0)) return null;
  const rows = entries.map(([name, value], index) => { const exact = total * (value / sum); return { name, exact, allocated: Math.floor(exact), index }; });
  let left = total - sumPaise(rows.map((row) => row.allocated));
  if (left < 0 || left > rows.length) return null;
  for (const row of [...rows].sort((a, b) => (b.exact - b.allocated) - (a.exact - a.allocated) || a.index - b.index)) {
    if (left-- <= 0) break;
    row.allocated++;
  }
  return objectMap(rows.map((row) => [row.name, row.allocated]));
}
export function splitShares(record, people = []) {
  try {
    const total = paise(num(record.amountInr));
    if (total <= 0) return null;
    const mode = str(record.splitMode), parsed = splitDetails(record.splitDetail, people);
    let shares;
    if (mode === "Exact amounts") {
      shares = objectMap(Object.entries(parsed).map(([name, value]) => [name, paise(value)]));
      if (!Object.keys(shares).length || Object.values(shares).some((value) => value < 0) || sumPaise(Object.values(shares)) !== total) return null;
    } else if (mode === "Percentages") {
      if (Math.abs(Object.values(parsed).reduce((sum, value) => sum + value, 0) - 100) > .01) return null;
      shares = byWeights(total, parsed);
    } else if (mode === "Shares") shares = byWeights(total, parsed);
    else {
      const selected = splitNames(record.splitWith, people), names = selected.length ? selected : people;
      shares = byWeights(total, objectMap(names.map((name) => [name, 1])));
    }
    return shares === null ? null : objectMap(Object.entries(shares).filter(([, value]) => value !== 0).map(([name, value]) => [name, rupees(value)]));
  } catch { return null; }
}
export function splitBalances(records, people = []) {
  const net = new Map(), skipped = [], included = [];
  for (const row of records) {
    const shares = splitShares(row, people), payer = people.find((known) => normalize(known) === normalize(row.paidBy)) || str(row.paidBy);
    if (!shares || !payer) { skipped.push(row.id); continue; }
    const total = paise(row.amountInr);
    net.set(payer, sumPaise([net.get(payer) || 0, total]));
    for (const [who, value] of Object.entries(shares)) net.set(who, sumPaise([net.get(who) || 0, -paise(value)]));
    included.push(row);
  }
  return { net: objectMap([...net].filter(([, value]) => value !== 0).map(([name, value]) => [name, rupees(value)])),
    total: rupees(sumPaise(included.map((row) => paise(row.amountInr)))), skipped,
    sharedCost: rupees(sumPaise(included.filter((row) => row.isPayment !== true).map((row) => paise(row.amountInr)))),
    repayments: rupees(sumPaise(included.filter((row) => row.isPayment === true).map((row) => paise(row.amountInr)))) };
}
export function splitSettlements(net) {
  const creditors = Object.entries(net).filter(([, value]) => value > .004).map(([name, value]) => ({ name, left: paise(value) })).sort((a, b) => b.left - a.left);
  const debtors = Object.entries(net).filter(([, value]) => value < -.004).map(([name, value]) => ({ name, left: -paise(value) })).sort((a, b) => b.left - a.left);
  const out = []; let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const paid = Math.min(debtors[i].left, creditors[j].left);
    if (paid > 0) out.push({ from: debtors[i].name, to: creditors[j].name, amount: rupees(paid) });
    debtors[i].left -= paid; creditors[j].left -= paid;
    if (debtors[i].left === 0) i++;
    if (creditors[j].left === 0) j++;
  }
  return out;
}
function settlementAnchor(rows) {
  const row = [...rows].filter((row) => row.isPayment !== true).sort((a, b) =>
    (timestamp(a.createdAtMillis) ?? timestamp(a.createdAt) ?? 0) - (timestamp(b.createdAtMillis) ?? timestamp(b.createdAt) ?? 0) || String(a.id).localeCompare(String(b.id)))[0];
  return row ? { id: row.id, private: !!row._private, revision: Math.max(0, Math.trunc(num(row._settlementRevision))) } : null;
}
export function settlementOverview(state, { private: privateScope = false, group = "" } = {}) {
  const all = (state.items || []).filter((row) => live(row) && row.type === "settle" && row.settled !== true && sameScope(row, privateScope));
  const rows = all.filter((row) => !group || normalize(row.trip) === normalize(group));
  const members = (state.members || []).filter((member) => !member.status || member.status === "ACTIVE").map((member) => str(member.name)).filter(Boolean);
  const seen = new Set(), people = [...(members.length ? members : [state.user?.name || state.user?.displayName]),
    ...rows.map((row) => row.paidBy), ...rows.flatMap((row) => splitNames(row.splitWith))].map(str).filter(Boolean)
    .filter((name) => { const key = normalize(name); if (seen.has(key)) return false; seen.add(key); return true; });
  const balances = splitBalances(rows, people);
  return { private: privateScope, group: str(group), rows, people, groups: [...new Map(all.filter((row) => str(row.trip)).map((row) => [normalize(row.trip), str(row.trip)])).values()].sort(),
    ...balances, suggestions: splitSettlements(balances.net), anchor: settlementAnchor(all) };
}

// Goals and challenges share Android's savedInr/contributions history contract.
export function goalContributions(row) {
  return (Array.isArray(row.contributions) ? row.contributions : []).filter((entry) => entry && timestamp(entry.at) !== null)
    .map((entry) => ({ ...entry, at: timestamp(entry.at), by: str(entry.by), amount: num(entry.amount), note: str(entry.note) })).sort((a, b) => b.at - a.at);
}
export function goalStatus(row, now = Date.now()) {
  const target = amount(row.amountInr), saved = amount(row.savedInr), remaining = Math.max(0, rupees(paise(target) - paise(saved)));
  const reached = target > 0 && saved >= target, history = goalContributions(row), byMember = new Map();
  for (const entry of history) { const who = entry.by || "Someone"; byMember.set(who, sumPaise([byMember.get(who) || 0, paise(entry.amount)])); }
  return { target, saved, remaining, reached, archived: row.archived === true, progress: target > 0 ? Math.max(0, Math.min(1, saved / target)) : 0,
    monthlyNeeded: timestamp(row.targetMillis) !== null && !reached ? remaining / Math.max(1, (timestamp(row.targetMillis) - now) / (30.4 * DAY)) : null,
    contributions: history, byMember: [...byMember].map(([name, value]) => ({ name, amount: rupees(value) })).sort((a, b) => b.amount - a.amount) };
}
export function contributionFields(row, { at, by, amount: value, note = "", operationId = "" }) {
  const target = paise(num(row.amountInr)), previous = paise(num(row.savedInr)), next = Math.max(0, sumPaise([previous, paise(value)]));
  return { savedInr: rupees(next), contributions: [{ at, by: str(by), amount: value, note: str(note), ...(operationId ? { _coordinationOperationId: operationId } : {}) }, ...goalContributions(row)].slice(0, 200), updatedAt: at,
    ...(target > 0 && next >= target && previous < target ? { done: true, completedAt: at } : {}) };
}
export function challengeKind(row) { return CHALLENGE_KINDS.includes(row.kind) ? row.kind : CHALLENGE_KINDS[0]; }
export function challengeLength(row) { const kind = challengeKind(row); return kind === CHALLENGE_KINDS[0] ? 52 : Math.max(1, Math.min(366, Math.trunc(num(row.length, kind === CHALLENGE_KINDS[2] ? 12 : 30)))); }
const challengeStart = (row) => timestamp(row.startMillis) ?? timestamp(row.createdAt) ?? 0;
export function challengeStepAmount(row, step) { const kind = challengeKind(row); return kind === CHALLENGE_KINDS[3] ? 0 : amount(num(row.stepInr) * (kind === CHALLENGE_KINDS[0] ? step : 1)); }
export function challengeTarget(row) { return rupees(sumPaise(Array.from({ length: challengeLength(row) }, (_, index) => paise(challengeStepAmount(row, index + 1))))); }
function isSpend(row) {
  const type = (str(row.type) || "EXPENSE").toUpperCase();
  return live(row) && row.notExpense !== true && (type === "EXPENSE" || (["BILL", "EMI"].includes(type) && row.isPaid !== false));
}
export function noSpendStatus(row, expenses, now = Date.now()) {
  const first = calendarDay(challengeStart(row)), last = Math.min(calendarDay(now), first + challengeLength(row) - 1);
  const spent = new Set(expenses.filter((expense) => sameScope(expense, !!row._private) && isSpend(expense) && timestamp(expense.dateMillis) !== null).map((expense) => calendarDay(expense.dateMillis)));
  let days = 0, streak = 0, spentDays = 0;
  for (let day = first; day <= last; day++) { if (spent.has(day)) { spentDays++; streak = 0; } else { days++; streak++; } }
  return { days, goal: challengeLength(row), streak, spentDays };
}
export function challengeStatus(row, expenses = [], now = Date.now()) {
  const kind = challengeKind(row), weekly = kind === CHALLENGE_KINDS[0] || kind === CHALLENGE_KINDS[2], length = challengeLength(row);
  const dayIndex = calendarDay(now) - calendarDay(challengeStart(row)), step = dayIndex < 0 ? 0 : Math.min(length, Math.floor(dayIndex / (weekly ? 7 : 1)) + 1);
  const target = challengeTarget(row), dueSoFar = rupees(sumPaise(Array.from({ length: step }, (_, index) => paise(challengeStepAmount(row, index + 1)))));
  return { ...goalStatus({ ...row, amountInr: target }, now), kind, length, step, weekly, start: challengeStart(row), startRecorded: timestamp(row.startMillis) !== null || timestamp(row.createdAt) !== null,
    finished: dayIndex >= length * (weekly ? 7 : 1), stepAmount: step ? challengeStepAmount(row, step) : 0, dueSoFar,
    versusPlan: rupees(paise(num(row.savedInr)) - paise(dueSoFar)), noSpend: kind === CHALLENGE_KINDS[3] ? noSpendStatus(row, expenses, now) : null };
}

// Family timeline deliberately excludes private, medical and identity data.
const HIDDEN_TIMELINE_TYPES = new Set(["medicine", "vital", "period", "habit", "health", "emergency", "vault", "note", "memory", "food", "workout", "category", "card", "account", "debit_card", "loan", "lab", "doctor", "allergy"]);
const timelineKind = (collection, row) => ({ expenses: "Money", tasks: "Tasks", events: "Calendar" })[collection] ||
  (collection === "items" ? ({ reminder: "Reminders", document: "Documents", subscription: "Money", bill: "Money", policy: "Money" })[row.type] : null);
export function familyTimeline(state, { limit = 300, now = state.now ?? Date.now(), kind = "", who = "" } = {}) {
  if (state.space === "personal") return [];
  const entries = [], names = new Map((state.members || []).map((member) => [member.uid || member.id, member.name]));
  const cash = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
  for (const collection of ["items", "expenses", "tasks", "events"]) for (const row of state[collection] || []) {
    if (!live(row) || row._private === true || ["only me", "private"].includes(normalize(row.visibility)) || HIDDEN_TIMELINE_TYPES.has(normalize(row.type))) continue;
    const entryKind = timelineKind(collection, row), title = str(row.title) || str(row.destination);
    if (!entryKind || !title) continue;
    const detail = entryKind === "Money" ? [typeof row.amountInr === "number" ? cash.format(row.amountInr) : "", str(row.category)].filter(Boolean).join(" · ") : entryKind === "Documents" ? str(row.category) : "";
    const created = timestamp(row.createdAt) ?? timestamp(row.createdAtMillis), completed = timestamp(row.completedAt), updated = timestamp(row.updatedAt);
    const add = (at, action, uid, name) => {
      if (at !== null && at <= now + 300000) entries.push({ key: `${collection}:${row.id}:${action}:${at}`, at, kind: entryKind, action, title, detail,
        who: str(name) || names.get(uid) || "Someone", whoUid: uid, collection, id: row.id, type: row.type });
    };
    add(created, "added", str(row.createdByUid) || str(row.memberUid), str(row.createdByName) || str(row.memberName));
    if (row.isCompleted === true || row.done === true) add(completed, "completed", str(row.completedByUid), row.completedByName);
    if (updated !== null && (created === null || updated - created > 120000) && (completed === null || Math.abs(updated - completed) > 120000)) add(updated, "updated", str(row.updatedByUid), row.updatedByName);
  }
  return entries.sort((a, b) => b.at - a.at).slice(0, Math.max(0, Math.min(300, limit)))
    .filter((entry) => (!kind || entry.kind === kind) && (!who || normalize(entry.who) === normalize(who)));
}
export function documentExpiry(row, now = Date.now()) {
  const expiry = timestamp(row.expiryMillis);
  if (expiry === null) return { status: "No date", expiry: null, daysLeft: null };
  const daysLeft = calendarDay(expiry) - calendarDay(now), digits = /\d+/.exec(String(row.remindBefore || ""));
  const window = digits ? Math.max(1, Math.min(365, Number(digits[0]))) : 30;
  const status = normalize(row.renewalStatus) === "renewed" && daysLeft < window ? "Renewed" : daysLeft < 0 ? "Expired" : daysLeft <= window ? "Due soon" : "Active";
  return { status, expiry, daysLeft };
}
function monthMoney(expenses, privateScope, now, family) {
  const from = new Date(now); from.setDate(1); from.setHours(0, 0, 0, 0);
  const rows = expenses.filter((row) => sameScope(row, privateScope) && live(row) && timestamp(row.dateMillis) !== null && row.dateMillis >= from.getTime() && row.dateMillis <= now);
  let gross = 0, refunds = 0, income = 0; const categories = new Map();
  for (const row of rows) {
    if (isSpend(row)) { const value = Math.max(0, paise(num(row.amountInr)) - paise(num(row.refundAmount))); gross = sumPaise([gross, value]); const category = str(row.category) || "Other"; categories.set(category, sumPaise([categories.get(category) || 0, value])); }
    if (row.notExpense !== true && str(row.type).toUpperCase() === "INCOME") {
      if (row.isRefund !== true) income = sumPaise([income, paise(num(row.amountInr))]);
      else if (!str(row.refundOf)) refunds = sumPaise([refunds, paise(num(row.amountInr))]);
    }
  }
  return { private: privateScope, spent: rupees(Math.max(0, gross - refunds)), income: rupees(income), refunds: rupees(refunds),
    budget: privateScope || typeof family?.monthlyBudget !== "number" ? null : amount(family.monthlyBudget),
    topCategory: [...categories].sort((a, b) => b[1] - a[1]).map(([category, value]) => ({ category, amount: rupees(value) }))[0] || null };
}
export function weeklyBrief(state, now = state.now ?? Date.now()) {
  const filtered = Object.fromEntries(["items", "expenses", "tasks", "events"].map((collection) => [collection, (state[collection] || []).filter((row) => live(row) && visible(row, state.space))]));
  const from = startOfDay(now), to = plusDays(from, 7) - 1;
  const birthdays = filtered.items.filter((row) => row.type === "birthday" && timestamp(row.dateMillis ?? row.dobMillis) !== null)
    .map((row) => ({ ...row, title: row.title || row.name, startTimeMillis: row.dateMillis ?? row.dobMillis, recurrence: "YEARLY", time: "", endTime: "", _fromBirthday: true }));
  const occurrences = calendarOccurrences([...filtered.events, ...birthdays], from, to);
  const tasks = filtered.tasks.filter((row) => row.type !== "SHOPPING" && row.isCompleted !== true);
  const documents = filtered.items.filter((row) => row.type === "document").map((row) => ({ row, ...documentExpiry(row, now) }));
  const maintenance = [];
  for (const row of filtered.items.filter((row) => ["maintenance", "vehicle"].includes(row.type))) for (const [key, label] of [["nextDueMillis", "Maintenance"], ["serviceDueMillis", "Service"], ["insuranceExpiryMillis", "Insurance"], ["pucExpiryMillis", "PUC"]]) {
    const at = timestamp(row[key]); if (at !== null && at <= plusDays(from, 30)) maintenance.push({ row, key, label, at, overdue: at < from });
  }
  return { from, to, events: occurrences.slice(0, 6), eventCount: occurrences.length, conflicts: calendarConflicts(occurrences).length,
    tasks: { open: tasks.length, due: tasks.filter((row) => timestamp(row.dueDateMillis) !== null && row.dueDateMillis <= to).sort((a, b) => a.dueDateMillis - b.dueDateMillis).slice(0, 4), shopping: filtered.tasks.filter((row) => row.type === "SHOPPING" && row.isCompleted !== true).length },
    dues: dues(filtered, from, to, now).filter((row) => row.status !== "PAID"),
    documents: { expired: documents.filter((entry) => entry.status === "Expired").length, soon: documents.filter((entry) => entry.status === "Due soon").length,
      next: documents.filter((entry) => entry.status === "Due soon").sort((a, b) => a.expiry - b.expiry)[0] || null },
    maintenance: maintenance.sort((a, b) => a.at - b.at).slice(0, 3), activity: familyTimeline(state, { now }).filter((entry) => entry.at >= plusDays(from, -6)),
    money: [true, false].filter((isPrivate) => !["personal", "family"].includes(state.space) || isPrivate === (state.space === "personal"))
      .map((isPrivate) => monthMoney(filtered.expenses, isPrivate, now, state.family)) };
}

// Transaction adapter: re-read every plan.reads document, overlay, then re-plan.
// Host independently checks session and Finance section permissions. No plan is
// authorization. Stable web operation IDs make retries idempotent. The anchor
// revision serializes web repayments in one ledger; old Android clients do not
// use that revision, and newly inserted native records are not query-locked.
function reference(id, privateScope) {
  if (typeof privateScope !== "boolean" || typeof id !== "string" || !id || id.length > 700 || /[\/\u0000-\u001f]/.test(id) || [".", ".."].includes(id)) throw new Error("This record is unavailable.");
  return { collection: "items", id, private: privateScope };
}
const refKey = (ref) => `${ref.private ? "private" : "family"}:${ref.id}`;
const find = (state, ref) => (state.items || []).find((row) => row.id === ref.id && sameScope(row, ref.private)) || null;
export function withCoordinationDocuments(state, documents) {
  const result = { ...state, items: [...(state.items || [])] };
  for (const document of documents) {
    if (document.collection !== "items" || document.data !== null && (!document.data || typeof document.data !== "object" || Array.isArray(document.data))) throw new Error("The coordination record could not be read.");
    const ref = reference(document.id, document.private);
    result.items = result.items.filter((row) => !(row.id === ref.id && sameScope(row, ref.private)));
    if (document.data !== null) result.items.push({ ...document.data, id: ref.id, _private: ref.private });
  }
  return result;
}
function operationId(value) { if (typeof value !== "string" || !/^[A-Za-z0-9_-]{8,100}$/.test(value)) throw new Error("This action expired. Open it again."); return value; }
function enteredAmount(value, signed = false) {
  if (typeof value === "string" && !value.trim()) throw new Error("Enter the amount.");
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount === 0 || !signed && amount < 0 || Math.abs(amount) > 1e12 || Math.abs(amount * 100 - Math.round(amount * 100)) > .00001) throw new Error(`Enter a ${signed ? "non-zero" : "positive"} amount with at most two decimal places.`);
  return rupees(paise(amount));
}
export function coordinationPlan(intent, state) {
  if (!state.user?.uid) throw new Error("Sign in before recording this action.");
  if (!intent || typeof intent !== "object") throw new Error("Choose a coordination action.");
  const now = timestamp(state.now) ?? Date.now(), actor = { updatedAt: now, updatedByUid: state.user.uid, updatedByName: str(state.user.name) || str(state.user.displayName) || "Family member" };
  const reads = new Map(), mutations = [];
  const read = (ref) => { reads.set(refKey(ref), ref); return find(state, ref); };
  const finish = (result, alreadyRecorded = false) => ({ reads: [...reads.values()], mutations, result, alreadyRecorded });
  const select = () => { const ref = reference(intent.record?.id, intent.record?.private), row = read(ref); if (!live(row)) throw new Error("This record was removed. Refresh the list."); return { ref, row }; };
  if (intent.kind === "contribution") {
    const { ref, row } = select(), op = operationId(intent.operationId);
    if (!["goal", "challenge"].includes(row.type)) throw new Error("This record is no longer a savings goal or challenge.");
    const oldOperations = row._contributionOperations && typeof row._contributionOperations === "object" && !Array.isArray(row._contributionOperations) ? row._contributionOperations : {};
    if (Object.hasOwn(oldOperations, op) || goalContributions(row).some((entry) => entry._coordinationOperationId === op)) return finish("This contribution is already recorded.", true);
    if (row.archived === true) throw new Error("Restore this goal before recording a contribution.");
    if (row.type === "challenge" && challengeKind(row) === CHALLENGE_KINDS[3]) throw new Error("No-spend progress is calculated from recorded transactions.");
    const value = enteredAmount(intent.amount, true), note = str(intent.note);
    if (note.length > 1000) throw new Error("Keep the contribution note to 1,000 characters or fewer.");
    const target = row.type === "challenge" ? challengeTarget(row) : num(row.amountInr);
    const fields = contributionFields({ ...row, amountInr: target }, { at: now, by: actor.updatedByName, amount: value, note, operationId: op });
    const operations = objectMap([...Object.entries(oldOperations).filter(([key, at]) => /^[A-Za-z0-9_-]{8,100}$/.test(key) && timestamp(at) !== null), [op, now]]
      .sort((a, b) => b[1] - a[1]).slice(0, 500));
    mutations.push({ op: "update", ...ref, recordType: row.type, data: { ...fields, ...actor, _contributionOperations: operations, ...(row.type === "challenge" ? { amountInr: target } : {}) } });
    return finish(value < 0 ? "Withdrawal recorded in the savings history." : "Contribution recorded in the savings history.");
  }
  if (intent.kind === "goal-archive") {
    const { ref, row } = select();
    if (row.type !== "goal" || typeof intent.archived !== "boolean" || typeof intent.expectedArchived !== "boolean") throw new Error("Choose a valid goal action.");
    if ((row.archived === true) === intent.archived) return finish(intent.archived ? "This goal is already archived." : "This goal is already active.", true);
    if ((row.archived === true) !== intent.expectedArchived) throw new Error("This goal changed. Refresh before trying again.");
    mutations.push({ op: "update", ...ref, recordType: "goal", data: { archived: intent.archived, ...actor } });
    return finish(intent.archived ? "Goal archived. Its savings history is retained." : "Goal restored.");
  }
  if (intent.kind === "settlement") {
    const op = operationId(intent.operationId), ref = reference(`web_settle_${op}`, intent.private), existing = read(ref);
    const paid = enteredAmount(intent.amount), from = str(intent.from), to = str(intent.to), group = str(intent.group);
    if (!from || !to || normalize(from) === normalize(to) || from.length > 200 || to.length > 200 || group.length > 300) throw new Error("Choose a valid suggested repayment.");
    if (existing) {
      if (!live(existing) || existing.type !== "settle" || existing.isPayment !== true || existing._coordinationOperationId !== op || existing.paidBy !== from || existing.splitWith !== to || paise(num(existing.amountInr)) !== paise(paid) || str(existing.trip) !== group) throw new Error("This repayment reference is already used. Refresh before trying again.");
      return finish("This repayment is already recorded.", true);
    }
    const overview = settlementOverview(state, { private: intent.private, group });
    for (const row of (state.items || []).filter((row) => live(row) && row.type === "settle" && row.settled !== true && sameScope(row, intent.private))) read(reference(row.id, intent.private));
    const anchor = overview.anchor;
    if (!anchor || !intent.anchor || intent.anchor.id !== anchor.id || intent.anchor.private !== anchor.private || intent.anchor.revision !== anchor.revision) throw new Error("The split balances changed. Review the latest suggestions before recording a repayment.");
    const suggestion = overview.suggestions.find((entry) => entry.from === from && entry.to === to);
    if (!suggestion || paise(suggestion.amount) !== paise(enteredAmount(intent.expectedAmount)) || paise(paid) > paise(suggestion.amount)) throw new Error("This repayment amount changed. Review the latest suggestion.");
    if (!Number.isSafeInteger(anchor.revision + 1)) throw new Error("This ledger needs to be refreshed before another repayment.");
    mutations.push({ op: "update", ...reference(anchor.id, anchor.private), recordType: "settle", data: { _settlementRevision: anchor.revision + 1 } });
    mutations.push({ op: "set", ...ref, createOnly: true, recordType: "settle", data: { type: "settle", title: `Payment: ${from} → ${to}`, amountInr: paid,
      paidBy: from, splitWith: to, splitMode: "Exact amounts", splitDetail: `${to} ${paid.toFixed(2)}`, trip: group, isPayment: true, settled: false,
      createdAtMillis: now, createdAt: now, createdByUid: state.user.uid, createdByName: actor.updatedByName, ...actor, _coordinationOperationId: op } });
    return finish("Repayment recorded. No money was moved by SARAH AI.");
  }
  throw new Error("This coordination action is not supported.");
}
