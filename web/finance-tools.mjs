/**
 * Browser counterpart of money/Ledger.kt and ui/money/DueActions.kt.
 * All amounts are INR; totals use integer paise. These functions only calculate
 * records and write plans. They never connect to a bank or write to Firestore.
 */
export const DAY = 86400000;
const number = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(typeof value === "string" ? value.replaceAll(",", "").trim() : value);
  return Number.isFinite(n) ? n : null;
};
const n = (row, key, fallback = 0) => number(row?.[key]) ?? fallback;
const str = (row, key) => typeof row?.[key] === "string" ? row[key] : "";
const live = (row) => row?.isDeleted !== true;
const type = (row) => (str(row, "type") || "EXPENSE").toUpperCase();
const unpostedStatuses = new Set(["PENDING", "PROCESSING", "AUTHORIZED", "FAILED", "DECLINED", "VOID", "CANCELED", "CANCELLED"]);
const paid = (row) => row?.isPaid !== false && !unpostedStatuses.has(str(row, "status").trim().toUpperCase());
export const isReversedLoanPayment = row => type(row) === "EMI" && row.reversed === true;
export const isPosted = row => live(row) && paid(row) && !isReversedLoanPayment(row);
const sameScope = (a, b) => Boolean(a?._private) === Boolean(b?._private);
export const recordKey = (row) => `${row?._private ? "private" : "family"}:${row?.id || ""}`;
export function instrumentHasHistory(instrument, records) {
  if (!instrument.id) return true;
  const title = str(instrument, "title");
  const links = [["cardId", "card"], ["accountId", "account"], ["toAccountId", "toAccount"]];
  return records.some(row => sameScope(row, instrument) && links.some(([id, label]) => {
    const linked = str(row, id);
    return linked === instrument.id || (!linked && title && title !== "None" && row[label] === title);
  }));
}
export const dueIdentity = (due) => `${due?._private ? "private" : "family"}:${due?.key || ""}`;
export function paise(value) {
  const result = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(result)) throw new Error("This amount is outside the supported range.");
  return result;
}
export function rupees(value) {
  if (!Number.isSafeInteger(value)) throw new Error("The total is outside the supported range.");
  return value / 100;
}
const round2 = (value) => rupees(paise(value));
const sum = (rows, get) => rupees(rows.reduce((total, row) => total + paise(get(row)), 0));
export function startOfDay(at) { const d = new Date(at); d.setHours(0, 0, 0, 0); return d.getTime(); }
function shiftLocalDays(at, days) { const d = new Date(at); d.setDate(d.getDate() + days); return d.getTime(); }
export function endOfDay(at) { const d = new Date(at); d.setHours(23, 59, 59, 999); return d.getTime(); }
export function monthKey(at) { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; }
export function dateInput(at) { const d = new Date(at); return `${monthKey(at)}-${String(d.getDate()).padStart(2, "0")}`; }
export function dateMillis(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) throw new Error("Enter a valid date.");
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(0); date.setFullYear(y, m - 1, d); date.setHours(12, 0, 0, 0);
  if (!Number.isFinite(date.getTime()) || dateInput(date.getTime()) !== value) throw new Error("Enter a valid date.");
  return date.getTime();
}
export function dayOfMonth(at, day, offset = 0) {
  const d = new Date(at); d.setDate(1); d.setMonth(d.getMonth() + offset);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.max(1, Math.min(last, Math.trunc(day)))); d.setHours(12, 0, 0, 0);
  return d.getTime();
}
export function addMonthsKeepingDay(at, months, anchorDay = new Date(at).getDate()) {
  const d = new Date(at); d.setDate(1); d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.max(1, Math.min(last, anchorDay))); return d.getTime();
}
const cycleMonths = (cycle) => ({ yearly: 12, annual: 12, annually: 12, "half-yearly": 6, "half yearly": 6, quarterly: 3 })[String(cycle).toLowerCase()] || 1;
export function nextOccurrence(start, everyMonths, from) {
  const step = Math.max(1, everyMonths); let k = 0, at = start;
  while (at < from && k < 1200) at = addMonthsKeepingDay(start, step * ++k);
  return at;
}
const cardPurchase = (row) => str(row, "paymentMethod") === "Credit card" || (!str(row, "paymentMethod") && str(row, "cardKind") === "credit");
const matchesAccount = (row, account, idField, titleField) => {
  const savedId = str(row, idField);
  const title = str(row, titleField);
  return savedId ? savedId === account.id : !!title && title === account.title;
};
export function touchesCard(tx, card) {
  if (!sameScope(tx, card)) return false;
  const savedId = str(tx, "cardId");
  if (savedId) return savedId === card.id;
  const legacy = str(tx, "card");
  return !!legacy && legacy !== "None" && (legacy === card.id || legacy === card.title);
}
export function touchesAccount(tx, account, debitCards = []) {
  if (!sameScope(tx, account)) return false;
  if (str(tx, "accountId")) return matchesAccount(tx, account, "accountId", "account");
  const debit = debitCards.filter(row => touchesCard(tx, row));
  if (debit.length === 1) return matchesAccount(debit[0], account, "accountId", "account");
  if (str(tx, "cardId")) return false;
  return matchesAccount(tx, account, "accountId", "account");
}
// WEB-7: the principal part of a split loan payment is not consumption (the same rule as Android Ledger.loanPrincipalPaise).
export function loanPrincipalPaise(row) {
  if (type(row) !== "EMI") return 0;
  const p = number(row?.principalPaise);
  if (p === null) return 0;
  return Math.min(Math.max(0, Math.trunc(p)), paise(n(row, "amountInr")));
}
// A refundable excess declared on a loan payment (money paid above what was owed, due back from the lender): neither spending nor a lower loan balance.
export function loanExcessPaise(row) {
  if (type(row) !== "EMI") return 0;
  const x = number(row?.excessPaise);
  if (x === null) return 0;
  return Math.min(Math.max(0, Math.trunc(x)), paise(n(row, "amountInr")) - loanPrincipalPaise(row));
}
// How far a recorded prepayment or closing payment lowers the loan: its principal, or the whole amount when it was saved without a split.
export const loanLiabilityPaise = row => number(row?.principalPaise) !== null ? loanPrincipalPaise(row) : paise(n(row, "amountInr"));
// Same excess-first allocation as Android: excess returned is not a spending refund.
export const loanExcessRemainingPaise = row => Math.max(0, loanExcessPaise(row) - Math.max(0, paise(n(row, "refundAmount"))));
export const refundableRemainingPaise = row => Math.max(0, paise(n(row, "amountInr")) - loanPrincipalPaise(row) - Math.max(0, paise(n(row, "refundAmount"))));
export function purchaseNetAmount(row) {
  return rupees(Math.max(0, paise(n(row, "amountInr")) - loanPrincipalPaise(row) - Math.max(loanExcessPaise(row), Math.max(0, paise(n(row, "refundAmount"))))));
}
export const hasRefundLink = row => row.pendingLoanCredit === true || !!str(row, "refundOf") || n(row, "refundAmount") > 0;
// Released Build 368 has no excess receivable/pending-offset representation.
// Preserve historic accounting on reads, and don't normalize malformed markers on writes.
export const hasUnsupportedLenderCredit = row =>
  (row?.excessPaise != null && !(typeof row.excessPaise === "number" && row.excessPaise === 0)) ||
  (row?.pendingLoanCredit != null && row.pendingLoanCredit !== false);
// Firestore maps need structural equality even if their field order changed.
function sameValue(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  if (typeof a.isEqual === "function") return a.isEqual(b);
  return Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(key => Object.hasOwn(b, key) && sameValue(a[key], b[key]));
}

export function requireFreshTransaction(opened, current) {
  if (!opened?.id || !current || !live(current) ||
      !sameValue({ ...opened, _private: !!opened._private }, { ...current, _private: !!current._private })) {
    throw new Error("This transaction changed. Reopen it and review the new details.");
  }
}

export function protectedTransaction(row) {
  return hasRefundLink(row) || hasUnsupportedLenderCredit(row) || !!(row.importedRenewal || row.mergedInto || row.loanEvent ||
    row.loanLinkUndo || row.loanLinkMergedUndo || row.emiLinkUndo || row.emiLinkedAt != null || row.principalPaise != null);
}

export function transactionEditPatch(opened, current, changes, personal) {
  requireFreshTransaction(opened, current);
  if (hasRefundLink(current) || current.importedRenewal || current.mergedInto) throw new Error("Review the linked transaction first.");
  if (protectedTransaction(current)) {
    if (!!current._private !== personal || ("type" in changes && changes.type !== current.type) ||
        ("amountInr" in changes && paise(changes.amountInr) !== paise(current.amountInr)) ||
        ("dateMillis" in changes && changes.dateMillis !== current.dateMillis)) {
      throw new Error("Reverse and re-record this loan payment in Android to change its allocation.");
    }
    return Object.fromEntries(Object.entries(changes).filter(([key]) =>
      ["title", "category", "categoryConfirmed", "updatedAt"].includes(key)));
  }
  return changes;
}

export function canChangePostingStatus(record) {
  return Boolean(record) && live(record) && ["EXPENSE", "INCOME"].includes(type(record)) &&
    !hasRefundLink(record) && !hasUnsupportedLenderCredit(record) && !record.importedRenewal &&
    ["dueKey", "loanId", "mergedInto", "duplicateOf", "subscriptionId"].every(field => !str(record, field));
}

export function postingStatusChange(record, status) {
  if (!canChangePostingStatus(record) || !["POSTED", "PENDING", "FAILED"].includes(status)) {
    throw new Error("Review the linked payment or refund before changing posting status.");
  }
  return { status, isPaid: status === "POSTED" };
}

const canRepairRefund = (purchase, credit) => !!purchase.id && credit.refundOf === purchase.id &&
  sameScope(purchase, credit) && number(credit.refundAppliedPaise) === null && paise(n(purchase, "refundAmount")) === 0;

