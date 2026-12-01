import { accountBalance, touchesAccount, paise, rupees, startOfDay, withFinanceDocuments } from "./finance-tools.mjs";

// AccountDetailScreen + DueActions.reconcile: a signed ADJUSTMENT changes the
// saved balance without treating the difference as income or spending.
export const BALANCE_MAX_SOURCES = 400;
const live = (row) => !!row && row.isDeleted !== true;
const privateOf = (row) => row?._private === true;
const key = (row) => `${privateOf(row) ? "private" : "family"}:${row.id}`;
const str = (value) => typeof value === "string" ? value : "";
const sameScope = (row, record) => privateOf(row) === record.private;
const stamp = (value) => typeof value?.toMillis === "function" ? value.toMillis() : typeof value?.seconds === "number" ? value.seconds * 1000 + (value.nanoseconds || 0) / 1e6 : value;
const fieldValues = (row, fields) => fields.map((name) => stamp(row[name]) ?? null);
const ACCOUNT_FIELDS = ["id", "_private", "type", "title", "openingBalance", "openingDateMillis", "isDeleted", "updatedAt", "_balanceRevision"];
const CARD_FIELDS = ["id", "_private", "type", "title", "accountId", "account", "isDeleted", "updatedAt"];
const EXPENSE_FIELDS = ["id", "_private", "type", "title", "amountInr", "dateMillis", "accountId", "account", "toAccountId", "toAccount", "paymentMethod", "cardId", "card", "cardKind", "isPaid", "dueKind", "isDeleted", "updatedAt"];

function identifier(id) { if (typeof id !== "string" || !id || id.length > 300 || /[\/\u0000-\u001f]/.test(id)) throw new Error("Choose a saved account with a valid record ID."); return id; }
function recordRef(record) { if (!record || typeof record.private !== "boolean") throw new Error("Choose the account and its actual Personal or Family space."); return { id: identifier(record.id), private: record.private }; }
function money(value) {
  if (!["string", "number"].includes(typeof value) || typeof value === "string" && !/^-?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value.trim())) throw new Error("Enter a statement balance in INR with at most two decimal places.");
  const amount = Number(value);
  if (!Number.isFinite(amount) || Math.abs(amount) > 1e12 || Math.abs(amount * 100 - Math.round(amount * 100)) > .00001) throw new Error("Enter a statement balance between −1,000,000,000,000 and 1,000,000,000,000 INR, with at most two decimal places.");
  return rupees(paise(amount));
}
function operation(value) { if (typeof value !== "string" || !/^[A-Za-z0-9_-]{8,100}$/.test(value)) throw new Error("This adjustment expired. Preview it again."); return value; }
function reference(collection, id, privateScope) { return { collection, id: identifier(id), private: privateScope }; }
function accountFor(state, record) {
  const account = (state.items || []).find((row) => row.id === record.id && sameScope(row, record));
  if (!live(account) || account.type !== "account") throw new Error("This account was removed or moved. Choose it again.");
  return account;
}
function inputs(state, record) {
  const account = accountFor(state, record);
  const cards = (state.items || []).filter((row) => row.type === "debit_card" && sameScope(row, record)).sort((a,b) => key(a).localeCompare(key(b)));
  const expenses = (state.expenses || []).filter((row) => sameScope(row, record)).sort((a,b) => key(a).localeCompare(key(b)));
  if (1 + cards.length + expenses.length > BALANCE_MAX_SOURCES) throw new Error(`This space has more than ${BALANCE_MAX_SOURCES} balance source records. Use the Android account detail screen for this adjustment; no partial balance will be saved here.`);
  const fingerprint = JSON.stringify([fieldValues(account, ACCOUNT_FIELDS), cards.map((row) => fieldValues(row,CARD_FIELDS)), expenses.map((row) => fieldValues(row,EXPENSE_FIELDS))]);
  if (fingerprint.length > 240_000) throw new Error("This balance snapshot is too large to review safely. No adjustment was saved.");
  const revision = account._balanceRevision ?? 0;
  if (!Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER) throw new Error("This account's adjustment version is invalid. Refresh before continuing.");
  return { account, cards, expenses, fingerprint, revision, balance: accountBalance(account, expenses, cards.filter(live)) };
}

export function balanceAccounts(state) {
  const cards = (state.items || []).filter((row) => row.type === "debit_card" && live(row));
  return (state.items || []).filter((row) => row.type === "account" && live(row)).map((account) => ({ ...account, computed: accountBalance(account, state.expenses || [], cards) })).sort((a,b) => (a.title || "").localeCompare(b.title || "") || key(a).localeCompare(key(b)));
}
export function balanceHistory(state, record, limit = 150) {
  record = recordRef(record);
  const account = accountFor(state,record), cards = (state.items || []).filter((row) => row.type === "debit_card" && live(row));
  return (state.expenses || []).filter((row) => live(row) && sameScope(row,record) && (touchesAccount(row,account,cards) || str(row.type).toUpperCase() === "TRANSFER" && (row.toAccountId === account.id || !!account.title && row.toAccount === account.title)))
    .sort((a,b) => (Number(b.dateMillis)||0) - (Number(a.dateMillis)||0)).slice(0,Math.max(0,Math.min(150,limit)));
}

