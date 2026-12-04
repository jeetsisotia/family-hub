// Web shopping lists must follow Android ShoppingLists (Phase2Logic.kt) exactly.
import assert from "node:assert/strict";
import test from "node:test";
import { listName, state, quantity, estimate, summaries, shoppingFromForm, DEFAULT_LIST, STATES } from "../../web/shopping-tools.mjs";

test("lists, states and quantities match Android", () => {
  assert.equal(listName({}), DEFAULT_LIST);
  assert.equal(listName({ listName: " Party " }), "Party");
  assert.equal(state({ isCompleted: true, status: "Unavailable" }), STATES.BOUGHT);
  assert.equal(state({ status: "unavailable" }), STATES.UNAVAILABLE);
  assert.equal(state({ status: "Pending" }), STATES.PENDING);
  assert.equal(quantity({ qty: "2 kg" }), 2);
  assert.equal(quantity({ qty: "1.5 L" }), 1.5);
  assert.equal(quantity({ qty: 3 }), 3);
  assert.equal(quantity({}), 1);
  assert.equal(quantity({ subtitle: "4 packets" }), 4);
});
test("estimate counts only pending items with a price", () => {
  const items = [{ qty: "2", estPrice: 40 }, { estPrice: 110 }, { qty: "4", estPrice: 120, status: "Unavailable" }, { estPrice: 50, isCompleted: true }, { qty: "3" }];
  assert.equal(estimate(items), 190);
});
test("summaries group by list, most pending first", () => {
  const s = summaries([{ listName: "Groceries" }, { listName: "Groceries", isCompleted: true }, { listName: "Party" }, { listName: "Party" }, {}]);
  assert.deepEqual(s.map((x) => [x.name, x.pending, x.bought]), [["Party", 2, 0], ["Groceries", 1, 1], [DEFAULT_LIST, 1, 0]]);
});
test("editor validation keeps Android field names", () => {
  assert.match(shoppingFromForm({ title: " " }).error, /Name/);
  assert.match(shoppingFromForm({ title: "Rice", estPrice: "abc" }).error, /price/);
  assert.deepEqual(shoppingFromForm({ title: " Rice ", qty: "5 kg", listName: "Groceries", category: "Grocery", estPrice: "110", assignedToName: "Ravi", status: "unavailable", subtitle: "" }).value,
    { title: "Rice", qty: "5 kg", listName: "Groceries", category: "Grocery", estPrice: 110, assignedToName: "Ravi", status: "Unavailable", subtitle: "" });
  assert.equal(shoppingFromForm({ title: "X", category: "Weapons" }).value.category, "");
  assert.equal(shoppingFromForm({ title: "X", estPrice: "" }).value.estPrice, null);
});