// Both patches must be committed together, after reading the two live documents.
export function refundChange(purchase, credit, unlink = false) {
  if (!purchase.id || !credit.id || purchase.id === credit.id || !sameScope(purchase, credit)) {
    throw new Error("Choose two different entries in the same space.");
  }
  const spend = !purchase.notExpense && ["EXPENSE", "BILL", "EMI"].includes(type(purchase)) && (unlink || (isPosted(purchase) && purchase.reversed !== true && !str(purchase, "mergedInto")));
  if (!live(purchase) || !live(credit) || !spend || type(credit) !== "INCOME") {
    throw new Error("Choose an active expense and refund credit.");
  }
  if (!unlink && !isPosted(credit)) {
    throw new Error("Only a confirmed refund credit can be linked.");
  }
  const linked = str(credit, "refundOf");
  const repair = canRepairRefund(purchase, credit);
  if (unlink ? !linked : linked === purchase.id && !repair) return null;
  if (unlink ? linked !== purchase.id : !!linked && !repair) throw new Error("This credit is linked to another purchase.");
  if (hasUnsupportedLenderCredit(purchase) || hasUnsupportedLenderCredit(credit)) {
    throw new Error("This lender credit needs reconciliation with a compatible app before linking or unlinking.");
  }
  const gross = paise(n(purchase, "amountInr")), applied = paise(n(purchase, "refundAmount"));
  const saved = number(credit.refundAppliedPaise);
  const amount = (unlink ? saved : null) ?? paise(n(credit, "amountInr"));
  if (!Number.isSafeInteger(amount) || amount <= 0 || gross <= 0 || applied < 0 || applied > gross) {
    throw new Error("Review the saved refund amounts first.");
  }
  if (unlink && applied < amount && !(applied === 0 && saved === null)) {
    throw new Error("This refund total needs reconciliation before unlinking.");
  }
  if (!unlink && amount > refundableRemainingPaise(purchase)) throw new Error("The credit exceeds the remaining refundable amount (principal corrections are separate).");
  // Only ordinary compatible refunds may mutate. Do not create a new pending
  // lender credit that a released reader cannot reconcile.
  return {
    purchase: { refundAmount: rupees(unlink ? Math.max(0, applied - amount) : applied + amount) },
    credit: { refundOf: unlink ? "" : purchase.id, refundAppliedPaise: unlink ? null : amount, pendingLoanCredit: false, isRefund: true, notExpense: true }
  };
}

export function accountBalance(account, expenses, debitCards = [], upTo = Infinity) {
  const opening = n(account, "openingBalance"), from = account.openingDateMillis == null ? 0 : startOfDay(n(account, "openingDateMillis"));
  let moneyIn = 0, moneyOut = 0;
  for (const tx of expenses) {
    if (!sameScope(tx, account) || !isPosted(tx) || tx.dueKind === "card") continue;
    const at = n(tx, "dateMillis"); if (at < from || at > upTo) continue;
    const amount = paise(n(tx, "amountInr")), kind = type(tx);
    if (kind === "TRANSFER" && matchesAccount(tx, account, "toAccountId", "toAccount")) { moneyIn += amount; continue; }
    if (!touchesAccount(tx, account, debitCards)) continue;
    if (kind === "INCOME") moneyIn += amount;
    else if (kind === "ADJUSTMENT") { if (amount >= 0) moneyIn += amount; else moneyOut -= amount; }
    else if (kind === "TRANSFER" || kind === "CARD_PAYMENT") moneyOut += amount;
    else if (!cardPurchase(tx)) moneyOut += amount;
  }
  return { id: account.id, title: account.title || "Account", kind: account.category || "Savings", _private: !!account._private,
    opening, moneyIn: rupees(moneyIn), moneyOut: rupees(moneyOut), balance: rupees(paise(opening) + moneyIn - moneyOut) };
}
export const reportCutoff = (account, at) => str(account, "lastSeenBalanceFrom").toLowerCase() === "statement" ? endOfDay(at) : at;

const statementDay = (card) => Math.max(1, Math.min(31, Math.trunc(n(card, "statementDay", 1))));
const cardDueDay = (card) => {
  const fallback = statementDay(card) + 18;
  return Math.max(1, Math.min(31, Math.trunc(n(card, "dueDay", fallback > 28 ? fallback - 28 : fallback))));
};
function cardPosting(card, row) {
  const at = number(row.dateMillis);
  if (at === null || !isPosted(row) || !touchesCard(row, card)) return null;
  const transactionType = type(row);
  let kind;
  if (transactionType === "CARD_PAYMENT") kind = "Payment";
  else if (["TRANSFER", "ADJUSTMENT"].includes(transactionType) || row.dueKind === "card") return null;
  else if (transactionType === "INCOME") kind = "Credit";
  else if (cardPurchase(row) || row.cardKind === "credit" || !row.paymentMethod) kind = "Charge";
  else return null;
  const amount = paise(n(row, "amountInr"));
  return amount !== 0 ? { row, at, amount, kind } : null;
}
const cardComponentLabels = new Map([
    ["fee", "Fees"], ["interest", "Interest"], ["tax", "GST"], ["card fees", "Fees"], ["annual fee", "Fees"],
    ["late fee", "Fees"], ["processing fee", "Fees"], ["finance charges", "Interest"], ["gst", "GST"], ["igst", "GST"],
    ["cgst", "GST"], ["sgst", "GST"]
  ]);

export function cardPostingLabel(posting) {
  if (posting.kind === "Payment") return "Payments";
  const category = str(posting.row, "category").trim().toLowerCase();
  const recorded = str(posting.row, "cardStatementKind");
  if (posting.kind === "Credit") {
    if (posting.row.isRefund) return "Refunds";
    return recorded === "cashback" || category === "cashback" ? "Cashback" : "Other credits";
  }
  return cardComponentLabels.get(recorded || category) || "Purchases and other charges";
}

export function cardStatementBreakdown(postings) {
  const values = new Map();
  for (const posting of postings) {
    const label = cardPostingLabel(posting);
    values.set(label, (values.get(label) || 0) + posting.amount);
  }
  return [...values].map(([key, value]) => [key, rupees(value)]);
}

export function cardCycleActivity(card, expenses, statement) {
  const previous = endOfDay(dayOfMonth(statement, statementDay(card), -1));
  const opening = card.openingDateMillis == null ? 0 : startOfDay(n(card, "openingDateMillis"));
  return expenses.map(row => cardPosting(card, row)).filter(value =>
    value && value.at > previous && value.at >= opening && value.at <= statement).sort((a, b) => b.at - a.at);
}

