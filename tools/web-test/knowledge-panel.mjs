import assert from "node:assert/strict";
import test from "node:test";
import { mountKnowledgePanel } from "../../web/knowledge-panel.mjs";
import { knowledgePlan } from "../../web/knowledge-tools.mjs";

const pending = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
function harness() {
  const nodes = new Map(), node = (id) => {
    if (!nodes.has(id)) nodes.set(id, { value: "", checked: false, hidden: false, disabled: false, dataset: {}, innerHTML: "", textContent: "", files: [], handlers: new Map(), addEventListener(event, fn) { this.handlers.set(event, fn); }, removeEventListener(event) { this.handlers.delete(event); }, replaceChildren() { this.innerHTML = ""; } });
    return nodes.get(id);
  };
  const container = { dataset: {}, innerHTML: "", querySelector: (selector) => node(selector.match(/"([^"]+)"/)[1]), replaceChildren() { this.innerHTML = ""; } };
  const state = { user: { uid: "alice", name: "Alice" }, familyId: "family", space: "all", generation: 1, now: 1800000000000, items: [] }, commits = [], requests = [], plans = [];
  const adapter = { getState: () => state, captureScope: () => ({ uid: state.user.uid, familyId: state.familyId, generation: state.generation }), assertScope: (scope) => { if (!scope || scope.uid !== state.user.uid || scope.familyId !== state.familyId || scope.generation !== state.generation) throw new Error("Scope changed"); },
    commitIntent: async (intent) => { commits.push(intent); const plan = knowledgePlan(intent, state); plans.push(plan); return plan; },
    research: async (request) => { requests.push(request); return { text: "An answer", model: "Gemini", searched: false, sources: [] }; }
  };
  const panel = mountKnowledgePanel(container, adapter), submit = (id) => node(id).handlers.get("submit")({ preventDefault() {} });
  const draftId = () => node("captures").innerHTML.match(/data-capture-save="([^"]+)"/)?.[1];
  const saveCapture = (id = draftId()) => node("captures").handlers.get("click")({ target: { closest: (selector) => selector === "[data-capture-save]" ? { dataset: { captureSave: id } } : null } });
  return { state, node, panel, adapter, commits, requests, plans, submit, saveCapture, draftId };
}

test("captures remain local until the user files them to personal knowledge", async () => {
  const h = harness(); h.node("captureText").value = 'A note <img src=x onerror="bad()">\nhttps://example.com/article';
  h.submit("captureForm"); assert.equal(h.commits.length, 0); assert.equal(h.requests.length, 0); assert.match(h.node("captures").innerHTML, /&lt;img/); assert.doesNotMatch(h.node("captures").innerHTML, /<img/);
  await h.saveCapture(); assert.equal(h.commits.length, 1); assert.equal(h.commits[0].private, true); assert.equal(h.plans[0].mutations[0].data.kind, "Link"); assert.match(h.node("captureCount").textContent, /^0 local/);
});

test("space switches clear browser-owned private capture drafts", async () => {
  const h = harness(); h.node("captureText").value = "Private capture"; h.submit("captureForm"); const oldId = h.draftId();
  h.state.space = "family"; h.panel.render(); assert.match(h.node("captureCount").textContent, /^0 local/); assert.doesNotMatch(h.node("captures").innerHTML, /Private capture/);
  await h.saveCapture(oldId); assert.equal(h.commits.length, 0);
});

test("research sends only the explicit topic/request and saving is a separate action", async () => {
  const h = harness(); h.state.items = [{ type: "account", title: "Private bank data" }]; h.node("topic").value = "Compare battery types";
  h.adapter.research = async (request) => { h.requests.push(request); return { text: "Answer with an unverified URL https://made-up.example/", model: "Gemini test", searched: false, sources: [{ title: '<img src=x onerror="bad()">', url: "https://example.com/source" }, { title: "Unsafe", url: "javascript:alert(1)" }] }; };
  await h.submit("researchForm"); assert.equal(h.requests.length, 1); assert.equal(h.requests[0].webSearch, false); assert.deepEqual(Object.keys(h.requests[0]).sort(), ["signal", "system", "topic", "webSearch"]);
  assert.doesNotMatch(JSON.stringify(h.requests[0]), /Private bank data/); assert.equal(h.commits.length, 0); assert.match(h.node("researchMeta").textContent, /no web search reported/);
  assert.doesNotMatch(h.node("sources").innerHTML, /javascript:|made-up.example|<img/); assert.match(h.node("sources").innerHTML, /&lt;img/);
  await h.node("researchSave").handlers.get("click")(); assert.equal(h.commits.length, 1); assert.equal(h.plans[0].mutations[0].data.kind, "Research");
});

