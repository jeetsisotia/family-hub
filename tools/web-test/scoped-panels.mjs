import assert from "node:assert/strict";
import test from "node:test";
import { mountMemoryPanel } from "../../web/memory-panel.mjs";
import { mountFamilyPanel } from "../../web/family-panel.mjs";
import { mountFinancePanel } from "../../web/finance-panel.mjs";
import { mountRecyclePanel } from "../../web/recycle-panel.mjs";
import { recycleKey } from "../../web/recycle-tools.mjs";
import { mountFinanceInsightsPanel } from "../../web/finance-insights-panel.mjs";

const tick = () => new Promise((resolve) => setImmediate(resolve));
function harness(mount, initial = {}) {
  const nodes = new Map();
  function node(name) {
    if (!nodes.has(name)) nodes.set(name, { value: "", innerHTML: "", textContent: "", checked: false, open: false, disabled: false,
      dataset: {}, handlers: new Map(), classList: { toggle() {}, add() {}, remove() {} }, setAttribute() {}, removeAttribute() {},
      addEventListener(event, fn) { this.handlers.set(event, fn); }, removeEventListener(event) { this.handlers.delete(event); },
      replaceChildren() { this.innerHTML = ""; }, showModal() { this.open = true; }, close() { this.open = false; },
      reset() { for (const entry of nodes.values()) entry.value = ""; },
      querySelector(selector) { return node(selector.match(/"([^"]+)"/)?.[1] || selector); }, querySelectorAll() { return []; }, contains() { return true; }
    });
    return nodes.get(name);
  }
  const container = node("container");
  const state = { user: { uid: "alice", name: "Alice", email: "alice@example.test" }, familyId: "family", space: "all", generation: 1,
    access: { uid: "alice", familyId: "family", active: true, verified: true, admin: true, perms: {} },
    profile: { name: "Alice", activeFamilyId: "family", familyIds: ["family"] }, families: [{ id: "family", name: "Alice family", ownerUid: "alice", inviteCode: "FH-TEST" }],
    members: [{ id: "alice", uid: "alice", familyId: "family", name: "Alice", status: "ACTIVE", role: "OWNER" }],
    items: [{ id: "memory", type: "memory", title: "Alice memory", album: "Alice album", dateMillis: 1700000000000, photos: [], _private: false },
      { id: "a1", type: "account", title: "Alice account", openingBalance: 1000, _private: false }, { id: "a2", type: "account", title: "Alice wallet", _private: false }], expenses: [], now: 1800000000000 };
  Object.assign(state, initial);
  const calls = [], adapter = {
    getState: () => state, canWrite: () => true,
    captureScope: () => ({ uid: state.user?.uid, familyId: state.familyId, generation: state.generation }),
    assertScope(scope) { if (!scope || scope.uid !== state.user?.uid || scope.familyId !== state.familyId || scope.generation !== state.generation) throw new Error("Account changed"); },
    async commitIntent(intent, scope) { calls.push({ intent, scope }); return { result: "Saved" }; },
    async loadNotes() { return []; }, watchNotes() { return () => {}; },
    async loadFamilies() { return { profile: state.profile, families: state.families }; },
    async load() { return { rows: [], errors: [], checkedAt: 1800000000000 }; },
    async restore(selected, scope) { calls.push({ selected, scope }); return { result: "Restored" }; }
  };
  const panel = mount(container, adapter);
  const submit = (name) => node(name).handlers.get("submit")({ preventDefault() {} });
  const click = (name) => node(name).handlers.get("click")({});
  const delegated = (dataset) => container.handlers.get("click")({ target: { closest: () => ({ dataset, hasAttribute: (key) => key === "data-memory-album" && Object.hasOwn(dataset, "memoryAlbum") }) } });
  return { state, node, container, adapter, panel, calls, submit, click, delegated };
}

test("workspaces mount before authentication and tolerate sign-in without a family then logout", async (t) => {
  for (const [name, mount] of [["recycle", mountRecyclePanel], ["family", mountFamilyPanel], ["finance", mountFinancePanel], ["insights", mountFinanceInsightsPanel], ["memory", mountMemoryPanel]]) {
    await t.test(name, async () => {
      const h = harness(mount, { user: null, familyId: "", access: null, profile: null, families: [], members: [], items: [], expenses: [] });
      h.panel.render();
      h.state.user = { uid: "alice", name: "Alice" }; h.state.profile = { name: "Alice", familyIds: [] }; h.state.generation++;
      h.panel.render(); await tick();
      h.state.user = null; h.state.profile = null; h.state.access = null; h.state.generation++;
      h.panel.reset(); h.panel.render(); await tick();
      assert.equal(h.calls.length, 0, "initialization and auth transitions do not write records");
      h.panel.destroy();
    });
  }
});

test("insights budget form cannot reuse its draft after a pre-render family switch", async () => {
  const h = harness(mountFinanceInsightsPanel); h.click("newBudget");
  h.node("category").value = "Food"; h.node("budgetAmount").value = "1000"; h.node("period").value = "Monthly"; h.node("privacy").value = "family";
  h.state.familyId = "different"; h.submit("budgetForm"); await tick();
  assert.equal(h.calls.length, 0); assert.match(h.node("budgetStatus").textContent, /Account or space changed/);
});
test("late insights save cannot clear a new account's budget draft", async () => {
  const h = harness(mountFinanceInsightsPanel); let resolve;
  h.adapter.commitIntent = (intent) => { h.calls.push(intent); return new Promise((done) => { resolve = done; }); };
  h.click("newBudget"); h.node("category").value = "Food"; h.node("budgetAmount").value = "1000"; h.node("period").value = "Monthly"; h.node("privacy").value = "private";
  h.submit("budgetForm"); assert.equal(h.calls.length, 1);
  h.state.user = { uid: "bob", name: "Bob" }; h.state.generation++; h.panel.render(); h.click("newBudget"); h.node("category").value = "Bob's category";
  resolve({ result: "Alice's budget saved" }); await tick();
  assert.equal(h.node("category").value, "Bob's category"); assert.equal(h.node("budgetDialog").open, true); assert.notEqual(h.node("status").textContent, "Alice's budget saved");
});
test("recurring review remains bound to its rendered family even with colliding transaction IDs", async () => {
  const h = harness(mountFinanceInsightsPanel);
  h.state.expenses = Array.from({ length: 3 }, (_, index) => ({ id: `same${index}`, type: "EXPENSE", title: "Netflix", amountInr: 649, dateMillis: h.state.now - (3 - index) * 30 * 86400000 }));
  h.panel.render(); h.delegated({ insightRecurring: "family:netflix|MONTHLY" }); assert.equal(h.node("recurringDialog").open, true);
  h.state.familyId = "another-family"; h.submit("recurringForm"); await tick();
  assert.equal(h.calls.length, 0); assert.match(h.node("recurringStatus").textContent, /Account or space changed/);
});
test("switching a recurring review to weekly respects Tasks permissions before save", async () => {
  const h = harness(mountFinanceInsightsPanel);
  h.state.expenses = Array.from({ length: 3 }, (_, index) => ({ id: `same${index}`, type: "EXPENSE", title: "Netflix", amountInr: 649, dateMillis: h.state.now - (3 - index) * 30 * 86400000 }));
  h.adapter.canWrite = (_private, type) => type !== "reminder";
  h.panel.render(); h.delegated({ insightRecurring: "family:netflix|MONTHLY" }); h.node("frequency").value = "WEEKLY";
  h.node("frequency").handlers.get("change")(); assert.equal(h.node("saveRecurring").disabled, true);
  h.submit("recurringForm"); await tick(); assert.equal(h.calls.length, 0); assert.match(h.node("recurringStatus").textContent, /Edit access changed/);
});
test("insights teardown clears account values, pattern evidence and closed dialog text", () => {
  const h = harness(mountFinanceInsightsPanel); h.click("newBudget"); h.node("recurringEvidence").textContent = "Old account payments"; h.panel.reset();
  for (const key of ["budgetTitle", "recurringEvidence", "coverage", "budgetCoverage", "trackingDescription"]) assert.equal(h.node(key).textContent, "");
  for (const key of ["health", "parts", "subscriptions", "budgets", "recurring", "categories"]) assert.equal(h.node(key).innerHTML, "");
  assert.equal(h.node("budgetDialog").open, false);
});

test("demo memory preview can open authoring while uploads stay disabled", () => {
  const h = harness(mountMemoryPanel); h.state.demo = true; h.panel.render(); h.click("new");
  assert.equal(h.node("editor").open, true); assert.equal(h.node("files").disabled, true); assert.equal(h.node("upload").disabled, true);
});

test("memory comment and reaction cannot be repurposed to a colliding ID after a pre-render family switch", async () => {
  const h = harness(mountMemoryPanel); h.node("comment").value = "Old family's private conversation";
  h.state.familyId = "another"; h.state.access.familyId = "another";
  h.submit("commentForm"); await tick();
  h.delegated({ memoryReaction: "❤️" }); await tick();
  assert.equal(h.calls.length, 0); assert.match(h.node("status").textContent, /Account or space changed/);
});
test("a late memory comment result cannot clear a new account's draft", async () => {
  const h = harness(mountMemoryPanel); let resolve;
  h.adapter.commitIntent = (intent) => { h.calls.push(intent); return new Promise((done) => { resolve = done; }); };
  h.node("comment").value = "Alice comment"; h.submit("commentForm");
  h.state.user = { uid: "bob", name: "Bob" }; h.state.access.uid = "bob"; h.state.generation++;
  h.panel.render(); h.node("comment").value = "Bob's new draft";
  resolve({ result: "Alice saved" }); await tick();
  assert.equal(h.node("comment").value, "Bob's new draft"); assert.notEqual(h.node("status").textContent, "Alice saved");
});
test("memory reset clears closed confirmation text, album names and private details", () => {
  const h = harness(mountMemoryPanel); h.click("delete"); assert.match(h.node("confirmTitle").textContent, /Alice memory/);
  h.panel.reset();
  for (const key of ["confirmTitle", "confirmText", "title", "story", "meta", "anniversaries", "uploadNote"]) assert.equal(h.node(key).textContent, "");
  assert.equal(h.node("albumNames").innerHTML, ""); assert.equal(h.node("confirmDialog").open, false);
});
test("family profile and budget forms reject a pre-render account or family switch", async () => {
  const h = harness(mountFamilyPanel); await tick();
  h.node("displayName").value = "Old account name"; h.node("photoAction").value = "keep";
  h.state.user = { uid: "bob", name: "Bob" }; h.state.generation++;
  h.submit("profileForm"); await tick(); assert.equal(h.calls.length, 0);
  assert.match(h.node("status").textContent, /Account or family changed/);
  h.panel.render(); await tick(); h.node("monthlyBudget").value = "1000"; h.state.familyId = "different";
  h.submit("budgetForm"); await tick(); assert.equal(h.calls.length, 0);
});
test("family reset removes old family names, invite codes, profile email and dialog text", async () => {
  const h = harness(mountFamilyPanel); await tick(); h.panel.reset();
  for (const key of ["selectedName", "code", "profileEmail", "dialogTitle", "dialogText"]) assert.equal(h.node(key).textContent, "");
});
test("finance transfer form cannot record old values in a new family with the same account IDs", async () => {
  const h = harness(mountFinancePanel);
  h.node("from").value = "family:a1"; h.node("to").value = "family:a2"; h.node("transferAmount").value = "10"; h.node("transferDate").value = "2026-12-01";
  h.state.familyId = "new-family"; h.submit("transferForm"); await tick();
  assert.equal(h.calls.length, 0); assert.match(h.node("transferState").textContent, /Account or space changed/);
});
test("finance teardown clears account choices and due-specific dialog details", () => {
  const h = harness(mountFinancePanel); h.node("dialogDescription").textContent = "Alice's loan";
  h.panel.reset(); assert.equal(h.node("dialogDescription").textContent, "");
  for (const key of ["from", "to", "paymentAccount", "accounts", "cards", "loans", "dues"]) assert.equal(h.node(key).innerHTML, "");
});
test("recycle restore cannot repurpose an old preview after a family switch before render", async () => {
  const h = harness(mountRecyclePanel), row = { id: "same", collection: "items", private: false, token: "preview", record: { type: "note", title: "Alice note", isDeleted: true } };
  h.adapter.load = async () => ({ rows: [row], errors: [], checkedAt: 1800000000000 }); await h.panel.refresh();
  h.state.familyId = "different";
  await h.node("list").handlers.get("click")({ target: { closest: () => ({ dataset: { recycleRestore: recycleKey(row) } }) } });
  assert.equal(h.calls.length, 0);
});
test("a late recycle restore cannot erase the next account's freshly loaded rows", async () => {
  const h = harness(mountRecyclePanel), old = { id: "same", collection: "items", private: true, token: "old", record: { type: "note", title: "Alice note", isDeleted: true } };
  h.adapter.load = async () => ({ rows: [old], errors: [], checkedAt: 1800000000000 }); await h.panel.refresh();
  let resolve; h.adapter.restore = () => new Promise((done) => { resolve = done; });
  const pending = h.node("list").handlers.get("click")({ target: { closest: () => ({ dataset: { recycleRestore: recycleKey(old) } }) } });
  h.state.user = { uid: "bob", name: "Bob" }; h.state.access.uid = "bob"; h.state.generation++; h.panel.render();
  h.adapter.load = async () => ({ rows: [{ ...old, token: "new", record: { ...old.record, title: "Bob note" } }], errors: [], checkedAt: 1800000000000 });
  await h.panel.refresh(); resolve({ result: "Alice restored" }); await pending;
  assert.match(h.node("list").innerHTML, /Bob note/); assert.notEqual(h.node("status").textContent, "Alice restored");
});