export function cardStatus(card, expenses, now = Date.now()) {
  const stDay = statementDay(card), dueDay = cardDueDay(card);
  let lastStatementMillis = endOfDay(dayOfMonth(now, stDay));
  if (lastStatementMillis > now) lastStatementMillis = endOfDay(dayOfMonth(now, stDay, -1));
  const nextStatementMillis = endOfDay(dayOfMonth(lastStatementMillis, stDay, 1));
  let dueMillis = dayOfMonth(lastStatementMillis, dueDay);
  if (dueMillis <= lastStatementMillis) dueMillis = dayOfMonth(lastStatementMillis, dueDay, 1);
  const openingAt = card.openingDateMillis == null ? 0 : startOfDay(n(card, "openingDateMillis"));
  const through = endOfDay(now);
  const opening = openingAt <= through ? paise(n(card, "openingOutstanding")) : 0;
  const charge = (posting) => posting.kind === "Credit" ? -posting.amount : posting.kind === "Charge" ? posting.amount : 0;
  const payment = (posting) => posting.kind === "Payment" ? posting.amount : 0;
  let billed = 0, paidToStatement = 0, unbilled = 0, paidSince = 0;
  const rows = expenses.map(tx => cardPosting(card, tx)).filter(posting => posting && posting.at >= openingAt && posting.at <= through);
  for (const posting of rows) {
    if (posting.at <= lastStatementMillis) { billed += charge(posting); paidToStatement += payment(posting); }
    else { unbilled += charge(posting); paidSince += payment(posting); }
  }
  const closing = opening + billed - paidToStatement, statement = Math.max(0, closing);
  const net = closing + unbilled - paidSince, outstanding = Math.max(0, net), due = Math.max(0, statement - paidSince);
  const minAlert = number(card.lastMinDue) !== null && n(card, "lastMinDueFor") >= lastStatementMillis - 5 * DAY ? paise(number(card.lastMinDue)) : null;
  const estimate = Math.max(20000, Math.floor((Math.floor((due * 5 + 50) / 100) + 50) / 100) * 100);
  const minDue = due <= 0 ? 0 : Math.min(due, minAlert ?? estimate);
  const limit = number(card.limitInr);
  const history = Array.from({ length: 6 }, (_, k) => endOfDay(dayOfMonth(lastStatementMillis, stDay, -k)))
    .filter(end => end >= openingAt).map(end => {
      const start = endOfDay(dayOfMonth(end, stDay, -1));
      let spent = 0, paidTotal = 0, closing = opening;
      for (const tx of rows) {
        const at = tx.at;
        if (at > start && at <= end) { spent += charge(tx); paidTotal += payment(tx); }
        if (at <= end) closing += charge(tx) - payment(tx);
      }
      return { statementMillis: end, spent: rupees(spent), paid: rupees(paidTotal), closing: rupees(Math.max(0, closing)), credit: rupees(Math.max(0, -closing)) };
    });
  return { id: card.id, title: card.title || "Credit card", _private: !!card._private, limit, outstanding: rupees(outstanding),
    available: limit === null ? null : rupees(Math.max(0, paise(limit) - outstanding)), lastStatementMillis, nextStatementMillis, dueMillis,
    statementAmount: rupees(statement), paidSinceStatement: rupees(paidSince), amountDue: rupees(due), minDue: rupees(minDue),
    minimumIsEstimate: minAlert === null, creditBalance: rupees(Math.max(0, -net)), unbilled: rupees(unbilled), history };
}
export function emi(principal, annualRate, months) {
  if (months <= 0) return 0;
  const rate = annualRate / 1200;
  if (!rate) return principal / months;
  const factor = (1 + rate) ** months;
  return principal * rate * factor / (factor - 1);
}
// "EMIs already paid before adding here" is a COUNT of EMIs that had already fallen due (same rule as Android
// Ledger.declaredHistory). It never marks a future EMI paid, and a value that cannot be such a count is not applied:
// the person confirms a suggestion instead (D08: ₹4,95,840 typed as a count marked all 84 EMIs paid).
export function declaredHistory(raw, tenure, dueSoFar, payment) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return { count: 0, problem: null, suggestion: null };
  const shown = Number.isInteger(value) ? value.toLocaleString("en-IN") : value.toFixed(2);
  if (!Number.isInteger(value) || value > tenure) {
    const k = payment > 0 ? Math.round(value / payment) : 0;
    const amount = payment > 0 && k >= 1 && k <= dueSoFar && Math.abs(value - k * payment) <= 0.01 * value;
    return { count: 0, suggestion: amount ? k : null, problem: amount
      ? `"EMIs already paid" is ${shown}, which looks like an amount (= ${k} EMIs), not a count. No EMI was marked paid from it.`
      : `"EMIs already paid" is ${shown}, more than the ${tenure}-month tenure. No EMI was marked paid from it.` };
  }
  if (value > dueSoFar) return { count: dueSoFar, suggestion: null,
    problem: `${value} EMIs were entered as already paid, but only ${dueSoFar} have fallen due. Later EMIs stay unpaid until a payment is recorded.` };
  return { count: value, problem: null, suggestion: null };
}
export function loanStatus(loan, expenses, now = Date.now()) {
  const principal = n(loan, "principal", n(loan, "amountInr")), rate = n(loan, "interestRate"), monthlyRate = rate / 1200;
  let tenure = Math.trunc(n(loan, "tenureMonths")), payment = n(loan, "emiAmount");
  if (tenure <= 0 && payment > 0 && principal > 0) {
    const x = 1 - principal * monthlyRate / payment;
    tenure = monthlyRate === 0 ? Math.ceil(principal / payment) : x <= 0 ? 360 : Math.ceil(-Math.log(x) / Math.log(1 + monthlyRate));
  }
  if (payment <= 0 && tenure > 0) payment = emi(principal, rate, tenure);
  tenure = Math.max(0, Math.min(600, tenure));
  const first = n(loan, "startMillis", n(loan, "nextDueMillis", now));
  // D08 (UAT build 244): an entry merged into the bank payment it duplicates is kept but is not a payment.
  const payments = expenses.filter((tx) => sameScope(tx, loan) && isPosted(tx) && type(tx) === "EMI" && !tx.mergedInto && !str(tx, "loanEvent") &&
    (tx.loanId === loan.id || (!tx.loanId && tx.loan === loan.title)));
  // Recorded prepayments and a closing payment (loanEvent PREPAY / FORECLOSE): applied to the balance, never counted as an instalment.
  const events = expenses.filter((tx) => sameScope(tx, loan) && isPosted(tx) && type(tx) === "EMI" && !tx.mergedInto && tx.reversed !== true &&
    ["PREPAY", "FORECLOSE"].includes(str(tx, "loanEvent")) && (tx.loanId === loan.id || (!tx.loanId && tx.loan === loan.title)))
    .sort((a, b) => (n(a, "dateMillis") - n(b, "dateMillis")) || String(a.id).localeCompare(String(b.id)));
  let nextEvent = 0, closedMillis = null, prepaidPaise = 0, lateReduce = 0;
  // Money paid towards each numbered instalment, in paise (part payments add up).
  const paidByNumber = new Map();
  for (const tx of payments) { const no = number(tx.installmentNo); if (no !== null) { const k = Math.trunc(no); paidByNumber.set(k, (paidByNumber.get(k) || 0) + paise(n(tx, "amountInr"))); } }
  let unnumbered = payments.filter((tx) => number(tx.installmentNo) === null).length;
  let balance = principal;
  // The unrounded principal of each instalment: the outstanding principal is summed from these and rounded once (LOAN-4), as on Android.
  const exact = [];
  const today = startOfDay(now), schedule = [];
  const anchor = new Date(first).getDate();
  let dueSoFar = 0; for (let no = 1; no <= tenure; no++) if (dayOfMonth(first, anchor, no - 1) < today + DAY) dueSoFar++;
  const history = declaredHistory(loan.paidInstallments, tenure, dueSoFar, payment);
  let declared = history.count;
  for (let no = 1; no <= tenure; no++) {
    const dueMillis = dayOfMonth(first, new Date(first).getDate(), no - 1);
    // A prepayment dated on or before this due date lowers the principal before this instalment's interest is worked out.
    while (nextEvent < events.length && n(events[nextEvent], "dateMillis") <= dueMillis && closedMillis === null) {
      const ev = events[nextEvent++], amt = loanLiabilityPaise(ev);
      if (str(ev, "loanEvent") === "FORECLOSE" || amt >= paise(balance)) { prepaidPaise += paise(balance); balance = 0; closedMillis = n(ev, "dateMillis", dueMillis); }
      else { balance = rupees(paise(balance) - amt); prepaidPaise += amt; if (str(ev, "prepayMode") === "EMI") payment = emi(balance, rate, tenure - no + 1); }
    }
    if (balance <= 0.004 && (closedMillis !== null || prepaidPaise > 0)) break;
    const interest = balance * monthlyRate;
    let principalPart = payment - interest;
    if (no === tenure || principalPart > balance) principalPart = balance;
    balance = Math.max(0, balance - principalPart);
    const paidHere = paidByNumber.get(no), emiHere = principalPart + interest;
    let isPaid = paidHere !== undefined && paidHere + Math.max(100, paise(emiHere * 0.02)) >= paise(emiHere);
    if (paidHere === undefined && declared > 0 && dueMillis < today + DAY) { declared--; isPaid = true; }
    else if (paidHere === undefined && !isPaid && unnumbered > 0) { unnumbered--; isPaid = true; }
    const status = isPaid ? "PAID" : paidHere > 0 ? "PARTIAL" : dueMillis < today ? "OVERDUE" : dueMillis <= today + 7 * DAY ? "DUE" : "UPCOMING";
    exact.push(principalPart);
    schedule.push({ no, dueMillis, emi: round2(principalPart + interest), principal: round2(principalPart), interest: round2(interest), balanceAfter: round2(balance), status, paid: round2((paidHere || 0) / 100) });
  }
  // A payment dated after the last due date (LOAN-6) applies to what is still unpaid: a closing payment settles the loan, a part payment lowers the principal left.
  if (closedMillis === null) {
    while (nextEvent < events.length) {
      const ev = events[nextEvent++], remaining = Math.max(0, Math.round(schedule.reduce((t, row, i) => row.status !== "PAID" ? t + exact[i] : t, 0) * 100) - lateReduce);
      if (remaining <= 0) continue;
      const amt = loanLiabilityPaise(ev);
      if (str(ev, "loanEvent") === "FORECLOSE" || amt >= remaining) { prepaidPaise += remaining; lateReduce += remaining; closedMillis = n(ev, "dateMillis", today); break; }
      prepaidPaise += amt; lateReduce += amt;
    }
  }
  // A closing payment settles every instalment up to it, paid on time or not.
  if (closedMillis !== null) for (const row of schedule) row.status = "PAID";
  const unpaid = schedule.filter((row) => row.status !== "PAID"), paidCount = schedule.length - unpaid.length;
  return { id: loan.id, title: loan.title || "Loan", _private: !!loan._private, principal, rate, tenure, emi: round2(payment), paidCount,
    remaining: schedule.length - paidCount, closed: closedMillis !== null, closedMillis, prepaid: round2(prepaidPaise / 100),
    outstandingPrincipal: schedule.length ? Math.max(0, round2(schedule.reduce((t, row, i) => row.status !== "PAID" ? t + exact[i] : t, 0) - lateReduce / 100)) : closedMillis !== null ? 0 : principal,
    interestPayable: sum(unpaid, (row) => row.interest), totalInterest: sum(schedule, (row) => row.interest), nextDue: unpaid[0] || null,
    overdue: schedule.filter((row) => row.status === "OVERDUE" || (row.status === "PARTIAL" && row.dueMillis < today)).length, schedule,
    scheduledLeft: sum(unpaid, (row) => row.emi), historyProblem: history.problem, suggestedPaidCount: history.suggestion,
    warning: principal < 0 || rate < 0 || !tenure || payment <= principal * monthlyRate ? "Confirm the loan amount, rate, EMI and tenure before recording instalments." : "" };
}

const renewalNoise = new Set(["upi", "pos", "ecom", "payment", "autopay", "debit", "purchase", "refund", "from", "for"]);
const renewableCycles = new Set(["", "monthly", "quarterly", "yearly", "annual", "annually", "half-yearly", "half yearly"]);
const unconfirmedRenewal = new Set([...unpostedStatuses, "REVERSED"]);
const renewalMerchant = value => value.toLowerCase().normalize("NFC").split(/[^\p{L}\p{M}\p{N}]+/u)
  .filter(word => word && !renewalNoise.has(word)).join(" ");
const merchantLabel = row => str(row, "merchant") || str(row, "title");
export const merchantHistoryKey = row => renewalMerchant(merchantLabel(row).split("@")[0]);

