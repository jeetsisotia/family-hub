/** Native FinHealth, BudgetPlan and RecurringFinder counterparts. No network or bank operations. */
import { DAY, paise, rupees, accountBalance, cardStatus, loanStatus, dateMillis, withFinanceDocuments } from "./finance-tools.mjs";

const text = (value) => typeof value === "string" ? value : "";
const num = (value) => {
  if (typeof value !== "number" && typeof value !== "string" || value === "") return null;
  const result = Number(typeof value === "string" ? value.replaceAll(",", "").trim() : value);
  return Number.isFinite(result) ? result : null;
};
const live = (row) => row?.isDeleted !== true;
const kind = (row) => text(row?.type).toUpperCase() || "EXPENSE";
const privateOf = (row) => row?._private === true;
const norm = (value) => text(value).trim().toLowerCase();
const safe = (value) => { if (!Number.isSafeInteger(value)) throw new Error("The recorded total is outside the supported range."); return value; };
const sum = (rows, read) => rows.reduce((total, row) => safe(total + read(row)), 0);
const moneySum = (rows, read) => rupees(sum(rows, (row) => paise(read(row))));
const median = (values, whole = false) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b), mid = Math.floor(sorted.length / 2);
  if (whole && sorted.length % 2 === 0) return Number((BigInt(sorted[mid - 1]) + BigInt(sorted[mid])) / 2n);
  const result = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return whole ? Math.trunc(result) : result;
};
const clamp = (value) => Math.max(0, Math.min(1, value));
const stamp = (value) => typeof value?.toMillis === "function" ? value.toMillis() : value?.seconds != null ? value.seconds * 1000 + (value.nanoseconds || 0) / 1000000 : value ?? null;

export function insightMonthStart(now, offset = 0) {
  const date = new Date(now); date.setDate(1); date.setHours(0, 0, 0, 0); date.setMonth(date.getMonth() + offset); return date.getTime();
}

/** Ledger.totals returns whole paise; category totals retain standalone-refund semantics from Android. */
export function insightTotals(expenses, from, to, include = () => true) {
  const rows = expenses.filter((row) => { const at = num(row.dateMillis); return at !== null && at >= from && at <= to && include(row); });
  const spends = rows.filter((row) => live(row) && row.notExpense !== true && (kind(row) === "EXPENSE" || ["BILL", "EMI"].includes(kind(row)) && row.isPaid !== false));
  const spend = (row) => Math.max(0, safe(paise(num(row.amountInr) ?? 0) - paise(num(row.refundAmount) ?? 0)));
  const gross = sum(spends, spend);
  const refunds = sum(rows.filter((row) => live(row) && row.isRefund === true && kind(row) === "INCOME" && !text(row.refundOf).trim()), (row) => paise(num(row.amountInr) ?? 0));
  const income = sum(rows.filter((row) => live(row) && row.notExpense !== true && row.isRefund !== true && kind(row) === "INCOME"), (row) => paise(num(row.amountInr) ?? 0));
  const saved = sum(rows.filter((row) => live(row) && row.notExpense !== true && kind(row) === "SAVING"), (row) => paise(num(row.amountInr) ?? 0));
  const categories = new Map();
  for (const row of spends) { const category = text(row.category).trim() ? text(row.category) : "Other"; categories.set(category, safe((categories.get(category) || 0) + spend(row))); }
  return { spent: Math.max(0, safe(gross - refunds)), gross, refunds, income, saved, byCategory: [...categories].sort((a, b) => b[1] - a[1]), spends };
}

