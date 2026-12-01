import assert from "node:assert/strict";
import test from "node:test";
import {
  IMPORT_LIMITS, readStatementCsv, parseImportAmount, parseStatementDate, parseStatementRows, statementEntry,
  statementMerchant, statementRowKey, parseTransactionSms, parsePastedSms, sharedSmsKey,
  buildImportPreview, importPlan, withImportDocuments, sameImportedTransaction, importDocumentId, findImportedDuplicates, importAccuracy
} from "../../web/import-tools.mjs";

const day = (value) => parseStatementDate(value);
const account = { id: "a1", type: "account", title: "HDFC Savings", last4: "1234", _private: true };
const card = { id: "c1", type: "card", title: "HDFC Millennia", last4: "4321", bank: "HDFC", _private: true };
const cash = { id: "a2", type: "account", title: "Cash", category: "Cash", _private: true };
const state = (extra = {}) => ({ user: { uid: "alice", name: "Alice" }, familyId: "family-a", now: 1800000000000, items: [{ ...account }, { ...card }, { ...cash }], expenses: [], ...extra });
const csv = '\ufeffHDFC BANK LTD\r\nAccount No : XXXXXXXX1234\r\nDate,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance\r\n01/11/26,"UPI-SWIGGY-swiggy@icici-ICIC0001-432112345678-Food, order",0000432112345678,01/11/26,450.00,,"1,01,550.00"\r\n02/11/26,NEFT CR-ACME PVT LTD-SALARY,N306261234,02/11/26,,"85,000.00","1,86,550.00"\r\n15/11/26,CREDIT CARD PAYMENT HDFC XX4321,,15/11/26,"12,601.00",,"1,73,949.00"';
const parse = (raw = csv) => { const table = readStatementCsv(raw); return parseStatementRows(table.table, table); };
const intent = (rows = parse().rows, extra = {}) => ({ kind: "import", rows, private: true, targetId: "a1", ownerUid: "alice", familyId: "family-a", confirmed: true, reviewedUncertain: true, ...extra });

test("CSV preserves native HDFC fields, preamble, quotes, BOM and Indian grouping", () => {
  const table = readStatementCsv(csv), { rows, errors } = parseStatementRows(table.table, table);
  assert.equal(table.header, 2); assert.equal(table.map.date, 0); assert.equal(table.map.description, 1); assert.equal(table.map.debit, 4); assert.equal(table.map.credit, 5); assert.equal(table.map.balance, 6); assert.equal(table.map.ref, 2);
  assert.equal(errors.length, 0); assert.equal(rows.length, 3); assert.equal(rows[0].amount, 450); assert.equal(rows[0].isCredit, false); assert.equal(rows[1].isCredit, true); assert.equal(rows[2].balance, 173949);
  assert.match(rows[0].description, /Food, order/); assert.match(statementMerchant(rows[0].description), /^Swiggy/);
  const entry = statementEntry(rows[0], account, [account, card, cash], "Dining");
  assert.deepEqual([entry.type, entry.paymentMethod, entry.accountId, entry.category], ["EXPENSE", "UPI", "a1", "Dining"]);
  const payment = statementEntry(rows[2], account, [account, card, cash], "Other");
  assert.deepEqual([payment.type, payment.cardId, payment.accountId], ["CARD_PAYMENT", "c1", "a1"]);
  assert.match(statementRowKey(rows[0], account), /^stmt-a1-\d+-450\.00-d-upiswiggyswiggyicici/);
});