export function merchantHistory(records) {
  const groups = new Map();
  for (const row of records) {
    if (!isPosted(row) || row.notExpense === true || !["EXPENSE", "BILL", "EMI"].includes(type(row))) continue;
    const key = merchantHistoryKey(row);
    if (!key) continue;
    let group = groups.get(key);
    if (!group) {
      group = { key, name: "", rows: [], netPaise: 0 };
      groups.set(key, group);
    }
    group.rows.push(row);
    group.netPaise += Math.round(purchaseNetAmount(row) * 100);
  }
  for (const group of groups.values()) {
    group.rows.sort((a, b) => n(b, "dateMillis") - n(a, "dateMillis"));
    group.name = merchantLabel(group.rows[0]);
  }
  return [...groups.values()].sort((a, b) => b.netPaise - a.netPaise || a.key.localeCompare(b.key));
}
const subscriptionDueKey = (sub, due) => `sub:${sub.id}:${monthKey(due)}`;

export function matchImportedRenewal(entry, items, now = Date.now()) {
  if (!live(entry) || type(entry) !== "EXPENSE" || entry.isPaid !== true || entry.notExpense ||
      entry.isRefund || hasRefundLink(entry) || str(entry, "dueKey") ||
      unconfirmedRenewal.has(str(entry, "status").trim().toUpperCase())) return null;
  const amount = n(entry, "amountInr"), date = n(entry, "dateMillis");
  if (amount <= 0 || amount > 1e10 || date < 1 || date > endOfDay(now)) return null;
  const merchant = renewalMerchant(str(entry, "merchant") || str(entry, "title"));
  if (merchant.length < 3 || ["payment", "refund", "unknown", "other"].includes(merchant)) return null;
  const start = startOfDay(shiftLocalDays(date, -3)), end = endOfDay(shiftLocalDays(date, 3)), matches = [];
  for (const sub of items) {
    if (!sameScope(entry, sub) || !live(sub) || sub.type !== "subscription" || !sub.id ||
        sub.status && str(sub, "status").toLowerCase() !== "active" ||
        n(sub, "amountInr") > 1e10 || n(sub, "amountInr") <= 0 || paise(n(sub, "amountInr")) !== paise(amount) ||
        ![str(sub, "title"), str(sub, "provider")].some(value => renewalMerchant(value) === merchant)) continue;
    const cycle = str(sub, "cycle").trim().toLowerCase(), anchor = n(sub, "renewalMillis");
    if (!renewableCycles.has(cycle) ||
        anchor < 1 || anchor > end) continue;
    const step = cycleMonths(cycle);
    let due = anchor, count = 0;
    while (due < start && count < 1200) due = addMonthsKeepingDay(anchor, step * ++count);
    if (due >= start && due <= end) matches.push({
      subscriptionId: sub.id, dueKey: subscriptionDueKey(sub, due), dueKind: "subscription", dueDateMillis: due, importedRenewal: true
    });
  }
  return matches.length === 1 ? matches[0] : null;
}

// The user confirms a specific occurrence. A different merchant or price does not change the saved transaction.
export function renewalReviewOptions(payment, items, expenses, now = Date.now()) {
  if (!payment?.id || !live(payment) || type(payment) !== "EXPENSE" || !paid(payment) || payment.notExpense || payment.isRefund ||
      ["dueKey", "loanId", "mergedInto", "subscriptionId"].some(key => str(payment, key)) ||
      unconfirmedRenewal.has(str(payment, "status").trim().toUpperCase())) return [];
  const charged = n(payment, "dateMillis"), gross = n(payment, "amountInr");
  if (charged < 1 || charged > endOfDay(now) || gross <= 0 || gross > 1e10) return [];
  const from = startOfDay(shiftLocalDays(charged, -35)), to = endOfDay(shiftLocalDays(charged, 35));
  const used = new Set(expenses.filter(row => sameScope(payment, row)).map(row => str(row, "dueKey")));
  const options = [];
  for (const sub of items) {
    if (!sameScope(payment, sub) || !live(sub) || sub.type !== "subscription" || !sub.id ||
        str(sub, "status") && str(sub, "status").toLowerCase() !== "active") continue;
    const cycle = str(sub, "cycle").trim().toLowerCase(), anchor = n(sub, "renewalMillis"), scheduledAmount = n(sub, "amountInr");
    if (!renewableCycles.has(cycle) || anchor < 1 || anchor > to || scheduledAmount < 0 || scheduledAmount > 1e10) continue;
    const months = cycleMonths(cycle);
    let k = 0, date = anchor;
    while (date < from && k < 1200) date = addMonthsKeepingDay(anchor, months * ++k);
    while (date >= from && date <= to && k < 1200) {
      const key = subscriptionDueKey(sub, date);
      if (!used.has(key) && !Object.hasOwn(sub.renewalClaims || {}, monthKey(date))) {
        options.push({ title: sub.title || "Subscription", scheduledAmount, match: {
          subscriptionId: sub.id, dueKey: key, dueKind: "subscription", dueDateMillis: date, importedRenewal: true
        } });
      }
      date = addMonthsKeepingDay(anchor, months * ++k);
    }
  }
  return options.sort((a, b) => Math.abs(a.match.dueDateMillis - charged) - Math.abs(b.match.dueDateMillis - charged) ||
    a.title.localeCompare(b.title));
}

export function transactionNotesFields(remark, notes, tags) {
  const short = String(remark || "").trim(), body = String(notes || "").trim();
  const labels = new Map();
  for (const part of String(tags || "").split(",")) {
    const tag = part.trim().replace(/\s+/g, " ");
    if (tag && !labels.has(tag.toLowerCase())) labels.set(tag.toLowerCase(), tag);
  }
  if (short.length > 160 || body.length > 4000) {
    throw new Error("Use up to 160 characters for the remark and 4,000 for the notes.");
  }
  if (labels.size > 12 || [...labels.values()].some(tag => tag.length > 32)) {
    throw new Error("Use up to 12 tags of 32 characters each.");
  }
  return { remark: short, notes: body, tags: [...labels.values()] };
}

export function transactionTagChange(tags, previous, label) {
  const name = String(label || "").trim().replace(/\s+/g, " ");
  if (!name || name.length > 32 || name.includes(",")) throw new Error("Enter a tag of 1–32 characters without a comma.");
  const current = (Array.isArray(tags) ? tags : []).filter(tag => typeof tag === "string");
  const old = previous?.toLowerCase();
  if (old && !current.some(tag => tag.toLowerCase() === old)) return null;
  const combined = [...current.filter(tag => !old || tag.toLowerCase() !== old), name];
  const updated = transactionNotesFields("", "", combined.join(",")).tags;
  return current.length === updated.length && current.every((tag, index) => tag === updated[index]) ? null : updated;
}

/** Fill missing transfer endpoints while preserving the existing linked accounts. */
export function reconcileTransfer(entry, from, to) {
  if (!live(entry) || type(entry) !== "TRANSFER" || ![from, to].every(account =>
      account?.id && live(account) && sameScope(entry, account) && account.type === "account") || from.id === to.id) {
    throw new Error("Choose two different accounts in this transaction’s space.");
  }
  const matches = (key, label, account) => str(entry, key) ? entry[key] === account.id :
    !str(entry, label) || entry[label] === account.title;
  if (!matches("accountId", "account", from) || !matches("toAccountId", "toAccount", to)) {
    throw new Error("An existing transfer endpoint changed. Reopen the transaction.");
  }
  return { accountId: from.id, account: str(from, "title"), toAccountId: to.id, toAccount: str(to, "title") };
}

function duplicateReferenceKey(row) {
  const reference = str(row, "statementReferenceKey") || str(row, "refNo").trim().toLowerCase();
  const amount = n(row, "amountInr");
  if (!row.id || !live(row) || !paid(row) || row.mergedInto || row.dueKey || hasRefundLink(row) ||
      row.isRefund === true || reference.length < 4 || amount <= 0 || amount > 1e10 ||
      n(row, "dateMillis") <= 0 || [...unconfirmedRenewal, "DISPUTED"].includes(str(row, "status").trim().toUpperCase())) return null;
  return JSON.stringify([Boolean(row._private), type(row), reference, paise(amount)]);
}

export function duplicateReferenceCandidates(entry, rows) {
  const key = duplicateReferenceKey(entry);
  return key ? rows.filter(row => row.id !== entry.id && duplicateReferenceKey(row) === key &&
    Math.abs(n(row, "dateMillis") - n(entry, "dateMillis")) <= 36 * 60 * 60 * 1000) : [];
}

export function duplicateReviewChange(keep, copy, now, undo = false) {
  if (undo ? !live(keep) || live(copy) || copy.duplicateOf !== keep.id || !sameScope(keep, copy) :
    !duplicateReferenceCandidates(keep, [copy]).length) {
    throw new Error("These entries changed. Review the original transactions again.");
  }
  return { isDeleted: !undo, duplicateOf: undo ? null : keep.id, deletedAt: undo ? null : now, updatedAt: now };
}