const monthsPerCycle = (value) => ({ weekly: 12 / 52, quarterly: 3, "half-yearly": 6, "half yearly": 6, yearly: 12, annual: 12, annually: 12 })[norm(value)] || 1;
const subscriptionLive = (row) => live(row) && !["paused", "cancelled"].includes(norm(row.status));
const paymentKey = (value) => text(value).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export function subscriptionReview(items, expenses, now) {
  const active = items.filter((row) => row.type === "subscription" && subscriptionLive(row));
  const rows = active.map((row) => {
    const keys = [...new Set([paymentKey(row.title), paymentKey(row.provider)].filter((key) => key.length >= 4))];
    const horizon = 2 * Math.trunc(monthsPerCycle(row.cycle) * 30.5) * DAY;
    const added = typeof row.createdAt === "number" && Number.isFinite(row.createdAt) ? row.createdAt : null;
    const matches = expenses.filter((entry) => privateOf(entry) === privateOf(row) && live(entry) && (num(entry.amountInr) ?? 0) > 0 && keys.some((key) => paymentKey(`${text(entry.title)} ${text(entry.merchant)}`).includes(key)));
    const recentMatch = matches.some((entry) => typeof entry.dateMillis === "number" && entry.dateMillis > now - horizon);
    // A missing creation date cannot establish that two complete billing cycles elapsed.
    const known = added !== null && added > 0 && keys.length > 0;
    return { ...row, monthly: (num(row.amountInr) ?? 0) / monthsPerCycle(row.cycle), recentMatch, known,
      noRecentPayment: known && now - added > horizon && !recentMatch };
  });
  return { monthly: rows.reduce((total, row) => total + row.monthly, 0), active: rows.length, rows, noRecentPayment: rows.filter((row) => row.noRecentPayment) };
}

