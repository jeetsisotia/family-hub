/**
 * Local-only counterparts of money/StatementParser.kt, StatementImport.kt,
 * TxnParser.kt, SmsText.kt and Ledger.sameTransaction. No network or storage.
 * The browser accepts CSV and pasted transaction alerts; it does not parse PDF,
 * Excel workbooks, inboxes or due/renewal alerts.
 */
import { accountBalance, cardStatus, touchesAccount, touchesCard, endOfDay } from "./finance-tools.mjs";

export const IMPORT_LIMITS = Object.freeze({ bytes: 2 * 1024 * 1024, rows: 2000, columns: 64, cell: 4096, smsChars: 200000, batch: 100, amount: 50000000 });
export const IMPORT_COLUMNS = Object.freeze([
  ["date", "Date"], ["description", "Description / merchant"], ["debit", "Debit / money out"], ["credit", "Credit / money in"],
  ["amount", "Single amount"], ["drCr", "Debit / credit marker"], ["balance", "Balance"], ["category", "Category"], ["ref", "Reference"], ["currency", "Currency (INR only)"]
]);
const DAY = 86400000, s = (value) => typeof value === "string" ? value : "", live = (row) => row?.isDeleted !== true;
const fail = (message) => { throw new Error(message); };
const safeId = (value) => typeof value === "string" && value.length > 0 && value.length <= 1000 && !/[\/\u0000-\u001f]/.test(value) && ![".", ".."].includes(value);
const normHeader = (value) => String(value).toLowerCase().replace(/[^a-z/ ]/g, " ").replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ").trim();
const HEADER_WORDS = {
  date: ["transaction date", "txn date", "tran date", "date", "posting date", "value date", "value dt"],
  description: ["narration", "description", "particulars", "transaction details", "details", "remarks", "merchant", "place", "payee", "transaction remarks", "note"],
  drCr: ["dr/cr", "cr/dr", "debit/credit", "transaction type", "txn type", "type"],
  debit: ["withdrawal amt", "withdrawal amount", "withdrawals", "withdrawal", "debit amount", "debit amt", "debits", "debit", "dr amount", "money out", "paid out"],
  credit: ["deposit amt", "deposit amount", "deposits", "deposit", "credit amount", "credit amt", "credits", "credit", "cr amount", "money in", "paid in"],
  amount: ["transaction amount", "txn amount", "amount inr", "amount", "amt"],
  balance: ["closing balance", "running balance", "available balance", "balance", "bal"], category: ["category"],
  ref: ["ref no", "reference no", "reference", "chq/ref", "chq/ref no", "cheque no", "cheque", "utr", "ref"], currency: ["currency", "ccy", "currency code"]
};
export function guessImportColumns(header) {
  const h = header.map(normHeader), taken = new Set(), out = {};
  for (const key of ["date", "drCr", "debit", "credit", "amount", "balance", "category", "ref", "description", "currency"]) {
    let match = -1;
    for (const word of HEADER_WORDS[key]) { match = h.findIndex((v, i) => !taken.has(i) && v === word); if (match >= 0) break; }
    if (match < 0) for (const word of HEADER_WORDS[key]) { match = h.findIndex((v, i) => !taken.has(i) && (v.startsWith(`${word} `) || v.endsWith(` ${word}`) || v.includes(` ${word} `))); if (match >= 0) break; }
    out[key] = match; if (match >= 0) taken.add(match);
  }
  return out;
}
export function importHeaderRow(table) {
  for (let i = 0; i < Math.min(40, table.length); i++) { const m = guessImportColumns(table[i]); if (m.date >= 0 && (m.amount >= 0 || m.debit >= 0 || m.credit >= 0)) return i; }
  return 0;
}
function parseDelimited(text, delimiter, limited = false) {
  const rows = []; let row = [], cell = "", quoted = false, afterQuote = false;
  const finishCell = () => { row.push(cell.trim()); cell = ""; afterQuote = false; if (row.length > IMPORT_LIMITS.columns) fail(`Use at most ${IMPORT_LIMITS.columns} columns.`); };
  const finishRow = () => { finishCell(); if (row.some((v) => v !== "")) rows.push(row); row = []; if (rows.length > IMPORT_LIMITS.rows + 40) fail(`Use at most ${IMPORT_LIMITS.rows} transaction rows per file.`); };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else { quoted = false; afterQuote = true; } } else cell += c; }
    else if (c === delimiter) finishCell();
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; finishRow(); if (limited && rows.length >= 40) break; }
    else if (c === '"') { if (cell.trim() || afterQuote) fail(`Unexpected quote near row ${rows.length + 1}. Quote the entire CSV cell.`); quoted = true; cell = ""; }
    else { if (afterQuote && !/\s/.test(c)) fail(`Unexpected text after a quoted value near row ${rows.length + 1}.`); cell += c; }
    if (cell.length > IMPORT_LIMITS.cell) fail(`A CSV cell is longer than ${IMPORT_LIMITS.cell} characters.`);
  }
  if (quoted) fail("A quoted CSV value is not closed. Check the exported file.");
  if (cell || row.length || afterQuote) finishRow();
  return rows;
}
export function readStatementCsv(raw, { fileName = "statement.csv", delimiter = "auto" } = {}) {
  if (typeof raw !== "string") fail("Choose a UTF-8 CSV file.");
  if (/\.(pdf|xlsx?|xlsm|ods)$/i.test(fileName) || /^(?:%PDF|PK\u0003\u0004|\u00d0\u00cf)/.test(raw)) fail("This browser importer supports CSV only. Export the statement as CSV; PDF and Excel files cannot be imported here.");
  if (new TextEncoder().encode(raw).byteLength > IMPORT_LIMITS.bytes) fail("Choose a CSV file smaller than 2 MB.");
  const text = raw.replace(/^\ufeff/, "");
  if (/\u0000/.test(text)) fail("Save the statement as UTF-8 CSV first.");
  if (!text.trim()) fail("The CSV file is empty.");
  if (!["auto", ",", ";", "\t", "|"].includes(delimiter)) fail("Choose a supported CSV separator.");
  let chosen = delimiter;
  if (chosen === "auto") {
    let best = -1; chosen = ",";
    for (const d of [",", ";", "\t", "|"]) {
      try {
        const rows = parseDelimited(text, d, true), header = rows[importHeaderRow(rows)] || [], map = guessImportColumns(header);
        const recognized = Object.values(map).filter((i) => i >= 0).length;
        const score = (map.date >= 0 && (map.amount >= 0 || map.debit >= 0 || map.credit >= 0) ? 1000 : 0) + recognized * 20 + Math.min(header.length, 19);
        if (score > best) { best = score; chosen = d; }
      } catch { /* A wrong separator may make a valid quoted cell appear invalid. */ }
    }
  }
  const table = parseDelimited(text, chosen), header = importHeaderRow(table), map = guessImportColumns(table[header] || []);
  if (table.length <= header + 1) fail("The CSV has no transaction rows after its header.");
  if (table.length - header - 1 > IMPORT_LIMITS.rows) fail(`Use at most ${IMPORT_LIMITS.rows} transaction rows per file.`);
  return { table, header, map, delimiter: chosen, dayFirst: looksDayFirst(table.slice(header + 1).map((r) => r[map.date] || "")) };
}
const foreignCurrency = (raw) => /[$€£¥₽₩]|\b(?:USD|EUR|GBP|JPY|CNY|AED|AUD|CAD|SGD|CHF|NZD|SAR|BDT|PKR|LKR|NPR)\b/i.test(raw);
export function parseImportAmount(raw) {
  let text = String(raw ?? "").trim(); if (!text || text === "-") return null;
  if (foreignCurrency(text)) fail("Only INR amounts are supported; convert/export the statement in INR first.");
  const negative = text.startsWith("-") || /^\(.*\)$/.test(text) || /dr\.?$/i.test(text);
  text = text.replace(/^\((.*)\)$/, "$1").replace(/^[-+]/, "").trim().replace(/^(?:₹|inr|rs\.?)\s*[:.]?\s*/i, "").replace(/\s*(?:dr|cr)\.?$/i, "").replace(/\s*(?:inr|₹)$/i, "").trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(text)) fail("Enter a valid INR amount with at most two decimal places.");
  const value = Number(text.replaceAll(",", ""));
  if (!Number.isFinite(value) || value > IMPORT_LIMITS.amount) fail("An amount exceeds the ₹5 crore import limit.");
  return negative ? -value : value;
}
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function noon(y, m, d) {
  if (y < 100) y += 2000;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(y, m - 1, d, 12, 0, 0, 0);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date.getTime() : null;
}
export function parseStatementDate(raw, dayFirst = true) {
  const text = String(raw ?? "").trim(); let match;
  if ((match = /^(\d{5})(?:\.\d+)?$/.exec(text))) { const serial = Number(match[1]); if (serial >= 25000 && serial <= 80000) { const d = new Date(1899, 11, 30, 12); d.setDate(d.getDate() + serial); return d.getFullYear() >= 1990 && d.getFullYear() <= 2100 ? d.getTime() : null; } }
  const date = text.replace(/[ T]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/, "");
  if ((match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(date))) return noon(+match[1], +match[2], +match[3]);
  if ((match = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})$/.exec(date))) return noon(+match[3], +(dayFirst ? match[2] : match[1]), +(dayFirst ? match[1] : match[2]));
  if ((match = /^(\d{1,2})[-/ ]?([A-Za-z]{3,9})[-/ ,]*(\d{2,4})$/.exec(date))) return noon(+match[3], MONTHS.indexOf(match[2].toLowerCase().slice(0, 3)) + 1, +match[1]);
  if ((match = /^([A-Za-z]{3,9})[ -](\d{1,2}),?[ -](\d{4})$/.exec(date))) return noon(+match[3], MONTHS.indexOf(match[1].toLowerCase().slice(0, 3)) + 1, +match[2]);
  return null;
}
export function looksDayFirst(values) { let day = 0, month = 0; for (const value of values) { const m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ]\d{2,4}/.exec(String(value).trim()); if (m) { if (+m[1] > 12) day++; if (+m[2] > 12) month++; } } return !(month > 0 && day === 0); }
export function parseStatementRows(table, { header = 0, map, dayFirst = true } = {}) {
  if (!Array.isArray(table) || !Number.isInteger(header) || header < 0 || header >= table.length - 1) fail("Choose the header row before reviewing the statement.");
  if (table.length - header - 1 > IMPORT_LIMITS.rows) fail(`Use at most ${IMPORT_LIMITS.rows} transaction rows.`);
  const width = Math.max(...table.map((r) => r.length)), used = new Set();
  for (const [key] of IMPORT_COLUMNS) { const col = map?.[key] ?? -1; if (!Number.isInteger(col) || col < -1 || col >= width) fail(`Choose a valid ${key} column.`); if (col >= 0) { if (used.has(col)) fail("Map each column to only one field."); used.add(col); } }
  if (!(map.date >= 0) || ![map.amount, map.debit, map.credit].some((v) => v >= 0)) fail("Map a date column and either an amount column or debit/credit columns.");
  for (const key of ["amount", "debit", "credit", "balance"]) if (map[key] >= 0 && foreignCurrency(table[header][map[key]] || "")) fail("This amount column is not in INR. Export an INR statement first.");
  const cell = (row, key) => map[key] >= 0 ? String(row[map[key]] ?? "").trim() : "";
  const signed = map.amount >= 0 && table.slice(header + 1, header + 200).some((r) => { try { return (parseImportAmount(cell(r, "amount")) ?? 0) < 0; } catch { return false; } });
  const rows = [], errors = []; let skipped = 0;
  for (let index = header + 1; index < table.length; index++) {
    const raw = table[index], description = cell(raw, "description").replace(/\s+/g, " ").trim();
    if (/^(?:(?:opening|closing) balance|total|balance (?:b\/f|c\/f|brought|carried)|statement summary)/i.test(description)) { skipped++; continue; }
    try {
      const dateMillis = parseStatementDate(cell(raw, "date"), dayFirst); if (dateMillis === null) fail("Invalid date. Check the date column and day/month order.");
      const currency = cell(raw, "currency"); if (currency && !/^(?:INR|₹|Rs\.?)$/i.test(currency)) fail("This row is not in INR.");
      const warnings = []; let confidence = "HIGH", amount, isCredit;
      const debit = parseImportAmount(cell(raw, "debit")), credit = parseImportAmount(cell(raw, "credit"));
      if (Math.abs(debit || 0) > 0 && Math.abs(credit || 0) > 0) fail("Both debit and credit have amounts. Choose the correct column or fix this row.");
      if (Math.abs(debit || 0) > 0 || Math.abs(credit || 0) > 0) { isCredit = Math.abs(credit || 0) > 0; amount = Math.abs(isCredit ? credit : debit); }
      else {
        const value = parseImportAmount(cell(raw, "amount")); if (!value) fail("No non-zero transaction amount was found."); amount = Math.abs(value);
        const flag = cell(raw, "drCr").toLowerCase(), rawAmount = cell(raw, "amount");
        if (/^(?:cr|credit)/.test(flag) || flag === "c" || /income|deposit/.test(flag)) isCredit = true;
        else if (/^(?:dr|debit)/.test(flag) || flag === "d" || /expense|withdraw/.test(flag)) isCredit = false;
        else if (flag) fail(`Unknown debit/credit marker: ${flag.slice(0, 30)}.`);
        else if (/cr\.?$/i.test(rawAmount)) isCredit = true;
        else if (/dr\.?$/i.test(rawAmount)) isCredit = false;
        else { isCredit = value > 0 && signed; if (!signed) { confidence = "LOW"; warnings.push("Direction assumed to be money out. Confirm it or change the direction."); } }
      }
      if (!description) { confidence = "LOW"; warnings.push("No description was found. Add a recognizable merchant or description."); }
      const dm = /^(\d{1,2})[-/. ](\d{1,2})[-/. ]\d{2,4}$/.exec(cell(raw, "date"));
      if (dm && +dm[1] <= 12 && +dm[2] <= 12 && +dm[1] !== +dm[2]) { if (confidence === "HIGH") confidence = "MEDIUM"; warnings.push(`Date read ${dayFirst ? "day first" : "month first"}; check it.`); }
      const refNo = cell(raw, "ref") || /\b\d{10,18}\b/.exec(description)?.[0] || "";
      rows.push({ kind: "statement", index, dateMillis, description, amount, isCredit, balance: parseImportAmount(cell(raw, "balance")), category: cell(raw, "category"), refNo, confidence, warnings });
    } catch (error) { errors.push({ index, description: description.slice(0, 160), message: error.message }); }
  }
  return { rows, errors, skipped };
}