/** Read-only review candidates. Matching keys and instrument lookups always include the record space. */
export function transactionReviewGroups(expenses, items, now = Date.now()) {
  const active = expenses.filter(row => row.id && live(row));
  const closing = endOfDay(now);
  const candidates = active.filter(row => n(row, "dateMillis") > 0 && n(row, "dateMillis") <= closing &&
    paid(row) && !unconfirmedRenewal.has(str(row, "status").trim().toUpperCase()) &&
    str(row, "status").trim().toUpperCase() !== "DISPUTED");
  const claims = new Set(active.filter(row => row.dueKey).map(row => dueIdentity({ ...row, key: row.dueKey })));
  const scopedItems = [false, true].map(scope => items.filter(item => Boolean(item._private) === scope));
  const instruments = scopedItems.map(scope => scope.filter(live));
  const groups = new Map([
    ["Possible duplicates", []], ["Unmatched refunds", []], ["Unposted transactions", active.filter(row =>
      ["EXPENSE", "INCOME", "TRANSFER", "CARD_PAYMENT"].includes(type(row)) && !isPosted(row))],
    ["Possible subscription renewals", []],
    ["Transfers to reconcile", []], ["Needs a category", []], ["Needs a payment source", []]
  ]);
  const references = new Map();
  const missing = new Set(["", "none", "null", "undefined", "uncategorised", "uncategorized", "-", "n/a", "na"]);
  for (const row of candidates) {
    const kind = type(row);
    const scope = Boolean(row._private);
    const sources = instruments[Number(scope)];
    const imported = row.hasStatementSource === true || Object.hasOwn(row, "refNo") || Object.hasOwn(row, "confidence") ||
      /^(Added from bank|From statement)/.test(str(row, "notes"));
    const key = duplicateReferenceKey(row);
    if (key) {
      if (!references.has(key)) references.set(key, []);
      references.get(key).push(row);
    }
    if (kind === "INCOME" && (row.isRefund === true || row.pendingLoanCredit) && !row.refundOf) groups.get("Unmatched refunds").push(row);
    const renewal = imported && matchImportedRenewal(row, sources, now);
    if (renewal && !claims.has(dueIdentity({ ...row, key: renewal.dueKey }))) {
      groups.get("Possible subscription renewals").push(row);
    }
    if (kind === "TRANSFER" && ((!row.accountId && !row.account) || (!row.toAccountId && !row.toAccount))) {
      groups.get("Transfers to reconcile").push(row);
    }
    if (kind === "CARD_PAYMENT" && !sources.some(item => item.type === "card" && touchesCard(row, item))) {
      groups.get("Needs a payment source").push(row);
    }
    if (row.notExpense === true || !["EXPENSE", "BILL", "EMI"].includes(kind)) continue;
    const category = normCategory(row.category);
    const deletedCategory = category !== "other" && scopedItems[Number(scope)].some(item =>
      item.type === "category" && !live(item) && normCategory(item.title) === category) &&
      !sources.some(item => item.type === "category" && normCategory(item.title) === category);
    if (missing.has(category) || deletedCategory || (category === "other" && imported && row.categoryConfirmed !== true)) {
      groups.get("Needs a category").push(row);
    }
    const accounts = sources.filter(item => item.type === "account");
    const cards = sources.filter(item => item.type === "card");
    const debit = sources.filter(item => item.type === "debit_card");
    const nonInstrument = ["cash", "wallet", "fastag"].includes(str(row, "paymentMethod").trim().toLowerCase());
    if (row.sourceReviewRequired === true || (!nonInstrument && (accounts.length || cards.length) &&
        !accounts.some(account => touchesAccount(row, account, debit)) && !cards.some(card => touchesCard(row, card)))) {
      groups.get("Needs a payment source").push(row);
    }
  }
  for (const matches of references.values()) {
    matches.sort((a, b) => n(a, "dateMillis") - n(b, "dateMillis"));
    matches.forEach((row, index) => {
      const previous = matches[index - 1], next = matches[index + 1];
      if ((previous && row.dateMillis - previous.dateMillis <= 36 * 60 * 60 * 1000) ||
          (next && next.dateMillis - row.dateMillis <= 36 * 60 * 60 * 1000)) groups.get("Possible duplicates").push(row);
    });
  }
  return [...groups].filter(([, entries]) => entries.length);
}

export function subscriptionPayments(subscription, transactions, now = Date.now()) {
  const account = row => sameScope(subscription, row) && row.dueKind === "subscription" &&
    subscription.id && row.subscriptionId === subscription.id;
  const posted = transactions.filter(row => account(row) && isPosted(row) && !row.notExpense &&
    ["EXPENSE", "BILL", "EMI"].includes(type(row)) && n(row, "dateMillis") > 0 && n(row, "dateMillis") <= endOfDay(now))
    .sort((a, b) => n(b, "dateMillis") - n(a, "dateMillis"));
  const planned = number(subscription.amountInr);
  const delta = posted.length && planned !== null && planned >= 0 ? rupees(paise(n(posted[0], "amountInr")) - paise(planned)) : 0;
  const result = { recent: posted.slice(0, 12), nextRenewal: null, priceDifference: delta || null };
  const cycle = str(subscription, "cycle").trim().toLowerCase(), anchor = n(subscription, "renewalMillis");
  const status = str(subscription, "status").trim().toLowerCase();
  if (!subscription.id || status && status !== "active" || anchor <= 0 || !renewableCycles.has(cycle)) return result;
  const used = new Set([...posted, ...transactions.filter(row => account(row) && row.skipped === true)].map(row =>
    row.dueKey || (n(row, "dueDateMillis") ? subscriptionDueKey(subscription, row.dueDateMillis) : "")));
  const months = cycleMonths(cycle), today = startOfDay(now);
  let index = 0, date = anchor;
  while (index < 1200 && (date < today || used.has(subscriptionDueKey(subscription, date)) ||
      Object.hasOwn(subscription.renewalClaims || {}, monthKey(date)))) date = addMonthsKeepingDay(anchor, ++index * months);
  if (index < 1200) result.nextRenewal = date;
  return result;
}

export function renewalRefundPurchase(credit, expenses) {
  const reference = str(credit, "refNo").trim().toLowerCase();
  const referenceKey = str(credit, "statementReferenceKey"), date = n(credit, "dateMillis");
  const merchant = renewalMerchant(str(credit, "merchant") || str(credit, "title"));
  if (type(credit) !== "INCOME" || !live(credit) || !credit.isRefund || credit.refundOf || credit.isPaid !== true ||
      (!referenceKey && reference.length < 6) || merchant.length < 3 || date < 1 ||
      unconfirmedRenewal.has(str(credit, "status").trim().toUpperCase())) return null;
  const matches = expenses.filter(purchase => {
    const charged = n(purchase, "dateMillis"), gross = n(credit, "amountInr");
    return charged > 0 && purchase.importedRenewal && live(purchase) && type(purchase) === "EXPENSE" &&
      !purchase.notExpense && sameScope(credit, purchase) &&
      ((referenceKey && str(purchase, "statementReferenceKey") === referenceKey) ||
        (reference.length >= 6 && str(purchase, "refNo").trim().toLowerCase() === reference)) &&
      renewalMerchant(str(purchase, "merchant") || str(purchase, "title")) === merchant &&
      date >= startOfDay(charged) && date <= endOfDay(shiftLocalDays(charged, 60)) &&
      gross > 0 && gross <= purchaseNetAmount(purchase);
  });
  return matches.length === 1 ? matches[0] : null;
}

