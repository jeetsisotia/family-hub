import assert from "node:assert/strict";
import test from "node:test";
import { mountImportPanel } from "../../web/import-panel.mjs";
import { importPlan } from "../../web/import-tools.mjs";

const tick = () => new Promise((resolve) => setImmediate(resolve));
const csv = "Date,Description,Debit,Credit\n25/11/26,UPI SWIGGY,450,";
function harness(extra = {}) {
  const nodes = new Map();
  const node = (key) => {
    if (!nodes.has(key)) nodes.set(key, { value: "", checked: false, innerHTML: "", textContent: "", disabled: false, hidden: false, open: false, dataset: {}, files: [], handlers: new Map(),
      addEventListener(event, fn) { this.handlers.set(event, fn); }, removeEventListener(event) { this.handlers.delete(event); }, setAttribute() {}, focus() {}, scrollIntoView() {},
      showModal() { this.open = true; }, close() { this.open = false; }, querySelector() { return node("familyOption"); } });
    return nodes.get(key);
  };
  const container = { dataset: {}, innerHTML: "", querySelector: (selector) => node(selector.match(/"([^"]+)"/)[1]), querySelectorAll: () => [], replaceChildren() { this.innerHTML = ""; } };
  node("delimiter").value = "auto";
  const state = { user: { uid: "alice", name: "Alice" }, familyId: "family", space: "all", generation: 1, now: 1800000000000,
    items: [{ id: "a1", title: "HDFC Savings", type: "account", last4: "1234", _private: true }], expenses: [] };
  const intents = [], plans = [], opened = [];
  const adapter = { getState: () => state, canWrite: () => true,
    captureScope: () => ({ uid: state.user.uid, familyId: state.familyId, generation: state.generation }),
    assertScope: (scope) => { if (!scope || scope.uid !== state.user.uid || scope.familyId !== state.familyId || scope.generation !== state.generation) throw new Error("Scope changed"); },
    commitIntent: async (intent) => { intents.push(intent); const plan = importPlan(intent, state); plans.push(plan); return plan; },
    openTransaction: (row) => opened.push(row), ...extra };
  const panel = mountImportPanel(container, adapter);
  const chooseAccount = () => { node("privacy").value = "private"; node("privacy").handlers.get("change")(); node("account").value = "item:a1"; node("account").handlers.get("change")(); };
  return { node, state, adapter, panel, intents, plans, opened, chooseAccount };
}

test("CSV parsing/mapping/preview is local; only explicit reviewed Save produces writes", async () => {
  const h = harness(); h.panel.loadCsv(csv, "bank.csv"); h.chooseAccount();
  assert.equal(h.intents.length, 0); assert.match(h.node("rows").innerHTML, /UPI Swiggy/); assert.equal(h.node("save").disabled, true);
  await h.node("save").handlers.get("click")(); assert.equal(h.intents.length, 0);
  h.node("confirm").checked = true; h.node("confirm").handlers.get("change")(); assert.equal(h.node("save").disabled, false);
  await h.node("save").handlers.get("click")();
  assert.equal(h.intents.length, 1); assert.equal(h.intents[0].private, true); assert.equal(h.intents[0].targetId, "a1"); assert.equal(h.intents[0].ownerUid, "alice");
  assert.equal(h.intents[0].rows[0].categoryOverride, "Dining"); assert.equal(h.plans[0].mutations[0].data.accountId, "a1"); assert.equal(h.node("confirm").checked, false);
  assert.match(h.node("status").textContent, /1 transaction imported/);
});

test("an account/family change discards the local source before any save", async () => {
  const h = harness(); h.panel.loadCsv(csv); h.chooseAccount(); h.node("confirm").checked = true;
  h.state.familyId = "new-family"; h.state.generation++;
  h.panel.render(); assert.equal(h.node("preview").hidden, true); assert.equal(h.node("privacy").value, ""); assert.match(h.node("status").textContent, /changed/);
  await h.node("save").handlers.get("click")(); assert.equal(h.intents.length, 0);
});

test("an asynchronous file read cannot populate a new account session", async () => {
  let resolve;
  const h = harness(); h.node("file").files = [{ size: csv.length, name: "bank.csv", arrayBuffer: () => new Promise((r) => { resolve = r; }) }];
  const reading = h.node("file").handlers.get("change")(); h.state.user = { uid: "bob" }; h.state.generation++; h.panel.reset();
  resolve(new TextEncoder().encode(csv).buffer); await reading;
  assert.equal(h.node("preview").hidden, true); assert.equal(h.intents.length, 0); assert.equal(h.node("file").value, "");
});

test("choosing a new unreadable source clears the prior approved preview", async () => {
  const h = harness(); h.panel.loadCsv(csv); h.chooseAccount(); h.node("confirm").checked = true;
  h.node("file").files = [{ size: 500, name: "new-statement.pdf", arrayBuffer: async () => new ArrayBuffer(0) }];
  await h.node("file").handlers.get("change")();
  assert.equal(h.node("preview").hidden, true); assert.equal(h.node("confirm").checked, false);
  await h.node("save").handlers.get("click")(); assert.equal(h.intents.length, 0); assert.match(h.node("status").textContent, /CSV only/);
});

test("family finance permission is checked at Save, even with a prepared preview", async () => {
  const h = harness(); h.state.items[0]._private = false; h.panel.loadCsv(csv); h.node("privacy").value = "family"; h.node("privacy").handlers.get("change")(); h.node("account").value = "item:a1"; h.node("account").handlers.get("change")();
  h.node("confirm").checked = true; h.adapter.canWrite = () => false; await h.node("save").handlers.get("click")();
  assert.equal(h.intents.length, 0); assert.match(h.node("status").textContent, /cannot add finance records/);
});

test("editing a preview is local, escapes source text and requires reselecting the row", async () => {
  const h = harness(); h.panel.loadCsv(csv); h.chooseAccount();
  h.node("rows").handlers.get("click")({ target: { closest: () => ({ dataset: { importEdit: "1" } }) } }); assert.equal(h.node("dialog").open, true);
  h.node("editDescription").value = '<img src=x onerror="bad()">'; h.node("editAmount").value = "500";
  h.node("editForm").handlers.get("submit")({ preventDefault() {} });
  assert.equal(h.intents.length, 0); assert.equal(h.node("dialog").open, false); assert.match(h.node("rows").innerHTML, /&lt;img/); assert.doesNotMatch(h.node("rows").innerHTML, /<img/); assert.equal(h.node("save").disabled, true);
  assert.match(h.node("selection").textContent, /^0 selected/);
});

test("read-only accuracy review opens the current transaction and rejects stale scope", () => {
  const h = harness(); h.state.expenses = [{ id: "tx", type: "TRANSFER", title: "Own move", dateMillis: 1800000000000, amountInr: 500, _private: true }];
  h.panel.openAccuracy(); assert.match(h.node("accuracyResults").innerHTML, /transfers without a destination/); assert.equal(h.intents.length, 0);
  const event = { target: { closest: (selector) => selector === "[data-accuracy-record]" ? { dataset: { accuracyRecord: "expenses:personal:tx" } } : null } };
  h.node("accuracyResults").handlers.get("click")(event); assert.equal(h.opened.length, 1);
  h.state.familyId = "new-family"; h.state.generation++; h.node("accuracyResults").handlers.get("click")(event); assert.equal(h.opened.length, 1); assert.match(h.node("accuracySummary").textContent, /Scope changed/);
});

test("an in-flight old import completion cannot paint success into a new account", async () => {
  let resolve;
  const h = harness({ commitIntent: () => new Promise((r) => { resolve = r; }) }); h.panel.loadCsv(csv); h.chooseAccount(); h.node("confirm").checked = true;
  const saving = h.node("save").handlers.get("click")(); await tick(); h.state.user = { uid: "bob" }; h.state.generation++; h.panel.reset();
  resolve({ result: "Old import saved" }); await saving;
  assert.equal(h.node("status").textContent, ""); assert.equal(h.node("preview").hidden, true);
});