const JUNK = new Set("upi dr cr imps neft rtgs pos ecom atm nfs ach nach inb mob ib bil billpay payment transfer trf to from by ref txn p2a p2m yesb icic hdfc sbin utib kkbk paytm ybl okaxis oksbi okhdfcbank okicici axl ibl".split(" "));
const titleWords = (name, count = 4) => name.trim().split(/\s+/).slice(0, count).map((w) => w.length <= 3 && /^[A-Z]+$/.test(w) ? w : w.slice(0, 1).toUpperCase() + w.slice(1).toLowerCase()).join(" ").slice(0, 40);
export function statementMerchant(description) {
  const parts = String(description).split(/[/|*\\:-]+|\s{2,}/).map((p) => p.trim()).filter(Boolean);
  const name = parts.find((p) => (p.match(/\p{L}/gu) || []).length >= 3 && !JUNK.has(p.toLowerCase()) && !p.includes("@") && (p.match(/\d/g) || []).length * 2 < p.length) || description;
  return titleWords(name);
}
const CARD_PAYMENT = /credit ?card (?:bill )?pay|cc ?(?:bill )?pay|card bill|payment received|thank you for (?:your )?payment|bbps.*credit card|autopay.*card/i;
const SELF_TRANSFER = /self transfer|to self|own account|transfer to .{0,20}(?:savings|a\/c)|sweep|fd booking|rd installment/i;
const ATM = /\batm\b|cash withdrawal|nfs\/|cwdr|atw/i;
const REFUND = /\b(?:refund(?:ed)?|revers(?:ed|al)|chargeback)\b/i;
const CATEGORY_WORDS = [
  ["Dining", "swiggy|zomato|restaurant|cafe|domino|pizza|mcdonald|kfc|starbucks|burger|eatsure|food"],
  ["Groceries", "bigbasket|blinkit|zepto|grofers|dmart|instamart|grocery|jiomart|supermarket|mart|kirana|milk|dairy"],
  ["Fuel", "petrol|fuel|hpcl|iocl|bpcl|indian oil|shell|filling station|hp pay"],
  ["Transport", "uber|ola|rapido|metro|irctc|fastag|redbus|parking|toll"],
  ["Shopping", "amazon|flipkart|myntra|ajio|nykaa|meesho|tatacliq|croma|reliance digital|decathlon|lifestyle"],
  ["Utilities", "electricity|bescom|bses|tata power|airtel|jio|vodafone|broadband|recharge|dth|tata play|gas|water bill|postpaid|bbps"],
  ["Health", "pharmacy|apollo|medplus|1mg|pharmeasy|hospital|clinic|diagnostic|lab|netmeds|health"],
  ["Entertainment", "netflix|hotstar|prime video|spotify|bookmyshow|pvr|inox|youtube|sonyliv|zee5"],
  ["Education", "school|college|university|fees|udemy|byju|coursera|tuition"], ["Rent", "rent|nobroker|nestaway"],
  ["Insurance", "insurance|lic |policy|premium|policybazaar"], ["EMI", "emi|loan|bajaj finserv|home credit"], ["Salary", "salary|sal cr|payroll"]
];
export const IMPORT_CATEGORIES = Object.freeze([...CATEGORY_WORDS.map(([c]) => c), "Other"]);
export function guessImportCategory(text) { const value = s(text).toLowerCase(); return CATEGORY_WORDS.find(([, words]) => words.split("|").some((word) => value.includes(word)))?.[0] || "Other"; }
export function statementRowKey(row, target) { return `stmt-${target?.id || "none"}-${Math.floor(row.dateMillis / DAY)}-${Number(row.amount).toFixed(2)}-${row.isCredit ? "c" : "d"}-${s(row.description).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").slice(0, 24)}`; }
export function statementEntry(row, target, allItems, category) {
  const items = allItems.filter(live), isCard = target?.type === "card", merchant = statementMerchant(row.description);
  const cash = items.find((i) => i.type === "account" && ["Cash", "Wallet"].includes(i.category));
  const data = { amountInr: row.amount, dateMillis: row.dateMillis, merchant, refNo: row.refNo || "", isPaid: true, isDeleted: false, notes: `From statement: ${row.description.slice(0, 120)}` };
  const account = () => { if (target && !isCard) Object.assign(data, { accountId: target.id, account: target.title || "" }); };
  if (isCard && row.isCredit && CARD_PAYMENT.test(row.description)) Object.assign(data, { type: "CARD_PAYMENT", title: `${target.title} payment`, category: "Credit card", cardId: target.id, card: target.title });
  else if (isCard) {
    Object.assign(data, { type: row.isCredit ? "INCOME" : "EXPENSE", title: merchant || (row.isCredit ? "Refund" : "Card purchase"), category, paymentMethod: "Credit card", cardKind: "credit", cardId: target.id, card: target.title });
    if (row.isCredit) data.notExpense = true; if (row.isCredit && REFUND.test(row.description)) data.isRefund = true;
  } else if (!row.isCredit && CARD_PAYMENT.test(row.description)) {
    Object.assign(data, { type: "CARD_PAYMENT", category: "Credit card" }); account();
    const card = items.find((i) => i.type === "card" && s(i.last4).length === 4 && row.description.includes(i.last4));
    data.title = `${card?.title || "Credit card"} payment`; if (card) Object.assign(data, { cardId: card.id, card: card.title });
  } else if (SELF_TRANSFER.test(row.description)) {
    Object.assign(data, { type: "TRANSFER", title: merchant || "Own transfer", category: "Transfer" });
    if (row.isCredit && target) Object.assign(data, { toAccountId: target.id, toAccount: target.title }); else account();
  } else if (!row.isCredit && ATM.test(row.description) && cash && cash.id !== target?.id) {
    Object.assign(data, { type: "TRANSFER", title: "ATM cash", category: "Transfer", toAccountId: cash.id, toAccount: cash.title }); account();
  } else {
    const desc = row.description.toLowerCase();
    Object.assign(data, { type: row.isCredit ? "INCOME" : "EXPENSE", title: merchant || (row.isCredit ? "Money received" : "Payment"), category, card: "None",
      paymentMethod: desc.includes("upi") ? "UPI" : /neft|imps|rtgs|netbanking|net banking/.test(desc) ? "Net banking" : desc.includes("atm") ? "Cash" : /pos|debit card/.test(desc) ? "Debit card" : "Other" });
    if (row.isCredit && REFUND.test(row.description)) Object.assign(data, { isRefund: true, notExpense: true }); account();
  }
  return data;
}

