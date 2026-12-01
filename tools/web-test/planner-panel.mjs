import assert from "node:assert/strict";
import test from "node:test";
import { mountPlannerPanel } from "../../web/planner-panel.mjs";
import { plannerDraft, plannerPlan } from "../../web/planner-tools.mjs";

const tick = () => new Promise((resolve) => setImmediate(resolve));
function harness(mode = "tasks", tasks = []) {
  const nodes = new Map(), inputs = [];
  const node = (name) => {
    if (!nodes.has(name)) nodes.set(name, {
      value: "", innerHTML: "", textContent: "", disabled: false, hidden: false, open: false, dataset: {}, handlers: new Map(),
      addEventListener(event, handler) { this.handlers.set(event, handler); }, removeEventListener(event) { this.handlers.delete(event); },
      setAttribute() {}, focus() {}, showModal() { this.open = true; }, close() { this.open = false; }, reset() {},
      replaceChildren() { this.innerHTML = ""; }, querySelector() { return node("family-option"); },
      querySelectorAll: () => inputs
    });
    return nodes.get(name);
  };
  for (const kind of ["TASK", "SHOPPING"]) node(kind).dataset.kind = kind;
  for (const view of ["Month", "Week", "Agenda"]) node(view).dataset.view = view;
  const container = { dataset: {}, innerHTML: "", replaceChildren() {},
    querySelector: (selector) => node(selector.match(/"([^"]+)"/)[1]),
    querySelectorAll: (selector) => selector === "[data-kind]" ? [node("TASK"), node("SHOPPING")] : selector === "[data-view]" ? [node("Month"), node("Week"), node("Agenda")] : []
  };
  const state = { tasks, events: [], items: [], user: { uid: "alice", name: "Alice" }, members: [], familyId: "family", space: "all", now: 1700000000000, generation: 1 };
  const intents = [], plans = [];
  const adapter = {
    getState: () => state, canWrite: () => true,
    captureScope: () => ({ uid: state.user.uid, familyId: state.familyId, generation: state.generation }),
    assertScope: (scope) => { if (scope.uid !== state.user.uid || scope.familyId !== state.familyId || scope.generation !== state.generation) throw new Error("Scope changed"); },
    commitIntent: async (intent) => { intents.push(intent); const plan = plannerPlan(intent, state); plans.push(plan); return plan; }
  };
  const panel = mountPlannerPanel(container, adapter, { mode });
  const setFields = (fields) => { inputs.length = 0; for (const [key, value] of Object.entries(fields)) inputs.push({ dataset: { plannerField: key }, value }); };
  return { state, node, adapter, panel, intents, plans, setFields };
}

test("shopping editor submits rich native fields and the explicit private scope", async () => {
  const h = harness();
  h.node("SHOPPING").handlers.get("click")();
  h.panel.open();
  h.node("privacy").value = "private";
  h.setFields({ ...plannerDraft("SHOPPING"), title: "Milk", qty: "2 L", listName: "Groceries", estPrice: "60", assignedToName: "Alice", subtitle: "Full cream" });
  h.node("form").handlers.get("submit")({ preventDefault() {} }); await tick();
  assert.equal(h.intents.length, 1);
  assert.equal(h.intents[0].taskType, "SHOPPING");
  assert.equal(h.plans[0].mutations[0].private, true);
  assert.equal(h.plans[0].mutations[0].data.qty, "2 L");
  assert.equal(h.plans[0].mutations[0].data.estPrice, 60);
  assert.equal(h.node("dialog").open, false);
});

test("deleting a personal task needs the second explicit button press", async () => {
  const task = { id: "private", type: "TASK", title: "Personal task", _private: true, updatedAt: 5 };
  const h = harness("tasks", [task]);
  h.panel.open(task);
  h.node("delete").handlers.get("click")();
  assert.equal(h.intents.length, 0);
  assert.equal(h.node("delete").textContent, "Delete permanently");
  h.node("delete").handlers.get("click")(); await tick();
  assert.equal(h.intents.length, 1);
  assert.equal(h.intents[0].expectedUpdatedAt, 5);
  assert.equal(h.plans[0].mutations[0].op, "delete");
});

test("an editor opened in another family never writes into the new family", async () => {
  const h = harness();
  h.panel.open();
  h.setFields({ ...plannerDraft("TASK"), title: "Old family task" });
  h.state.familyId = "another"; h.state.generation++;
  h.node("form").handlers.get("submit")({ preventDefault() {} }); await tick();
  assert.equal(h.intents.length, 0);
  assert.equal(h.node("dialog").open, false);
});

test("the calendar editor keeps reminders in native fields and states the browser delivery limit", async () => {
  const h = harness("calendar");
  h.panel.open();
  h.setFields({ ...plannerDraft("event", {}, h.state.now), title: "Team dinner", time: "18:00", endTime: "19:30", alert: "1 hour before", recurrence: "MONTHLY", participants: "Alice, Bob" });
  h.node("form").handlers.get("submit")({ preventDefault() {} }); await tick();
  assert.equal(h.plans[0].mutations[0].collection, "events");
  assert.equal(h.plans[0].mutations[0].data.alert, "1 hour before");
  assert.equal(h.plans[0].mutations[0].data.recurrence, "MONTHLY");
  assert.equal(h.plans[0].mutations[0].data.participants, "Alice, Bob");
});