/** Capture an immutable, reviewable adjustment. `at` is the native record date,
 * defaulting to now. The native balance includes saved entries from the account
 * opening date, including future-dated entries; this is not a live bank balance. */
export function balancePreview(state, { record, statementBalance, operationId, at = state.now ?? Date.now() }) {
  if (!state.user?.uid) throw new Error("Sign in before matching a statement balance.");
  record = recordRef(record); operationId = operation(operationId);
  if (!record.private && !state.familyId) throw new Error("Choose a family before matching a family account.");
  const source = inputs(state,record), actual = money(statementBalance);
  if (!Number.isSafeInteger(at) || at <= 0 || at > 8_640_000_000_000_000 || at > (state.now ?? Date.now()) + 300000) throw new Error("Choose a valid adjustment date.");
  const opening = Number(source.account.openingDateMillis);
  if (Number.isFinite(opening) && opening > 0 && at < startOfDay(opening)) throw new Error("The adjustment cannot be earlier than the account's opening date.");
  return Object.freeze({ kind: "balance-adjustment", ownerUid: state.user.uid, familyId: state.familyId || "", record: Object.freeze(record), operationId, dateMillis: at,
    calculatedBalance: source.balance.balance, statementBalance: actual, delta: rupees(paise(actual) - paise(source.balance.balance)), sourceFingerprint: source.fingerprint, sourceCount: 1 + source.cards.length + source.expenses.length, accountRevision: source.revision });
}

export function withBalanceDocuments(state, documents) { return withFinanceDocuments(state,documents); }

/** Host commit adapter must fetch fresh ['items','expenses'], read every listed
 * document in one transaction, overlay it, then re-plan before writing.
 * The account revision serializes browser adjustments. Older native writers do
 * not update that revision; a new document inserted after the collection read
 * is outside this client-side snapshot. Review concurrent imports separately. */
export function balancePlan(intent, state) {
  if (intent?.kind !== "balance-adjustment" || !state.user?.uid || intent.ownerUid !== state.user.uid || intent.familyId !== (state.familyId || "")) throw new Error("The account or family changed. Preview this adjustment again.");
  const record = recordRef(intent.record), op = operation(intent.operationId), adjustment = reference("expenses", `web_balance_${op}`, record.private), accountReference = reference("items",record.id,record.private);
  if (!record.private && !state.familyId) throw new Error("Choose a family before matching a family account.");
  const calculated = money(intent.calculatedBalance), actual = money(intent.statementBalance), delta = money(intent.delta);
  if (paise(actual) - paise(calculated) !== paise(delta)) throw new Error("The adjustment no longer matches its preview. Preview it again.");
  const reads = [adjustment,accountReference], mutations = [], finish = (result, alreadyRecorded = false) => ({ reads, mutations, result, alreadyRecorded });
  const existing = (state.expenses || []).find((row) => row.id === adjustment.id && sameScope(row,record));
  if (existing) {
    if (!live(existing) || existing.type !== "ADJUSTMENT" || existing._balanceOperationId !== op || existing.accountId !== record.id || existing.memberUid !== state.user.uid || existing.dateMillis !== intent.dateMillis || paise(Number(existing.amountInr)) !== paise(delta) || paise(Number(existing._balanceFrom)) !== paise(calculated) || paise(Number(existing._balanceTo)) !== paise(actual)) throw new Error("This adjustment reference was already used. Review the account before trying again.");
    return finish("This statement adjustment is already recorded.",true);
  }
  const fresh = balancePreview(state,{record,statementBalance:actual,operationId:op,at:intent.dateMillis});
  const source = inputs(state,record);
  for (const card of source.cards) reads.push(reference("items",card.id,record.private));
  for (const row of source.expenses) if (row.id !== adjustment.id) reads.push(reference("expenses",row.id,record.private));
  if (fresh.sourceFingerprint !== intent.sourceFingerprint || fresh.accountRevision !== intent.accountRevision || paise(fresh.calculatedBalance) !== paise(calculated) || paise(fresh.delta) !== paise(delta)) throw new Error("The account or recorded transactions changed after the preview. Review a fresh balance before saving.");
  if (paise(delta) === 0) return finish("The recorded balance already matches. No adjustment is needed.",true);
  const now = state.now ?? Date.now(), name = str(state.user.name) || str(state.user.displayName) || "Family member";
  const audit = { updatedAt:now,updatedByUid:state.user.uid,updatedByName:name };
  mutations.push({ ...accountReference,op:"update",recordType:"account",data:{_balanceRevision:source.revision+1,...audit} });
  mutations.push({ ...adjustment,op:"set",createOnly:true,recordType:"ADJUSTMENT",data:{ type:"ADJUSTMENT",title:"Balance matched to statement",amountInr:delta,dateMillis:intent.dateMillis,account:str(source.account.title),accountId:record.id,category:"Adjustment",isDeleted:false,memberUid:state.user.uid,memberName:name,createdAt:now,createdByUid:state.user.uid,createdByName:name,...audit,_balanceOperationId:op,_balanceFrom:calculated,_balanceTo:actual } });
  return finish("Statement adjustment recorded. No bank payment was made.");
}
