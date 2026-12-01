import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import * as sessionSecurity from "../../web/session-security.mjs";
import * as syncState from "../../web/sync-state.mjs";
import * as dataPortability from "../../web/data-portability.mjs";
import * as recordCatalog from "../../web/record-catalog.mjs";
import * as recordPanels from "../../web/records-panel.mjs";
import * as financeTools from "../../web/finance-tools.mjs";
import * as healthTools from "../../web/health-tools.mjs";
import * as lifeTools from "../../web/life-tools.mjs";
import * as transactionTools from "../../web/transaction-tools.mjs";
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
    fetch: async () => { throw new Error("unexpected fetch"); } };
  const localStorage = { getItem: (key) => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) };
  const context = vm.createContext({
    ...sessionSecurity, ...syncState, ...dataPortability, ...recordCatalog, ...recordPanels, ...financeTools, ...healthTools, ...lifeTools, ...transactionTools, buildFitnessPlan, console, URLSearchParams, AbortController, Blob, atob,
    mountRecordsPanel: () => ({ render() {}, reset() {}, show() {}, type: "reminder" }),
    mountFinancePanel: () => ({ render() {}, reset() {} }), mountHealthPanel: () => ({ render() {}, reset() {} }),
    mountLifePanel: () => ({ render() {}, reset() {} }),
    createFamilyService: () => ({ execute() {}, loadFamilies() {} }), mountFamilyPanel: () => ({ render() {}, reset() {}, refresh() {} }),
    mountPlannerPanel: () => ({ render() {}, reset() {} }),
    createMemoryService: () => ({ execute() {}, loadNotes() {}, watchNotes() {} }), mountMemoryPanel: () => ({ render() {}, reset() {} }),
    mountCoordinationPanel: () => ({ render() {}, reset() {} }),
    mountImportPanel: () => ({ render() {}, reset() {} }),
    mountUtilityPanel: () => ({ render() {}, reset() {}, show() {}, hide() {} }),
    createRecycleService: () => ({ load() {}, restore() {} }), mountRecyclePanel: () => ({ render() {}, reset() {} }),
    createDataAdapter: () => ({}), mountDataPanel: () => ({ refresh() {}, reset() {}, download() {} }),
    Timestamp: { fromMillis: value => ({ toMillis: () => value }) },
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
    signOut: async () => state.authCallback(null),
    doc: (parent, ...path) => ({ path: parent?.path ? [...parent.path, ...(path.length ? path : ["auto-id"])] : path }), collection: (_, ...path) => ({ path }), query: (ref, ...constraints) => ({ ...ref, constraints }),
    getDoc: (ref) => state.read(ref), getDocFromServer: (ref) => state.read(ref), getDocsFromServer: (ref) => state.read(ref),
    runTransaction: async (_, callback) => {
      const pending = [];
      const result = await callback({ get: ref => state.read(ref),
        set: (ref, data) => pending.push(async () => { writes.push({ path: ref.path, data }); await state.write(ref, data); }),
        update: (ref, data) => pending.push(async () => { updates.push({ path: ref.path, data }); await state.update(ref, data); }),
        delete: ref => pending.push(async () => { deletes.push(ref.path); await state.remove(ref); }) });
      for (const write of pending) await write();
      return result;
    },
    setDoc: async (ref, data) => { writes.push({ path: ref.path, data }); return state.write(ref, data); },
    updateDoc: async (ref, data) => { updates.push({ path: ref.path, data }); return state.update(ref, data); },
    deleteDoc: async (ref) => { deletes.push(ref.path); return state.remove(ref); },
    onSnapshot: (...args) => { args.stopped = false; listeners.push(args); return () => { args.stopped = true; }; },
    where: (field, operator, value) => ({ kind: "where", field, operator, value }), orderBy() {}, limit() {}, serverTimestamp: () => 1,
    arrayUnion: (...values) => values, arrayRemove: (...values) => values, deleteField: () => null,
    fetch: (...args) => state.fetch(...args)
  });
  const source = readFileSync(new URL("../../web/app.js", import.meta.url), "utf8").replace(/^import[\s\S]*?;\n/gm, "");
  vm.runInContext(source, context, { filename: "web/app.js" });
  return { context, node, state, writes, deletes, updates, listeners, revoked, storage, run: (source) => vm.runInContext(source, context) };
}
const user = (uid) => ({ uid, displayName: uid, email: `${uid}@example.test` });
const tick = () => new Promise((r) => setImmediate(r));
const serverMetadata = { fromCache: false, hasPendingWrites: false };
const liveListener = (h, path) => h.listeners.findLast((args) => !args.stopped && args[0].path?.join("/") === path);
function emitDocument(listener, data, metadata = serverMetadata) {
  listener[2]({ exists: () => data !== null, data: () => data, metadata });
}
function emitRows(listener, records, metadata = serverMetadata) {
  listener[2]({ docs: records.map(({ id, ...data }) => ({ id, data: () => data })), metadata });
}
async function familyHarness(perms = {}) {
  const h = appHarness();
  h.state.read = async ({ path }) => ({ exists: () => true, data: () => path[0] === "users"
    ? { name: "Alice", familyIds: ["family"], activeFamilyId: "family" }
    : { name: "Family", ownerUid: "owner" } });
  await h.state.authCallback(user("alice"));
  const member = liveListener(h, "families/family/members/alice");
  emitDocument(member, { uid: "alice", status: "ACTIVE", perms });
  emitDocument(liveListener(h, "families/family"), { name: "Family", ownerUid: "owner" });
  return { h, member };
}

