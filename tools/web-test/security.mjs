import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import * as sessionSecurity from "../../web/session-security.mjs";
import * as syncState from "../../web/sync-state.mjs";
import * as statementCsv from "../../web/statement-csv.mjs";
import { buildFitnessPlan } from "../../web/fitness-coach.mjs";

const { createAccountSession, attachmentMime, attachmentPartCount, mediaCacheKey } = sessionSecurity;

test("credentials and stale callbacks cannot cross account lifetimes", () => {
  const session = createAccountSession();
  assert.throws(() => session.setKey("secret"));
  const a = session.begin("alice");
  session.setKey("alice-key");
  assert.equal(session.getKey(), "alice-key");
  session.begin("bob");
  assert.equal(session.getKey(), "");
  assert.equal(session.isCurrent(a), false);
  session.begin("alice");
  assert.equal(session.isCurrent(a), false, "returning to the same UID must not revive an old operation");
  session.setKey("new-key");
  session.begin(null);
  assert.equal(session.getKey(), "");
});

test("only passive photo/audio MIME types are previewed; other files are downloads", () => {
  for (const mime of ["text/html", "application/xhtml+xml", "image/svg+xml", "text/javascript", ""]) {
    assert.throws(() => attachmentMime({ kind: "photo", mime }));
    assert.throws(() => attachmentMime({ kind: "voice", mime }));
    assert.equal(attachmentMime({ kind: "file", mime }), "application/octet-stream");
  }
  assert.equal(attachmentMime({ kind: "photo", mime: "image/jpeg" }), "image/jpeg");
  assert.equal(attachmentMime({ kind: "photo", mime: "IMAGE/PNG" }), "image/png");
  assert.equal(attachmentMime({ kind: "voice", mime: "audio/webm;codecs=opus" }), "audio/webm");
  for (const parts of [0, -1, 1.5, 9, Infinity, "unbounded"]) assert.throws(() => attachmentPartCount({ id: "valid_id", parts }));
  for (const id of ["", "../escape", "a/b", "x".repeat(129)]) assert.throws(() => attachmentPartCount({ id, parts: 1 }));
  assert.equal(attachmentPartCount({ id: "valid_id", parts: 8 }), 8);
  assert.notEqual(mediaCacheKey("alice", "family", "file"), mediaCacheKey("bob", "family", "file"));
  assert.notEqual(mediaCacheKey("alice", "family", "file"), mediaCacheKey("alice", "other", "file"));
});

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