/** Matches native score weights; unavailable account/history components remain unknown. */
export function financialHealth(state, { now = state.now ?? Date.now(), monthlyBudget = state.monthlyBudget ?? state.family?.monthlyBudget ?? state.families?.find((row) => row.id === state.familyId)?.monthlyBudget ?? 0 } = {}) {
  const expenses = state.expenses || [], items = (state.items || []).filter(live);
  const debits = items.filter((row) => row.type === "debit_card");
  const accounts = items.filter((row) => row.type === "account").map((row) => accountBalance(row, expenses, debits));
  const cards = items.filter((row) => row.type === "card").map((row) => cardStatus(row, expenses, now));
  const loans = items.filter((row) => row.type === "loan").map((row) => loanStatus(row, expenses, now));
  const dates = expenses.map((row) => row.dateMillis).filter((at) => typeof at === "number" && Number.isFinite(at));
  const first = dates.length ? dates.reduce((earliest, at) => Math.min(earliest, at), Infinity) : null;
  const months = first === null ? [] : [1, 2, 3].map((offset) => [insightMonthStart(now, -offset), insightMonthStart(now, 1 - offset) - 1])
    .filter(([start]) => first <= start + 7 * DAY && dates.some((at) => at >= start && at < start + 40 * DAY));
  const totals = months.map(([start, end]) => insightTotals(expenses, start, end));
  const usualSpend = rupees(median(totals.map((row) => row.spent), true)), usualIncome = rupees(median(totals.map((row) => row.income), true));
  const savedIn3 = sum(totals, (row) => safe(row.income - row.spent)), incomeIn3 = sum(totals, (row) => row.income);
  const liquid = moneySum(accounts, (row) => row.balance), goals = moneySum(items.filter((row) => row.type === "goal" && row.archived !== true), (row) => typeof row.savedInr === "number" ? row.savedInr : 0);
  const cardOutstanding = moneySum(cards, (row) => row.outstanding), loanOutstanding = moneySum(loans, (row) => row.outstandingPrincipal);
  const assets = rupees(safe(paise(liquid) + paise(goals))), debts = rupees(safe(paise(cardOutstanding) + paise(loanOutstanding))), hasAccounts = accounts.length > 0;
  const parts = [], part = (label, points, max, detail, known) => parts.push({ label, points, max, detail, known });
  if (incomeIn3 > 0) { const rate = savedIn3 / incomeIn3; part("Savings rate", Math.trunc(clamp(rate / .2) * 30), 30, `${Math.trunc(rate * 100)}% of income kept across ${months.length} recorded complete months`, true); }
  else part("Savings rate", 0, 30, "No recorded income in complete months yet", false);
  const emergencyMonths = usualSpend > 0 ? liquid / usualSpend : 0;
  if (hasAccounts && usualSpend > 0) part("Emergency fund", Math.trunc(clamp(emergencyMonths / 6) * 25), 25, `${emergencyMonths.toFixed(1)} months of recorded spending in accounts`, true);
  else part("Emergency fund", 0, 25, !hasAccounts ? "Add accounts and their opening balances" : "More complete spending history is needed", false);
  const warnings = loans.filter((row) => row.warning).map((row) => `${row.title}: ${row.warning}`), emis = moneySum(loans.filter((row) => row.remaining > 0), (row) => row.emi);
  if (usualIncome > 0 && !warnings.length) { const load = emis / usualIncome; part("Debt load", load <= .1 ? 20 : load >= .5 ? 0 : Math.trunc((.5 - load) / .4 * 20), 20, emis > 0 ? `EMIs are ${Math.trunc(load * 100)}% of recorded income` : "No saved active EMIs", true); }
  else part("Debt load", 0, 20, warnings.length ? "Complete the loan details before using this estimate" : "No regular recorded income yet", false);
  const budget = num(monthlyBudget) ?? 0;
  if (budget > 0 && totals.length) { const used = rupees(totals[0].spent) / budget; part("Budget", used <= 1 ? 15 : Math.max(0, Math.trunc(15 - (used - 1) * 30)), 15, `Latest complete recorded month used ${Math.trunc(used * 100)}% of the family budget`, true); }
  else part("Budget", 0, 15, budget <= 0 ? "No family monthly budget set" : "No complete recorded month yet", false);
  const limits = moneySum(cards.filter((row) => row.limit !== null), (row) => row.limit);
  if (limits > 0) { const use = cardOutstanding / limits; part("Card use", use <= .3 ? 10 : use >= .9 ? 0 : Math.trunc((.9 - use) / .6 * 10), 10, `${Math.trunc(use * 100)}% of saved card limits used`, true); }
  else part("Card use", 0, 10, "No credit card limits saved", false);
  const known = parts.filter((row) => row.known), maxKnown = known.reduce((total, row) => total + row.max, 0);
  const score = known.length ? Math.round(known.reduce((total, row) => total + row.points, 0) * 100 / maxKnown) : null;
  const target = rupees(safe(paise(usualSpend) * 6));
  return { score, parts, maxKnown, months, usualSpend, usualIncome, liquid, goals, assets, debts,
    netWorth: rupees(safe(paise(assets) - paise(debts))), netWorthKnown: !warnings.length && (hasAccounts || goals !== 0 || debts !== 0),
    hasAccounts, emergencyKnown: hasAccounts && usualSpend > 0, emergencyTarget: target, emergencyMonths,
    monthlyToTarget12: Math.max(0, (target - liquid) / 12), subscriptions: subscriptionReview(items, expenses, now), warnings,
    spendingExceedsIncome: incomeIn3 > 0 && savedIn3 < 0, accounts, cards, loans };
}

/** BudgetPlan deliberately uses the current visible ledger, as Android does. */
export function budgetLines(state, { from = insightMonthStart(state.now ?? Date.now()), to = state.now ?? Date.now() } = {}) {
  const all = insightTotals(state.expenses || [], from, to), mine = insightTotals(state.expenses || [], from, to, (row) => !!state.user?.uid && row.memberUid === state.user.uid || privateOf(row));
  return (state.items || []).filter((row) => live(row) && row.type === "budget_limit" && text(row.category).trim() && num(row.amountInr) !== null).map((row) => {
    const planned = (num(row.amountInr) ?? 0) / (norm(row.period) === "yearly" ? 12 : 1), mineScope = privateOf(row);
    const actual = rupees(sum((mineScope ? mine : all).byCategory.filter(([category]) => norm(category) === norm(row.category)), ([, value]) => value));
    return { ...row, planned, actual, remaining: planned - actual, mine: mineScope, state: actual > planned ? "OVER" : planned > 0 && actual >= planned * .8 ? "NEAR" : "OK" };
  }).sort((a, b) => (b.planned > 0 ? b.actual / b.planned : 0) - (a.planned > 0 ? a.actual / a.planned : 0));
}

