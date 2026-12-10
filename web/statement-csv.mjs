import { hasRefundLink, isPosted } from "./finance-tools.mjs";

export const statementLimit = 200;

function readCsv(text) {
  const rows = [];
  let row = [], field = "", state = "plain";
  const finishField = () => { row.push(field); field = ""; state = "plain"; };
  const finishRow = () => {
    finishField();
    if (row.some((cell) => cell.trim())) rows.push(row);
    row = [];
    if (rows.length > statementLimit + 1) throw new Error("Split the file into batches of at most 200 transactions.");
  };
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (state === "quoted") {
      if (char === '"') {
        if (input[i + 1] === '"') { field += '"'; i++; }
        else state = "closed";
      } else field += char;
    } else if (char === ",") finishField();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      finishRow();
    } else if (char === '"' && state === "plain" && !field) state = "quoted";
    else if (char === '"' || state === "closed") throw new Error("The CSV contains a malformed quoted field.");
    else field += char;
  }
  if (state === "quoted") throw new Error("The CSV ends inside a quoted field.");
  if (field || row.length || state === "closed") finishRow();
  return rows;
}

function dateValue(value) {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const local = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!iso && !local) return null;
  const day = Number(iso?.[3] ?? local[1]);
  const month = Number(iso?.[2] ?? local[2]);
  const year = Number(iso?.[1] ?? local[3]);
  if (year < 1900 || year > 9999) return null;
  const timestamp = new Date(Date.UTC(year, month - 1, day));
  if (timestamp.getUTCFullYear() !== year || timestamp.getUTCMonth() !== month - 1 || timestamp.getUTCDate() !== day) return null;
  return timestamp.toISOString().slice(0, 10);
}

function amountMinor(value) {
  if (!value) return 0;
  const match = /^(\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) return null;
  const minor = Number(match[1].replaceAll(",", "")) * 100 + Number((match[2] || "").padEnd(2, "0"));
  // The shared Android/web record stores rupees as a number. Reject amounts whose paise
  // would change when that value is written and read back.
  return Number.isSafeInteger(minor) && Math.round((minor / 100) * 100) === minor ? minor : null;
}

function balanceMinor(value) {
  if (!value) return null;
  const negative = value.startsWith("-");
  const minor = amountMinor(negative ? value.slice(1) : value);
  if (minor === null || value === "-") return undefined;
  return negative ? -minor : minor;
}

export function statementBalance(rows) {
  const reported = rows.filter(row => !row.error && Number.isSafeInteger(row.balanceMinor));
  const date = reported.reduce((latest, row) => row.day > latest ? row.day : latest, "");
  const distinct = new Set(reported.filter(row => row.day === date).map(row => row.balanceMinor));
  return distinct.size === 1 ? { day: date, amount: [...distinct][0] / 100 } : null;
}

export function parseStatementCsv(text) {
  const [header, ...rows] = readCsv(text);
  const columns = (header || []).map((cell) => cell.trim().toLowerCase());
  const find = (...names) => columns.findIndex((name) => names.includes(name));
  const date = find("date", "transaction date", "posting date");
  const title = find("description", "narration", "particulars");
  const debit = find("debit", "debit amount", "withdrawal");
  const credit = find("credit", "credit amount", "deposit");
  const reference = find("reference", "reference number");
  const balance = find("balance", "running balance", "account balance");
  if ([date, title, debit, credit].includes(-1)) throw new Error("Include Date, Description, Debit and Credit columns.");

  return rows.map((row, index) => {
    const number = index + 1;
    if (row.length !== columns.length) return { number, error: "Column count does not match the header." };
    const day = dateValue(row[date].trim()), description = row[title].trim();
    const outgoing = amountMinor(row[debit].trim()), incoming = amountMinor(row[credit].trim());
    const ref = reference < 0 ? "" : row[reference].trim();
    const reported = balance < 0 ? null : balanceMinor(row[balance].trim());
    if (!day) return { number, error: "Use a valid YYYY-MM-DD or DD/MM/YYYY date." };
    if (!description || description.length > 500 || ref.length > 200) return { number, error: "Check the description and reference length." };
    if (outgoing === null || incoming === null || (outgoing > 0) === (incoming > 0)) {
      return { number, error: "Enter a positive amount in either Debit or Credit." };
    }
    if (reported === undefined) return { number, error: "Check the reported balance." };
    return { number, day, title: description, merchant: statementMerchant(description), type: outgoing ? "EXPENSE" : "INCOME",
      minor: outgoing || incoming, reference: ref, balanceMinor: reported };
  });
}

