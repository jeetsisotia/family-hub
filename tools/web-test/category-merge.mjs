// Web category merge matches Android Recategorize.merge (LedgerTest "merge:" checks).
import assert from "node:assert/strict";
import test from "node:test";
import { categoryMergePlan, normCategory } from "../../web/finance-tools.mjs";

const rows = [
  { id: "c1", type: "EXPENSE", category: "Fuel " },
  { id: "c2", type: "EXPENSE", category: "fuel" },
  { id: "c3", type: "EXPENSE", category: "Travel" },
  { id: "c4", type: "EXPENSE", category: "Fuel", isDeleted: true },
  { id: "c5", type: "TRANSFER", category: "Fuel" },
];
test("every live entry of the old category moves; deleted entries and transfers do not", () => {
  const p = categoryMergePlan(rows, "Fuel", "Transport");
  assert.deepEqual(p.map((c) => c.row.id), ["c1", "c2"]);
  assert.ok(p.every((c) => c.category === "Transport"));
  assert.deepEqual(p.map((c) => c.undo), ["Fuel ", "fuel"]);
});
test("merging into itself or nowhere is refused", () => {
  assert.equal(categoryMergePlan(rows, "Fuel", " fuel"), null);
  assert.equal(categoryMergePlan(rows, "Fuel", ""), null);
  assert.equal(categoryMergePlan(rows, "", "Fuel"), null);
});
test("names compare like Android", () => assert.equal(normCategory("  Dining   Out "), "dining out"));