function isSavedCardBill(row) {
  return type(row) === "BILL" && !!str(row, "cardId") && (row.dueKind === "card" ||
    row.notExpense === true && /^(sms|email)-due-/.test(str(row, "sourceKey")));
}
function scopeDues({ items = [], expenses = [] }, from, to, now, privateScope) {
  const output = [], materialised = new Set(), today = startOfDay(now);
  const status = (isPaid, at) => isPaid ? "PAID" : at < today ? "OVERDUE" : "UNPAID";
  const add = (row) => output.push({ ...row, _private: privateScope });
  const partPaid = new Map();
  const partPaidInstalment = (tx) => {
    const loanId = str(tx, "loanId"), no = number(tx.installmentNo); if (!loanId || no === null) return false;
    if (!partPaid.has(loanId)) {
      const loan = items.find((row) => live(row) && row.type === "loan" && row.id === loanId);
      partPaid.set(loanId, loan ? new Set(loanStatus(loan, expenses, now).schedule.filter((p) => p.status === "PARTIAL").map((p) => p.no)) : new Set());
    }
    return partPaid.get(loanId).has(no);
  };
  for (const tx of expenses) {
    const kind = type(tx), key = str(tx, "dueKey");
    if (isReversedLoanPayment(tx)) continue;
    // A part payment of an EMI does not settle it: the instalment stays in the calendar with the rest to pay.
    if (kind === "EMI" && live(tx) && !tx.mergedInto && paid(tx) && partPaidInstalment(tx)) continue;
    if (key) materialised.add(key);
    if (!live(tx) || tx.mergedInto || (!key && !["BILL", "EMI"].includes(kind))) continue;
    const at = number(tx.dueDateMillis) ?? number(tx.dateMillis); if (at === null || at < from || at > to) continue;
    const isPaid = ["BILL", "EMI"].includes(kind) ? paid(tx) : true;
    const due = { key: key || `exp:${tx.id}`, kind: tx.dueKind || (kind === "EMI" ? "emi" : isSavedCardBill(tx) ? "card" : "bill"),
      title: tx.title || "Bill", amount: isPaid && tx.dueKind === "subscription" ? purchaseNetAmount(tx) : n(tx, "amountInr"),
      renewalRefund: isPaid && tx.dueKind === "subscription" ? n(tx, "refundAmount") : 0,
      minAmount: number(tx.minDue), dueMillis: at, status: status(isPaid, at), snoozedUntil: number(tx.snoozedUntilMillis),
      sourceCollection: "expenses", sourceId: tx.id, paidTxnId: isPaid ? tx.id : null, category: tx.category || "Bills", _private: privateScope };
    if (!isPaid && due.kind === "card") {
      const info = duePaymentInfo(due, { items, expenses }, now);
      if (!info.unavailable && info.remaining === 0) { due.status = "PAID"; due.paidTxnId = tx.id; }
    }
    add(due);
  }
  const payments = expenses.filter((tx) => isPosted(tx) && type(tx) === "CARD_PAYMENT");
  for (const card of items.filter((row) => live(row) && row.type === "card")) {
    const state = cardStatus(card, expenses, now);
    for (let k = -1; k <= 2; k++) {
      const statement = endOfDay(dayOfMonth(state.lastStatementMillis, statementDay(card), k));
      let due = dayOfMonth(statement, cardDueDay(card)); if (due <= statement) due = dayOfMonth(statement, cardDueDay(card), 1);
      if (due < from || due > to) continue;
      const key = `card:${card.id}:${monthKey(due)}`; if (materialised.has(key)) continue;
      const current = statement === state.lastStatementMillis, amount = current ? state.statementAmount : statement > now ? state.unbilled : 0;
      if (amount <= 0 && statement <= now) continue;
      const paidAmount = payments.filter((tx) => touchesCard(tx, card) && n(tx, "dateMillis") > statement && n(tx, "dateMillis") <= due + 20 * DAY)
        .reduce((total, tx) => total + paise(n(tx, "amountInr")), 0);
      add({ key, kind: "card", title: `${state.title} bill`, amount, minAmount: current ? state.minDue : null, dueMillis: due,
        status: status(amount > 0 && paidAmount + 50 >= paise(amount), due), snoozedUntil: number(card.snoozedUntilMillis),
        sourceCollection: "items", sourceId: card.id, paidTxnId: null, category: "Credit card", projected: statement > now });
    }
  }
  for (const loan of items.filter((row) => live(row) && row.type === "loan")) {
    const state = loanStatus(loan, expenses, now);
    for (const part of state.schedule) {
      const key = `loan:${loan.id}:${part.no}`;
      if (part.dueMillis < from || part.dueMillis > to || materialised.has(key)) continue;
      add({ key, kind: "emi", title: `${state.title} EMI ${part.no}/${state.tenure}`, amount: part.status === "PAID" ? part.emi : round2(Math.max(0, part.emi - (part.paid || 0))), minAmount: null, dueMillis: part.dueMillis,
        status: part.status === "PAID" ? "PAID" : part.status === "OVERDUE" || (part.status === "PARTIAL" && part.dueMillis < today) ? "OVERDUE" : "UNPAID", snoozedUntil: null,
        sourceCollection: "items", sourceId: loan.id, paidTxnId: null, category: "Loan & EMI", warning: state.warning });
    }
  }
  for (const sub of items.filter((row) => live(row) && row.type === "subscription" && (!row.status || String(row.status).toLowerCase() === "active"))) {
    const start = number(sub.renewalMillis); if (start === null) continue;
    const step = cycleMonths(sub.cycle); let k = 0, at = start;
    while (at < from && k < 1200) at = addMonthsKeepingDay(start, step * ++k);
    while (at <= to && k < 1200) {
      const key = subscriptionDueKey(sub, at);
      if (!materialised.has(key)) add({ key, kind: "subscription", title: sub.title || "Subscription", amount: n(sub, "amountInr"), minAmount: null,
        dueMillis: at, status: status(false, at), snoozedUntil: number(sub.snoozedUntilMillis), sourceCollection: "items", sourceId: sub.id,
        paidTxnId: null, category: "Subscriptions" });
      at = addMonthsKeepingDay(start, step * ++k);
    }
  }
  for (const policy of items.filter((row) => live(row) && row.type === "policy")) {
    const at = number(policy.premiumDueMillis); if (at === null || at < from || at > to) continue;
    const key = `policy:${policy.id}:${monthKey(at)}`; if (materialised.has(key)) continue;
    add({ key, kind: "policy", title: `${policy.title || "Insurance"} premium`, amount: n(policy, "amountInr"), minAmount: null, dueMillis: at,
      status: status(false, at), snoozedUntil: number(policy.snoozedUntilMillis), sourceCollection: "items", sourceId: policy.id, paidTxnId: null, category: "Insurance" });
  }
  return output;
}
export function dues(data, from, to, now = Date.now()) {
  return [false, true].flatMap((privateScope) => scopeDues({ items: (data.items || []).filter((row) => !!row._private === privateScope),
    expenses: (data.expenses || []).filter((row) => !!row._private === privateScope) }, from, to, now, privateScope))
    .sort((a, b) => a.dueMillis - b.dueMillis || a.title.localeCompare(b.title));
}
export function reportedCardBill(card) {
  const amount = number(card.bankBillAmount), dueMillis = number(card.bankDueMillis);
  if (amount === null || amount < 0 || dueMillis === null || dueMillis <= 0) return null;
  const minimum = number(card.bankMinDue);
  return { amount, minimum: minimum !== null && minimum >= 0 && minimum <= amount ? minimum : null,
    dueMillis, source: str(card, "bankBillFrom") };
}
export function reportedCardCredit(card, now) {
  const available = number(card.lastSeenAvailable), seenAt = number(card.lastSeenAvailableAt);
  return available !== null && seenAt !== null && seenAt > 0 && seenAt <= now ? { available, seenAt } : null;
}
export function financeOverview(state, from, to, now = state.now ?? Date.now()) {
  const items = (state.items || []).filter(live), expenses = state.expenses || [], debit = items.filter((row) => row.type === "debit_card");
  return { accounts: items.filter((row) => row.type === "account").map((row) => {
      const balance = accountBalance(row, expenses, debit, endOfDay(now));
      const reported = number(row.lastSeenBalance), reportedAt = number(row.lastSeenBalanceAt);
      if (reported === null || reportedAt === null || reportedAt < 1 || reportedAt > endOfDay(now)) return balance;
      const report = { reported, reportedAt, reportedSource: str(row, "lastSeenBalanceFrom") };
      const cutoff = reportCutoff(row, reportedAt);
      if (cutoff < startOfDay(n(row, "openingDateMillis"))) return { ...balance, ...report };
      const atReport = accountBalance(row, expenses, debit, cutoff).balance;
      return { ...balance, ...report, recordedAtReport: atReport, reportedDifference: round2(reported - atReport) };
    }),
    cards: items.filter((row) => row.type === "card").map(row => ({
      ...cardStatus(row, expenses, now), issuerBill: reportedCardBill(row), issuerCredit: reportedCardCredit(row, now)
    })),
    loans: items.filter((row) => row.type === "loan").map((row) => loanStatus(row, expenses, now)), dues: dues({ items, expenses }, from, to, now) };
}
export function duePaymentInfo(due, state, now = state.now ?? Date.now()) {
  if (due.kind !== "card") return { remaining: due.status === "PAID" ? 0 : due.amount, minAmount: null };
  const source = (state[due.sourceCollection] || []).find((row) => row.id === due.sourceId && sameScope(row, due));
  const cardId = due.sourceCollection === "items" ? source?.id : source?.cardId;
  const card = (state.items || []).find((row) => row.id === cardId && sameScope(row, due) && row.type === "card" && live(row));
  if (!card) return { remaining: due.amount, minAmount: due.minAmount, unavailable: true };
  const cycle = due.key.match(/:(\d{4}-\d{2})$/)?.[1];
  const originalDue = number(source?.issuerDueMillis) ?? (cycle ? dayOfMonth(dateMillis(`${cycle}-01`), cardDueDay(card)) : due.dueMillis);
  let fallbackStatement = endOfDay(dayOfMonth(originalDue, statementDay(card)));
  if (fallbackStatement >= originalDue) fallbackStatement = endOfDay(dayOfMonth(originalDue, statementDay(card), -1));
  const recordedStatement = number(source?.cardStatementMillis) ?? number(source?._webCardStatementMillis);
  const statementAt = recordedStatement !== null && recordedStatement > 0 && recordedStatement < originalDue ? recordedStatement : fallbackStatement;
  const observedPaid = (state.expenses || []).filter((tx) => isPosted(tx) && type(tx) === "CARD_PAYMENT" && touchesCard(tx, card) &&
    n(tx, "dateMillis") > statementAt && n(tx, "dateMillis") <= Math.min(endOfDay(now), originalDue + 20 * DAY)).reduce((total, tx) => total + paise(n(tx, "amountInr")), 0);
  const marker = (state.expenses || []).find((row) => sameScope(row, due) && row.id === generatedDueId(due.key));
  const previousPaid = Math.max(observedPaid, paise(n(source, "_webPaidAmountInr")), paise(n(marker, "_webPaidAmountInr")));
  const remaining = due.status === "PAID" ? 0 : rupees(Math.max(0, paise(due.amount) - previousPaid));
  const currentCard = cardStatus(card, state.expenses || [], now);
  return { remaining, minAmount: Math.min(remaining, due.minAmount ?? currentCard.minDue), previousPaid: rupees(previousPaid),
    statementAt, originalDue, card, minimumIsEstimate: currentCard.minimumIsEstimate };
}