test("quoted multiline CSV, escaped quotes, delimiters and row-level failures stay explicit", () => {
  const raw = 'Date;Description;Amount (INR)\n03 Nov 2026;"AMAZON ""PAY""\nIN";2,199.00\n04-Nov-26;REFUND AMAZON;500.00 Cr\n05 Nov 2026;PAYMENT RECEIVED - THANK YOU;12,601.00 Cr';
  const table = readStatementCsv(raw), result = parseStatementRows(table.table, table);
  assert.equal(table.delimiter, ";"); assert.equal(result.rows.length, 3); assert.equal(result.rows[0].description, 'AMAZON "PAY" IN');
  const refund = statementEntry(result.rows[1], card, [account, card], "Shopping"); assert.equal(refund.type, "INCOME"); assert.equal(refund.notExpense, true); assert.equal(refund.isRefund, true);
  assert.equal(statementEntry(result.rows[2], card, [account, card], "Other").type, "CARD_PAYMENT");
  assert.throws(() => readStatementCsv('Date,Amount\n01/11/26,"200'), /not closed/);
  const bad = parse('Date,Description,Debit,Credit\n31/02/26,Bad date,10,\n02/11/26,Double side,10,10\n03/11/26,Good,20,');
  assert.equal(bad.rows.length, 1); assert.equal(bad.errors.length, 2); assert.match(bad.errors[0].message, /Invalid date/); assert.match(bad.errors[1].message, /Both debit and credit/);
});

test("INR and strict dates never silently reinterpret invalid or foreign data", () => {
  assert.equal(parseImportAmount("(1,234.50)"), -1234.5); assert.equal(parseImportAmount("₹ 2,000"), 2000); assert.equal(parseImportAmount("1,01,550.00 Dr"), -101550); assert.equal(parseImportAmount(""), null);
  for (const value of ["USD 20", "$20", "1.234,56", "1,2", "15.123", "Infinity", "100abc", "50000001"]) assert.throws(() => parseImportAmount(value));
  assert.equal(parseStatementDate("31/02/2026"), null); assert.equal(parseStatementDate("29/02/2025"), null); assert.notEqual(parseStatementDate("29/02/2024"), null);
  assert.equal(parseStatementDate("03/04/2026", true), day("2026-04-03")); assert.equal(parseStatementDate("03/04/2026", false), day("2026-03-04"));
  assert.equal(parseStatementDate("2026-11-03 junk"), null);
  const foreign = readStatementCsv("Date,Description,Amount USD\n1/11/26,Shop,20"); assert.throws(() => parseStatementRows(foreign.table, foreign), /not in INR/);
  const mixed = parse("Date,Description,Debit,Currency\n1/11/26,Shop,20,USD\n2/11/26,Local,20,INR"); assert.equal(mixed.errors.length, 1); assert.equal(mixed.rows.length, 1);
  const unsigned = parse("Date,Description,Amount\n1/11/26,Shop,20").rows[0]; assert.equal(unsigned.confidence, "LOW"); assert.equal(unsigned.isCredit, false);
  const signed = parse("Date,Description,Amount\n1/11/26,Shop,-20\n2/11/26,Salary,500").rows; assert.equal(signed[0].isCredit, false); assert.equal(signed[1].isCredit, true);
});

test("unsupported workbooks, PDFs, binary encodings and oversized input are rejected", () => {
  for (const name of ["statement.pdf", "statement.xlsx", "statement.xls"]) assert.throws(() => readStatementCsv("Date,Amount\n1/11/26,20", { fileName: name }), /CSV only/);
  assert.throws(() => readStatementCsv("%PDF-1.7"), /CSV only/); assert.throws(() => readStatementCsv("Date\u0000,Amount"), /UTF-8/);
  assert.throws(() => readStatementCsv("A".repeat(IMPORT_LIMITS.bytes + 1)), /2 MB/);
  assert.throws(() => readStatementCsv("Date,Description,Debit\n" + "1/11/26,Shop,20\n".repeat(IMPORT_LIMITS.rows + 1)), /at most/);
  assert.throws(() => parsePastedSms("x".repeat(IMPORT_LIMITS.smsChars + 1), Date.now()), /at most/);
});