export function statementSignature(day, title, type, minor) {
  return JSON.stringify([day, title.trim().replace(/\s+/g, " ").toLowerCase(), type, minor]);
}

async function digest(value) {
  const input = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", input);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function statementReferenceKey(value) {
  const reference = String(value || "").trim().toLowerCase();
  return reference.length >= 6 ? digest(reference) : "";
}

export async function statementId(row, occurrence = 1, source = "") {
  if (!Number.isInteger(occurrence) || occurrence < 1 || occurrence > statementLimit) throw new Error("Invalid statement occurrence.");
  const signature = statementSignature(row.day, row.title, row.type, row.minor);
  const key = await digest(JSON.stringify([source, signature, row.reference]));
  return "statement_" + key + (occurrence > 1 ? "_" + occurrence : "");
}

// Only a repeat of the same parsed file is an exact import match. Other statements
// may contain a second real payment with identical details, so those need review.
export async function statementRowsWithIds(rows) {
  const source = await digest(JSON.stringify(rows.filter((row) => !row.error).map((row) =>
    [statementSignature(row.day, row.title, row.type, row.minor), row.reference])));
  const counts = new Map();
  return Promise.all(rows.map(async (row) => {
    if (row.error) return row;
    const key = JSON.stringify([statementSignature(row.day, row.title, row.type, row.minor), row.reference]);
    const occurrence = (counts.get(key) || 0) + 1;
    counts.set(key, occurrence);
    return { ...row, id: await statementId(row, occurrence, source), referenceKey: await statementReferenceKey(row.reference) };
  }));
}

const merchantJunk = new Set(("upi dr cr imps neft rtgs pos ecom atm nfs ach nach inb mob ib bil billpay " +
  "payment transfer trf to from by ref txn p2a p2m yesb icic hdfc sbin utib kkkb paytm ybl okaxis oksbi okhdfcbank okicici axl ibl").split(" "));

// Match the merchant extraction used by Android's StatementParser without treating
// it as proof that two purchases are the same transaction.
function statementMerchant(value) {
  const text = String(value || "").trim();
  const parts = text.split(/[/|*\\:\-]+|\s{2,}/).map((part) => part.trim()).filter(Boolean);
  return parts.find((part) => (part.match(/\p{L}/gu) || []).length >= 3 &&
    !merchantJunk.has(part.toLowerCase()) && !part.includes("@") &&
    (part.match(/\d/g) || []).length * 2 < part.length) || text;
}
function merchantKey(value) {
  return statementMerchant(value).split(/\s+/).slice(0, 4).join(" ").toLowerCase().slice(0, 40).replace(/[^\p{L}\p{N}]/gu, "");
}

const statementRefund = /\b(refund(?:ed)?|revers(?:ed|al)|chargeback)\b/i;
const bankCardPayment = /\b(?:credit ?card (?:bill )?pay(?:ment|ments|ing)?\b|cc ?(?:bill )?pay(?:ment|ments|ing)?\b|card bill payment\b|bbps.*credit card\b|autopay.*credit card\b)/i;
const cardPaymentReceipt = /\b(?:payment received|thank you for (?:your )?payment)\b/i;

