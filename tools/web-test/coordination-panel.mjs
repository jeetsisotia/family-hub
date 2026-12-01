import assert from "node:assert/strict";
import test from "node:test";
import { mountCoordinationPanel } from "../../web/coordination-panel.mjs";

const tick = () => new Promise((resolve) => setImmediate(resolve));
function harness() {
  const nodes = new Map();
  function node(name) {
    if (!nodes.has(name)) nodes.set(name, { value: "", innerHTML: "", textContent: "", checked: false, open: false, disabled: false,
      dataset: {}, handlers: new Map(), classList: { toggle() {} }, setAttribute() {},
      addEventListener(event, fn) { this.handlers.set(event, fn); }, removeEventListener(event) { this.handlers.delete(event); },
      replaceChildren() { this.innerHTML = ""; }, showModal() { this.open = true; }, close() { this.open = false; },
      reset() { for (const name of ["amount", "note", "direction"]) node(name).value = ""; } });
    return nodes.get(name);
  }
  const container = node("container");
  container.querySelector = (selector) => node(selector.match(/"([^"]+)"/)?.[1]);
  container.querySelectorAll = (selector) => {
    const settings = {
      "[data-coord-tab]": ["coordTab", ["settlements", "savings", "brief", "activity"]],
      "[data-coord-view]": ["coordView", ["settlements", "savings", "brief", "activity"]],
      "[data-coord-brief]": ["coordBrief", ["Events", "Tasks", "Bills", "Documents", "Maintenance", "Activity", "Money"]],
      "[data-coord-add]": ["coordAdd", ["settle", "goal", "challenge"]]
    }[selector];
    return !settings ? [] : settings[1].map((value) => { const element = node(`${settings[0]}:${value}`); element.dataset[settings[0]] = value; return element; });
  };
  const state = { user: { uid: "asha", name: "Asha" }, familyId: "family", space: "all", generation: 1, now: 1800000000000,
    members: [{ uid: "asha", name: "Asha" }, { uid: "ravi", name: "Ravi" }], items: [
      { id: "split", type: "settle", title: "Lunch", amountInr: 200, paidBy: "Asha", splitWith: "Asha, Ravi", trip: "<b>Trip</b>" },
      { id: "goal", type: "goal", title: "<script>Goal</script>", _private: true, amountInr: 1000, savedInr: 100,
        contributions: [{ at: 1700000000000, by: "Asha", amount: 100, note: "<img src=x>" }] }
    ], expenses: [], tasks: [], events: [] };
  const intents = [], edits = [];
  const adapter = { getState: () => state, canWrite: () => true,
    captureScope: () => ({ uid: state.user?.uid, familyId: state.familyId, generation: state.generation }),
    assertScope(scope) { if (scope.uid !== state.user?.uid || scope.familyId !== state.familyId || scope.generation !== state.generation) throw new Error("Account changed"); },
    async commitIntent(intent, scope) { intents.push({ intent, scope }); return { result: "Recorded" }; }, openRecord(...args) { edits.push(args); } };
  const panel = mountCoordinationPanel(container, adapter);
  const click = (dataset) => container.handlers.get("click")({ target: { closest: () => ({ dataset, disabled: false }) } });
  const submit = () => node("form").handlers.get("submit")({ preventDefault() {} });
  return { state, node, adapter, panel, intents, edits, click, submit };
}

test("coordination renders escaped data and explicit scoped repayment confirmation", async () => {
  const h = harness();
  assert.match(h.node("savings").innerHTML, /&lt;script&gt;Goal&lt;\/script&gt;/);
  assert.match(h.node("savings").innerHTML, /&lt;img src=x&gt;/);
  assert.match(h.node("group").innerHTML, /&lt;b&gt;Trip&lt;\/b&gt;/);
  h.click({ coordPay: "0" });
  assert.equal(h.node("dialog").open, true);
  assert.match(h.node("dialogDescription").textContent, /does not move money/);
  h.node("amount").value = "50"; h.submit(); await tick();
  assert.equal(h.intents.length, 1);
  assert.equal(h.intents[0].intent.private, false);
  assert.equal(h.intents[0].intent.amount, 50);
  assert.equal(h.intents[0].intent.expectedAmount, 100);
  assert.equal(h.intents[0].intent.anchor.id, "split");
});

test("a family switch before render cannot repurpose a captured repayment dialog", async () => {
  const h = harness(); h.click({ coordPay: "0" }); h.node("amount").value = "100";
  h.state.familyId = "other-family"; h.submit(); await tick();
  assert.equal(h.intents.length, 0);
  assert.match(h.node("dialogStatus").textContent, /Account or space changed/);
});

test("a late contribution result cannot erase the next account's contribution draft", async () => {
  const h = harness(); let resolve;
  h.adapter.commitIntent = (intent) => { h.intents.push({ intent }); return new Promise((done) => { resolve = done; }); };
  h.click({ coordContribute: "private:goal" }); h.node("amount").value = "10"; h.node("note").value = "Asha draft"; h.submit();
  h.state.user = { uid: "ravi", name: "Ravi" }; h.state.generation++;
  h.state.items = [{ id: "new", type: "goal", title: "Ravi goal", _private: true, amountInr: 500 }];
  h.panel.render(); h.click({ coordContribute: "private:new" }); h.node("note").value = "Ravi draft";
  resolve({ result: "Asha recorded" }); await tick();
  assert.equal(h.node("dialog").open, true);
  assert.equal(h.node("note").value, "Ravi draft");
  assert.notEqual(h.node("status").textContent, "Asha recorded");
});

test("teardown removes private cards, group choices, member filters and dialog text", () => {
  const h = harness(); h.click({ coordContribute: "private:goal" });
  h.panel.reset();
  for (const name of ["savings", "splitHistory", "balances", "brief", "activity", "group", "activityWho"]) assert.equal(h.node(name).innerHTML, "");
  for (const name of ["dialogTitle", "dialogDescription", "status"]) assert.equal(h.node(name).textContent, "");
  assert.equal(h.node("dialog").open, false);
  h.panel.destroy(); assert.equal(h.node("container").handlers.size, 0);
});

test("revoked edit access closes an open private contribution editor", () => {
  const h = harness(); h.click({ coordContribute: "private:goal" });
  h.adapter.canWrite = () => false; h.panel.render();
  assert.equal(h.node("dialog").open, false);
  h.click({ coordPay: "0" }); assert.equal(h.node("dialog").open, false);
});