const sms1 = "Rs.450.00 debited from A/c XX1234 on 24-11-26 to VPA swiggy@icici (UPI Ref No 432112345678). Not you? Call 18002586161 - HDFC Bank";
const sms2 = "INR 2,199.00 spent on ICICI Bank Card XX4321 on 23-Nov-26 at AMAZON PAY IN. Avl Lmt: INR 97,801.00. If not you, call 1800 2662";
test("pasted SMS matches native transaction, instrument, category and stable key heuristics", () => {
  const at = day("2026-11-24"), a = parseTransactionSms(sms1, at, "VM-HDFCBK"), b = parseTransactionSms(sms2, at, "AD-ICICIB");
  assert.deepEqual([a.amount, a.isCredit, a.refNo, a.last4, a.confidence, a.method, a.category, a.instrument], [450, false, "432112345678", "1234", "HIGH", "UPI", "Dining", "account"]);
  assert.deepEqual([b.amount, b.method, b.availableLimit, b.bank], [2199, "Credit card", 97801, "ICICI Bank"]);
  const salary = parseTransactionSms("Dear Customer, Rs 25,000.00 credited to your A/c XXXXXX5678 on 25-11-2026 by NEFT from ACME PVT LTD. Avl Bal Rs 1,02,345.67 -SBI", at, "BZ-SBIINB");
  assert.equal(salary.isCredit, true); assert.equal(salary.balance, 102345.67); assert.equal(salary.merchant, "Acme PVT LTD");
  assert.equal(parseTransactionSms("Your OTP for transaction of Rs 999 is 123456. Do not share it.", at), null);
  assert.equal(parseTransactionSms("Rs.99.00 payment declined at Zomato.", at), null);
  assert.equal(parsePastedSms(`${sms1}\n\n${sms2}`, at).rows.length, 2); assert.equal(parsePastedSms(`${sms1}\n${sms2}`, at).rows.length, 2);
  assert.equal(sharedSmsKey("Rs 5  paid  "), sharedSmsKey("rs 5 paid")); assert.equal(parsePastedSms(sms1, at).rows[0].key, parsePastedSms(sms1, at + 86400000).rows[0].key);
  assert.equal(parsePastedSms("Hi, see you at 6?\n\nYour OTP is 123456", at).rows.length, 0);
});

test("native refunds and bank/card payments are never counted as spending or salary", () => {
  const rows = parsePastedSms("Rs.2,000.00 refunded to your A/c XX1234 on 25-11-26 by MYNTRA. Avl Bal Rs 47,210.00 - HDFC Bank", day("2026-11-25")).rows;
  const p = importPlan(intent(rows), state()), data = p.mutations[0].data;
  assert.deepEqual([data.type, data.isRefund, data.notExpense, data.accountId], ["INCOME", true, true, "a1"]);
  const payment = parsePastedSms("Rs.12,601.00 debited from A/c XX1234 towards your HDFC Credit Card payment on 05-11-26. Avl Bal Rs 45,210.00", day("2026-11-05")).rows;
  const paid = importPlan(intent(payment), state()).mutations[0].data;
  assert.deepEqual([paid.type, paid.cardId, paid.accountId], ["CARD_PAYMENT", "c1", "a1"]);
});

test("explicit privacy/instrument choices prevent cross-space linking and scope changes", () => {
  const rows = parse().rows.slice(0, 1);
  assert.throws(() => buildImportPreview({ rows, targetId: "a1" }, state()), /Choose Personal or Family/);
  assert.throws(() => buildImportPreview({ rows, private: true }, state()), /explicitly choose/);
  assert.throws(() => importPlan(intent(rows, { ownerUid: "bob" }), state()), /account or family changed/);
  assert.throws(() => importPlan(intent(rows, { familyId: "family-b" }), state()), /account or family changed/);
  assert.throws(() => importPlan(intent(rows, { private: false }), state()), /unavailable in this space/);
  const unlinked = importPlan(intent(rows, { targetId: "", unlinked: true }), state()).mutations[0].data; assert.equal(unlinked.accountId, undefined);
  const sms = parsePastedSms(sms2, day("2026-11-23")).rows; assert.throws(() => importPlan(intent(sms), state()), /does not match/);
  const newState = state(), preview = buildImportPreview(intent(rows), newState); newState.items[0].last4 = "9999";
  assert.throws(() => importPlan(intent(rows, { targetSignature: preview.targetSignature }), newState), /changed/);
});

