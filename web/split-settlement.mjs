const label = value => String(value ?? "").trim().toLowerCase();
const paise = amount => Math.round(Number(amount) * 100);
const memberKey = uid => "member:" + uid;

export function splitParties(members) {
  const sorted = [...new Map(members.filter(person => person.uid && person.name?.trim()).map(person => [person.uid, person])).values()]
    .sort((a, b) => a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0);
  const groups = new Map();
  for (const person of sorted) {
    const key = label(person.name);
    groups.set(key, [...(groups.get(key) || []), person]);
  }
  return sorted.map(person => {
    const same = groups.get(label(person.name));
    return same.length === 1 ? person : { ...person, name: `${person.name} (member ${same.indexOf(person) + 1})` };
  });
}

function resolveParty(name, rawMembers, parties) {
  const key = label(name);
  if (!key) return null;
  const candidates = [...new Set(rawMembers.filter(person => label(person.name) === key).map(person => person.uid).filter(Boolean))];
  if (candidates.length > 1) return null;
  const id = candidates[0] || parties.find(person => label(person.name) === key)?.uid;
  return id ? memberKey(id) : "guest:" + key;
}

function readWeights(detail) {
  const weights = new Map();
  for (const part of String(detail ?? "").split(/(?<!\d),|,(?!\d)|[;\n]/)) {
    const match = /^\s*(.+?)\s*[:=]?\s*₹?\s*(-?[0-9][0-9,]*(?:\.[0-9]+)?)\s*%?\s*$/.exec(part);
    if (!match) continue;
    const name = match[1].trim(), weight = Number(match[2].replaceAll(",", ""));
    weights.set(name, (weights.get(name) || 0) + weight);
  }
  return weights;
}

function distribute(total, weights) {
  const weightTotal = [...weights.values()].reduce((sum, value) => sum + value, 0);
  if (!Number.isFinite(weightTotal) || weightTotal <= 0 || [...weights.values()].some(value => !Number.isFinite(value) || value < 0)) return null;
  const sorted = [...weights].map(([person, value]) => {
    const raw = total * (value / weightTotal), floor = Math.floor(raw);
    return { person, floor, rest: raw - floor };
  }).sort((a, b) => b.rest - a.rest);
  const missing = total - sorted.reduce((sum, share) => sum + share.floor, 0);
  if (missing < 0 || missing > sorted.length) return null;
  return new Map(sorted.map((share, index) => [share.person, share.floor + Number(index < missing)]));
}

function canonicalSplit(row, members, confirmEveryone = false) {
  const amount = paise(row.amountInr);
  if (!Number.isSafeInteger(amount) || amount <= 0) return null;
  if (Object.hasOwn(row, "splitSharesPaise") || row.paidByUid) {
    if (!row.paidByUid || typeof row.splitSharesPaise !== "object" || !row.splitSharesPaise || Array.isArray(row.splitSharesPaise)) return null;
    const entries = Object.entries(row.splitSharesPaise);
    if (!entries.length || entries.some(([id, value]) => !id || !Number.isSafeInteger(value) || value < 0 || value > amount) ||
        entries.reduce((sum, [, value]) => sum + value, 0) !== amount) return null;
    return { amount, payer: memberKey(row.paidByUid),
      shares: new Map(entries.map(([id, value]) => [id.startsWith("guest:") ? id : memberKey(id), value])) };
  }
  const parties = splitParties(members);
  const payer = resolveParty(row.paidBy, members, parties);
  if (!payer) return null;
  const selected = String(row.splitWith || "").split(/[,;\n]|\s+and\s+/i).map(name => name.trim()).filter(Boolean);
  const custom = ["Exact amounts", "Percentages", "Shares"].includes(row.splitMode);
  if (!custom && !selected.length && !confirmEveryone) return null;
  const participants = new Map((selected.length ? selected : parties.map(person => person.name)).map(name => [label(name), name]));
  const weights = custom
    ? readWeights(row.splitDetail) : new Map([...participants.values()].map(name => [name, 1]));
  const resolved = new Map();
  for (const [name, value] of weights) {
    const key = resolveParty(name, members, parties);
    if (!key || !Number.isFinite(value) || value < 0) return null;
    resolved.set(key, (resolved.get(key) || 0) + (row.splitMode === "Exact amounts" ? paise(value) : value));
  }
  const sum = [...resolved.values()].reduce((total, value) => total + value, 0);
  if (row.splitMode === "Exact amounts") return sum === amount ? { amount, payer, shares: resolved } : null;
  if (row.splitMode === "Percentages" && Math.abs(sum - 100) > 0.01) return null;
  const shares = distribute(amount, resolved);
  return shares ? { amount, payer, shares } : null;
}

export function splitMemberFields(row, members) {
  const parties = splitParties(members);
  const payer = parties.find(person => label(person.name) === label(row.paidBy));
  if (!payer) return null;
  const { paidByUid, splitSharesPaise, ...legacy } = row;
  const result = canonicalSplit(legacy, members, true);
  if (!result) return null;
  const shares = Object.fromEntries([...result.shares].map(([key, value]) => [key.replace(/^member:/, ""), value]));
  return { paidByUid: payer.uid, splitSharesPaise: shares,
    splitPartyNames: Object.fromEntries(parties.filter(person => person.uid === payer.uid || Object.hasOwn(shares, person.uid))
      .map(person => [person.uid, person.name])) };
}

export function splitPartyName(key, members, rows) {
  if (!key.startsWith("member:")) return key.replace(/^guest:/, "");
  const uid = key.slice("member:".length);
  return splitParties(members).find(person => person.uid === uid)?.name ||
    rows.find(row => typeof row.splitPartyNames?.[uid] === "string")?.splitPartyNames[uid] || "Former member";
}

export function splitBalance(rows, members) {
  const net = new Map();
  let skipped = 0, spent = 0;
  for (const row of rows) {
    if (row.isDeleted || row.settled) continue;
    const split = canonicalSplit(row, members);
    if (!split) { skipped++; continue; }
    if (!row.isPayment) spent += split.amount;
    net.set(split.payer, (net.get(split.payer) || 0) + split.amount);
    for (const [person, value] of split.shares) net.set(person, (net.get(person) || 0) - value);
  }
  const entries = [...net].filter(([, amount]) => amount);
  const rank = (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  const owed = entries.filter(([, amount]) => amount > 0).sort(rank), owing = entries.filter(([, amount]) => amount < 0)
    .map(([key, amount]) => [key, -amount]).sort(rank);
  const payments = [];
  if (!skipped) {
    let i = 0, j = 0;
    while (i < owing.length && j < owed.length) {
      const amount = Math.min(owing[i][1], owed[j][1]);
      payments.push({ from: owing[i][0], to: owed[j][0], amount: amount / 100 });
      owing[i][1] -= amount;
      owed[j][1] -= amount;
      if (!owing[i][1]) i++;
      if (!owed[j][1]) j++;
    }
  }
  return { net: entries.map(([key, amount]) => [key, amount / 100]), spent: spent / 100, skipped, payments };
}

export async function splitPaymentIdentity(payment, rows) {
  const sorted = [...rows].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const parts = [payment.from, payment.to, String(paise(payment.amount)), ...sorted.flatMap(row =>
    [row.id, String(Math.trunc(Number(row.updatedAt) || 0))])];
  const input = parts.map(value => `${value.length}:${value}`).join("");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return "split_pay_" + [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
}