// ---------- transaction-safe write plans ----------
// Re-run financePlan after get-before-write reads. No generated plan authorizes a write.
// The host must independently check the current account, family and Finance permission.
// Android currently writes random-ID payments; simultaneous Android/web payments can
// only be fully serialized once both clients adopt a common due marker contract.
const refKey = (ref) => `${ref.private ? "private" : "family"}/${ref.collection}/${ref.id}`;
const validId = (id) => typeof id === "string" && id.length > 0 && id.length <= 1000 && !id.includes("/") && id !== "." && id !== "..";
function ref(collection, id, privateScope) {
  if (!["items", "expenses"].includes(collection) || !validId(id)) throw new Error("This record is unavailable.");
  return { collection, id, private: !!privateScope };
}
function findRecord(state, reference) {
  return (state[reference.collection] || []).find((row) => row.id === reference.id && !!row._private === reference.private) || null;
}
export function withFinanceDocuments(state, documents) {
  const result = { ...state, items: [...(state.items || [])], expenses: [...(state.expenses || [])] };
  for (const document of documents) {
    const reference = ref(document.collection, document.id, document.private);
    if (document.data !== null && (typeof document.data !== "object" || Array.isArray(document.data))) throw new Error("A transaction read did not return a valid record.");
    result[reference.collection] = result[reference.collection].filter((row) => !(row.id === reference.id && !!row._private === reference.private));
    if (document.data !== null) result[reference.collection].push({ ...document.data, id: reference.id, _private: reference.private });
  }
  return result;
}
export function generatedDueId(key) {
  const id = `web_due_${encodeURIComponent(key)}`;
  if (!validId(id)) throw new Error("This due identifier is too long.");
  return id;
}
function positiveAmount(value) {
  const amount = number(value);
  if (amount === null || amount <= 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) throw new Error("Enter a positive amount with at most two decimal places.");
  return rupees(paise(amount));
}
function validDate(value) {
  const at = typeof value === "string" ? dateMillis(value) : number(value);
  if (at === null || !Number.isFinite(new Date(at).getTime())) throw new Error("Enter a valid date.");
  return at;
}
const rowRef = (row, collection = "items") => ref(collection, row.id, row._private);
const selectItem = (state, selector) => {
  const item = selector && findRecord(state, ref("items", selector.id, selector.private));
  if (!item || !live(item)) throw new Error("An account or source record changed. Refresh and try again.");
  return item;
};
function dueLinks(due, source) {
  if (due.kind === "card") return { cardId: due.sourceCollection === "items" ? source.id : source.cardId || "" };
  if (due.kind === "emi" && due.sourceCollection === "items") return { loanId: source.id, installmentNo: Number(due.key.split(":").at(-1)) };
  if (due.kind === "subscription" && due.sourceCollection === "items") return { subscriptionId: source.id };
  if (due.kind === "policy" && due.sourceCollection === "items") return { policyId: source.id };
  return {};
}
function resolveDue(intent, state, now) {
  const selected = intent.due;
  if (!selected || typeof selected.key !== "string") throw new Error("Select a due first.");
  const privateScope = !!selected._private;
  const reference = ref(selected.sourceCollection, selected.sourceId, privateScope), original = findRecord(state, reference);
  if (!original || !live(original)) throw new Error("This due is no longer available. Refresh the list.");
  const materialised = (state.expenses || []).find((row) => !!row._private === privateScope && row.dueKey === selected.key);
  if (materialised && !live(materialised)) throw new Error("This due has already been skipped or removed.");
  const at = materialised ? n(materialised, "dueDateMillis", n(materialised, "dateMillis")) : selected.dueMillis;
  const due = dues(state, startOfDay(at), endOfDay(at), now).find((row) => row.key === selected.key && !!row._private === privateScope);
  if (!due) throw new Error("This due changed. Refresh the list before recording an action.");
  if (due.status === "PAID") throw new Error("This due is already recorded as paid.");
  if (due.projected) throw new Error("This is a projected card cycle. Record a card payment in Transfers, or wait for the statement.");
  if (due.warning) throw new Error(due.warning);
  if (paise(due.amount) !== paise(selected.amount) || due.dueMillis !== selected.dueMillis) throw new Error("The amount or date changed. Refresh this due before continuing.");
  return { due, source: findRecord(state, ref(due.sourceCollection, due.sourceId, privateScope)), original, reference };
}
export function financePlan(intent, state) {
  if (!state.user?.uid) throw new Error("Sign in before recording a financial entry.");
  if (!intent || !["transfer", "pay", "snooze", "reschedule", "skip", "match-balance"].includes(intent.kind)) throw new Error("Choose a supported financial action.");
  if (["transfer", "pay"].includes(intent.kind) && !/^[a-zA-Z0-9_-]{8,100}$/.test(String(intent.operationId || ""))) throw new Error("Open a new form to record this entry safely.");
  const now = state.now ?? Date.now(), reads = new Map(), mutations = [];
  const read = (reference) => { reads.set(refKey(reference), reference); return findRecord(state, reference); };
  const write = (reference, data) => { const existing = read(reference); mutations.push({ op: existing ? "update" : "set", ...reference, data, ...(existing ? {} : { createOnly: true }) }); };
  const finish = (result, alreadyRecorded = false) => {
    if (!state.familyId && [...reads.values()].some((reference) => !reference.private)) throw new Error("Select a family before changing shared financial records.");
    return { reads: [...reads.values()], mutations, result, alreadyRecorded };
  };
  const actor = { memberUid: state.user.uid, memberName: state.user.name || state.user.displayName || "", createdAt: now };
  if (intent.kind === "match-balance") {
    const account = selectItem(state, intent.account);
    const reportAt = number(intent.reportAt), reported = number(intent.reportedAmount);
    if (account.type !== "account" || reportAt === null || reported === null || reportAt < 1 || reportAt > endOfDay(now) ||
        Math.abs(reported) > 1e10 || n(account, "lastSeenBalanceAt") !== reportAt ||
        number(account.lastSeenBalance) === null || paise(n(account, "lastSeenBalance")) !== paise(reported)) {
      throw new Error("The issuer's reported balance changed. Reopen the account.");
    }
    read(rowRef(account));
    const at = reportCutoff(account, reportAt);
    if (at < startOfDay(n(account, "openingDateMillis"))) throw new Error("This report predates the account's opening balance.");
    const identity = encodeURIComponent(`${account.id}:report:${reportAt}:${paise(reported)}`);
    const target = ref("expenses", `balance_adjustment_${identity}`, account._private);
    const previous = read(target);
    if (previous) {
      if (!live(previous) || previous.type !== "ADJUSTMENT" || previous.accountId !== account.id) {
        throw new Error("The previous adjustment is unavailable. Check Recently deleted.");
      }
      return finish("This report already has an adjustment.", true);
    }
    const debit = (state.items || []).filter(row => row.type === "debit_card" && live(row));
    const calculated = accountBalance(account, state.expenses || [], debit, at).balance;
    const difference = paise(reported) - paise(calculated);
    if (!difference) return finish("The recorded balance already matches the report.", true);
    if (number(intent.difference) === null || paise(intent.difference) !== difference) {
      throw new Error("The recorded balance changed. Review the report again.");
    }
    write(target, { type: "ADJUSTMENT", title: "Balance matched to statement", amountInr: rupees(difference), dateMillis: at,
      account: account.title || "", accountId: account.id, category: "Adjustment", notExpense: true, isDeleted: false,
      matchedBalance: reported, matchedReportMillis: reportAt, ...actor });
    return finish("Balance adjustment recorded.");
  }
  if (intent.kind === "transfer") {
    const from = selectItem(state, intent.from), to = selectItem(state, intent.to);
    if (from.type !== "account" || !["account", "card"].includes(to.type)) throw new Error("Choose a bank/cash account and an account or credit card destination.");
    if (!sameScope(from, to)) throw new Error("Choose both records from the same privacy space.");
    if (recordKey(from) === recordKey(to)) throw new Error("Choose a different destination account.");
    read(rowRef(from)); read(rowRef(to));
    const amountInr = positiveAmount(intent.amount), date = validDate(intent.dateMillis);
    const target = ref("expenses", `web_move_${intent.operationId}`, from._private), existing = read(target);
    if (existing) {
      if (existing._financeOperationId === intent.operationId) return finish("This entry is already recorded.", true);
      throw new Error("The entry identifier is already in use. Open a new transfer form.");
    }
    const data = { type: to.type === "card" ? "CARD_PAYMENT" : "TRANSFER", title: to.type === "card" ? `${to.title} payment` : `${from.title} → ${to.title}`,
      amountInr, dateMillis: date, account: from.title || "", accountId: from.id, category: to.type === "card" ? "Credit card" : "Transfer",
      notes: String(intent.notes || "").trim(), isDeleted: false, ...actor, _financeOperationId: intent.operationId };
    if (to.type === "card") Object.assign(data, { card: to.title || "", cardId: to.id });
    else Object.assign(data, { toAccount: to.title || "", toAccountId: to.id });
    write(target, data); return finish("Entry recorded. No money was moved by SARAH AI.");
  }
  const selected = intent.due;
  if (!selected) throw new Error("Select a due first.");
  const markerRef = ref("expenses", generatedDueId(selected.key), selected._private);
  const selectedSource = read(ref(selected.sourceCollection, selected.sourceId, selected._private));
  const marker = read(markerRef);
  if (selected.kind === "subscription" && selected.sourceCollection === "items" &&
      selectedSource?.renewalClaims?.[selected.key.split(":").at(-1)]) {
    throw new Error("This renewal was already recorded. Refresh the due calendar.");
  }
  const paymentRef = intent.kind === "pay" ? ref("expenses", `web_pay_${intent.operationId}`, selected._private) : null;
  if (paymentRef) {
    const previous = read(paymentRef);
    if (previous?._financeOperationId === intent.operationId || marker?._financeOperationId === intent.operationId || selectedSource?._financeOperationId === intent.operationId) return finish("This payment is already recorded.", true);
    if (previous) throw new Error("The payment identifier is already in use. Open the form again.");
  }
  const { due, source, original, reference } = resolveDue(intent, state, now);
  read(reference); read(rowRef(source, due.sourceCollection));
  const target = due.sourceCollection === "expenses" ? rowRef(source, "expenses") : markerRef;
  if (source._financeOperationId === intent.operationId && intent.kind === "pay") return finish("This payment is already recorded.", true);
  const base = due.sourceCollection === "expenses" ? {} : {
    type: due.kind === "emi" ? "EMI" : "BILL", title: due.title, amountInr: due.amount, category: due.category,
    dateMillis: due.dueMillis, dueDateMillis: due.dueMillis, isPaid: false, isDeleted: false, dueKey: due.key, dueKind: due.kind,
    notExpense: due.kind === "card" || (due.kind === "emi" && source.loanType === "Credit card EMI"), ...dueLinks(due, source), ...actor,
    ...(due.minAmount === null ? {} : { minDue: due.minAmount })
  };
  if (intent.kind === "snooze" || intent.kind === "reschedule") {
    const at = validDate(intent.dateMillis);
    if (intent.kind === "snooze" && at <= now) throw new Error("Choose a snooze date in the future.");
    write(target, { ...base, ...(intent.kind === "snooze" ? { snoozedUntilMillis: at } : { dueDateMillis: at, dateMillis: at, snoozedUntilMillis: null }) });
    return finish(intent.kind === "snooze" ? "Due snoozed." : "Due date updated.");
  }
  if (intent.kind === "skip") { write(target, { ...base, isDeleted: true, skipped: true }); return finish("This occurrence was skipped."); }
  const account = selectItem(state, intent.account);
  if (account.type !== "account" || !sameScope(account, due)) throw new Error("Choose a payment account in the same privacy space as this due.");
  read(rowRef(account));
  const amount = positiveAmount(intent.amount), at = validDate(intent.dateMillis);
  const common = { amountInr: amount, dateMillis: at, paidOnMillis: at, account: account.title || "", accountId: account.id,
    snoozedUntilMillis: null, _financeOperationId: intent.operationId };
  if (due.kind === "card") {
    const cardId = due.sourceCollection === "items" ? source.id : source.cardId;
    const card = read(ref("items", cardId, due._private));
    if (!card || !live(card) || card.type !== "card") throw new Error("The credit card is unavailable.");
    const info = duePaymentInfo(due, state, now), previousPaid = paise(info.previousPaid), remaining = paise(info.remaining);
    if (!remaining || paise(amount) > remaining) throw new Error("That exceeds the unrecorded balance of this bill. Refresh the due or use Transfers for another card payment.");
    if (at <= info.statementAt || at > info.originalDue + 20 * DAY) throw new Error("Use Transfers to record a card payment outside this statement's payment window.");
    write(paymentRef, { type: "CARD_PAYMENT", title: `${card.title || "Card"} payment`, amountInr: amount, dateMillis: at,
      account: account.title || "", accountId: account.id, cardId: card.id, card: card.title || "", category: "Credit card",
      isDeleted: false, ...actor, _financeOperationId: intent.operationId });
    write(target, { ...base, isPaid: previousPaid + paise(amount) >= paise(due.amount), paidOnMillis: at, notExpense: true,
      _webPaidAmountInr: rupees(previousPaid + paise(amount)), _webCardStatementMillis: info.statementAt });
    return finish("Card payment recorded. No bank payment was sent.");
  }
  if (due.amount > 0 && paise(amount) !== paise(due.amount)) throw new Error("Record the full amount for this bill or instalment. Edit its amount first if it changed.");
  if (due.sourceCollection === "expenses") write(target, { ...common, isPaid: true });
  else write(target, { ...base, ...common, type: due.kind === "emi" ? "EMI" : "EXPENSE", isPaid: true,
    notExpense: due.kind === "emi" && source.loanType === "Credit card EMI" });
  const policyId = due.kind === "policy" ? (due.sourceCollection === "items" ? source.id : source.policyId) : null;
  if (policyId) {
    const policyRef = ref("items", policyId, due._private), policy = read(policyRef);
    if (!policy || !live(policy)) throw new Error("The insurance policy changed. Refresh and try again.");
    const scheduled = number(policy.premiumDueMillis), anchor = n(policy, "premiumDueDay", new Date(due.dueMillis).getDate());
    // A previously rescheduled/materialised occurrence must not roll back a newer renewal.
    if (scheduled !== null && monthKey(scheduled) === due.key.split(":").at(-1)) {
      const step = ({ monthly: 1, quarterly: 3, "half-yearly": 6 })[str(policy, "premiumCycle").toLowerCase()] || 12;
      write(policyRef, { premiumDueMillis: addMonthsKeepingDay(scheduled, step, anchor), premiumDueDay: anchor });
    }
  }
  return finish("Payment recorded. No bank payment was sent.");
}

