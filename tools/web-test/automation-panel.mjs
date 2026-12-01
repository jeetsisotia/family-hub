import assert from "node:assert/strict";
import test from "node:test";
import { mountAutomationPanel } from "../../web/automation-panel.mjs";
import { AUTOMATION_TYPES, automationPlan } from "../../web/automation-tools.mjs";

const DAY = 86400000, NOW = new Date(2026, 11, 1, 12).getTime();
const deferred = () => { let resolve; const promise = new Promise((yes) => { resolve = yes; }); return { resolve, promise }; };
const document = (extra = {}) => ({ id: "passport", type: "document", title: "Passport", expiryDateMillis: NOW + 20 * DAY, _private: true, ...extra });
function harness(extra = {}) {
  const nodes = new Map(), node = (id) => {
    if (!nodes.has(id)) nodes.set(id, { value: "", disabled: false, hidden: false, checked: false, dataset: {}, textContent: "", innerHTML: "", handlers: new Map(), addEventListener(event, fn) { this.handlers.set(event, fn); }, removeEventListener(event) { this.handlers.delete(event); }, focus() {} });
    return nodes.get(id);
  };
  const types = Object.keys(AUTOMATION_TYPES).map((value) => ({ value, checked: false }));
  const container = { dataset: {}, innerHTML: "", querySelector: (selector) => node(selector.match(/"([^"]+)"/)[1]), querySelectorAll: () => types, replaceChildren() { this.innerHTML = ""; } };
  const state = { user: { uid: "alice", name: "Alice" }, familyId: "family", space: "all", generation: 1, now: NOW, items: [document()], expenses: [], tasks: [], ...extra }, commits = [], plans = [], scopes = [];
  const adapter = { getState: () => state, captureScope: () => ({ uid: state.user?.uid, familyId: state.familyId, generation: state.generation }), assertScope: (scope) => { if (!scope || scope.uid !== state.user?.uid || scope.familyId !== state.familyId || scope.generation !== state.generation) throw new Error("Scope changed"); },
    commitIntent: async (intent, scope) => { commits.push(intent); scopes.push(scope); adapter.assertScope(scope); const plan = automationPlan(intent, state); plans.push(plan); return plan; }
  };
  const panel = mountAutomationPanel(container, adapter);
  const click = (list, attribute, id) => node(list).handlers.get("click")({ target: { closest: (selector) => selector === `[data-${attribute.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]` ? { dataset: { [attribute]: id } } : null } });
  const use = (id) => click("templates", "automationTemplate", id), ids = () => [...node("pending").innerHTML.matchAll(/data-automation-approve="([^"]+)"/g)].map((m) => m[1]);
  return { state, node, types, panel, adapter, commits, plans, scopes, use, click, ids, approve: (id = ids()[0]) => click("pending", "automationApprove", id), submit: () => node("ruleForm").handlers.get("submit")({ preventDefault() {} }) };
}

test("enabling a template only queues a review; approval saves its personal native record", async () => {
  const h = harness(); h.use("tpl_docs"); assert.equal(h.ids().length, 1); assert.equal(h.commits.length, 0); assert.match(h.node("pending").innerHTML, /destination: Personal/);
  await h.approve(); assert.equal(h.commits.length, 1); assert.equal(h.plans[0].mutations[0].private, true); assert.equal(h.plans[0].mutations[0].data.type, "reminder"); assert.equal(h.ids().length, 0); assert.match(h.node("history").innerHTML, /sync with Android/);
  h.panel.render(); assert.equal(h.ids().length, 0); assert.equal(h.commits.length, 1);
});

test("a changed source needs a new visible proposal and stale approval buttons cannot save it", async () => {
  const h = harness(); h.use("tpl_docs"); const oldId = h.ids()[0]; h.state.items[0].title = "Updated passport";
  await h.approve(oldId); assert.equal(h.plans.length, 0); assert.match(h.node("status").textContent, /source changed/); assert.doesNotMatch(h.node("pending").innerHTML, /Updated passport/);
  await h.click("pending", "automationRecheck", oldId); const current = h.ids()[0]; assert.notEqual(current, oldId); assert.match(h.node("pending").innerHTML, /Updated passport/);
  const attempts = h.commits.length; await h.approve(oldId); assert.equal(h.commits.length, attempts); await h.approve(current); assert.equal(h.plans[0].mutations[0].data.title, "Updated passport");
});

test("switching space clears rules, pending approvals, editor drafts and local focus", async () => {
  const h = harness(); h.use("tpl_docs"); const oldId = h.ids()[0]; h.node("newRule").handlers.get("click")(); h.node("name").value = "Alice private rule draft"; h.node("focus").value = "Private day focus"; h.node("focus").handlers.get("input")();
  h.state.space = "family"; h.panel.render(); assert.equal(h.ids().length, 0); assert.equal(h.node("focus").value, ""); assert.equal(h.node("name").value, ""); assert.doesNotMatch(h.node("rules").innerHTML, /Passport|Document expiring/);
  await h.approve(oldId); assert.equal(h.commits.length, 0);
});

test("permission or listener generation changes invalidate the scope shown with a pending action", async () => {
  const h = harness(); h.use("tpl_docs"); h.state.generation++;
  await h.approve(); assert.equal(h.commits.length, 0); assert.match(h.node("status").textContent, /Scope changed/);
  h.panel.render(); assert.equal(h.ids().length, 0); assert.match(h.node("status").textContent, /session was cleared/);
});

test("late save results never remove or paint another account's automation session", async () => {
  const h = harness(), saving = deferred(); h.adapter.commitIntent = (intent, scope) => { h.commits.push(intent); h.scopes.push(scope); return saving.promise; };
  h.use("tpl_docs"); const work = h.approve(); assert.equal(h.scopes[0].uid, "alice");
  h.state.user = { uid: "bob" }; h.state.generation++; h.state.items = [document({ title: "Bob passport" })]; h.panel.render(); h.use("tpl_docs");
  saving.resolve({ result: "Alice reminder saved" }); await work;
  assert.equal(h.ids().length, 1); assert.match(h.node("pending").innerHTML, /Bob passport/); assert.doesNotMatch(h.node("history").innerHTML, /Alice/); assert.doesNotMatch(h.node("status").textContent, /Alice reminder/);
});

test("notices and daily focus stay local, with safe text and no cloud writes", async () => {
  const h = harness({ items: [], expenses: [{ id: "expense", type: "EXPENSE", title: '<img src=x onerror="bad()">', amountInr: 12000, createdAt: NOW, _private: true }], tasks: [{ id: "school", type: "TASK", title: "School bag", dueDateMillis: NOW, _private: true }] });
  h.use("tpl_big"); assert.doesNotMatch(h.node("pending").innerHTML, /<img/); await h.approve(); assert.equal(h.commits.length, 0); assert.match(h.node("history").innerHTML, /&lt;img/);
  h.use("tpl_morning"); await h.approve(); assert.equal(h.commits.length, 0); assert.match(h.node("focus").value, /School bag/);
  h.panel.render(); assert.equal(h.ids().length, 0);
});

test("day-focus approvals preserve an existing manually written focus", async () => {
  const h = harness({ items: [] }); h.node("focus").value = "Finish my own priority"; h.node("focus").handlers.get("input")(); h.use("tpl_morning"); await h.approve();
  assert.equal(h.node("focus").value, "Finish my own priority"); assert.equal(h.commits.length, 0);
});

test("hourly limits survive dismissals and repeated manual checks", async () => {
  const h = harness({ items: Array.from({ length: 40 }, (_, index) => document({ id: `doc-${index}` })) }); h.use("tpl_docs"); assert.equal(h.ids().length, 20); assert.match(h.node("summary").innerHTML, /0 of 20/);
  await h.click("pending", "automationDismiss", h.ids()[0]); assert.equal(h.ids().length, 19); h.panel.checkNow(); assert.equal(h.ids().length, 19); assert.equal(h.commits.length, 0);
  h.state.now += 3600001; h.panel.render(); assert.equal(h.ids().length, 39); assert.equal(new Set(h.ids()).size, 39);
});

test("pausing checks blocks approval and pausing an unsaved rule can be resumed safely", async () => {
  const h = harness(); h.use("tpl_docs"); h.node("pause").handlers.get("click")(); await h.approve(); assert.equal(h.commits.length, 0); assert.match(h.node("status").textContent, /Resume checks/);
  h.node("pause").handlers.get("click")(); await h.click("rules", "automationToggle", "tpl_docs"); assert.equal(h.ids().length, 0);
  await h.click("rules", "automationToggle", "tpl_docs"); assert.equal(h.ids().length, 1); await h.approve(); assert.equal(h.commits.length, 1);
});

test("custom rules validate inputs and daily rules follow native local-focus behavior", () => {
  const h = harness({ items: [] }); h.node("newRule").handlers.get("click")(); h.node("name").value = "My morning"; h.node("trigger").value = "DAILY"; h.node("trigger").handlers.get("change")();
  assert.equal(h.node("act").value, "ADD_TO_PLANNER"); assert.equal(h.node("act").disabled, true);
  h.node("hour").value = "25"; h.submit(); assert.match(h.node("status").textContent, /hour/); assert.equal(h.ids().length, 0);
  h.node("hour").value = "7"; h.submit(); assert.equal(h.ids().length, 1); assert.match(h.node("rules").innerHTML, /My morning/); assert.equal(h.commits.length, 0);
});