test("cancelled research cannot overwrite or abort a newer request", async () => {
  const h = harness(), first = pending(), second = pending();
  h.adapter.research = (request) => { h.requests.push(request); return h.requests.length === 1 ? first.promise : second.promise; };
  h.node("topic").value = "First question"; const old = h.submit("researchForm"); h.node("researchCancel").handlers.get("click")(); assert.equal(h.requests[0].signal.aborted, true);
  h.node("topic").value = "New question"; h.node("webSearch").checked = true; const current = h.submit("researchForm");
  first.reject(Object.assign(new Error("Aborted"), { name: "AbortError" })); await old; assert.equal(h.requests[1].signal.aborted, false);
  second.resolve({ text: "Current answer", model: "Gemini", searched: true, sources: [] }); await current;
  assert.equal(h.node("answer").textContent, "Current answer"); assert.match(h.node("researchMeta").textContent, /no usable source links/); assert.equal(h.commits.length, 0);
});

test("research withholds an answer when required provider suggestions cannot render safely", async () => {
  const h = harness(); h.node("topic").value = "Search a question"; h.node("webSearch").checked = true;
  h.adapter.research = async () => ({ text: "Grounded answer must not appear", model: "Gemini", searched: true, sources: [], searchSuggestions: { html: '<script>bad()</script><a href="https://evil.example/">Search</a>', queries: ["question"] } });
  await h.submit("researchForm"); assert.equal(h.node("answer").textContent, ""); assert.equal(h.node("result").hidden, true);
  assert.match(h.node("researchStatus").textContent, /safe|supported/i); assert.doesNotMatch(h.node("suggestions").innerHTML, /script|evil.example/);
  await h.node("researchSave").handlers.get("click")(); assert.equal(h.commits.length, 0);
});

test("late provider responses and text-file reads are discarded after account changes", async () => {
  const h = harness(), response = pending(); h.adapter.research = (request) => { h.requests.push(request); return response.promise; };
  h.node("topic").value = "Alice question"; const answering = h.submit("researchForm");
  h.state.user = { uid: "bob" }; h.state.generation++; h.panel.render(); assert.equal(h.requests[0].signal.aborted, true);
  response.resolve({ text: "Alice private answer", searched: true, model: "Gemini", sources: [] }); await answering;
  assert.equal(h.node("answer").textContent, ""); assert.equal(h.node("result").hidden, true);
  const file = pending(); h.node("captureFile").files = [{ name: "bob.txt", size: 20, arrayBuffer: () => file.promise }]; const reading = h.node("captureFile").handlers.get("change")();
  h.state.user = { uid: "carol" }; h.state.generation++; h.panel.render(); file.resolve(new TextEncoder().encode("Bob private file").buffer); await reading;
  assert.equal(h.node("captureText").value, ""); assert.equal(h.commits.length, 0);
});

test("a stale capture save does not remove another account's new draft", async () => {
  const h = harness(), save = pending(); h.adapter.commitIntent = () => save.promise;
  h.node("captureText").value = "Alice note"; h.submit("captureForm"); const saving = h.saveCapture();
  h.state.user = { uid: "bob" }; h.state.generation++; h.panel.render(); h.node("captureText").value = "Bob note"; h.submit("captureForm");
  save.resolve({ result: "Alice saved" }); await saving;
  assert.match(h.node("captures").innerHTML, /Bob note/); assert.doesNotMatch(h.node("status").textContent, /Alice saved/);
});

test("a credential lease invalidated at the final reply boundary cannot render or save research", async () => {
  const h = harness(); h.node("topic").value = "An owner-scoped question";
  h.adapter.research = async () => ({ text: "Stale credential reply", model: "Fixture", searched: false, sources: [],
    assertCurrent() { throw new Error("The AI key settings changed."); } });
  await h.submit("researchForm");
  assert.equal(h.node("answer").textContent, ""); assert.equal(h.node("result").hidden, true);
  assert.match(h.node("researchStatus").textContent, /key settings changed/);
  await h.node("researchSave").handlers.get("click")(); assert.equal(h.commits.length, 0);
  assert.equal(h.node("webSearch").disabled, true);
});