// ---------- Category merge (same rules as Android Recategorize.merge) ----------
export const normCategory = (name) => String(name ?? "").trim().replace(/\s+/g, " ").toLowerCase();
/** Live entries filed under [from] that move to [into]; null when merging into itself or nowhere. Each change keeps its undo value. */
export function categoryMergePlan(expenses, from, into) {
  const f = normCategory(from), t = normCategory(into);
  if (!f || !t || f === t) return null;
  return (expenses || [])
    .filter((r) => r && r.isDeleted !== true && !["TRANSFER", "CARD_PAYMENT"].includes(String(r.type || "").toUpperCase()) && normCategory(r.category) === f)
    .map((row) => ({ row, category: String(into).trim(), undo: row.category ?? "" }));
}

// ---------- Category order (same as Android Recategorize.reorder and customCategories sorting) ----------
/** The family's own categories in their saved order; never-moved ones keep their existing order after the moved ones. */
export function orderCategories(rows) {
  return (rows || []).map((r, i) => [r, i]).sort((a, b) => {
    const oa = Number.isFinite(a[0]?.order) ? a[0].order : Infinity, ob = Number.isFinite(b[0]?.order) ? b[0].order : Infinity;
    return oa === ob ? a[1] - b[1] : oa - ob;
  }).map(([r]) => r);
}
/** New "order" values for the names whose position changes when [index] moves by [delta]. */
export function reorderCategories(names, index, delta) {
  const to = index + delta;
  if (!delta || index < 0 || index >= names.length || to < 0 || to >= names.length) return {};
  const moved = names.slice(); const [x] = moved.splice(index, 1); moved.splice(to, 0, x);
  const out = {};
  moved.forEach((n, i) => { if (names.indexOf(n) !== i) out[n] = (i + 1) * 10; });
  return out;
}

const recurringNoise = new Set("upi imps neft rtgs pos ecom payment paid to via ref txn no order bill recharge autopay mandate si".split(" "));
const recurringStatuses = new Set(["pending", "failed", "declined", "void", "cancelled", "canceled", "reversed"]);
const recurringFrequencies = [
  { cycle: "Weekly", months: 0, min: 5, max: 9, count: 4 },
  { cycle: "Monthly", months: 1, min: 25, max: 36, count: 3 },
  { cycle: "Quarterly", months: 3, min: 80, max: 100, count: 3 },
  { cycle: "Yearly", months: 12, min: 340, max: 390, count: 2 },
];
const trackedTypes = new Set(["subscription", "reminder", "bill"]);
const payeeKey = title => title.toLowerCase().normalize("NFC").split(/[^\p{L}\p{M}]+/u)
  .filter(word => word.length >= 3 && !recurringNoise.has(word)).slice(0, 2).join(" ");
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
};
const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
function calendarDay(at) {
  const date = new Date(at), day = new Date(0);
  day.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate());
  return day.getTime() / DAY;
}
function recurringAmount(value) {
  return typeof value === "number" || typeof value === "string" && value.trim() ? number(value) : null;
}

// Read-only calculation. Group and suppress payments within their own privacy space.
export function recurringSuggestions(records, tracked = []) {
  const out = [];
  for (const privacy of [false, true]) {
    const groups = new Map();
    const trackedHere = tracked.filter(row => live(row) && trackedTypes.has(row.type) && !!row._private === privacy);
    const subscriptionIds = new Set(trackedHere.filter(row => row.type === "subscription").map(row => str(row, "id")).filter(Boolean));
    const known = trackedHere.flatMap(row => {
        const source = str(row, "sourceKey");
        return [payeeKey(str(row, "title")), source.startsWith("recurring:") ? source.slice(10).split("|")[0] : ""];
      }).filter(Boolean);
    for (const row of records) {
      if (!!row._private !== privacy || !live(row) || subscriptionIds.has(row.subscriptionId) || row.notExpense === true || type(row) !== "EXPENSE" || !paid(row) ||
          row.isRefund === true || str(row, "refundOf").trim() || recurringStatuses.has(str(row, "status").trim().toLowerCase()) ||
          !Number.isSafeInteger(row.dateMillis) || row.dateMillis < 1 || row.dateMillis > 253402300799999) continue;
      const gross = recurringAmount(row.amountInr), refund = row.refundAmount == null ? 0 : recurringAmount(row.refundAmount);
      if (gross === null || gross < 0 || gross > 90071992547409 || refund === null || refund < 0 || refund > gross) continue;
      const net = purchaseNetAmount(row);
      if (net <= 0) continue;
      const key = payeeKey(str(row, "title"));
      if (!key || known.some(k => k === key || key.startsWith(k + " ") || k.startsWith(key + " "))) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ row, net, day: calendarDay(row.dateMillis) });
    }
    for (const [key, group] of groups) {
      const byDay = new Map();
      group.sort((a, b) => a.row.dateMillis - b.row.dateMillis || compareText(str(a.row, "id"), str(b.row, "id")));
      for (const payment of group) if (!byDay.has(payment.day)) byDay.set(payment.day, payment);
      if (byDay.size < 2) continue;
      const rows = [...byDay.values()], mid = median(rows.map(payment => payment.net));
      const similar = rows.filter(payment => Math.abs(payment.net - mid) <= mid * 0.15);
      if (similar.length < 2) continue;
      const gaps = similar.slice(1).map((payment, i) => payment.day - similar[i].day);
      const gap = median(gaps), freq = recurringFrequencies.find(f => gap >= f.min && gap <= f.max);
      if (!freq || similar.length < freq.count) continue;
      const regular = gaps.filter(g => g >= freq.min && g <= freq.max).length / gaps.length;
      if (regular < 0.75) continue;
      const amounts = similar.map(payment => payment.net);
      const spread = (Math.max(...amounts) - Math.min(...amounts)) / mid;
      const confidence = regular * 0.6 + (1 - Math.min(spread, 1)) * 0.3 + Math.min(similar.length, 6) / 6 * 0.1;
      const last = similar.at(-1).row, next = new Date(last.dateMillis);
      next.setHours(12, 0, 0, 0);
      if (!freq.months) next.setDate(next.getDate() + 7);
      const nextMillis = freq.months ? addMonthsKeepingDay(next.getTime(), freq.months) : next.getTime();
      if (new Date(nextMillis).getFullYear() > 9999) continue;
      const suggestionKey = key + "|" + freq.cycle.toUpperCase();
      out.push({ key: suggestionKey, scopedKey: (privacy ? "private:" : "family:") + suggestionKey,
        title: last.title.trim(), amount: round2(mid), cycle: freq.cycle, count: similar.length, nextMillis, confidence,
        ids: similar.map(payment => str(payment.row, "id")).filter(Boolean), _private: privacy });
    }
  }
  return out.sort((a, b) => b.confidence - a.confidence || compareText(a.scopedKey, b.scopedKey));
}