// Execute the actual app with inert UI/Firebase adapters; tests exercise its async event handlers.
function appHarness() {
  const nodes = new Map(), writes = [], deletes = [], updates = [], listeners = [], revoked = [], storage = new Map([["fh_gemini", "ownerless-legacy-key"]]);
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, {
      value: "", dataset: {}, textContent: "", checked: false, handlers: new Map(),
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      addEventListener(type, fn) { this.handlers.set(type, fn); },
      querySelector() { return node("nested"); }, querySelectorAll() { return []; },
      reset() {}, replaceChildren() {}, appendChild() {}, remove() {}, close() {}, showModal() {}, focus() {},
      removeAttribute() {}, pause() {}, load() {}, async decode() {}, matches() { return false; }
    });
    return nodes.get(id);
  }
  const state = { authCallback: null, read: async () => ({ exists: () => false, data: () => ({}) }),
    write: async () => {}, remove: async () => {}, update: async () => {},
    transact: async (callback) => callback({ get: async () => ({ exists: () => false }), set: (ref, data) => writes.push({ path: ref.path, data }) }),
    fetch: async () => { throw new Error("unexpected fetch"); } };
  const localStorage = { getItem: (key) => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) };
  const context = vm.createContext({
    ...sessionSecurity, ...syncState, ...statementCsv, buildFitnessPlan, console, URLSearchParams, AbortController, Blob, atob,
    URL: class extends URL { static createObjectURL() { return "blob:https://app.test/safe"; } static revokeObjectURL(url) { revoked.push(url); } },
    crypto: { randomUUID: () => "test-conversation" },
    localStorage, sessionStorage: { ...localStorage, getItem: () => null },
    location: { search: "", hash: "", origin: "https://app.test" }, history: { replaceState() {} },
    performance: { now: () => 0 }, matchMedia: () => ({ matches: false, addEventListener() {} }),
    document: { getElementById: node, querySelector: node, querySelectorAll: () => [], addEventListener() {}, documentElement: { dataset: {} }, createElement: node },
    window: { addEventListener() {} }, navigator: {}, confirm: () => true,
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {}, requestAnimationFrame() {},
    initializeApp: () => ({}), getAuth: () => ({}), initializeFirestore: () => ({}), persistentLocalCache: () => ({}), persistentMultipleTabManager: () => ({}),
    onAuthStateChanged: (_, fn) => { state.authCallback = fn; },
    signOut: async () => state.authCallback(null), runTransaction: (_, callback) => state.transact(callback),
    doc: (parent, ...path) => ({ path: parent?.path ? [...parent.path, ...(path.length ? path : ["auto-id"])] : path }), collection: (_, ...path) => ({ path }), query: (ref) => ref,
    getDoc: (ref) => state.read(ref), getDocFromServer: (ref) => state.read(ref),
    setDoc: async (ref, data) => { writes.push({ path: ref.path, data }); return state.write(ref, data); },
    updateDoc: async (ref, data) => { updates.push({ path: ref.path, data }); return state.update(ref, data); },
    deleteDoc: async (ref) => { deletes.push(ref.path); return state.remove(ref); },
    onSnapshot: (...args) => { listeners.push(args); return () => {}; },
    where() {}, orderBy() {}, limit() {}, serverTimestamp: () => 1,
    fetch: (...args) => state.fetch(...args)
  });
  const source = readFileSync(new URL("../../web/app.js", import.meta.url), "utf8").replace(/^import[\s\S]*?;\n/gm, "");
  vm.runInContext(source, context, { filename: "web/app.js" });
  return { context, node, state, writes, deletes, updates, listeners, revoked, storage, run: (source) => vm.runInContext(source, context) };
}
const user = (uid) => ({ uid, displayName: uid, email: `${uid}@example.test` });
const tick = () => new Promise((r) => setImmediate(r));

test("late sign-in reads and Firestore snapshots cannot repopulate another account", async () => {
  const h = appHarness(), firstRead = deferred();
  h.state.read = ({ path }) => path[1] === "alice" ? firstRead.promise : Promise.resolve({ exists: () => true, data: () => ({ name: "Bob" }) });
  const aliceLoad = h.state.authCallback(user("alice"));
  await h.state.authCallback(user("bob"));
  firstRead.resolve({ exists: () => true, data: () => ({ name: "Alice", familyIds: ["private-family"] }) });
  await aliceLoad;
  assert.equal(h.run("S.user.uid"), "bob");
  assert.equal(h.run("S.profile.name"), "Bob");
  assert.equal(h.storage.has("fh_gemini"), false);
  const bobExpenses = h.listeners.find((args) => args[0].path?.join("/") === "users/bob/expenses");
  await h.state.authCallback(null);
  await h.state.authCallback(user("carol"));
  bobExpenses[2]({ docs: [{ id: "private", data: () => ({ title: "Bob's private data" }) }], metadata: {} });
  assert.equal(h.run("S.mine.expenses.length"), 0);
});

test("web private notes use the owner path and the Android record format", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family"; S.shared.items = [{ id: "note", type: "note", title: "Shared note" }];');
  await h.run('writePrivateNote({ title: "Packing", body: "First line\\nSecond line" })');
  const saved = h.writes[0];
  assert.equal(saved.path.join("/"), "users/alice/items/auto-id");
  assert.equal(saved.data.type, "note");
  assert.equal(saved.data.createdByUid, "alice");
  assert.equal(saved.data.notes, "First line\nSecond line");

  await h.run('writePrivateNote({ id: "note", title: "Attempt to change shared note" })');
  assert.equal(h.updates.length, 0);
  h.run('S.mine.items = [{ id: "note", type: "note", title: "<b>Private</b>" }]; renderPrivateNotes();');
  assert.match(h.node("privateNotes").innerHTML, /&lt;b&gt;Private&lt;\/b&gt;/);
  assert.doesNotMatch(h.node("privateNotes").innerHTML, /Shared note/);
  await h.run('writePrivateNote({ id: "note", title: "Edited", body: "Updated" })');
  assert.equal(h.updates[0].path.join("/"), "users/alice/items/note");
  await h.run('writePrivateNote({ id: "note", remove: true })');
  assert.equal(h.deletes[0].join("/"), "users/alice/items/note");
});

