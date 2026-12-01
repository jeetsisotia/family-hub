// Native transaction payment fields, resolved inside one personal/family space.
const live = row => row && !row.isDeleted;
export function transactionSources(items, privateScope) {
  return (items || []).filter(row => live(row) && !!row._private === !!privateScope && ["account", "card", "debit_card"].includes(row.type));
}
export function transactionSourceKey(record, items, privateScope) {
  const sources = transactionSources(items, privateScope);
  const card = record?.cardId
    ? sources.find(row => row.type !== "account" && row.id === record.cardId)
    : sources.find(row => row.type !== "account" && row.title && row.title === record?.card);
  const account = record?.accountId
    ? sources.find(row => row.type === "account" && row.id === record.accountId)
    : sources.find(row => row.type === "account" && row.title && row.title === record?.account);
  if (card || account) { const source = card || account; return `${source.type}|${source.id}`; }
  return ["Cash", "Wallet", "FASTag"].includes(record?.paymentMethod) ? `${record.paymentMethod}|` : "UPI|";
}
export function transactionPaymentFields(key, items, privateScope, existing = null) {
  const [type, id, extra] = String(key || "").split("|");
  if (extra !== undefined) throw new Error("Choose a payment source again.");
  const result = { account: "None", card: "None", accountId: "", cardId: "", paymentMethod: "UPI" };
  if (!id && ["UPI", "Cash", "Wallet", "FASTag"].includes(type)) return { ...result, paymentMethod: type };
  const sources = transactionSources(items, privateScope);
  const source = sources.find(row => row.id === id && row.type === type);
  if (!source) throw new Error("This payment source is no longer available in the selected space. Choose it again.");
  if (type === "account") {
    return { ...result, account: source.title || "", accountId: source.id,
      paymentMethod: existing?.paymentMethod && !["Credit card", "Debit card", "Cash", "Wallet", "FASTag"].includes(existing.paymentMethod) ? existing.paymentMethod : "UPI" };
  }
  Object.assign(result, { card: source.title || "", cardId: source.id, paymentMethod: type === "card" ? "Credit card" : "Debit card" });
  if (type === "debit_card") {
    const account = source.accountId
      ? sources.find(row => row.type === "account" && row.id === source.accountId)
      : sources.find(row => row.type === "account" && row.title && row.title === source.account);
    if (account) Object.assign(result, { account: account.title || "", accountId: account.id });
  }
  return result;
}
export function transactionCategoryChoices(items, privateScope, defaults, category = "", subcategory = "") {
  const custom = (items || []).filter(row => live(row) && row.type === "category" && !!row._private === !!privateScope && row.title);
  const categories = [...new Set([...defaults, ...custom.filter(row => !row.parent || row.parent === "None").map(row => row.title), category].filter(Boolean))];
  const subcategories = [...new Set(["None", ...custom.filter(row => row.parent === category).map(row => row.title), subcategory].filter(Boolean))];
  return { categories, subcategories };
}
export function transactionDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
  if (!match) throw new Error("Choose a valid transaction date.");
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day, 12);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) throw new Error("Choose a valid transaction date.");
  return date.getTime();
}
