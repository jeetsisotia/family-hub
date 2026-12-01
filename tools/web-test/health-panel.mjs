import assert from "node:assert/strict";
import test from "node:test";
import { mountHealthPanel } from "../../web/health-panel.mjs";

const tick = () => new Promise((resolve) => setImmediate(resolve));
function harness(t) {
  const nodes = new Map();
  const node = (name) => {
    if (!nodes.has(name)) nodes.set(name, { value: "", textContent: "", innerHTML: "", dataset: {}, disabled: false, open: false,
      classList: { add() {}, remove() {}, toggle() {} }, handlers: new Map(), addEventListener(event, fn) { this.handlers.set(event, fn); }, removeEventListener(event) { this.handlers.delete(event); },
      reset() {}, focus() {}, close() { this.open = false; }, showModal() { this.open = true; }, setAttribute() {} });
    return nodes.get(name);
  };
  const container = node("container"); container.querySelector = (selector) => node(selector.match(/"([^"]+)"/)?.[1]); container.querySelectorAll = () => []; container.contains = () => true;
  const state = { user: { uid: "asha", name: "Asha" }, familyId: "family", space: "all", generation: 1, now: new Date(2026, 10, 27, 12).getTime(), items: [], activity: [], expenses: [] };
  const intents = [], adapter = { getState: () => state, canWrite: () => true,
    captureScope: () => ({ uid: state.user.uid, familyId: state.familyId, generation: state.generation }),
    assertScope(scope) { if (!scope || scope.uid !== state.user.uid || scope.familyId !== state.familyId || scope.generation !== state.generation) throw new Error("Scope changed"); },
    async commitIntent(intent, scope) { intents.push({ intent, scope }); return { result: "Recorded" }; } };
  const panel = mountHealthPanel(container, adapter); t.after(() => panel.destroy());
  return { state, node, adapter, panel, intents, addWater: () => node("waterPlus").handlers.get("click")() };
}

test("a water tap in an old account view cannot increment the next account", async (t) => {
  const h = harness(t); h.state.user = { uid: "ravi", name: "Ravi" }; h.state.generation++;
  h.addWater(); await tick();
  assert.equal(h.intents.length, 0);
  assert.notEqual(h.node("status").textContent, "Recorded");
});
test("a permission epoch change before render cannot reuse the water action", async (t) => {
  const h = harness(t); h.state.generation++;
  h.addWater(); await tick(); assert.equal(h.intents.length, 0);
});
test("a late water save cannot report success or overwrite the next account's view", async (t) => {
  const h = harness(t); let resolve;
  h.adapter.commitIntent = (intent, scope) => { h.intents.push({ intent, scope }); return new Promise((done) => { resolve = done; }); };
  h.addWater(); assert.equal(h.intents.length, 1);
  h.state.user = { uid: "ravi", name: "Ravi" }; h.state.generation++; h.panel.render();
  resolve({ result: "Asha recorded" }); await tick();
  assert.notEqual(h.node("status").textContent, "Asha recorded");
  assert.equal(h.node("water").textContent, "—");
});