export const RECURRING_FREQUENCIES = Object.freeze([
  Object.freeze({ key: "WEEKLY", label: "Weekly", days: 7, minGap: 5, maxGap: 9, minCount: 4 }),
  Object.freeze({ key: "MONTHLY", label: "Monthly", days: 30, minGap: 25, maxGap: 36, minCount: 3 }),
  Object.freeze({ key: "QUARTERLY", label: "Quarterly", days: 91, minGap: 80, maxGap: 100, minCount: 3 }),
  Object.freeze({ key: "YEARLY", label: "Yearly", days: 365, minGap: 340, maxGap: 390, minCount: 2 })
]);
export function payeeKey(value) {
  return text(value).toLowerCase().replace(/[^a-z ]/g, " ").replace(/\b(upi|imps|neft|rtgs|pos|ecom|payment|paid|to|via|ref|txn|no|order|bill|recharge|autopay|mandate|si)\b/g, " ")
    .split(/\s+/).filter((word) => word.length >= 3).slice(0, 2).join(" ");
}
export const recurringKey = (suggestion) => `${suggestion._private ? "private" : "family"}:${suggestion.key}`;
const trackedItems = (state, privateScope) => (state.items || []).filter((row) => live(row) && privateOf(row) === privateScope && ["subscription", "reminder", "bill"].includes(row.type));
const recurringSources = (state, key, privateScope) => (state.expenses || []).filter((row) => privateOf(row) === privateScope && payeeKey(row.title) === key && live(row) && kind(row) === "EXPENSE" && row.notExpense !== true && typeof row.dateMillis === "number" && Number.isFinite(row.dateMillis));

/** Suggestions never combine private and shared payments, even when IDs/payees coincide. */
export function recurringSuggestions(state, { dismissed = new Set() } = {}) {
  const suggestions = [];
  for (const privateScope of [false, true]) {
    const tracked = new Set(trackedItems(state, privateScope).flatMap((row) => [payeeKey(row.title), text(row.sourceKey).startsWith("recurring:") ? row.sourceKey.slice(10).split("|")[0] : ""]).filter(Boolean));
    const keys = new Set((state.expenses || []).filter((row) => privateOf(row) === privateScope).map((row) => payeeKey(row.title)));
    for (const key of keys) {
      if (!key || [...tracked].some((entry) => entry.includes(key) || key.includes(entry))) continue;
      const sources = recurringSources(state, key, privateScope), seen = new Set(), byDay = [...sources].sort((a, b) => a.dateMillis - b.dateMillis).filter((row) => {
        const day = Math.trunc(row.dateMillis / DAY); if (seen.has(day)) return false; seen.add(day); return true;
      });
      if (byDay.length < 2) continue;
      const mid = median(byDay.map((row) => num(row.amountInr) ?? 0)); if (mid <= 0) continue;
      const similar = byDay.filter((row) => Math.abs((num(row.amountInr) ?? 0) - mid) <= mid * .15); if (similar.length < 2) continue;
      const gaps = similar.slice(1).map((row, index) => Math.trunc((row.dateMillis - similar[index].dateMillis) / DAY));
      const gap = median(gaps), frequency = RECURRING_FREQUENCIES.find((entry) => gap >= entry.minGap && gap <= entry.maxGap);
      if (!frequency || similar.length < frequency.minCount) continue;
      const regular = gaps.filter((value) => value >= frequency.minGap && value <= frequency.maxGap).length / gaps.length; if (regular < .75) continue;
      const amounts = similar.map((row) => num(row.amountInr) ?? 0), spread = (Math.max(...amounts) - Math.min(...amounts)) / mid;
      const last = similar.at(-1), candidate = { key: `${key}|${frequency.key}`, payeeKey: key, payee: text(last.title).trim(), amount: mid, frequency, count: similar.length,
        lastMillis: last.dateMillis, nextMillis: last.dateMillis + frequency.days * DAY, category: text(last.category), confidence: regular * .6 + (1 - Math.min(spread, 1)) * .3 + Math.min(similar.length, 6) / 6 * .1,
        ids: similar.map((row) => row.id).filter((id) => typeof id === "string"), _private: privateScope, sourceIds: sources.map((row) => row.id) };
      if (!dismissed.has(recurringKey(candidate))) suggestions.push(candidate);
    }
  }
  return suggestions.sort((a, b) => b.confidence - a.confidence);
}
export function recurringFingerprint(suggestion, state) {
  return JSON.stringify({ key: suggestion.key, private: suggestion._private, sources: recurringSources(state, suggestion.payeeKey, suggestion._private)
    .map((row) => [row.id, row.type ?? null, row.title ?? null, row.amountInr ?? null, row.dateMillis, row.notExpense ?? null, row.isDeleted ?? null])
    .sort((a, b) => text(a[0]).localeCompare(text(b[0]))) });
}
export const budgetFingerprint = (row) => JSON.stringify([row.type, row.category, row.amountInr, row.period, row.isDeleted === true, stamp(row.updatedAt)]);
export { withFinanceDocuments as withFinanceInsightsDocuments };