test("exact native and web imports, tombstones and transaction retries never overwrite", () => {
  const rows = parse().rows.slice(0, 1), first = importPlan(intent(rows), state());
  assert.equal(first.imported, 1); assert.equal(first.mutations[0].createOnly, true); assert.equal(first.mutations[0].data.sourceKey, statementRowKey(rows[0], account));
  const restored = withImportDocuments(state(), first.mutations.map((m) => ({ ...m, data: m.data })));
  const second = importPlan(intent(rows), restored); assert.equal(second.mutations.length, 0); assert.equal(second.alreadyRecorded, true);
  restored.expenses[0].isDeleted = true; assert.equal(importPlan(intent(rows), restored).mutations.length, 0);
  const native = state({ expenses: [{ ...first.mutations[0].data, id: "native_random_id", _private: true }] }); assert.equal(importPlan(intent(rows), native).mutations.length, 0);
  native.expenses[0].sourceKey = "different"; native.expenses[0].id = first.mutations[0].id; assert.throws(() => importPlan(intent(rows), native), /identifier is already in use/);
  assert.equal(importDocumentId(statementRowKey(rows[0], account)), first.mutations[0].id);
});

test("possible duplicates start unselected, require exact reviewed identities and are rechecked", () => {
  const rows = parse().rows.slice(0, 1), old = { ...statementEntry(rows[0], account, [account], "Dining"), id: "hand", refNo: rows[0].refNo, _private: true };
  const s = state({ expenses: [old] }), preview = buildImportPreview(intent(rows), s), candidate = preview.rows[0];
  assert.equal(candidate.selectedDefault, false); assert.deepEqual(candidate.duplicates.map((d) => d.key), ["saved:hand"]);
  assert.throws(() => importPlan(intent(rows), s), /possible duplicate/);
  const approved = intent(rows, { reviewedDuplicates: { [candidate.id]: ["saved:hand"] } }); assert.equal(importPlan(approved, s).imported, 1);
  s.expenses.push({ ...old, id: "another" }); assert.throws(() => importPlan(approved, s), /possible duplicate/);
  assert.equal(sameImportedTransaction({ ...old, id: "a" }, { ...old, id: "b", _private: false }), false);
  assert.equal(sameImportedTransaction({ ...old, id: "a" }, { ...old, id: "b", refNo: "different" }), false);
  const copyRows = [rows[0], { ...rows[0], index: 20 }]; const repeated = importPlan(intent(copyRows), state()); assert.equal(repeated.imported, 1); assert.equal(repeated.skipped, 1);
});

test("uncertain inputs need review and account balance updates are explicit/newer/selected-only", () => {
  const low = parse("Date,Description,Amount\n1/11/26,Shop,20").rows;
  assert.throws(() => importPlan(intent(low, { reviewedUncertain: false }), state()), /uncertain/);
  const rows = parse().rows, p = importPlan(intent(rows.slice(0, 1), { updateBalance: true }), state());
  const balance = p.mutations.find((m) => m.collection === "items"); assert.equal(balance.data.lastSeenBalance, 101550); assert.equal(balance.data.lastSeenBalanceAt, rows[0].dateMillis);
  assert.equal(importPlan(intent(rows.slice(0, 1)), state()).mutations.filter((m) => m.collection === "items").length, 0);
  const newer = state(); newer.items[0].lastSeenBalanceAt = day("2026-12-01"); assert.equal(importPlan(intent(rows.slice(0, 1), { updateBalance: true }), newer).mutations.filter((m) => m.collection === "items").length, 0);
  assert.throws(() => importPlan(intent(Array.from({ length: 101 }, (_, index) => ({ ...rows[0], index }))), state()), /between 1 and 100/);
  assert.throws(() => importPlan(intent(rows, { confirmed: false }), state()), /confirm Save/);
});

