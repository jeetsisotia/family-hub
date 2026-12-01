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
  return Number.isSafeInteger(minor) ? minor : null;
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
  if ([date, title, debit, credit].includes(-1)) throw new Error("Include Date, Description, Debit and Credit columns.");

  return rows.map((row, index) => {
    const number = index + 1;
    if (row.length !== columns.length) return { number, error: "Column count does not match the header." };
    const day = dateValue(row[date].trim()), description = row[title].trim();
    const outgoing = amountMinor(row[debit].trim()), incoming = amountMinor(row[credit].trim());
    const ref = reference < 0 ? "" : row[reference].trim();
    if (!day) return { number, error: "Use a valid YYYY-MM-DD or DD/MM/YYYY date." };
    if (!description || description.length > 500 || ref.length > 200) return { number, error: "Check the description and reference length." };
    if (outgoing === null || incoming === null || (outgoing > 0) === (incoming > 0)) {
      return { number, error: "Enter a positive amount in either Debit or Credit." };
    }
    return { number, day, title: description, type: outgoing ? "EXPENSE" : "INCOME", minor: outgoing || incoming, reference: ref };
  });
}

export function statementSignature(day, title, type, minor) {
  return JSON.stringify([day, title.trim().replace(/\s+/g, " ").toLowerCase(), type, minor]);
}

export async function statementId(row) {
  const signature = statementSignature(row.day, row.title, row.type, row.minor);
  const input = new TextEncoder().encode(JSON.stringify([signature, row.reference]));
  const digest = await crypto.subtle.digest("SHA-256", input);
  return "statement_" + Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