const validId = (id) => typeof id === "string" && id.length > 0 && id.length <= 1000 && !id.includes("/") && id !== "." && id !== "..";
const reference = (collection, id, privateScope) => { if (!validId(id)) throw new Error("This source record has no usable identifier."); return { collection, id, private: privateScope }; };
const refKey = (ref) => `${ref.private ? "private" : "family"}/${ref.collection}/${ref.id}`;
const positiveAmount = (value) => { const result = num(value); if (result === null || result <= 0 || Math.abs(result * 100 - Math.round(result * 100)) > .000001) throw new Error("Enter a positive amount with at most two decimal places."); return rupees(paise(result)); };
const shortText = (value, name, max = 120) => { const result = text(value).trim(); if (!result || result.length > max) throw new Error(`Enter ${name} using 1–${max} characters.`); return result; };
export const budgetRecordId = (category) => `web_budget_${encodeURIComponent(norm(category))}`;
export const recurringRecordId = (key) => `web_recurring_${encodeURIComponent(key)}`;

/**
 * {kind:"budget", private, record?:{id,private}, expected?, category, amount, period, operationId}
 * {kind:"recurring", private, key, expected, title, amount, frequency, nextMillis, operationId}
 * Host re-reads `reads`, overlays fresh documents, recomputes and checks permissions
 * for every mutation.recordType. Fresh complete items/expenses queries are required.
 */
