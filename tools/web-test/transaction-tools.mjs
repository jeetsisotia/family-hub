import assert from "node:assert/strict";
import test from "node:test";
import { transactionSources, transactionSourceKey, transactionPaymentFields, transactionCategoryChoices, transactionDate } from "../../web/transaction-tools.mjs";

const items = [
  { id: "same", type: "account", title: "Personal account", _private: true },
  { id: "same", type: "account", title: "Family account", _private: false },
  { id: "debit", type: "debit_card", title: "Personal debit", accountId: "same", _private: true },
  { id: "debit", type: "debit_card", title: "Family debit", accountId: "same", _private: false },
  { id: "removed", type: "card", title: "Deleted card", isDeleted: true, _private: false }
];
test("same IDs in Everything cannot expose or link a payment source from the other space", () => {
  assert.deepEqual(transactionSources(items, false).map(row => row.title), ["Family account", "Family debit"]);
  assert.equal(transactionPaymentFields("account|same", items, false).account, "Family account");
  assert.equal(transactionPaymentFields("account|same", items, true).account, "Personal account");
  assert.throws(() => transactionPaymentFields("card|same", items, false), /no longer available/);
  assert.throws(() => transactionPaymentFields("card|removed", items, false), /no longer available/);
});
test("debit payment writes the native linked bank fields in the same scope", () => {
  assert.deepEqual(transactionPaymentFields("debit_card|debit", items, false), {
    account: "Family account", accountId: "same", card: "Family debit", cardId: "debit", paymentMethod: "Debit card"
  });
  const noSharedAccount = items.filter(row => row._private || row.type !== "account");
  assert.equal(transactionPaymentFields("debit_card|debit", noSharedAccount, false).accountId, "");
});
test("source identity wins over names and a debit card wins over its linked account", () => {
  assert.equal(transactionSourceKey({ cardId: "debit", accountId: "same" }, items, false), "debit_card|debit");
  assert.equal(transactionSourceKey({ accountId: "missing", account: "Family account" }, items, false), "UPI|");
  assert.equal(transactionSourceKey({ account: "Personal account" }, items, false), "UPI|");
  assert.equal(transactionSourceKey({ card: "Family debit" }, items, false), "debit_card|debit");
});
test("categories and subcategories match scope and preserve historical choices", () => {
  const categories = [
    { type: "category", title: "Private hobby", parent: "None", _private: true },
    { type: "category", title: "Holiday", parent: "None", _private: false },
    { type: "category", title: "Hotels", parent: "Holiday", _private: false },
    { type: "category", title: "Hidden", parent: "Holiday", _private: false, isDeleted: true }
  ];
  assert.deepEqual(transactionCategoryChoices(categories, false, ["Other"], "Holiday", "Old hotel"), {
    categories: ["Other", "Holiday"], subcategories: ["None", "Hotels", "Old hotel"]
  });
});
test("transaction dates reject rollover and use the native local-noon convention", () => {
  assert.throws(() => transactionDate("2026-02-30"), /valid transaction date/);
  assert.throws(() => transactionDate("2026-13-01"), /valid transaction date/);
  const leap = new Date(transactionDate("2028-02-29"));
  assert.equal(leap.getDate(), 29); assert.equal(leap.getHours(), 12);
});