test("overlay preserves the same document id in another privacy space", () => {
  const s = state({ expenses: [{ id: "x", title: "Personal", _private: true }, { id: "x", title: "Family", _private: false }] });
  const updated = withImportDocuments(s, [{ collection: "expenses", id: "x", private: true, data: null }]);
  assert.equal(updated.expenses.length, 1); assert.equal(updated.expenses[0].title, "Family");
  const familyOnly = state({ items: [{ ...account, _private: false }], expenses: [{ id: "y", title: "Private duplicate", _private: true, ...statementEntry(parse().rows[0], account, [account], "Dining") }] });
  assert.equal(buildImportPreview(intent(parse().rows.slice(0, 1), { private: false }), familyOnly).rows[0].duplicates.length, 0);
});

test("native duplicate groups show evidence/cautions and never combine privacy spaces", () => {
  const at = day("2026-11-25"), common = { amountInr: 450, dateMillis: at, type: "EXPENSE", merchant: "Swiggy", title: "Swiggy", _private: true };
  const rows = [{ ...common, id: "sms", refNo: "432112345678", category: "Dining", sourceKey: "sms-x", accountId: "a1" },
    { ...common, id: "manual", refNo: "432112345678", createdAt: 1, accountId: "a1" },
    { ...common, id: "family", _private: false }, { ...common, id: "unrelated", merchant: "Pharmacy", title: "Pharmacy", dateMillis: at + 2 * 86400000 }];
  const { groups } = findImportedDuplicates(rows); assert.equal(groups.length, 1); assert.equal(groups[0].records.length, 2); assert.equal(groups[0].confidence, "HIGH"); assert.equal(groups[0].keep.id, "sms"); assert.match(groups[0].reasons.join(" "), /reference ending 345678/);
  const differentPeople = findImportedDuplicates([{ ...common, id: "one", memberUid: "alice" }, { ...common, id: "two", memberUid: "bob", accountId: "another" }]).groups[0];
  assert.equal(differentPeople.confidence, "MEDIUM"); assert.match(differentPeople.cautions.join(" "), /different people/);
  assert.equal(findImportedDuplicates(rows, { maxComparisons: 0 }).partial, true);
});

test("accuracy checks flag native balance/link/classification gaps without writing", () => {
  const at = day("2026-11-25"), transactions = [
    { id: "move", type: "TRANSFER", title: "Own move", amountInr: 100, dateMillis: at, accountId: "a1", _private: true },
    { id: "bill", type: "EXPENSE", title: "HDFC credit card payment", amountInr: 500, dateMillis: at, _private: true },
    { id: "shop", type: "EXPENSE", title: "Swiggy", amountInr: 50, dateMillis: at, last4: "1234", paymentMethod: "UPI", _private: true }
  ];
  const source = state({ space: "personal", items: [{ ...account, lastSeenBalance: 1000, lastSeenBalanceAt: at }, { ...card, limitInr: 5000, lastSeenAvailable: 4000 }], expenses: transactions });
  const before = JSON.stringify(source), audit = importAccuracy(source), titles = audit.issues.map((i) => i.title).join(" | ");
  assert.match(titles, /opening balance is missing/); assert.match(titles, /bank balance differs/); assert.match(titles, /outstanding differs/); assert.match(titles, /transfers without a destination/); assert.match(titles, /card bill payments counted as spending/); assert.match(titles, /mention a saved account/);
  assert.equal(JSON.stringify(source), before); assert.equal(importAccuracy({ ...source, space: "family" }).scanned, 0);
});