test("shared data waits for server membership and ownership; cached access cannot grant rights", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family"; S.families = [{ id: "family", ownerUid: "alice" }]; listen();');
  const member = liveListener(h, "families/family/members/alice");
  const sharedQueries = () => h.listeners.filter((args) => !args.stopped && args[0].path?.[0] === "families" && args[0].path.length === 3);
  emitDocument(member, { uid: "alice", status: "ACTIVE", isAdmin: true }, { ...serverMetadata, fromCache: true });
  assert.equal(sharedQueries().length, 0);
  assert.equal(h.run('canEditSection("finance")'), false);
  emitDocument(member, { uid: "alice", status: "ACTIVE", perms: { finance: "view" } });
  const family = liveListener(h, "families/family");
  emitDocument(family, { ownerUid: "alice" }, { ...serverMetadata, fromCache: true });
  assert.equal(sharedQueries().length, 0);
  emitDocument(family, { ownerUid: "owner" });
  assert.ok(sharedQueries().length > 0);
  assert.equal(h.run('canSeeSection("finance")'), true);
  assert.equal(h.run('canEditSection("finance")'), false, "cached ownership must not override server permissions");
  assert.equal(h.run("S.access.admin"), false);
});

test("restricted members receive only permitted collection and item-type subscriptions", async () => {
  const { h } = await familyHarness({ finance: "none", health: "none", travel: "view", chat: "none" });
  const shared = h.listeners.filter((args) => !args.stopped && args[0].path?.[0] === "families");
  assert.ok(!shared.some((args) => args[0].path[2] === "expenses"));
  assert.ok(!shared.some((args) => ["chats", "calls", "groupcalls"].includes(args[0].path[2])));
  assert.ok(shared.some((args) => args[0].path[2] === "trips"));
  const items = shared.filter((args) => args[0].path[2] === "items");
  assert.ok(items.every((args) => args[0].constraints?.some((constraint) => constraint?.field === "type")));
  const permitted = items.flatMap((args) => args[0].constraints.filter(Boolean).flatMap((constraint) => constraint.operator === "in" ? constraint.value : [constraint.value]));
  assert.ok(permitted.includes("note") && permitted.includes("memory") && permitted.includes("product"));
  assert.ok(!permitted.includes("account") && !permitted.includes("medicine"));
  assert.equal(h.run("canEditTrips()"), false);
  assert.ok(liveListener(h, "users/alice/expenses"), "private records do not depend on family section access");
});