const BANKS = [["HDFC", "HDFC Bank"], ["ICICI", "ICICI Bank"], ["SBI", "SBI"], ["AXIS", "Axis Bank"], ["KOTAK", "Kotak Bank"], ["PNB", "PNB"], ["BOB", "Bank of Baroda"], ["BARODA", "Bank of Baroda"], ["YES", "Yes Bank"], ["IDFC", "IDFC First Bank"], ["INDUS", "IndusInd Bank"], ["CANARA", "Canara Bank"], ["CANBNK", "Canara Bank"], ["UNION", "Union Bank"], ["AMEX", "American Express"], ["SCB", "Standard Chartered"], ["STANCHART", "Standard Chartered"], ["RBL", "RBL Bank"], ["AUBANK", "AU Bank"], ["FEDERAL", "Federal Bank"], ["FEDBNK", "Federal Bank"], ["ONECARD", "OneCard"], ["HSBC", "HSBC"]];
const SMS_AMOUNT = /(?:rs\.?|inr|₹)\s*[:.]?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
const SMS_DEBIT = /\b(debited|spent|paid|purchase|withdrawn|withdrawal|sent|debit|charged|deducted|used at|used for|txn of|transaction of)\b/i;
const SMS_CREDIT = /\b(credited|received|deposited|refund(?:ed)?|reversed|credit of)\b/i;
const SMS_SKIP = /\botp\b|one.time.password|verification code|\boffer\b|cashback up ?to|you have won|pre.?approved|apply now|\bis due\b|due (?:on|by|date)|minimum (?:amount )?due|total (?:amount )?due|bill (?:is )?generated|statement (?:is|for|generated)|requested money|collect request|will be debited|is scheduled|reminder|e-?mandate|autopay (?:set|registered)|has requested|failed|declined|unsuccessful|not processed/i;
const SMS_TRANSFER = /payment (?:of .{0,25})?(?:has been )?received (?:towards|on|for) your .{0,25}card|towards your credit card|credit card (?:bill )?payment|card bill paid|to your own|self transfer|own account/i;
const SMS_CARDPAY = /payment (?:of .{0,25})?(?:has been )?received (?:towards|on|for) your .{0,25}card|towards your (?:.{0,20})?credit card|credit card (?:bill )?payment|card bill paid|paid towards (?:your )?.{0,20}card|cc bill|bill ?desk.{0,20}credit card/i;
const SMS_LAST4 = /(?:a\/c|ac|acct|account|card|cc)\s*(?:no\.?|number)?\s*(?:ending\s*(?:with|in)?)?\s*[:\-]?\s*[xX*•.]*\s*([0-9]{4})\b/i;
const SMS_REF = /\b(?:upi\s*ref(?:erence)?(?:\s*no)?|ref(?:erence)?\s*(?:no|number|id)?|rrn|utr|txn\s*(?:id|no))\s*[:.#-]?\s*([0-9]{6,18}|[A-Z0-9]{10,22})\b/i;
const SMS_VPA = /\b(?:vpa|upi id|to)\s*:?\s*([a-z0-9.\-_]{2,}@[a-z]{2,})/i;
function smsMerchant(text, amountEnd, isCredit) {
  const looksLike = (name) => {
    const x = name.trim().toLowerCase();
    return x.length >= 3 && (x.match(/\p{L}/gu) || []).length >= 3 && !["your", "a/c", "account", "card", "bank", "the ", "rs", "inr", "available", "limit", "balance", "xx", "dispute", "call", "customer", "not you", "help", "ref", "neft", "imps", "rtgs", "upi", "transaction"].some((v) => x.startsWith(v));
  };
  const tidy = (name) => titleWords(name.replace(/^[.\-* ]+|[.\-* ]+$/g, ""), 5);
  if (isCredit) { const m = [...text.matchAll(/\bfrom\s+([A-Za-z0-9&.'*\- ]{3,40}?)(?=\s+(?:on|via|ref|upi|using|avl|avail|txn|to|is|was|dated|with)\b|[.,;:(]|$)/gi)].find((m) => looksLike(m[1])); if (m) return tidy(m[1]); }
  else { const m = /[;,]\s*([A-Za-z0-9&.'\- ]{3,40}?)\s+credited/i.exec(text); if (m && looksLike(m[1])) return tidy(m[1]); }
  const vpa = SMS_VPA.exec(text)?.[1].split("@")[0]; if (vpa && /[a-z]/i.test(vpa)) return tidy(vpa.replace(/[.\-_]/g, " "));
  for (const rx of [/\b(?:at|to|towards|for|in favour of|@)\s+([A-Za-z0-9&.'*\- ]{3,40}?)(?=\s+(?:on|via|ref|upi|using|avl|avail|txn|by|from|at|is|was|for|dated|with)\b|[.,;:(]|$)/gi, /\binfo[:\s]+([A-Za-z0-9&.*\- ]{3,40})/gi]) {
    const matches = [...text.matchAll(rx)].filter((m) => looksLike(m[1])), match = matches.find((m) => m.index >= amountEnd - 40) || matches[0]; if (match) return tidy(match[1]);
  }
  return "";
}
/** Exact SmsText.keyOf signed-Long wrapping; stable across paste dates/devices. */
export function sharedSmsKey(message) {
  const normalized = String(message).toLowerCase().replace(/\s+/g, " ").trim(); let hash = 1125899906842597n;
  for (let i = 0; i < normalized.length; i++) hash = BigInt.asIntN(64, hash * 31n + BigInt(normalized.charCodeAt(i)));
  return `shared-${BigInt.asUintN(64, hash).toString(16)}`;
}
export function parseTransactionSms(raw, dateMillis, sender = "SHARED") {
  const text = String(raw).replace(/\s+/g, " ").trim();
  if (text.length < 15 || SMS_SKIP.test(text) || foreignCurrency(text)) return null;
  const amountMatch = SMS_AMOUNT.exec(text); if (!amountMatch) return null;
  let amount; try { amount = parseImportAmount(amountMatch[1]); } catch { return null; }
  if (!(amount > 0) || !Number.isFinite(dateMillis)) return null;
  const debit = SMS_DEBIT.exec(text), credit = SMS_CREDIT.exec(text); if (!debit && !credit) return null;
  const isCredit = credit !== null && (!debit || credit.index < debit.index), lower = text.toLowerCase();
  const isCardPayment = SMS_CARDPAY.test(text), isTransfer = isCardPayment || SMS_TRANSFER.test(text), last4Match = SMS_LAST4.exec(text), last4 = last4Match?.[1] || "";
  let instrument = "";
  if (last4Match) { const before = text.slice(Math.max(0, last4Match.index - 20), last4Match.index + Math.min(12, last4Match[0].length)).toLowerCase(); instrument = /\b(?:a\/c|ac|acct|account)\b/.test(before) ? "account" : before.includes("debit card") ? "debit" : before.includes("credit card") || /\bcc\b/.test(before) ? "credit" : ""; }
  const method = /fastag|\bnetc\b|\btoll\b/.test(lower) ? "FASTag" : /\b(?:simpl|lazypay|pay ?later|postpaid)\b/.test(lower) ? "Pay later"
    : /\b(?:e-?mandate|auto ?pay(?:ment)?|auto-?debit|standing instruction|nach|ecs)\b/.test(lower) ? "Auto-debit"
      : /upi|vpa/.test(lower) || SMS_VPA.test(text) ? "UPI" : /credit card|\bcc\b/.test(lower) ? "Credit card"
        : /debit card|atm/.test(lower) ? (lower.includes("withdraw") ? "Cash" : "Debit card") : lower.includes("card") && !isCredit ? "Credit card"
          : /neft|imps|rtgs|net banking|netbanking/.test(lower) ? "Net banking" : /wallet|\b(?:mobikwik|freecharge|amazon pay balance|paytm balance)\b/.test(lower) ? "Wallet"
            : /cheque|\bchq\b/.test(lower) ? "Cheque" : /\bemi\b/.test(lower) ? "EMI" : "Other";
  const merchant = smsMerchant(text, amountMatch.index + amountMatch[0].length - 1, isCredit), refNo = SMS_REF.exec(text)?.[1] || "";
  const code = sender.toUpperCase().replace(/^[^-]*-/, ""), upper = text.toUpperCase();
  const bank = BANKS.find(([c]) => code.includes(c))?.[1] || BANKS.find(([c, name]) => upper.includes(name.toUpperCase()) || new RegExp(`\\b${c}\\b`).test(upper))?.[1] || "";
  const balance = /(?:avl\.?|avail(?:able)?)\s*(?:bal(?:ance)?|bal\.?)\s*(?:is|:)?\s*(?:rs\.?|inr|₹)?\s*[:.]?\s*(-?[0-9][0-9,]*(?:\.[0-9]{1,2})?)/i.exec(text)?.[1];
  const available = /(?:avl\.?|avail(?:able)?)\s*(?:lmt|limit|credit limit|cr\.? limit)\s*(?:is|:)?\s*(?:rs\.?|inr|₹)?\s*[:.]?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i.exec(text)?.[1];
  const score = (/\b(?:debited|credited|spent|withdrawn|deposited|received)\b/i.test(text) ? 2 : 1) + (last4 ? 2 : 0) + (refNo ? 1 : 0) + (bank ? 1 : 0) + (merchant ? 1 : 0);
  return { kind: "sms", key: sharedSmsKey(raw), source: "SMS", sender, dateMillis, amount, isCredit, merchant, last4, method, category: isTransfer ? "Other" : guessImportCategory(`${merchant} ${lower}`),
    isTransfer, isCardPayment, balance: balance ? Number(balance.replaceAll(",", "")) : null, availableLimit: available ? Number(available.replaceAll(",", "")) : null,
    refNo, bank, confidence: score >= 5 ? "HIGH" : score >= 3 ? "MEDIUM" : "LOW", isRefund: isCredit && !isTransfer && REFUND.test(text), instrument,
    warnings: ["The date starts at the date you chose for this paste. Review the transaction date before saving."] };
}
export function parsePastedSms(text, receivedAt) {
  if (typeof text !== "string" || text.length > IMPORT_LIMITS.smsChars) fail(`Paste at most ${IMPORT_LIMITS.smsChars.toLocaleString()} characters.`);
  if (!Number.isFinite(receivedAt)) fail("Choose the received date for these messages.");
  const normalized = text.replace(/\r\n?/g, "\n"), blocks = normalized.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const messages = [...new Set(blocks.flatMap((block) => { const lines = block.split("\n").map((l) => l.trim()).filter(Boolean); return lines.length > 1 && lines.every((l) => l.length >= 25 && parseTransactionSms(l, receivedAt)) ? lines : [block]; }))];
  if (messages.length > IMPORT_LIMITS.rows) fail(`Paste at most ${IMPORT_LIMITS.rows} messages.`);
  const rows = [], errors = [];
  messages.forEach((message, index) => { const row = parseTransactionSms(message, receivedAt - index * 60000); if (row) rows.push({ ...row, index }); else errors.push({ index, description: "Message not imported", message: "No supported transaction found. OTPs, promotions, failed payments, bill reminders and renewal alerts are skipped." }); });
  return { rows, errors, skipped: 0 };
}

/** Native entryFor with an explicitly reviewed same-space instrument. */
export function smsEntry(txn, target, items, category) {
  const same = items.filter(live), match = (type, last4) => last4 ? same.find((i) => i.type === type && i.last4 === last4) : null;
  const credit = target?.type === "card" ? target : target ? match("card", txn.last4) : null;
  const debit = target ? match("debit_card", txn.last4) : null;
  const account = target?.type === "account" ? target : debit ? same.find((i) => i.type === "account" && (debit.accountId ? i.id === debit.accountId : i.title === debit.account)) : null;
  const type = txn.isCardPayment ? "CARD_PAYMENT" : txn.isTransfer ? "TRANSFER" : txn.isCredit ? "INCOME" : "EXPENSE";
  const data = { type, amountInr: txn.amount, dateMillis: txn.dateMillis, merchant: txn.merchant || "", refNo: txn.refNo || "", last4: txn.last4 || "", confidence: txn.confidence,
    isPaid: true, isDeleted: false, notes: `Added from bank SMS${txn.last4 ? ` (ending ${txn.last4})` : ""}` };
  if (txn.isRefund) Object.assign(data, { isRefund: true, notExpense: true });
  if (type === "CARD_PAYMENT") {
    const bankCards = target && txn.bank ? same.filter((i) => i.type === "card" && `${i.bank || ""} ${i.title || ""}`.toLowerCase().includes(txn.bank.split(" ")[0].toLowerCase())) : [];
    const card = credit || (bankCards.length === 1 ? bankCards[0] : null);
    Object.assign(data, { title: `${card?.title || txn.bank || "Credit card"} payment`, category: "Credit card" });
    if (card) Object.assign(data, { cardId: card.id, card: card.title }); if (account) Object.assign(data, { accountId: account.id, account: account.title });
  } else if (type === "TRANSFER") {
    Object.assign(data, { title: txn.merchant || (txn.isCredit ? "Money in (own transfer)" : "Own transfer"), category: "Transfer" });
    if (account) Object.assign(data, txn.isCredit ? { toAccountId: account.id, toAccount: account.title } : { accountId: account.id, account: account.title });
  } else {
    Object.assign(data, { title: txn.merchant || (txn.isCredit ? "Money received" : "Payment"), category });
    if (credit) { Object.assign(data, { paymentMethod: "Credit card", card: credit.title, cardId: credit.id, cardKind: "credit" }); if (txn.isCredit) data.notExpense = true; }
    else if (debit) { Object.assign(data, { paymentMethod: "Debit card", card: debit.title, cardId: debit.id, cardKind: "debit" }); if (account) Object.assign(data, { accountId: account.id, account: account.title }); }
    else { Object.assign(data, { paymentMethod: txn.method || "Other", card: "None" }); if (txn.method === "Credit card") data.cardKind = "credit"; if (account) Object.assign(data, { accountId: account.id, account: account.title }); }
  }
  return data;
}
const merchantKey = (value) => s(value).toLowerCase().replace(/upi|pos|ecom|neft|imps|vpa|ref|txn|payment|paid|to|at|via/g, " ").replace(/[^\p{L}]/gu, "").slice(0, 12);
/** Native duplicate heuristic, with an additional privacy boundary. */
export function sameImportedTransaction(a, b) {
  if (!!a._private !== !!b._private || a.id && a.id === b.id) return false;
  const type = (r) => (s(r.type) || "EXPENSE").toUpperCase();
  if (!Number.isFinite(Number(a.amountInr)) || !Number.isFinite(Number(b.amountInr))) return false;
  if ((type(a) === "INCOME") !== (type(b) === "INCOME") || Math.abs(Math.round(a.amountInr * 100) - Math.round(b.amountInr * 100)) > 50 || !Number.isFinite(a.dateMillis) || !Number.isFinite(b.dateMillis) || Math.abs(a.dateMillis - b.dateMillis) > DAY * 1.5) return false;
  if (type(a) === "CARD_PAYMENT" && type(b) === "CARD_PAYMENT") { const ca = (a.cardId || a.card || "").replace(/^None$/, ""), cb = (b.cardId || b.card || "").replace(/^None$/, ""); return !ca || !cb || ca === cb; }
  if (a.refNo && b.refNo) return a.refNo === b.refNo;
  if (a.last4 && b.last4 && a.last4 !== b.last4) return false;
  const ma = merchantKey(a.merchant || a.title), mb = merchantKey(b.merchant || b.title);
  if (!ma || !mb) return !!a.last4 && a.last4 === b.last4;
  return ma.startsWith(mb.slice(0, 5)) || mb.startsWith(ma.slice(0, 5)) || !!a.last4 && a.last4 === b.last4;
}
const RULE_NOISE = new Set("upi pos ecom neft imps rtgs vpa ref refno txn txnid payment paid pay to at via from by for the and of order purchase india in pvt ltd private limited llp www com co online debit credit card sent received transfer bill".split(" "));
const ruleWords = (name) => s(name).split("@")[0].toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 2 && !RULE_NOISE.has(w)).slice(0, 4);
function rememberedCategory(merchant, items) {
  const words = ruleWords(merchant); if (!words.length) return null;
  const matches = items.filter((i) => i.type === "merchant_rule" && live(i) && s(i.category)).map((i) => ({ ...i, words: ruleWords(i.merchant) })).filter((i) => i.words.length && words[0].length >= 3 && words[0] === i.words[0] && (words.length < i.words.length ? words : i.words).every((word, index) => word === (words.length < i.words.length ? i.words : words)[index]));
  const exact = matches.filter((i) => i.words.length <= words.length).sort((a, b) => b.words.length - a.words.length); if (exact.length) return exact[0].category;
  const categories = [...new Set(matches.map((i) => i.category))]; return categories.length === 1 ? categories[0] : null;
}
// Two independently seeded 64-bit hashes keep IDs short; collisions still fail
// closed by checking the original native sourceKey before any write.
export function importDocumentId(sourceKey) {
  let a = 14695981039346656037n, b = 7809847782465536322n;
  for (let i = 0; i < sourceKey.length; i++) { const code = BigInt(sourceKey.charCodeAt(i)); a = BigInt.asUintN(64, (a ^ code) * 1099511628211n); b = BigInt.asUintN(64, (b ^ code) * 14029467366897019727n); }
  return `web_import_${a.toString(16).padStart(16, "0")}${b.toString(16).padStart(16, "0")}`;
}
export const importAccountSignature = (row) => row ? JSON.stringify([row.id, !!row._private, row.type, row.title || "", row.last4 || ""]) : "unlinked";
function context(input, state) {
  if (!state.user?.uid) fail("Sign in before reviewing an import.");
  if (typeof input.private !== "boolean") fail("Choose Personal or Family before reviewing the import.");
  if (!input.private && !state.familyId) fail("Select a family before importing shared transactions.");
  const items = (state.items || []).filter((i) => !!i._private === input.private && live(i));
  const target = input.targetId ? items.find((i) => i.id === input.targetId && ["account", "card"].includes(i.type)) : null;
  if (input.targetId && (!safeId(input.targetId) || !target)) fail("The chosen account or card is unavailable in this space. Choose it again.");
  if (!target && input.unlinked !== true) fail("Choose an account/card, or explicitly choose an unlinked import.");
  if (input.targetSignature && input.targetSignature !== importAccountSignature(target)) fail("The chosen account or card changed. Review the import again.");
  return { items, target, privateScope: input.private };
}
function validImportRow(row) {
  if (!row || !["statement", "sms"].includes(row.kind) || !Number.isInteger(row.index) || row.index < 0) fail("The import row is invalid. Review the source again.");
  if (!Number.isFinite(row.dateMillis) || !Number.isFinite(new Date(row.dateMillis).getTime()) || new Date(row.dateMillis).getFullYear() < 1990 || new Date(row.dateMillis).getFullYear() > 2100) fail("Choose a valid transaction date.");
  if (!Number.isFinite(row.amount) || row.amount <= 0 || row.amount > IMPORT_LIMITS.amount || Math.abs(row.amount * 100 - Math.round(row.amount * 100)) > 0.00001) fail("Choose a valid positive INR amount with at most two decimals.");
  if (typeof row.isCredit !== "boolean" || !["HIGH", "MEDIUM", "LOW"].includes(row.confidence)) fail("Review the transaction direction and confidence.");
  for (const key of ["description", "merchant", "category", "refNo", "last4", "key"]) if (row[key] != null && (typeof row[key] !== "string" || row[key].length > IMPORT_LIMITS.cell)) fail("An import field is invalid or too long.");
  if (row.categoryOverride != null && (typeof row.categoryOverride !== "string" || row.categoryOverride.length > 80)) fail("Use a category of at most 80 characters.");
  if (row.warnings != null && (!Array.isArray(row.warnings) || row.warnings.length > 10 || row.warnings.some((w) => typeof w !== "string" || w.length > 500))) fail("Invalid import review notes.");
  if (row.kind === "statement" && !s(row.description).trim()) fail("Add a description for this transaction.");
  if (row.kind === "sms" && !/^shared-[a-f0-9]{1,16}$/.test(row.key || "")) fail("This pasted message has no valid source key.");
  for (const key of ["balance", "availableLimit"]) if (row[key] != null && (!Number.isFinite(row[key]) || Math.abs(row[key]) > IMPORT_LIMITS.amount)) fail("A reported balance is outside the supported range.");
}
export function buildImportPreview(input, state) {
  const { items, target, privateScope } = context(input, state);
  if (!Array.isArray(input.rows) || input.rows.length > IMPORT_LIMITS.rows) fail(`Review at most ${IMPORT_LIMITS.rows} rows at once.`);
  const expenses = (state.expenses || []).filter((r) => !!r._private === privateScope), prior = [], rows = [];
  for (const row of input.rows) {
    let error = ""; try { validImportRow(row); } catch (e) { error = e.message; }
    if (error) { rows.push({ row, index: row.index, error, selectedDefault: false, duplicates: [] }); continue; }
    const merchant = row.kind === "statement" ? statementMerchant(row.description) : row.merchant;
    const category = row.categoryOverride || rememberedCategory(merchant, state.items || []) || (!/^(?:income|expense|others|uncategorised|uncategorized)$/i.test(row.category || "") && row.category) || guessImportCategory(row.description || merchant);
    const data = row.kind === "statement" ? statementEntry(row, target, input.unlinked ? [] : items, category) : smsEntry(row, target, items, category);
    const sourceKey = row.kind === "statement" ? statementRowKey(row, target) : row.key, id = importDocumentId(sourceKey), candidate = { ...data, id, _private: privateScope };
    const ownId = expenses.find((r) => r.id === id); if (ownId && ownId.sourceKey !== sourceKey) fail("An import identifier is already in use. No existing entry will be overwritten.");
    const exact = expenses.find((r) => r.id === id || r.sourceKey === sourceKey), repeated = prior.find((p) => p.sourceKey === sourceKey);
    const duplicates = expenses.filter((r) => live(r) && r.sourceKey !== sourceKey && sameImportedTransaction(candidate, r)).map((r) => ({ key: `saved:${r.id}`, id: r.id, title: r.title || r.merchant || "Saved transaction" }));
    for (const p of prior) if (p.sourceKey !== sourceKey && sameImportedTransaction(candidate, p.candidate)) duplicates.push({ key: `import:${p.id}`, title: p.data.title, index: p.index });
    const warnings = [...(row.warnings || [])];
    if (row.kind === "sms" && target?.last4 && row.last4 && target.last4 !== row.last4) { error = `Message ending ${row.last4} does not match the chosen account/card ending ${target.last4}. Import it with its matching account or explicitly unlinked.`; }
    rows.push({ row, index: row.index, id, sourceKey, data, confidence: row.confidence, warnings, error, exact: exact ? { id: exact.id, deleted: !live(exact) } : null, repeated: !!repeated, duplicates,
      selectedDefault: !error && !exact && !repeated && !duplicates.length && row.confidence !== "LOW" });
    prior.push({ sourceKey, id, candidate, data, index: row.index });
  }
  return { rows, target, targetSignature: importAccountSignature(target), private: privateScope, total: rows.length, ready: rows.filter((r) => !r.error && !r.exact && !r.repeated).length };
}

/** Additive, non-overwriting transaction plan. Only reviewed rows are supplied. */
export function importPlan(intent, state) {
  if (!intent || intent.kind !== "import" || intent.confirmed !== true) fail("Review the import and confirm Save first.");
  if (intent.ownerUid !== state.user?.uid || String(intent.familyId || "") !== String(state.familyId || "")) fail("Your account or family changed. Start a new import in the current space.");
  if (!Array.isArray(intent.rows) || !intent.rows.length || intent.rows.length > IMPORT_LIMITS.batch) fail(`Select between 1 and ${IMPORT_LIMITS.batch} rows for each save.`);
  const preview = buildImportPreview(intent, state), reads = new Map(), mutations = [], now = state.now ?? Date.now();
  const reference = (collection, id) => ({ collection, id, private: intent.private });
  const read = (collection, id) => { if (!safeId(id)) fail("An import source has an invalid record identifier."); const r = reference(collection, id); reads.set(`${collection}:${id}`, r); return (state[collection] || []).find((row) => row.id === id && !!row._private === intent.private); };
  if (preview.target) read("items", preview.target.id);
  let skipped = 0;
  for (const item of preview.rows) {
    if (item.error) fail(`Row ${item.index + 1}: ${item.error}`);
    read("expenses", item.id);
    if (item.exact) { read("expenses", item.exact.id); skipped++; continue; }
    if (item.repeated) { skipped++; continue; }
    const allowed = intent.reviewedDuplicates?.[item.id] || [];
    if (!Array.isArray(allowed)) fail("Review possible duplicates before saving.");
    for (const duplicate of item.duplicates) { if (duplicate.id) read("expenses", duplicate.id); if (!allowed.includes(duplicate.key)) fail(`A possible duplicate of “${item.data.title}” needs review before saving.`); }
    if ((item.confidence === "LOW" || item.row.kind === "sms") && intent.reviewedUncertain !== true) fail("Check the transaction dates, amounts and uncertain readings before saving.");
    for (const field of ["accountId", "toAccountId", "cardId"]) if (item.data[field]) { const linked = read("items", item.data[field]); if (!linked || !live(linked) || !["account", "card", "debit_card"].includes(linked.type)) fail("A linked account or card changed. Review the import again."); }
    mutations.push({ ...reference("expenses", item.id), op: "set", createOnly: true, data: { ...item.data, sourceKey: item.sourceKey, memberUid: state.user.uid, memberName: state.user.name || state.user.displayName || "", createdAt: now } });
  }
  // Updating reported balances is a separate explicit preview choice. Only rows
  // selected for this save can influence a balance, never omitted file rows.
  if (intent.updateBalance === true && preview.target && mutations.length) {
    const target = preview.target, isCard = target.type === "card", key = isCard ? "availableLimit" : "balance";
    const newest = preview.rows.filter((i) => !i.error && i.row[key] != null).sort((a, b) => b.row.dateMillis - a.row.dateMillis || b.index - a.index)[0];
    const dateField = isCard ? "lastSeenAvailableAt" : "lastSeenBalanceAt", amountField = isCard ? "lastSeenAvailable" : "lastSeenBalance";
    if (newest && Number(target[dateField] || 0) < newest.row.dateMillis) {
      mutations.push({ ...reference("items", target.id), op: "update", recordType: target.type, data: { [amountField]: newest.row[key], [dateField]: newest.row.dateMillis, ...(!isCard ? { lastSeenBalanceFrom: newest.row.kind === "sms" ? "SMS" : "Statement" } : {}) } });
    }
  }
  const count = mutations.filter((m) => m.collection === "expenses").length;
  return { reads: [...reads.values()], mutations, result: `${count} transaction${count === 1 ? "" : "s"} imported${skipped ? `; ${skipped} already saved or repeated row${skipped === 1 ? "" : "s"} skipped` : ""}.`, alreadyRecorded: count === 0, imported: count, skipped };
}
export function withImportDocuments(state, documents) {
  const out = { ...state, items: [...(state.items || [])], expenses: [...(state.expenses || [])] };
  for (const document of documents) { if (!["items", "expenses"].includes(document.collection) || typeof document.private !== "boolean") fail("Invalid import source collection."); const rows = out[document.collection]; const at = rows.findIndex((r) => r.id === document.id && !!r._private === document.private); if (at >= 0) rows.splice(at, 1); if (document.data) rows.push({ ...document.data, id: document.id, _private: document.private }); }
  return out;
}

export function importOrigin(record) {
  const key = s(record.sourceKey).toLowerCase(), notes = s(record.notes).toLowerCase();
  return key.startsWith("sms") || notes.includes("bank sms") ? "SMS" : /^(?:email|gmail)/.test(key) || notes.includes("bank email") ? "Email" : /^(?:stmt|statement)/.test(key) ? "Statement" : key ? "Imported" : "Typed in";
}
const detailScore = (row) => (row.refNo ? 3 : 0) + (row.category && !/^(?:Other|None)$/i.test(row.category) ? 2 : 0) + (row.proofPhoto ? 2 : 0) + (Number(row.refundAmount) > 0 || row.refundOf ? 2 : 0) + (row.notes ? 1 : 0) + (row.subcategory && row.subcategory !== "None" ? 1 : 0) + (importOrigin(row) === "Typed in" ? 1 : 0);
/** Read-only native duplicate groups. Privacy is part of identity and matching. */
export function findImportedDuplicates(records, { maxComparisons = 1000000 } = {}) {
  const rows = records.filter((r) => live(r) && safeId(r.id) && Number.isFinite(r.dateMillis) && Number(r.amountInr) > 0).sort((a, b) => a.dateMillis - b.dateMillis);
  const parent = rows.map((_, i) => i), find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  let comparisons = 0, partial = false;
  outer: for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length && rows[j].dateMillis - rows[i].dateMillis <= DAY * 1.5; j++) {
    if (++comparisons > maxComparisons) { partial = true; break outer; }
    if (sameImportedTransaction(rows[i], rows[j])) parent[find(j)] = find(i);
  }
  const sets = new Map(); rows.forEach((row, i) => { const key = find(i); if (!sets.has(key)) sets.set(key, []); sets.get(key).push(row); });
  const groups = [...sets.values()].filter((g) => g.length > 1).map((records) => {
    const keep = [...records].sort((a, b) => detailScore(b) - detailScore(a) || (Number(a.createdAt) || a.dateMillis) - (Number(b.createdAt) || b.dateMillis))[0];
    const refs = records.map((r) => s(r.refNo).trim()).filter(Boolean), ends = records.map((r) => s(r.last4).trim()).filter(Boolean), shops = records.map((r) => merchantKey(r.merchant || r.title)).filter(Boolean), origins = [...new Set(records.map(importOrigin))];
    const sameRef = refs.length >= 2 && new Set(refs).size === 1, sameEnd = ends.length >= 2 && new Set(ends).size === 1, sameShop = shops.length >= 2 && shops.every((a) => shops.every((b) => a.startsWith(b.slice(0, 5)) || b.startsWith(a.slice(0, 5))));
    const hours = Math.floor(Math.max(...records.map((r) => Math.abs(r.dateMillis - keep.dateMillis))) / 3600000), exact = new Set(records.map((r) => JSON.stringify([Math.floor(r.dateMillis / 60000), s(r.title).trim().toLowerCase(), Math.round(Number(r.amountInr) * 100)]))).size === 1;
    const reasons = ["Same direction and amount within ₹0.50", hours < 1 ? "Recorded within the same hour" : `${hours} hours apart`], cautions = [];
    if (sameRef) reasons.push(`Same reference ending ${refs[0].slice(-6)}`); if (sameEnd) reasons.push(`Same card/account ending ${ends[0]}`); if (sameShop) reasons.push("Same shop or payee");
    if (origins.length > 1) reasons.push(`Sources: ${origins.join(" and ")}`);
    const allCardPayments = records.every((r) => String(r.type).toUpperCase() === "CARD_PAYMENT"); if (allCardPayments) reasons.push("A card payment can appear in both bank and card history"); if (exact && hours < 1) reasons.push("Same title and time");
    const people = new Set(records.map((r) => r.createdByUid || r.memberUid).filter(Boolean));
    if (origins.length === 1 && origins[0] === "Typed in" && people.size > 1) cautions.push("Added by different people; these could be separate purchases.");
    if (origins.length === 1 && origins[0] === "Typed in" && !exact && hours >= 1) cautions.push("Typed in at different times; check both payments.");
    if (new Set(refs).size > 1) cautions.push("The reference numbers differ.");
    if (new Set(records.map((r) => r.cardId || r.card && r.card !== "None" && r.card || r.accountId || r.account).filter(Boolean)).size > 1) cautions.push("The linked accounts or cards differ. Check the source statements.");
    const shop = shops[0];
    if (shop) { const months = new Set(rows.filter((r) => !!r._private === !!keep._private && !records.includes(r) && Math.round(Number(r.amountInr) * 100) === Math.round(Number(keep.amountInr) * 100) && [merchantKey(r.merchant || r.title)].some((key) => key && (key.startsWith(shop.slice(0, 5)) || shop.startsWith(key.slice(0, 5))))).map((r) => { const d = new Date(r.dateMillis); return `${d.getFullYear()}-${d.getMonth()}`; })); if (months.size >= 2) cautions.push("A recurring payment at this merchant; these may be separate bills."); }
    let high = sameRef || origins.length > 1 && (sameShop || sameEnd) || allCardPayments || exact && hours < 1; if (cautions.length && !sameRef) high = false;
    return { key: JSON.stringify([!!keep._private, records.map((r) => r.id).sort()]), records, keep, confidence: high ? "HIGH" : "MEDIUM", reasons, cautions, private: !!keep._private };
  }).sort((a, b) => (a.confidence === "HIGH" ? 0 : 1) - (b.confidence === "HIGH" ? 0 : 1) || b.keep.dateMillis - a.keep.dateMillis);
  return { groups, partial, scanned: rows.length };
}

/** Accuracy.kt checks rendered as review tasks; this never changes a record. */
export function importAccuracy(state) {
  const visible = (r) => live(r) && (!state.space || state.space === "all" || (state.space === "personal") === !!r._private);
  const items = (state.items || []).filter(visible), expenses = (state.expenses || []).filter(visible), issues = [];
  const add = (severity, title, detail, records, collection = "expenses") => { if (records.length) issues.push({ severity, title, detail, collection, records }); };
  const type = (r) => (r.type || "EXPENSE").toUpperCase(), spend = (r) => r.notExpense !== true && (type(r) === "EXPENSE" || ["BILL", "EMI"].includes(type(r)) && r.isPaid !== false);
  for (const privacy of [true, false]) {
    const local = items.filter((r) => !!r._private === privacy), transactions = expenses.filter((r) => !!r._private === privacy), accounts = local.filter((r) => r.type === "account"), cards = local.filter((r) => r.type === "card"), debit = local.filter((r) => r.type === "debit_card"), instruments = [...accounts, ...cards, ...debit];
    const noNumber = instruments.filter((r) => !s(r.last4)); add(2, `${noNumber.length} accounts/cards without their last four digits`, "Add the ending shown in your bank alerts to make account matching clearer.", noNumber, "items");
    const ends = new Map(); for (const row of instruments) if (s(row.last4).length === 4) { if (!ends.has(row.last4)) ends.set(row.last4, []); ends.get(row.last4).push(row); }
    for (const [last4, rows] of ends) if (rows.length > 1) add(2, `Ending ${last4} belongs to ${rows.length} saved instruments`, "These could be separate real instruments. Check the bank and account before linking an import.", rows, "items");
    for (const a of accounts) {
      if (!Number.isFinite(a.openingBalance) || !Number.isFinite(a.openingDateMillis)) add(1, `${a.title || "Account"}: opening balance is missing`, "Enter the account balance on a date you know to establish the starting point.", [a], "items");
      if (Number.isFinite(a.lastSeenBalance) && Number.isFinite(a.lastSeenBalanceAt)) {
        const app = accountBalance(a, transactions, debit, endOfDay(a.lastSeenBalanceAt)).balance, diff = Math.round((a.lastSeenBalance - app) * 100) / 100;
        if (Math.abs(diff) >= 1) add(1, `${a.title || "Account"}: bank balance differs by ₹${Math.abs(diff).toFixed(2)}`, `Last reported bank balance ₹${a.lastSeenBalance.toFixed(2)}; recorded balance ₹${app.toFixed(2)}. Review missing entries, duplicates and the opening balance.`, [a], "items");
      }
    }
    for (const c of cards) {
      const summary = cardStatus(c, transactions, state.now ?? Date.now());
      if (!(summary.limit > 0)) add(2, `${c.title || "Card"}: credit limit is missing`, "Set the limit to compare available credit with your bank alerts.", [c], "items");
      if (summary.limit > 0 && Number.isFinite(c.lastSeenAvailable) && Math.abs(Math.round((summary.limit - c.lastSeenAvailable - summary.outstanding) * 100)) >= 100) add(1, `${c.title || "Card"}: outstanding differs from the bank alert`, `Bank-reported used credit ₹${(summary.limit - c.lastSeenAvailable).toFixed(2)}; recorded outstanding ₹${summary.outstanding.toFixed(2)}. Compare the statement date and imported payments.`, [c], "items");
    }
    const unlinked = transactions.filter((r) => spend(r) && s(r.paymentMethod).toLowerCase() !== "cash" && !accounts.some((a) => touchesAccount(r, a, debit)) && !cards.some((c) => touchesCard(r, c)));
    if (accounts.length || cards.length) add(2, `${unlinked.length} spends without a linked account/card`, "These count as spending but do not change any linked balance. Check where each payment came from.", unlinked);
    const noDestination = transactions.filter((r) => type(r) === "TRANSFER" && !r.toAccountId && !r.toAccount); add(2, `${noDestination.length} transfers without a destination`, "Pick the destination account so the recorded transfer reaches both accounts.", noDestination);
    const cardBills = transactions.filter((r) => type(r) === "EXPENSE" && r.notExpense !== true && /credit ?card (?:bill|payment)|cc bill|card payment/i.test(`${r.title || ""} ${r.notes || ""}`)); add(1, `${cardBills.length} card bill payments counted as spending`, "Purchases already count as spending. Review these entries and classify bill settlement as Card payment.", cardBills);
    const possibleLinks = transactions.filter((r) => !r.cardId && !r.accountId && !r.toAccountId && (!r.card || r.card === "None") && !r.account && (r.last4 || /(?:ending|xx+|\*+|a\/c\s*(?:no\.?)?\s*x*|card\s*(?:no\.?)?\s*x*)\s*([0-9]{4})\b/i.exec(`${r.notes || ""} ${r.title || ""}`)?.[1])).filter((r) => { const end = r.last4 || /(?:ending|xx+|\*+|a\/c\s*(?:no\.?)?\s*x*|card\s*(?:no\.?)?\s*x*)\s*([0-9]{4})\b/i.exec(`${r.notes || ""} ${r.title || ""}`)?.[1]; return instruments.some((i) => i.last4 === end); });
    add(1, `${possibleLinks.length} entries mention a saved account/card ending`, "Open each entry and confirm its matching instrument. Matching last digits alone can be ambiguous.", possibleLinks);
    const uncategorized = transactions.filter((r) => spend(r) && (!r.category || r.category === "Other")); if (uncategorized.length >= 5) add(3, `${uncategorized.length} spends need a category`, "Categorize these entries to improve reports and budgets.", uncategorized);
  }
  const duplicates = findImportedDuplicates(expenses);
  return { issues: issues.sort((a, b) => a.severity - b.severity), duplicates: duplicates.groups, partial: duplicates.partial, scanned: expenses.length };
}