export function financeInsightsPlan(intent, state) {
  if (!state.user?.uid) throw new Error("Sign in before saving this change.");
  if (!intent || typeof intent.private !== "boolean") throw new Error("Choose the privacy space explicitly.");
  if (!intent.private && !state.familyId) throw new Error("Choose a family before saving a shared record.");
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(text(intent.operationId))) throw new Error("Open a new form before saving.");
  const reads = new Map(), mutations = [], now = state.now ?? Date.now();
  const read = (collection, id, privateScope = intent.private) => {
    const ref = reference(collection, id, privateScope); reads.set(refKey(ref), ref);
    if (reads.size > 300) throw new Error("This pattern has too many source records to verify safely in one action.");
    return (state[collection] || []).find((row) => row.id === id && privateOf(row) === privateScope) || null;
  };
  const finish = (result, alreadyRecorded = false) => ({ reads: [...reads.values()], mutations, result, alreadyRecorded });
  const save = (id, data, existing, recordType) => mutations.push({ op: existing ? "update" : "set", ...reference("items", id, intent.private), recordType,
    ...(!existing ? { createOnly: true } : {}), data: { ...data, _insightOperationId: intent.operationId, updatedAt: now,
      ...(!existing ? { createdAt: now, createdByUid: state.user.uid, createdByName: text(state.user.name || state.user.displayName) } : {}) } });
  if (intent.kind === "budget") {
    const category = shortText(intent.category, "a category", 80), amount = positiveAmount(intent.amount);
    if (!["Monthly", "Yearly"].includes(intent.period)) throw new Error("Choose Monthly or Yearly.");
    if (intent.record && (typeof intent.record.private !== "boolean" || intent.record.private !== intent.private)) throw new Error("A budget cannot be moved to another privacy space.");
    const id = intent.record?.id || budgetRecordId(category), existing = read("items", id);
    const peers = (state.items || []).filter((row) => row.type === "budget_limit" && live(row) && privateOf(row) === intent.private && norm(row.category) === norm(category));
    for (const row of peers) read("items", row.id);
    if (peers.some((row) => row.id !== id)) throw new Error("A limit already exists for this category and space. Edit that limit.");
    if (existing) {
      if (existing.type !== "budget_limit" || norm(existing.category) !== norm(category)) throw new Error("The saved budget record changed. Reopen the editor.");
      if (!live(existing)) throw new Error("This budget was deleted. Restore it from Recently deleted before editing.");
      if (existing._insightOperationId === intent.operationId) return finish("This budget change is already saved.", true);
      if (!intent.record || intent.expected !== budgetFingerprint(existing)) throw new Error("This category limit changed. Review its latest value before saving.");
    } else if (intent.record) throw new Error("This category limit was removed. Refresh before editing.");
    save(id, { type: "budget_limit", category, amountInr: amount, period: intent.period, isDeleted: false }, existing, "budget_limit");
    return finish("Category limit saved.");
  }
  if (intent.kind === "recurring") {
    const key = shortText(intent.key, "a recurring pattern", 220), target = recurringRecordId(key), existing = read("items", target);
    for (const row of trackedItems(state, intent.private)) read("items", row.id);
    if (existing) {
      if (!["subscription", "reminder"].includes(existing.type) || existing.sourceKey !== `recurring:${key}`) throw new Error("The suggested record identifier is already in use.");
      if (!live(existing)) throw new Error("This tracked payment was deleted. Restore it from Recently deleted if you want it back.");
      return finish("This recurring payment is already tracked.", true);
    }
    const suggestion = recurringSuggestions(state).find((row) => row.key === key && row._private === intent.private);
    if (!suggestion) throw new Error("This pattern changed or is already tracked. Review the latest suggestions.");
    for (const id of suggestion.sourceIds) read("expenses", id);
    if (intent.expected !== recurringFingerprint(suggestion, state)) throw new Error("The source payments changed. Review the latest suggestion before saving.");
    const title = shortText(intent.title, "a payment name"), amount = positiveAmount(intent.amount);
    const frequency = RECURRING_FREQUENCIES.find((row) => row.key === intent.frequency); if (!frequency) throw new Error("Choose a recurring frequency.");
    const next = typeof intent.nextMillis === "string" ? dateMillis(intent.nextMillis) : num(intent.nextMillis);
    if (next === null || !Number.isFinite(new Date(next).getTime())) throw new Error("Choose a valid next payment date.");
    const weekly = frequency.key === "WEEKLY", data = weekly
      ? { type: "reminder", title: `Pay ${title} (about ₹${amount})`, dateMillis: next, time: "", repeat: "Weekly", done: false, notes: "From recurring payment suggestions" }
      : { type: "subscription", title, category: "Other", amountInr: amount, cycle: frequency.label, renewalMillis: next, notes: `Suggested from ${suggestion.count} payments` };
    save(target, { ...data, sourceKey: `recurring:${key}`, isDeleted: false }, null, data.type);
    return finish(weekly ? "Weekly payment reminder saved. No payment was made." : "Subscription saved. No payment was made.");
  }
  throw new Error("Choose a supported finance insight action.");
}