test("a permission downgrade clears old shared rows, rebuilds queries, and invalidates in-flight scopes", async () => {
  const { h, member } = await familyHarness();
  const oldItems = liveListener(h, "families/family/items");
  const oldExpenses = liveListener(h, "families/family/expenses");
  emitRows(oldItems, [{ id: "card", type: "card", title: "Family card" }]);
  emitRows(oldExpenses, [{ id: "expense", title: "Private family spending" }]);
  emitRows(liveListener(h, "users/alice/items"), [{ id: "personal", type: "note", title: "Personal" }]);
  h.run("var openMutation = captureMutationScope();");
  emitDocument(member, { uid: "alice", status: "ACTIVE", perms: { finance: "none" } });
  assert.equal(h.run("S.shared.items.length"), 0);
  assert.equal(h.run("S.shared.expenses.length"), 0);
  assert.equal(h.run("S.mine.items[0].title"), "Personal");
  assert.equal(oldExpenses.stopped, true);
  assert.throws(() => h.run("assertMutationScope(openMutation)"), /Account or family changed/);
  emitRows(oldExpenses, [{ id: "late", title: "Must stay hidden" }]);
  emitRows(oldItems, [{ id: "late-card", type: "card" }]);
  assert.equal(h.run("S.shared.expenses.length + S.shared.items.length"), 0);
  const currentItems = h.listeners.findLast((args) => !args.stopped && args[0].path?.join("/") === "families/family/items" && args[0].constraints?.[0]?.operator === "in");
  emitRows(currentItems, [{ id: "cached", type: "note" }], { ...serverMetadata, fromCache: true });
  assert.equal(h.run("S.shared.items.length"), 0, "freshly rebuilt shared reads never trust disk cache");
  emitRows(currentItems, [{ id: "allowed", type: "note" }]);
  assert.equal(h.run("S.shared.items[0].id"), "allowed");
});

test("permission-denied clears affected rows and membership removal revokes every shared view", async () => {
  const { h, member } = await familyHarness();
  const expenses = liveListener(h, "families/family/expenses");
  const tasks = liveListener(h, "families/family/tasks");
  emitRows(expenses, [{ id: "expense", title: "Cached spending" }]);
  emitRows(tasks, [{ id: "task", title: "Visible task" }]);
  expenses[3]({ code: "permission-denied" });
  assert.equal(h.run("S.shared.expenses.length"), 0);
  assert.equal(h.run("S.shared.tasks.length"), 1);
  assert.equal(h.run('S.errors.has("expenses")'), true);
  emitRows(expenses, [{ id: "late-denied-expense" }]);
  assert.equal(h.run("S.shared.expenses.length"), 0, "a terminated listener cannot restore denied data");
  emitDocument(member, null);
  assert.equal(h.run("hasVerifiedFamilyAccess()"), false);
  assert.equal(h.run("S.shared.tasks.length"), 0);
  assert.equal(tasks.stopped, true);
  emitRows(tasks, [{ id: "late-task" }]);
  assert.equal(h.run("S.shared.tasks.length"), 0);
  assert.ok(liveListener(h, "users/alice/items"));
});

test("one clean listener cannot hide another listener's pending save", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  const items = liveListener(h, "users/alice/items"), expenses = liveListener(h, "users/alice/expenses");
  emitRows(items, [{ id: "note", type: "note" }], { fromCache: true, hasPendingWrites: true });
  emitRows(expenses, []);
  assert.equal(h.node("sync").title, "Saving changes…");
  emitRows(items, [{ id: "note", type: "note" }]);
  assert.notEqual(h.node("sync").title, "Saving changes…");
});

test("daily health activity keeps Android document IDs and remains private to its account", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  const activity = liveListener(h, "users/alice/activity");
  emitRows(activity, [{ id: "20261201", day: "20261201", water: 4, steps: 3200 }]);
  assert.equal(h.run("S.activity[0].id"), "20261201");
  assert.equal(h.run("S.activity[0]._private"), true);
  await h.state.authCallback(user("bob"));
  assert.equal(h.run("S.activity.length"), 0);
  emitRows(activity, [{ id: "20261201", water: 9 }]);
  assert.equal(h.run("S.activity.length"), 0);
});

test("old access callbacks cannot authorize a family after an account or family round-trip", async () => {
  const { h, member } = await familyHarness();
  const family = liveListener(h, "families/family");
  h.run('S.families.push({ id: "another" }); switchFamily("another", true); switchFamily("family", true);');
  emitDocument(member, { uid: "alice", status: "ACTIVE", isAdmin: true });
  emitDocument(family, { ownerUid: "alice" });
  assert.equal(h.run("hasVerifiedFamilyAccess()"), false);
  await h.state.authCallback(user("bob"));
  emitDocument(member, { uid: "alice", status: "ACTIVE", isAdmin: true });
  assert.equal(h.run("hasVerifiedFamilyAccess()"), false);
  assert.equal(h.run("S.shared.items.length"), 0);
});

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
  h.run('S.familyId = "family"; S.access = { uid: "alice", familyId: "family", verified: true, active: true, admin: false, perms: { travel: "view" } };');
  h.node("tripNew").handlers.get("click")();
  assert.equal(h.run("tripEditor"), null);
  h.run('S.access.perms.travel = "edit"; openTripEditor();');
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
  h.run('S.familyId = "family"; S.access = { uid: "alice", familyId: "family", verified: true, active: true, admin: false, perms: {} }; openTripEditor({ id: "trip", destination: "Pune" });');
  h.state.update = () => pending.promise;
  const saving = h.node("tripForm").handlers.get("submit")({ preventDefault() {} });
  h.run('closeFamilyUi(); S.familyId = "another"; S.access.familyId = "another"; openTripEditor();');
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

