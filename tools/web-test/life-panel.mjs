import assert from "node:assert/strict";
import test from "node:test";
import { mountLifePanel } from "../../web/life-panel.mjs";

const tick = () => new Promise((resolve) => setImmediate(resolve));
function harness(mode = "study") {
  const nodes = new Map();
  const node = (name) => {
    if (!nodes.has(name)) nodes.set(name, { value: "", innerHTML: "", textContent: "", disabled: false, handlers: new Map(),
      addEventListener(event, fn) { this.handlers.set(event, fn); }, removeEventListener(event) { this.handlers.delete(event); },
      replaceChildren() { this.innerHTML = ""; }, reset() { for (const name of ["title", "options", "details"]) node(name).value = ""; } });
    return nodes.get(name);
  };
  const container = { dataset: {}, innerHTML: "", querySelector(selector) { return node(selector.match(/"([^"]+)"/)?.[1] || "reveal"); }, replaceChildren() {} };
  const state = { user: { uid: "alice", name: "Alice" }, familyId: "family", space: "all", now: 1700000000000, generation: 1,
    items: [{ id: "card", type: "flashcard", _private: true, deck: "Test", front: "<script>Question</script>", back: "Answer <b>text</b>", box: 1, nextReview: 0 }] };
  const intents = [];
  const adapter = {
    getState: () => state, canWrite: () => true,
    captureScope: () => ({ uid: state.user.uid, familyId: state.familyId, generation: state.generation }),
    assertScope: (scope) => { if (scope.uid !== state.user.uid || scope.familyId !== state.familyId || scope.generation !== state.generation) throw new Error("Scope changed"); },
    commitIntent: async (intent) => { intents.push(intent); return { result: "Saved" }; }, openRecords() {}
  };
  const panel = mountLifePanel(container, adapter, { mode });
  const clickStudy = (kind) => node("study").handlers.get("click")({ target: { closest: (selector) =>
    selector === "[data-life-reveal]" && kind === "reveal" ? {} : selector === "[data-life-grade]" && kind !== "reveal"
      ? { disabled: false, dataset: { lifeGrade: kind } } : null } });
  return { state, node, adapter, panel, intents, clickStudy };
}

test("a flashcard hides its escaped answer until reveal, then grading schedules exactly one action", async () => {
  const h = harness();
  assert.match(h.node("study").innerHTML, /&lt;script&gt;Question&lt;\/script&gt;/);
  assert.doesNotMatch(h.node("study").innerHTML, /Answer/);
  h.clickStudy("known");
  assert.equal(h.intents.length, 0);
  h.clickStudy("reveal");
  assert.match(h.node("study").innerHTML, /Answer &lt;b&gt;text&lt;\/b&gt;/);
  h.clickStudy("known");
  await tick();
  assert.equal(h.intents.length, 1);
  assert.deepEqual(h.intents[0].expected, { box: 1, nextReview: 0 });
  assert.equal(h.intents[0].knew, true);
  assert.match(h.node("study").innerHTML, /All caught up/);
  h.clickStudy("known");
  assert.equal(h.intents.length, 1, "a pending listener update must not allow the same card to be graded twice");
});

test("a late proposal save cannot clear a different account's draft", async () => {
  const h = harness("decisions");
  let resolve;
  h.adapter.commitIntent = (intent) => { h.intents.push(intent); return new Promise((done) => { resolve = done; }); };
  h.node("title").value = "Alice proposal"; h.node("options").value = "One, Two";
  h.node("form").handlers.get("submit")({ preventDefault() {} });
  h.state.user = { uid: "bob" }; h.state.generation++;
  h.panel.render();
  h.node("title").value = "Bob draft";
  resolve({ result: "Alice saved" }); await tick();
  assert.equal(h.node("title").value, "Bob draft");
  assert.notEqual(h.node("status").textContent, "Alice saved");
});

test("a stale form cannot silently move to a new family before the next render", async () => {
  const h = harness("decisions");
  h.node("title").value = "Old family proposal"; h.node("options").value = "One, Two";
  h.state.familyId = "another";
  h.node("form").handlers.get("submit")({ preventDefault() {} });
  await tick();
  assert.equal(h.intents.length, 0);
  assert.match(h.node("status").textContent, /Account or space changed/);
});