test("a pending private note save cannot reset another account's draft", async () => {
  const h = appHarness(), pending = deferred();
  await h.state.authCallback(user("alice"));
  h.state.write = () => pending.promise;
  const saving = h.run('writePrivateNote({ title: "Alice note", body: "Private" })');
  await h.state.authCallback(user("bob"));
  h.node("noteTitle").value = "Bob draft";
  pending.resolve();
  await saving;
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].path.join("/"), "users/alice/items/auto-id");
  assert.equal(h.node("noteTitle").value, "Bob draft");
  assert.equal(h.node("noteStatus").textContent, "");
});

test("web trip editor uses Android fields and honors family access", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family"; S.members = [{ uid: "alice", status: "ACTIVE", perms: { travel: "view" } }];');
  h.node("tripNew").handlers.get("click")();
  assert.equal(h.run("tripEditor"), null);
  h.run('S.members[0].perms.travel = "edit"; openTripEditor();');
  h.node("tripDestination").value = "Pune";
  h.node("tripItinerary").value = "Visit family";
  h.node("tripStart").value = "2027-02-30";
  h.node("tripEnd").value = "2027-03-05";
  const submit = () => h.node("tripForm").handlers.get("submit")({ preventDefault() {} });
  await submit();
  assert.equal(h.writes.length, 0);
  h.node("tripStart").value = "2027-03-02";
  h.node("tripBudget").value = "4500.50";
  await submit();
  assert.equal(h.writes[0].path.join("/"), "families/family/trips/auto-id");
  assert.equal(h.writes[0].data.destination, "Pune");
  assert.equal(h.writes[0].data.itineraryNotes, "Visit family");
  assert.equal(h.writes[0].data.estimatedBudgetInr, 4500.5);
  assert.equal(h.run("tripEditor"), null);
});

test("switching families invalidates a pending trip editor", async () => {
  const h = appHarness(), pending = deferred();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family"; S.members = [{ uid: "alice", status: "ACTIVE" }]; openTripEditor({ id: "trip", destination: "Pune" });');
  h.state.update = () => pending.promise;
  const saving = h.node("tripForm").handlers.get("submit")({ preventDefault() {} });
  h.run('closeFamilyUi(); S.familyId = "another"; openTripEditor();');
  h.node("tripStatus").textContent = "New draft";
  pending.resolve();
  await saving;
  assert.equal(h.updates[0].path.join("/"), "families/family/trips/trip");
  assert.equal(h.run("tripEditor.familyId"), "another");
  assert.equal(h.node("tripStatus").textContent, "New draft");
});

test("saved product links must use HTTPS and writes stay in the owner collection", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family"; openProductEditor();');
  h.node("productTitle").value = "Backpack";
  h.node("productPrice").value = "1150.99";
  h.node("productTarget").value = "1000";
  const submit = () => h.node("productForm").handlers.get("submit")({ preventDefault() {} });
  for (const value of ["javascript:alert(1)", "http://example.test", "https://user:pass@example.test"]) {
    h.node("productLink").value = value;
    await submit();
  }
  assert.equal(h.writes.length, 0);
  h.node("productLink").value = "https://example.test/store";
  await submit();
  assert.equal(h.writes[0].path.join("/"), "users/alice/items/auto-id");
  assert.equal(h.writes[0].data.type, "product");
  assert.equal(h.writes[0].data.price, 1150.99);
  assert.equal(h.writes[0].data.link, "https://example.test/store");
  h.run('S.mine.items = [{ id: "x", type: "product", title: "Old product", link: "javascript:alert(1)" }]; renderProducts();');
  assert.doesNotMatch(h.node("productList").innerHTML, /javascript:|Open store/);
});