test("record privacy change aborts atomically when the account changes during its fresh read", async () => {
  const { h } = await familyHarness(), sourceRead = deferred();
  const record = { id: "document", type: "document", title: "Passport", _private: false };
  h.run(`recEditing = { type: "document", rec: ${JSON.stringify(record)}, scope: captureMutationScope() }; editing = { id: "old" }; editingSrc = { id: "old-source" }; menuFor = { text: "old message" }; S.sel.add("old|false"); S.selecting = true; recValues = () => ({ title: "Updated passport" });`);
  h.node("recPrivate").checked = true;
  h.state.read = async ({ path }) => {
    if (path.join("/") === "families/family/items/document") return sourceRead.promise;
    return { exists: () => true, data: () => path.includes("members") ? { status: "ACTIVE", perms: {} } : path[0] === "families" ? { ownerUid: "owner" } : { name: "Bob" } };
  };
  const saving = h.node("recForm").handlers.get("submit")({ preventDefault() {} });
  await tick();
  await h.state.authCallback(user("bob"));
  sourceRead.resolve({ exists: () => true, data: () => record }); await saving;
  assert.equal(h.writes.filter(write => write.path.includes("items")).length, 0);
  assert.equal(h.deletes.length, 0);
  assert.equal(h.updates.filter(write => write.path.includes("items")).length, 0);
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

const documentSnapshot = (data, metadata = serverMetadata) => ({ exists: () => data !== null, data: () => data, metadata });
const querySnapshot = (rows, metadata = serverMetadata) => ({ docs: rows.map(({ id, ...data }) => ({ id, data: () => data })), metadata });
function scopedFinanceReader(h, { member = { status: "ACTIVE", perms: {} }, items = [], expenses = [], changeDocument } = {}) {
  h.state.read = async (reference) => {
    const { path } = reference;
    if (path.join("/") === "families/family/members/alice") return documentSnapshot(member);
    if (path.join("/") === "families/family") return documentSnapshot({ ownerUid: "owner", name: "Family" });
    if (path[0] === "users" && path.length === 2) return documentSnapshot({ name: "Alice", familyIds: ["family"], activeFamilyId: "family" });
    const rows = path[2] === "items" ? items : path[2] === "expenses" ? expenses : [];
    const local = rows.filter((r) => !!r._private === (path[0] === "users"));
    if (path.length === 3) return querySnapshot(local);
    const found = local.find((r) => r.id === path[3]) || null;
    return documentSnapshot(changeDocument ? changeDocument(path, found) : found);
  };
}

test("financial collection snapshots must be server-verified and free of pending writes", async () => {
  for (const metadata of [{ fromCache: true, hasPendingWrites: false }, { fromCache: false, hasPendingWrites: true }]) {
    const { h } = await familyHarness();
    h.state.read = async () => querySnapshot([], metadata);
    await assert.rejects(h.run('freshPanelState(captureMutationScope(), ["items", "expenses"])'), /still syncing/);
    assert.equal(h.writes.length + h.updates.length + h.deletes.length, 0);
  }
});

test("fresh shared financial reads keep permission-filtered item queries and trusted document identity", async () => {
  const perms = Object.fromEntries(Object.keys(dataPortability.ITEM_TYPES_BY_SECTION).map((section) => [section, section === "finance" ? "edit" : "none"]));
  const { h } = await familyHarness(perms), queries = [];
  h.state.read = async (reference) => {
    queries.push(reference);
    return { metadata: serverMetadata, docs: [{ id: "real-id", data: () => ({ id: "forged-id", type: "account", title: "Account", _private: reference.path[0] !== "users" }) }] };
  };
  const fresh = await h.run('freshPanelState(captureMutationScope(), ["items", "expenses"])');
  const sharedItems = queries.filter((q) => q.path[0] === "families" && q.path[2] === "items");
  assert.ok(sharedItems.length > 0); assert.ok(sharedItems.every((q) => q.constraints?.some((c) => c.field === "type" && c.operator === "in")));
  const types = sharedItems.flatMap((q) => q.constraints.find((c) => c.field === "type").value);
  assert.deepEqual([...types].sort(), [...dataPortability.ITEM_TYPES_BY_SECTION.finance].sort());
  assert.equal(fresh.items.length, 2); assert.ok(fresh.items.every((r) => r.id === "real-id")); assert.deepEqual(new Set(fresh.items.map((r) => r._private)), new Set([true, false]));
});

test("permission loss during a prepared financial action is rechecked inside its transaction", async () => {
  const { h } = await familyHarness();
  scopedFinanceReader(h, { member: { status: "ACTIVE", perms: { finance: "view" } }, items: [
    { id: "from", type: "account", title: "Savings", _private: false }, { id: "to", type: "card", title: "Card", _private: false }
  ] });
  await assert.rejects(h.run('commitPanelIntent({kind:"transfer",operationId:"review-test-123",from:{id:"from",private:false},to:{id:"to",private:false},amount:100,dateMillis:1800000000000},captureMutationScope(),financePlan,withFinanceDocuments,["items","expenses"])'), /edit access/);
  assert.equal(h.writes.length + h.updates.length + h.deletes.length, 0);
});

test("a source deleted between the collection read and transaction planning cannot be used", async () => {
  const { h } = await familyHarness();
  scopedFinanceReader(h, { items: [{ id: "from", type: "account", title: "Savings", _private: false }, { id: "to", type: "card", title: "Card", _private: false }],
    changeDocument: (path, row) => path[3] === "from" ? { ...row, isDeleted: true } : row });
  await assert.rejects(h.run('commitPanelIntent({kind:"transfer",operationId:"review-test-123",from:{id:"from",private:false},to:{id:"to",private:false},amount:100,dateMillis:1800000000000},captureMutationScope(),financePlan,withFinanceDocuments,["items","expenses"])'), /source record changed/);
  assert.equal(h.writes.length + h.updates.length + h.deletes.length, 0);
});

test("transaction editor resolves identical instrument IDs only inside its chosen space", async () => {
  const { h } = await familyHarness();
  scopedFinanceReader(h, { items: [{ id: "same", type: "account", title: "Personal Savings", _private: true }, { id: "same", type: "account", title: "Family Savings", _private: false }] });
  await h.run('saveTransactionRecord(null,{title:"Personal purchase",type:"EXPENSE",amountInr:50,dateMillis:1800000000000},true,captureMutationScope(),"account|same")');
  await h.run('saveTransactionRecord(null,{title:"Family purchase",type:"EXPENSE",amountInr:70,dateMillis:1800000000000},false,captureMutationScope(),"account|same")');
  assert.equal(h.writes.length, 2); assert.equal(h.writes[0].path.slice(0, 3).join("/"), "users/alice/expenses"); assert.equal(h.writes[0].data.account, "Personal Savings");
  assert.equal(h.writes[1].path.slice(0, 3).join("/"), "families/family/expenses"); assert.equal(h.writes[1].data.account, "Family Savings");
});

test("transaction editor rejects removed/conflicting originals and deleted payment sources", async () => {
  for (const changed of [{ isDeleted: true }, { amountInr: 75 }, { updatedAt: 2 }]) {
    const { h } = await familyHarness();
    const rec = { id: "expense", title: "Original", type: "EXPENSE", amountInr: 50, updatedAt: 1, _private: true };
    scopedFinanceReader(h, { expenses: [{ ...rec, ...changed }] });
    await assert.rejects(h.run(`saveTransactionRecord(${JSON.stringify(rec)},{title:"Draft"},true,captureMutationScope())`), /removed|changed on another device/);
    assert.equal(h.writes.length + h.updates.length + h.deletes.length, 0);
  }
  const { h } = await familyHarness(); scopedFinanceReader(h, { items: [{ id: "bank", type: "account", title: "Deleted", isDeleted: true, _private: true }] });
  await assert.rejects(h.run('saveTransactionRecord(null,{title:"Purchase",amountInr:50},true,captureMutationScope(),"account|bank")'), /payment source changed/);
  assert.equal(h.writes.length, 0);
});

test("a transaction privacy move is atomic and refuses any destination collision", async () => {
  const { h } = await familyHarness();
  const source = { id: "expense", title: "Original", type: "EXPENSE", amountInr: 50, _private: false, proofPhoto: "cloud:proof", updatedAt: 1 };
  scopedFinanceReader(h, { expenses: [source, { ...source, title: "Personal destination", _private: true }] });
  await assert.rejects(h.run(`saveTransactionRecord(${JSON.stringify(source)},{title:"Moved"},true,captureMutationScope(),"Cash|")`), /already exists in that space/);
  assert.equal(h.writes.length + h.updates.length + h.deletes.length, 0);
  scopedFinanceReader(h, { expenses: [source] });
  await h.run(`saveTransactionRecord(${JSON.stringify(source)},{title:"Moved"},true,captureMutationScope(),"Cash|")`);
  assert.equal(h.writes.length, 1); assert.equal(h.writes[0].path.join("/"), "users/alice/expenses/expense"); assert.equal(h.writes[0].data.proofPhoto, "cloud:proof");
  assert.equal(h.updates.length, 1); assert.equal(h.updates[0].path.join("/"), "families/family/expenses/expense"); assert.equal(h.updates[0].data.isDeleted, true); assert.equal(h.updates[0].data.movedToPrivate, true);
});

test("an account switch while a transaction source is loading prevents all writes", async () => {
  const { h } = await familyHarness(), pending = deferred();
  scopedFinanceReader(h);
  const previousRead = h.state.read;
  h.state.read = (ref) => ref.path.join("/") === "users/alice/items/bank" ? pending.promise : previousRead(ref);
  const saving = h.run('saveTransactionRecord(null,{title:"Old account draft",amountInr:50},true,captureMutationScope(),"account|bank")');
  const rejected = assert.rejects(saving, /Account or family changed/);
  await tick(); await h.state.authCallback(user("bob"));
  pending.resolve(documentSnapshot({ type: "account", title: "Alice Bank" })); await rejected;
  assert.equal(h.writes.length + h.updates.length + h.deletes.length, 0);
});

test("profile changes refresh names and an empty active family immediately clears shared scope", async () => {
  const { h } = await familyHarness();
  h.run('S.mine.items=[{id:"personal",type:"note",title:"Private"}]; S.shared.expenses=[{id:"family-spend"}];');
  const profile = liveListener(h, "users/alice");
  await profile[1](documentSnapshot({ name: "Alicia", activeFamilyId: "", familyIds: [] }));
  assert.equal(h.run("S.profile.name"), "Alicia"); assert.match(h.node("greet").textContent, /Alicia/); assert.equal(h.run("S.familyId"), ""); assert.equal(h.run("S.families.length"), 0);
  assert.equal(h.run("S.shared.expenses.length"), 0); assert.equal(h.run("S.mine.items[0].id"), "personal"); assert.equal(h.run('canEditSection("finance")'), false);
});

test("late profile family fetches cannot override a newer selection", async () => {
  const { h } = await familyHarness(), oldFamily = deferred();
  h.state.read = async ({ path }) => path[1] === "old-target" ? oldFamily.promise : documentSnapshot({ name: "Current", ownerUid: "owner" });
  const profile = liveListener(h, "users/alice");
  const old = profile[1](documentSnapshot({ name: "Old name", familyIds: ["old-target"], activeFamilyId: "old-target" }));
  await profile[1](documentSnapshot({ name: "Current name", familyIds: [], activeFamilyId: "" }));
  oldFamily.resolve(documentSnapshot({ name: "Old family", ownerUid: "owner" })); await old;
  assert.equal(h.run("S.profile.name"), "Current name"); assert.equal(h.run("S.familyId"), ""); assert.equal(h.run("S.families.length"), 0);
});

test("a removed current family is cleared even when its new remote replacement cannot be read", async () => {
  const { h } = await familyHarness();
  h.run('S.shared.expenses=[{id:"previous-family-spend"}];');
  h.state.read = async () => { throw Object.assign(new Error("No access to the replacement family"), { code: "permission-denied" }); };
  await liveListener(h, "users/alice")[1](documentSnapshot({ name: "Alice", familyIds: ["unavailable"], activeFamilyId: "unavailable" }));
  assert.equal(h.run("S.familyId"), ""); assert.equal(h.run("S.families.length"), 0); assert.equal(h.run("S.shared.expenses.length"), 0);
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
