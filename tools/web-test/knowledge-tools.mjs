import assert from "node:assert/strict";
import test from "node:test";
import { KNOWLEDGE_LIMITS, knowledgeSourceUrl, captureDraft, capturedTextFile, researchRequest, normalizeResearchReply, knowledgePlan, withKnowledgeDocuments, knowledgeContextKey } from "../../web/knowledge-tools.mjs";

const state = { user: { uid: "alice", name: "Alice" }, familyId: "family", space: "personal", items: [], now: 1800000000000 };
const base = { ownerUid: "alice", contextKey: knowledgeContextKey(state), operationId: "draft-operation-123", private: true, confirmed: true };
const draft = captureDraft({ id: base.operationId, content: "Read this later\nhttps://example.com/article", at: 1790000000000 });

test("capture uses native private knowledge fields without a fake mobile file path", () => {
  const plan = knowledgePlan({ ...base, kind: "save-capture", draft }, state), change = plan.mutations[0];
  assert.deepEqual(plan.reads, [{ collection: "items", id: "web_knowledge_draft-operation-123", private: true }]);
  assert.equal(change.createOnly, true); assert.equal(change.data.type, "knowledge"); assert.equal(change.data.kind, "Link"); assert.equal(change.data.title, "Read this later");
  assert.equal(change.data.url, "https://example.com/article"); assert.equal(change.data.createdByUid, "alice"); assert.equal(change.data.localFile, undefined);
  const typed = captureDraft({ id: base.operationId, fileName: "notes.txt", content: "A short note", at: 1790000000000 });
  const file = knowledgePlan({ ...base, kind: "save-capture", draft: typed }, state).mutations[0].data;
  assert.equal(file.kind, "Note"); assert.equal(file.sourceFileName, "notes.txt"); assert.equal(file.content, "A short note");
});

test("safe source links are passive HTTP(S), never active URLs or embedded credentials", () => {
  for (const url of ["javascript:alert(1)", "data:text/html,<h1>x</h1>", "file:///etc/passwd", "https://user:password@example.com/", "//example.com", "https://examp\nle.com", "https://example.com/white space"]) assert.equal(knowledgeSourceUrl(url), "");
  assert.equal(knowledgeSourceUrl("https://example.com/research?q=one"), "https://example.com/research?q=one");
  assert.equal(knowledgeSourceUrl("http://example.com/"), "http://example.com/");
  assert.equal(captureDraft({ id: base.operationId, content: "javascript:alert(1)", at: 1790000000000 }).url, "");
});

test("text files are decoded locally with bounds and unsupported binaries rejected", () => {
  assert.equal(capturedTextFile(new TextEncoder().encode("\ufeffA note"), "note.md"), "A note");
  assert.throws(() => capturedTextFile(new Uint8Array([1, 2]), "photo.pdf"), /Pictures and PDFs/);
  assert.throws(() => capturedTextFile(new Uint8Array([0xc3, 0x28]), "broken.txt"), /UTF-8/);
  assert.throws(() => capturedTextFile(new Uint8Array(KNOWLEDGE_LIMITS.fileBytes + 1), "big.txt"), /256 KB/);
  assert.throws(() => captureDraft({ id: base.operationId, content: "x".repeat(KNOWLEDGE_LIMITS.text + 1) }), /at most/);
});

test("research metadata never invents sources from answer prose", () => {
  const request = researchRequest("Compare two options", false); assert.equal(request.webSearch, false); assert.match(request.system, /never invent sources/);
  const reply = normalizeResearchReply({ text: "Claimed URL: https://invented.example/article", model: "Gemini model", searched: false, sources: [] });
  assert.equal(reply.sources.length, 0); assert.equal(reply.searched, false);
  const unsafe = normalizeResearchReply({ text: "Answer", model: "Model", searched: true, sources: [{ title: "Unsafe", url: "javascript:alert(1)" }, { title: "Official", url: "https://example.com/source" }, { title: "Duplicate", url: "https://example.com/source" }] });
  assert.equal(unsafe.sources.length, 1); assert.equal(unsafe.omittedSources, 2); assert.equal(unsafe.sources[0].title, "Official");
  const plan = knowledgePlan({ ...base, kind: "save-research", topic: request.topic, reply: unsafe }, state), data = plan.mutations[0].data;
  assert.deepEqual([data.kind, data.tags, data.researchModel, data.researchSearched], ["Research", "research", "Model", true]); assert.match(data.content, /Sources:\n- Official: https:\/\/example.com\/source/); assert.doesNotMatch(data.content, /javascript:/);
});

test("knowledge saves are private, scope-bound and replay-safe without reviving a deleted note", () => {
  const intent = { ...base, kind: "save-capture", draft }, first = knowledgePlan(intent, state);
  const next = withKnowledgeDocuments(state, first.mutations.map((m) => ({ ...m, data: m.data })));
  assert.equal(knowledgePlan(intent, next).alreadyRecorded, true); next.items[0].isDeleted = true; assert.equal(knowledgePlan(intent, next).mutations.length, 0);
  next.items[0]._knowledgeOperationId = "another"; assert.throws(() => knowledgePlan(intent, next), /No saved note was overwritten/);
  for (const change of [{ ownerUid: "bob" }, { private: false }, { confirmed: false }, { contextKey: knowledgeContextKey({ ...state, space: "family" }) }]) assert.throws(() => knowledgePlan({ ...intent, ...change }, state));
  assert.throws(() => withKnowledgeDocuments(state, [{ collection: "items", id: first.mutations[0].id, private: false, data: {} }]), /private knowledge/);
  const other = { ...state, items: [{ id: first.mutations[0].id, _private: false, title: "Family row" }] };
  assert.equal(withKnowledgeDocuments(other, [{ ...first.mutations[0], data: first.mutations[0].data }]).items.length, 2);
});