test("memory photos validate ownership, format, and account boundaries", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family"; S.members = [{ uid: "alice", status: "ACTIVE", perms: { memories: "none" } }];');
  h.run('S.shared.memories = [{ id: "shared", type: "memory" }]; S.mine.items = [{ id: "mine", type: "memory" }];');
  assert.equal(h.run('visibleMemories().map((row) => row.id).join(",")'), "mine");

  const makeViewer = () => h.run('memoryViewer = { id: "mine", title: "Album", private: true, uid: "alice", familyId: "family", photos: [{ id: "photo", parts: 1 }], session: accountSession.capture() };');
  makeViewer();
  h.state.read = async (ref) => {
    assert.equal(ref.path.join("/"), "users/alice/memoryParts/photo_0");
    return { exists: () => true, data: () => ({ memoryId: "wrong", data: "/9j/4A==" }) };
  };
  await h.run("openMemoryPhoto(0)");
  assert.equal(h.run("memoryUrl"), null);
  h.state.read = async () => ({ exists: () => true, data: () => ({ memoryId: "mine", data: "/9j/4A==" }) });
  await h.run("openMemoryPhoto(0)");
  assert.equal(h.run("memoryUrl"), "blob:https://app.test/safe");

  const photo = deferred();
  h.state.read = (ref) => ref.path.includes("memoryParts") ? photo.promise : Promise.resolve({ exists: () => true, data: () => ({}) });
  const loading = h.run("openMemoryPhoto(0)");
  await h.state.authCallback(user("bob"));
  photo.resolve({ exists: () => true, data: () => ({ memoryId: "mine", data: "/9j/4A==" }) });
  await loading;
  assert.equal(h.run("memoryViewer"), null);
  assert.equal(h.run("memoryUrl"), null);
  assert.deepEqual(h.revoked, ["blob:https://app.test/safe"]);
});

test("web gym logs the same private set data and 1RM as Android", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.node("gymExercise").value = "Squat";
  h.node("gymWeight").value = "100";
  h.node("gymReps").value = "6";
  h.node("gymSetForm").handlers.get("submit")({ preventDefault() {} });
  assert.equal(h.run("gymEstimate(100, 1)"), 100);
  assert.equal(h.run("gymEstimate(100, 6)"), 120);
  h.node("gymMinutes").value = "30";
  await h.node("gymSave").handlers.get("click")();
  assert.equal(h.writes[0].path.join("/"), "users/alice/items/auto-id");
  assert.equal(h.writes[0].data.type, "workout");
  assert.equal(h.writes[0].data.gymSets[0].exercise, "Squat");
  assert.equal(h.writes[0].data.volumeKg, 600);
  assert.equal(h.run("gymSets.length"), 0);
});

test("statement CSV handles quotes, exact INR amounts, invalid rows and stable import IDs", async () => {
  const rows = statementCsv.parseStatementCsv([
    "\uFEFFDate,Description,Debit,Credit,Reference",
    '02/03/2027,"Groceries, market","1,234.09",,A',
    '2027-03-02,"Salary ""March""",,"1,23,456.78",B',
    "2027-02-30,Impossible,12,,C",
    "2027-03-03,Ambiguous,12,14,D",
    "2027-03-04,Precision,12.005,,E"
  ].join("\r\n"));
  assert.equal(rows[0].day, "2027-03-02");
  assert.equal(rows[0].minor, 123409);
  assert.equal(rows[1].title, 'Salary "March"');
  assert.equal(rows[1].minor, 12345678);
  assert.ok(rows.slice(2).every((row) => row.error));
  assert.equal(await statementCsv.statementId(rows[0]), await statementCsv.statementId({ ...rows[0], title: "GROCERIES,   MARKET" }));
  assert.notEqual(await statementCsv.statementId(rows[0]), await statementCsv.statementId({ ...rows[0], reference: "Other" }));
  assert.throws(() => statementCsv.parseStatementCsv('Date,Description,Debit,Credit\n2027-01-01,"unfinished'), /quoted field/);
});