export function legacySettlementChange(record, narration, undo) {
  if (record.source !== "statement_csv" || record.hasStatementSource !== true || !isPosted(record) ||
      hasRefundLink(record) || record.importedRenewal === true ||
      ["dueKey", "loanId", "mergedInto", "duplicateOf", "subscriptionId"].some(key => record[key]) ||
      typeof narration !== "string" || statementRefund.test(narration) || !bankCardPayment.test(narration)) return null;
  if (undo) {
    return record.type === "CARD_PAYMENT" && record.statementSettlementCorrected === true
      ? { type: "EXPENSE", statementSettlementCorrected: false, cardId: "", card: "" } : null;
  }
  return record.type === "EXPENSE" && !record.cardId && record.notExpense !== true
    ? { type: "CARD_PAYMENT", statementSettlementCorrected: true } : null;
}

// Match a masked suffix only when the issuer appears beside it in the narration.
export function statementSettlementCard(narration, cards) {
  const matches = cards.filter(card => {
    const issuer = String(card.bank || "").trim().replace(/\s+bank$/i, "");
    const last4 = String(card.last4 || "");
    if (card.type !== "card" || card.isDeleted || !card.id || !issuer || !/^\d{4}$/.test(last4)) return false;
    const label = issuer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![\\p{L}\\p{N}])${label}(?:\\s+bank)?\\s*[-:/]?\\s*(?:card\\s*)?(?:ending(?:\\s+(?:in|with))?\\s*|[x*•]{2,}\\s*)${last4}(?![\\p{L}\\p{N}])`, "iu").test(narration);
  });
  return matches.length === 1 ? matches[0] : null;
}

// Card credits reduce the balance. Only explicit settlements are card payments.
export function statementPosting(row, instrument, cards = []) {
  const incoming = row.type === "INCOME";
  const reversal = statementRefund.test(row.title);
  const refund = incoming && reversal;
  const namedSettlement = !reversal && bankCardPayment.test(row.title);
  if (instrument?.type !== "card") {
    if (!incoming && namedSettlement) {
      const card = statementSettlementCard(row.title, cards);
      return { type: "CARD_PAYMENT", category: "Credit card", notExpense: true,
        ...(card ? { cardId: card.id, card: card.title || "" } : {}) };
    }
    return { type: row.type, category: "Other", paymentMethod: "Bank statement",
      ...(refund ? { isRefund: true, notExpense: true } : {}) };
  }
  const settlement = incoming && !reversal && (namedSettlement || cardPaymentReceipt.test(row.title));
  const text = row.title.trim();
  const cardStatementKind = incoming
    ? (/^cashback(?:$|[ :/-])/i.test(text) ? "cashback" : "")
    : /^(?:(?:credit )?card fee|annual (?:membership )?fee|joining fee|late (?:payment )?fee|processing fee|forex markup)(?:$|[ :/-])/i.test(text)
    ? "fee"
    : /^(?:interest(?: charged)?|finance charges?)(?:$|[ :/-])/i.test(text)
    ? "interest"
    : /^(?:GST|IGST|CGST|SGST)(?:$|[ :/-])/i.test(text) ? "tax" : "";
  return {
    type: settlement ? "CARD_PAYMENT" : row.type,
    category: settlement ? "Credit card" : "Other",
    ...(settlement ? {} : { paymentMethod: "Credit card", cardKind: "credit" }),
    ...(cardStatementKind && !settlement ? { cardStatementKind } : {}),
    ...(incoming ? { notExpense: true } : {}),
    ...(refund && !settlement ? { isRefund: true } : {})
  };
}

export function statementPossibleMatch(row, existing) {
  if (row.error || existing.error || row.type !== existing.type || row.minor !== existing.minor) return false;
  const day = dateValue(String(row.day || "")), previousDay = dateValue(String(existing.day || ""));
  if (!day || !previousDay || Math.abs(Date.parse(day + "T00:00:00Z") - Date.parse(previousDay + "T00:00:00Z")) > 86400000) return false;
  if (row.type === "CARD_PAYMENT") return !row.cardId || !existing.cardId || existing.cardId === row.cardId;
  const reference = String(row.reference || "").trim(), previous = String(existing.reference || "").trim();
  if (row.referenceKey && existing.referenceKey) return row.referenceKey === existing.referenceKey;
  if (reference && previous) return reference === previous;
  const key = merchantKey(row.merchant || row.title);
  return !!key && key === merchantKey(existing.merchant || existing.title);
}