test("statement import writes only selected owner records and retains existing rows", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family"; statementDraft = { uid: "alice", session: accountSession.capture(), rows: [' +
    '{ id: "statement_a", day: "2027-03-02", title: "Existing", type: "EXPENSE", minor: 145, reference: "" },' +
    '{ id: "statement_b", day: "2027-03-02", title: "New", type: "INCOME", minor: 305, reference: "ref" },' +
    '{ id: "statement_c", day: "2027-03-02", title: "Unselected", type: "EXPENSE", minor: 10, reference: "" }] };');
  h.node("statementRows").querySelectorAll = () => [0, 1].map((index) => ({ dataset: { statementRow: String(index) } }));
  h.state.transact = (callback) => callback({
    get: async (ref) => ({ exists: () => ref.path.at(-1) === "statement_a" }),
    set: (ref, data) => h.writes.push({ path: ref.path, data })
  });
  await h.node("statementSave").handlers.get("click")();
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].path.join("/"), "users/alice/expenses/statement_b");
  assert.equal(h.writes[0].data.amountInr, 3.05);
  assert.equal(h.writes[0].data.type, "INCOME");
});

test("a Gemini response arriving after account switching is never saved to the new account", async () => {
  const h = appHarness(), response = deferred();
  await h.state.authCallback(user("alice"));
  h.run('accountSession.setKey("alice-key")');
  h.node("aiText").value = "Tell me a detailed story about a lighthouse";
  let request;
  h.state.fetch = (url, options) => { request = { url, options }; return response.promise; };
  const sending = h.node("aiForm").handlers.get("submit")({ preventDefault() {} });
  await tick();
  assert.equal(request.options.headers["x-goog-api-key"], "alice-key");
  await h.state.authCallback(user("bob"));
  assert.equal(request.options.signal.aborted, true);
  // Simulate a network adapter that still resolves despite cancellation.
  response.resolve({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: "Alice's private answer" }] } }] }) });
  await sending;
  assert.equal(h.writes.length, 1, "only Alice's original question was saved");
  assert.equal(h.writes[0].path[1], "alice");
  assert.equal(h.run("S.aiChats.length"), 0);
  assert.equal(h.run("accountSession.getKey()"), "");
});

test("attachment preview rejects active documents and cleans up media on logout", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  await assert.rejects(h.run('attUrl({ attachment: { id: "html", kind: "photo", mime: "text/html", parts: 1 } })'), /cannot be previewed safely/);
  h.run('mediaCache.set(mediaCacheKey("alice", "family", "photo"), "blob:https://app.test/private"); S.fitnessPlan = { private: true }; S.lastGateway = () => {};');
  await h.state.authCallback(null);
  assert.deepEqual(h.revoked, ["blob:https://app.test/private"]);
  assert.equal(h.run("S.fitnessPlan"), null);
  assert.equal(h.run("S.lastGateway"), null);
});

test("transaction move stops after an account switch while its copy is being saved", async () => {
  const h = appHarness(), copying = deferred();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  h.state.write = () => copying.promise;
  const moving = h.run('moveTx({ id: "transaction", title: "Original", _private: false }, true)');
  const rejected = assert.rejects(moving, /Account or family changed/);
  await h.state.authCallback(user("bob"));
  copying.resolve(); await rejected;
  assert.equal(h.writes[0].path.join("/"), "users/alice/expenses/transaction");
  assert.equal(h.writes.length, 1);
  assert.equal(h.deletes.length, 0, "retain the original when the session changes during the copy");
  assert.equal(h.updates.length, 0);
});

test("bulk move stops on a family round-trip and preserves the new selection", async () => {
  const h = appHarness(), copying = deferred();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"; S.families = [{ id: "family-a" }, { id: "family-b" }]; S.shared.expenses = [{ id: "one" }, { id: "two" }]; S.sel = new Set(["one|false", "two|false"]);');
  h.state.write = () => copying.promise;
  const moving = h.run("bulkMove(true)");
  h.run('switchFamily("family-b", true); switchFamily("family-a", true); S.sel.add("new-selection|false");');
  copying.resolve(); await moving;
  assert.equal(h.writes.length, 1, "no second record may move after switching families");
  assert.equal(h.deletes.length, 0);
  assert.equal(h.run('S.sel.has("new-selection|false")'), true);
  assert.match(h.node("toast").textContent, /Account or family changed/);
});

test("record privacy-change handler binds its references and clears stale editing state", async () => {
  const h = appHarness(), copying = deferred();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"; recEditing = { type: "document", rec: { id: "document", _private: false } }; editing = { id: "old" }; editingSrc = { id: "old-source" }; menuFor = { text: "old message" }; S.sel.add("old|false"); S.selecting = true;');
  h.node("recPrivate").checked = true;
  h.state.write = () => copying.promise;
  const saving = h.node("recForm").handlers.get("submit")({ preventDefault() {} });
  await h.state.authCallback(user("bob"));
  copying.resolve(); await saving;
  assert.equal(h.writes[0].path.join("/"), "users/alice/items/document");
  assert.equal(h.deletes.length, 0);
  assert.equal(h.updates.length, 0);
  assert.equal(h.run("recEditing === null && editing === null && editingSrc === null && menuFor === null"), true);
  assert.equal(h.run("S.sel.size"), 0);
  assert.equal(h.run("S.selecting"), false);
  assert.match(h.node("toast").textContent, /Account or family changed/);
});

test("a successful move and its tombstone fallback keep the original source identity", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  await h.run('moveTx({ id: "one", _private: false }, true)');
  assert.equal(h.writes[0].path.join("/"), "users/alice/expenses/one");
  assert.equal(h.deletes[0].join("/"), "families/family-a/expenses/one");
  h.state.remove = async () => { throw new Error("delete denied"); };
  await h.run('moveTx({ id: "two", _private: false }, true)');
  assert.equal(h.updates[0].path.join("/"), "families/family-a/expenses/two");
  assert.equal(h.updates[0].data.deletedByUid, "alice");
  assert.equal(h.updates[0].data.isDeleted, true);
});

test("failed copy retains the original; failed removal reports an incomplete move", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  h.state.write = async () => { throw new Error("copy denied"); };
  await assert.rejects(h.run('moveTx({ id: "one", _private: false }, true)'), /copy denied/);
  assert.equal(h.deletes.length, 0);
  h.state.write = async () => {};
  h.state.remove = async () => { throw new Error("delete denied"); };
  h.state.update = async () => { throw new Error("update denied"); };
  await assert.rejects(h.run('moveTx({ id: "two", _private: false }, true)'), /copy was saved, but the original could not be removed/);
});

test("cached shell preserves origin-only referrers and never substitutes HTML for missing scripts", async () => {
  const handlers = {}, writes = [], cache = new Map(), scope = "https://app.test/family-hub/";
  const html = readFileSync(new URL("../../web/index.html", import.meta.url), "utf8");
  let network = async () => new Response(html, { status: 200 });
  const context = vm.createContext({ URL, Response, location: { origin: "https://app.test" },
    self: { registration: { scope }, addEventListener: (name, fn) => { handlers[name] = fn; } },
    caches: { open: async () => ({ put: async (key, response) => { writes.push(key); cache.set(key, response); } }), match: async (key) => cache.get(key) },
    fetch: (...args) => network(...args)
  });
  vm.runInContext(readFileSync(new URL("../../web/sw.js", import.meta.url), "utf8"), context);
  function event(path, mode = "cors") {
    let response;
    handlers.fetch({ request: { url: new URL(path, scope).href, method: "GET", mode }, respondWith: (promise) => { response = promise; } });
    return response;
  }
  assert.equal(event("api/private"), undefined);
  assert.equal(event("https://other.test/private"), undefined);
  await event("?account=alice", "navigate");
  assert.equal(writes[0], `${scope}index.html`);
  const cachedHtml = await cache.get(`${scope}index.html`).text();
  const referrerMetas = [...cachedHtml.matchAll(/<meta\b[^>]*\bname=["']referrer["'][^>]*>/gi)];
  assert.equal(referrerMetas.length, 1, "the cached document must have one explicit referrer policy");
  assert.equal(referrerMetas[0][0].match(/\bcontent=["']([^"']+)["']/i)?.[1], "strict-origin",
    "Firebase website restrictions need an origin, while paths and queries must stay private");
  assert.ok(referrerMetas[0].index < cachedHtml.search(/<(?:link|script)\b/i),
    "the policy must apply before the document starts loading resources");
  network = async () => { throw new Error("offline"); };
  const response = await event("session-security.mjs");
  assert.equal(response.type, "error", "a module cache miss must not return the app's HTML");
});
