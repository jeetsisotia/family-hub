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
import * as statementCsv from "../../web/statement-csv.mjs";
import * as financeInsights from "../../web/finance-insights.mjs";
import * as knowledgeTools from "../../web/knowledge-tools.mjs";
import * as providerTools from "../../web/provider-tools.mjs";
import * as automationTools from "../../web/automation-tools.mjs";
import * as balanceTools from "../../web/balance-tools.mjs";
import { buildFitnessPlan } from "../../web/fitness-coach.mjs";

const { createAccountSession, attachmentMime, attachmentPartCount, mediaCacheKey } = sessionSecurity;

test("credentials and stale callbacks cannot cross account lifetimes", () => {
  const session = createAccountSession();
  assert.throws(() => session.setKey("secret"));
  const a = session.begin("alice");
  session.setKey("alice-key");
  assert.equal(session.getKey(), "alice-key");
  assert.equal(session.getCloudKey(), "", "a saved key alone cannot authorize a cloud request");
  session.setKey("alice-key", true);
  const firstCloud = session.captureCloud();
  assert.equal(session.getCloudKey(), "alice-key");
  session.setKey("alice-key");
  session.setKey("alice-key", true);
  assert.equal(session.isCloudCurrent(firstCloud), false, "revocation/reconfirmation cannot revive an older request");
  session.setKey("replacement-key");
  assert.equal(session.getCloudKey(), "", "replacement keys cannot inherit confirmation");
  session.begin("bob");
  assert.equal(session.getKey(), "");
  assert.equal(session.getCloudKey(), "");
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
  let resolve, reject;
  const promise = new Promise((r, j) => { resolve = r; reject = j; });
  return { promise, resolve, reject };
}

// Execute the actual app with inert UI/Firebase adapters; tests exercise its async event handlers.
function appHarness(credentialStore = new Map()) {
  const nodes = new Map(), writes = [], deletes = [], updates = [], listeners = [], revoked = [], storage = new Map([["fh_gemini", "ownerless-legacy-key"]]);
  const panels = new Map();
  let conversationSequence = 0;
  function stubPanel(name, adapter, onReset = () => {}) {
    const panel = { adapter, resets: 0, render() {}, show() {}, hide() {}, reset() { this.resets++; onReset(); } };
    panels.set(name, panel); return panel;
  }
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, {
      value: "", dataset: {}, style: {}, textContent: "", checked: false, handlers: new Map(),
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      addEventListener(type, fn) { this.handlers.set(type, fn); },
      querySelector() { return node("nested"); }, querySelectorAll() { return []; },
      reset() {}, replaceChildren() {}, appendChild() {}, remove() {}, close() {}, showModal() {}, focus() {},
      removeAttribute() {}, pause() {}, load() {}, async decode() {}, matches() { return false; }
    });
    return nodes.get(id);
  }
  const auth = { currentUser: null };
  const credentials = credentialStore;
  const state = { authCallback: null, readKey: async (uid) => credentials.get(uid) || "", read: async () => ({ exists: () => false, data: () => ({}) }),
    readServer: null, writeKey: async () => {}, write: async () => {}, remove: async () => {}, update: async () => {}, commit: async () => {},
    transact: null,
    fetch: async () => { throw new Error("unexpected fetch"); }, media: async () => { throw new Error("unexpected media request"); },
    offer: async () => ({ type: "offer", sdp: "fixture-offer" }) };
  const peers = [];
  class PeerConnection {
    constructor() { this.iceGatheringState = "complete"; this.connectionState = "new"; peers.push(this); }
    addTrack() {}
    createOffer() { return state.offer(this); }
    async createAnswer() { return { type: "answer", sdp: "fixture-answer" }; }
    async setLocalDescription(value) { this.localDescription = value; }
    async setRemoteDescription(value) { this.remoteDescription = value; }
    close() { this.closed = true; }
  }
  const localStorage = { getItem: (key) => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) };
  const context = vm.createContext({
    ...sessionSecurity, ...syncState, ...dataPortability, ...recordCatalog, ...recordPanels, ...financeTools, ...healthTools, ...lifeTools, ...transactionTools, ...statementCsv,
    ...financeInsights, ...knowledgeTools, ...providerTools, ...automationTools, ...balanceTools, buildFitnessPlan, console, URLSearchParams, AbortController, Blob, atob,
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
    mountFinanceInsightsPanel: (_, adapter) => stubPanel("insights", adapter),
    mountKnowledgePanel: (_, adapter) => stubPanel("knowledge", adapter),
    // Keep the production reset contract while leaving the provider UI inert.
    // createProviderService above is real; every request uses state.fetch below.
    mountProviderPanel: (_, adapter) => stubPanel("provider", adapter, () => adapter.service.reset()),
    mountVitalTrends: (_, adapter) => stubPanel("vitals", adapter),
    mountServicesPanel: (_, adapter) => stubPanel("services", adapter),
    mountAutomationPanel: (_, adapter) => stubPanel("automations", adapter),
    mountBalancePanel: (_, adapter) => stubPanel("balance", adapter),
    createDataAdapter: () => ({}), mountDataPanel: () => ({ refresh() {}, reset() {}, download() {} }),
    Timestamp: { fromMillis: value => ({ toMillis: () => value }) },
    URL: class extends URL { static createObjectURL() { return "blob:https://app.test/safe"; } static revokeObjectURL(url) { revoked.push(url); } },
    crypto: { randomUUID: () => `test-conversation-${++conversationSequence}` },
    localStorage, sessionStorage: { ...localStorage, getItem: () => null },
    location: { search: "", hash: "", origin: "https://app.test" }, history: { replaceState() {} },
    performance: { now: () => 0 }, matchMedia: () => ({ matches: false, addEventListener() {} }),
    document: { getElementById: node, querySelector: node, querySelectorAll: () => [], addEventListener() {}, documentElement: { dataset: {} }, createElement: node },
    window: { addEventListener() {} }, navigator: { mediaDevices: { getUserMedia: (options) => state.media(options) } }, confirm: () => true,
    RTCPeerConnection: PeerConnection,
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {}, requestAnimationFrame() {},
    loadGeminiCredential: async (uid) => {
      const value = await state.readKey(uid);
      return typeof value === "string" ? { key: value, freeTierConfirmed: false, revision: "" } : value || { key: "", freeTierConfirmed: false, revision: "" };
    },
    observeGeminiCredentialChanges: (listener) => { state.credentialChanged = listener; return () => {}; },
    saveGeminiKey: async (uid, key, freeTierConfirmed = false) => {
      const credential = { key, freeTierConfirmed, revision: key ? crypto.randomUUID() : "" };
      await state.writeKey(uid, key, freeTierConfirmed);
      if (key) credentials.set(uid, credential); else credentials.delete(uid);
      return credential;
    },
    initializeApp: () => ({}), getAuth: () => auth, initializeFirestore: () => ({}), persistentLocalCache: () => ({}), persistentMultipleTabManager: () => ({}),
    onAuthStateChanged: (_, fn) => { state.authCallback = (user) => { auth.currentUser = user; return fn(user); }; },
    signOut: async () => state.authCallback(null),
    runTransaction: async (_, callback) => {
      if (typeof state.transact === "function") return state.transact(callback);
      const pending = [];
      const result = await callback({ get: ref => state.read(ref),
        set: (ref, data) => pending.push(async () => { writes.push({ path: ref.path, data }); await state.write(ref, data); }),
        update: (ref, data) => pending.push(async () => { updates.push({ path: ref.path, data }); await state.update(ref, data); }),
        delete: ref => pending.push(async () => { deletes.push(ref.path); await state.remove(ref); }) });
      for (const write of pending) await write();
      return result;
    },
    doc: (parent, ...path) => ({ path: parent?.path ? [...parent.path, ...(path.length ? path : ["auto-id"])] : path }), collection: (_, ...path) => ({ path }), query: (ref, ...constraints) => ({ ...ref, constraints }),
    getDoc: (ref) => state.read(ref),
    getDocFromServer: (ref) => (state.readServer || state.read)(ref), getDocsFromServer: (ref) => (state.readServer || state.read)(ref),
    setDoc: async (ref, data) => { writes.push({ path: ref.path, data }); return state.write(ref, data); },
    updateDoc: async (ref, data) => { updates.push({ path: ref.path, data }); return state.update(ref, data); },
    deleteDoc: async (ref) => { deletes.push(ref.path); return state.remove(ref); },
    onSnapshot: (...args) => { args.stopped = false; listeners.push(args); return () => { args.stopped = true; }; },
    where: (field, operator, value) => ({ kind: "where", field, operator, value }), orderBy() {}, limit() {}, serverTimestamp: () => 1,
    arrayUnion: (uid) => ({ union: uid }), arrayRemove: (uid) => ({ remove: uid }), deleteField: () => null,
    writeBatch: () => {
      const pendingWrites = [], pendingUpdates = [];
      return { set: (ref, data) => pendingWrites.push({ path: ref.path, data }),
        update: (ref, data) => pendingUpdates.push({ path: ref.path, data }),
        commit: () => { writes.push(...pendingWrites); updates.push(...pendingUpdates); return state.commit(); } };
    },
    fetch: async (...args) => { const response = await state.fetch(...args); return typeof response.text === "function" ? response : { ...response, text: async () => JSON.stringify(await response.json()) }; }
  });
  const source = readFileSync(new URL("../../web/app.js", import.meta.url), "utf8").replace(/^import[\s\S]*?;\n/gm, "");
  vm.runInContext(source, context, { filename: "web/app.js" });
  return { context, node, state, writes, deletes, updates, listeners, revoked, storage, panels, credentials, peers, run: (source) => vm.runInContext(source, context) };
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

function mediaStream() {
  const track = { stops: 0, stop() { this.stops++; } };
  return { track, getTracks: () => [track], getAudioTracks: () => [track], getVideoTracks: () => [] };
}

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

test("cached shared-family documents never carry over to another account", async () => {
  const { h } = await familyHarness();
  const latestExpenses = () => liveListener(h, "families/family/expenses");
  const docs = [{ id: "private-to-alice", data: () => ({ title: "Fixture" }) }];
  latestExpenses()[2]({ docs, metadata: { fromCache: false } });
  assert.equal(h.run("S.shared.expenses.length"), 1);
  await h.state.authCallback(user("bob"));
  emitDocument(liveListener(h, "families/family/members/bob"), { uid: "bob", status: "ACTIVE", perms: {} });
  emitDocument(liveListener(h, "families/family"), { name: "Family", ownerUid: "owner" });
  latestExpenses()[2]({ docs, metadata: { fromCache: true } });
  assert.equal(h.run("S.shared.expenses.length"), 0);
});

test("the new family memory listener retains the shared-cache account boundary", async () => {
  const { h } = await familyHarness();
  const memoryListeners = () => h.listeners.filter((args) => args[0].path?.join("/") === "families/family/items").slice(-2);
  const docs = [{ id: "memory", data: () => ({ type: "memory", title: "Alice's family photo album" }) }];
  for (const listener of memoryListeners()) listener[2]({ docs, metadata: { fromCache: false } });
  assert.equal(h.run("S.shared.memories.length"), 1);
  await h.state.authCallback(user("bob"));
  emitDocument(liveListener(h, "families/family/members/bob"), { uid: "bob", status: "ACTIVE", perms: {} });
  emitDocument(liveListener(h, "families/family"), { name: "Family", ownerUid: "owner" });
  for (const listener of memoryListeners()) listener[2]({ docs, metadata: { fromCache: true } });
  assert.equal(h.run("S.shared.memories?.length || 0"), 0);
  assert.equal(h.run("S.shared.items.length"), 0);
});

test("owner snapshot errors disable CSV imports while permission loss clears readable rows", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  const listener = h.listeners.find((args) => args[0].path?.join("/") === "users/alice/expenses");
  const rows = [{ id: "expense", data: () => ({ title: "Private expense" }) }];
  listener[2]({ docs: rows, metadata: { fromCache: false, hasPendingWrites: false } });
  assert.equal(h.run("privateExpensesReady"), true);
  listener[3]({ code: "unavailable" });
  assert.equal(h.run("privateExpensesReady"), false);
  assert.equal(h.run("S.mine.expenses.length"), 1, "a transient error must not delete the known owner view");
  h.run('listen()');
  const retried = liveListener(h, "users/alice/expenses");
  retried[2]({ docs: rows, metadata: { fromCache: false, hasPendingWrites: false } });
  retried[3]({ code: "permission-denied" });
  assert.equal(h.run("privateExpensesReady"), false);
  assert.equal(h.run("S.mine.expenses.length"), 0);
});

test("family metadata needs server authorization even when an old account populated the cache", async () => {
  const h = appHarness();
  h.state.read = async ({ path }) => ({ exists: () => true, data: () => path[0] === "users"
    ? { activeFamilyId: "family" } : { name: "Cached private family", monthlyBudget: 12345 } });
  h.state.readServer = async () => { throw new Error("offline or unauthorized"); };
  await h.state.authCallback(user("bob"));
  assert.equal(h.run("S.families.length"), 0);
  assert.equal(h.run("S.familyId"), "");
  h.run('lastActive = "family"');
  await h.run('followRemoteFamily("family", "bob")');
  assert.equal(h.run("S.families.length"), 0, "remote profile changes must not reopen cached family metadata");
});

test("a chat send waiting for a read cannot mix another account's sender, reply, or editing state", async () => {
  for (const returnToAlice of [false, true]) {
    const h = appHarness(), reading = deferred();
    await h.state.authCallback(user("alice"));
    h.run('S.familyId = "family-a"; S.profile.name = "Alice"; S.replyTo = { id: "alice-reply", text: "Private A" };');
    h.state.read = ({ path }) => path[0] === "families" ? reading.promise : Promise.resolve({ exists: () => false });
    h.node("chatText").value = "Alice's message";
    const sending = h.node("chatForm").handlers.get("submit")({ preventDefault() {} });
    await h.state.authCallback(user("bob"));
    if (returnToAlice) await h.state.authCallback(user("alice"));
    h.run('S.familyId = "family-b"; S.replyTo = { id: "new-reply", text: "New reply" }; S.editing = { id: "new-edit" };');
    h.node("chatText").value = "New account draft";
    reading.resolve({ exists: () => true });
    await sending;
    assert.equal(h.writes.length, 0);
    assert.equal(h.updates.length, 0);
    assert.equal(h.run("S.editing.id"), "new-edit");
    assert.equal(h.node("chatText").value, "New account draft");
  }
});

test("a stale failed chat send cannot restore private text into a new account's composer", async () => {
  const h = appHarness(), reading = deferred();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  h.state.read = ({ path }) => path[0] === "families" ? reading.promise : Promise.resolve({ exists: () => false });
  h.node("chatText").value = "Private Alice draft";
  const sending = h.node("chatForm").handlers.get("submit")({ preventDefault() {} });
  await h.state.authCallback(user("bob"));
  h.node("chatText").value = "Bob draft";
  reading.reject(new Error("late network failure"));
  await sending;
  assert.equal(h.node("chatText").value, "Bob draft");
});

test("a successful chat send keeps the initiating sender and reply", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"; S.profile.name = "Alice"; S.replyTo = { id: "reply", text: "Original", senderName: "Family" };');
  h.state.read = async () => ({ exists: () => true });
  h.node("chatText").value = "Hello";
  await h.node("chatForm").handlers.get("submit")({ preventDefault() {} });
  const message = h.writes.find((write) => write.path.includes("messages"));
  assert.equal(message.path.slice(0, 4).join("/"), "families/family-a/chats/family");
  assert.equal(message.data.senderUid, "alice");
  assert.equal(message.data.senderName, "Alice");
  assert.equal(message.data.replyToId, "reply");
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
  const { h, member } = await familyHarness({ travel: "view" });
  h.node("tripNew").handlers.get("click")();
  assert.equal(h.run("tripEditor"), null);
  emitDocument(member, { uid: "alice", status: "ACTIVE", perms: { travel: "edit" } });
  h.run("openTripEditor();");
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
  const { h } = await familyHarness(), pending = deferred();
  h.run('openTripEditor({ id: "trip", destination: "Pune" });');
  h.state.update = () => pending.promise;
  const saving = h.node("tripForm").handlers.get("submit")({ preventDefault() {} });
  h.run('closeFamilyUi(); S.familyId = "another"; listen();');
  emitDocument(liveListener(h, "families/another/members/alice"), { uid: "alice", status: "ACTIVE", perms: {} });
  emitDocument(liveListener(h, "families/another"), { name: "Another", ownerUid: "owner" });
  h.run("openTripEditor();");
  h.node("tripStatus").textContent = "New draft";
  pending.resolve();
  await saving;
  assert.equal(h.updates[0].path.join("/"), "families/family/trips/trip");
  assert.equal(h.run("tripEditor.familyId"), "another");
  assert.equal(h.node("tripStatus").textContent, "New draft");
});

test("trip visibility requires active membership and the current Travel permission", async () => {
  const { h, member: ownMember } = await familyHarness(), family = liveListener(h, "families/family");
  const cases = [
    { status: "ACTIVE", perms: { travel: "none" }, visible: false, editable: false },
    { status: "ACTIVE", perms: { travel: "view" }, visible: true, editable: false },
    { status: "ACTIVE", perms: { travel: "edit" }, visible: true, editable: true },
    { status: "ACTIVE", perms: {}, visible: true, editable: true },
    { status: "ACTIVE", isAdmin: true, perms: { travel: "none" }, visible: true, editable: true },
    { status: "ACTIVE", owner: true, perms: { travel: "none" }, visible: true, editable: true },
    { status: "PENDING_APPROVAL", owner: true, isAdmin: true, visible: false, editable: false }
  ];
  for (const { owner, visible, editable, ...member } of cases) {
    emitDocument(ownMember, { uid: "alice", ...member });
    emitDocument(family, { name: "Family", ownerUid: owner ? "alice" : "someone-else" });
    h.run('S.shared.trips = [{ id: "trip", destination: "Pune" }];');
    assert.equal(h.run("visibleTrips().length"), visible ? 1 : 0, JSON.stringify(member));
    assert.equal(h.run("canEditTrips()"), editable, JSON.stringify(member));
  }
  emitDocument(ownMember, null);
  h.run('S.shared.trips = [{ id: "trip", destination: "Pune" }];');
  assert.equal(h.run("visibleTrips().length"), 0, "an owner without an active member record cannot read trips");
});

test("revoked trip access clears cached details and an open editor", async () => {
  for (const revocation of ["permission", "membership", "trip-listener", "members-listener", "own-member-listener"]) {
    const { h, member } = await familyHarness({ travel: "edit" });
    emitRows(liveListener(h, "families/family/trips"), [{ id: "trip", destination: "Private destination", hotelDetails: "Private booking", documentsNeeded: "Passport details" }]);
    h.run("renderTrips(); openTripEditor(S.shared.trips[0]);");
    let closed = 0;
    h.node("tripDialog").close = () => { closed++; };
    assert.match(h.node("tripList").innerHTML, /Private booking/);
    assert.equal(h.node("tripDocuments").value, "Passport details");
    if (revocation === "permission") emitDocument(member, { uid: "alice", status: "ACTIVE", perms: { travel: "none" } });
    else if (revocation === "membership") emitDocument(member, { uid: "alice", status: "PENDING_APPROVAL", perms: { travel: "edit" } });
    else {
      const path = revocation === "trip-listener" ? "families/family/trips" : revocation === "members-listener" ? "families/family/members" : "families/family/members/alice";
      const listener = liveListener(h, path);
      listener[3]({ code: "permission-denied" });
    }
    h.run("renderTrips();");
    assert.equal(h.run("visibleTrips().length"), 0, revocation);
    assert.doesNotMatch(h.node("tripList").innerHTML, /Private destination|Private booking|Passport details/, revocation);
    assert.equal(h.run("tripEditor"), null, revocation);
    for (const id of ["tripDestination", "tripHotel", "tripDocuments", "tripStart", "tripEnd", "tripBudget"]) {
      assert.equal(h.node(id).value, "", `${revocation}: ${id}`);
    }
    assert.equal(h.node("tripSave").disabled, true, revocation);
    assert.equal(closed, 1, revocation);
    await h.node("tripForm").handlers.get("submit")({ preventDefault() {} });
    assert.equal(h.writes.length + h.updates.length, 0, "revoked editor cannot save");
  }
});

test("trip drafts survive unrelated renders and clear on family or account changes", async () => {
  const { h } = await familyHarness(); h.run("openTripEditor();");
  h.node("tripHotel").value = "Unsaved private booking";
  const editor = h.run("tripEditor");
  h.run("renderTrips(); renderTrips();");
  assert.equal(h.run("tripEditor"), editor);
  assert.equal(h.node("tripHotel").value, "Unsaved private booking");
  h.run("closeFamilyUi();");
  assert.equal(h.run("tripEditor"), null);
  assert.equal(h.node("tripHotel").value, "");
  h.run('S.familyId = "another"; listen();');
  emitDocument(liveListener(h, "families/another/members/alice"), { uid: "alice", status: "ACTIVE", perms: {} });
  emitDocument(liveListener(h, "families/another"), { name: "Another", ownerUid: "owner" });
  h.run("openTripEditor();");
  h.node("tripDocuments").value = "Another family's private document";
  await h.state.authCallback(user("bob"));
  assert.equal(h.run("tripEditor"), null);
  assert.equal(h.node("tripDocuments").value, "");
  assert.equal(h.node("tripStart").value, "");
});

// Native-format backup coverage (including Travel denial and deleted trips) lives
// in data-panel.mjs and exercises createDataAdapter rather than the removed legacy JSON button.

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
  const { h } = await familyHarness({ memories: "none" });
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
  assert.equal(healthTools.oneRepMax(100, 1), 100);
  assert.equal(healthTools.oneRepMax(100, 6), 120);
  await h.run('commitPanelIntent({ kind: "gym-save", operationId: "gym-contract-test", name: "Gym", minutes: 30, dateMillis: noon(todayStr()), sets: [{ exercise: "Squat", weight: 100, reps: 6 }] }, captureMutationScope(), healthPlan, withHealthDocuments, [])');
  assert.equal(h.writes[0].path.join("/"), "users/alice/items/web_gym_gym-contract-test");
  assert.equal(h.writes[0].data.type, "workout");
  assert.equal(h.writes[0].data.gymSets[0].exercise, "Squat");
  assert.equal(h.writes[0].data.volumeKg, 600);
  assert.equal(h.writes[0].data.createdByUid, "alice");
});

test("statement CSV handles quotes, exact INR amounts, invalid rows and stable import IDs", async () => {
  const rows = statementCsv.parseStatementCsv([
    "\uFEFFDate,Description,Debit,Credit,Reference",
    '02/03/2027,"Groceries, market","1,234.09",,A',
    '2027-03-02,"Salary ""March""",,"1,23,456.78",B',
    "2027-02-30,Impossible,12,,C",
    "2027-03-03,Ambiguous,12,14,D",
    "2027-03-04,Precision,12.005,,E",
    "2027-03-04,Unrepresentable paise,90071992547409.90,,F"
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
  h.run('S.familyId = "family"; privateExpensesReady = true; statementDraft = { uid: "alice", session: accountSession.capture(), reviewed: true, rows: [' +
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

function statementExpenses(h, records, metadata = { fromCache: false, hasPendingWrites: false }) {
  const listener = h.listeners.filter((args) => args[0].path?.join("/") === "users/alice/expenses").at(-1);
  listener[2]({ docs: records.map(({ id, ...data }) => ({ id, data: () => data })), metadata });
}
async function loadStatement(h, csv) {
  h.node("statementOpen").handlers.get("click")();
  h.node("statementFile").files = [{ size: Buffer.byteLength(csv), text: async () => csv }];
  await h.node("statementFile").handlers.get("change")();
}
function chooseStatementRows(h, indexes) {
  h.node("statementRows").querySelectorAll = () => indexes.map((index) => ({ dataset: { statementRow: String(index) } }));
}
const statementHeader = "Date,Description,Debit,Credit,Reference\n";

test("statement IDs preserve repeated purchases and distinguish different statement files", async () => {
  const rows = statementCsv.parseStatementCsv(statementHeader + "2027-03-02,Coffee,100,,\n2027-03-02,Coffee,100,,");
  const first = await statementCsv.statementRowsWithIds(rows), retry = await statementCsv.statementRowsWithIds(rows);
  assert.equal(first[1].id, first[0].id + "_2");
  assert.deepEqual(first.map((row) => row.id), retry.map((row) => row.id));
  const differentFile = await statementCsv.statementRowsWithIds([...rows, { ...rows[0], day: "2027-03-07" }]);
  assert.notEqual(first[0].id, differentFile[0].id, "another statement must permit review of an identical real purchase");
  assert.equal(statementCsv.statementPossibleMatch(first[0], differentFile[0]), true);
  assert.equal(statementCsv.statementPossibleMatch(first[0], { ...first[0], day: "2027-03-03", reference: "ref" }), true);
  assert.equal(statementCsv.statementPossibleMatch({ ...first[0], reference: "ref" }, { ...first[0], day: "2027-03-03", reference: "ref" }), true);
  assert.equal(statementCsv.statementPossibleMatch({ ...first[0], reference: "ref" }, { ...first[0], day: "2027-03-05", reference: "ref" }), false);
  assert.equal(statementCsv.statementPossibleMatch(first[0], { ...first[0], day: "2027-02-30" }), false);
});

test("statement duplicate review understands Android references and merchant titles without dropping rows", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  statementExpenses(h, [
    { id: "android-swiggy", title: "Swiggy", merchant: "Swiggy", refNo: "432112345678", amountInr: 640, type: "EXPENSE", dateMillis: new Date(2027, 2, 1, 12).getTime() },
    { id: "android-coffee", title: "Coffee", refNo: "REF2", amountInr: 100, type: "EXPENSE", dateMillis: new Date(2027, 2, 2, 12).getTime() }
  ]);
  await loadStatement(h, statementHeader + "2027-03-02,UPI/DR/432112345678/SWIGGY/YESB/swiggy@yesb,640,,432112345678\n2027-03-02,Coffee,100,,REF1");
  assert.equal(h.run("statementDraft.rows[0].selected"), false);
  assert.equal(h.run("statementDraft.rows[0].overlaps.length"), 1);
  assert.equal(h.run("statementDraft.rows[1].selected"), true, "different known references are separate payments");
  assert.match(h.node("statementRows").innerHTML, /data-statement-row="0"><span>.*Possible duplicate/);
  chooseStatementRows(h, [0]);
  await h.node("statementSave").handlers.get("click")();
  assert.equal(h.writes.length, 1, "a reviewed possible duplicate remains selectable");
  assert.equal(h.writes[0].data.refNo, "432112345678", "Android can compare the same reference");
  assert.equal(statementCsv.statementPossibleMatch(
    { day: "2027-03-02", title: "UPI/DR/432112345678/SWIGGY/YESB/swiggy@yesb", type: "EXPENSE", minor: 64000, reference: "" },
    { day: "2027-03-02", title: "Swiggy", merchant: "Swiggy", type: "EXPENSE", minor: 64000, reference: "" }
  ), true);
});

test("confirmed identical statement rows save separately and uncertain-commit retries remain idempotent", async () => {
  const h = appHarness(), stored = new Map();
  await h.state.authCallback(user("alice"));
  statementExpenses(h, []);
  const csv = statementHeader + "2027-03-02,Coffee,100,,\n2027-03-02,Coffee,100,,";
  await loadStatement(h, csv);
  assert.equal(h.run("statementDraft.rows[0].selected"), true);
  assert.equal(h.run("statementDraft.rows[1].selected"), false);
  assert.match(h.node("statementRows").innerHTML, /data-statement-row="1"/);
  chooseStatementRows(h, [0, 1]);
  let loseAcknowledgement = true;
  h.state.transact = async (callback) => {
    const saved = await callback({
      get: async (ref) => ({ exists: () => stored.has(ref.path.at(-1)) }),
      set: (ref, data) => { stored.set(ref.path.at(-1), data); h.writes.push({ path: ref.path, data }); }
    });
    if (loseAcknowledgement) { loseAcknowledgement = false; throw new Error("Commit acknowledgement lost"); }
    return saved;
  };
  await h.node("statementSave").handlers.get("click")();
  assert.equal(h.writes.length, 2);
  assert.notEqual(h.writes[0].path.at(-1), h.writes[1].path.at(-1));
  await h.node("statementSave").handlers.get("click")();
  assert.equal(h.writes.length, 2, "retry must not overwrite either committed transaction");
  statementExpenses(h, [...stored].map(([id, data]) => ({ id, ...data })));
  await loadStatement(h, csv);
  assert.equal(h.run("statementDraft.rows.every((row) => row.alreadySaved)"), true);
  assert.equal(h.node("statementSave").disabled, true);
  assert.doesNotMatch(h.node("statementRows").innerHTML, /data-statement-row/);
  await loadStatement(h, csv + "\n2027-03-10,Books,150,,");
  assert.equal(h.run("statementDraft.rows[0].alreadySaved"), false);
  assert.equal(h.run("statementDraft.rows[0].selected"), false, "overlap from another file is a reviewable warning");
  assert.match(h.node("statementRows").innerHTML, /data-statement-row="0"/);
});

test("statement saving waits for a live owner snapshot and stops again when it becomes cached", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  await loadStatement(h, statementHeader + "2027-03-02,Coffee,100,,");
  assert.equal(h.node("statementSave").disabled, true);
  assert.equal(h.run("statementDraft.reviewed"), false);
  statementExpenses(h, [], { fromCache: true, hasPendingWrites: false });
  chooseStatementRows(h, [0]);
  await h.node("statementSave").handlers.get("click")();
  assert.equal(h.writes.length, 0);
  statementExpenses(h, []);
  assert.equal(h.node("statementSave").disabled, false);
  statementExpenses(h, [], { fromCache: false, hasPendingWrites: true });
  await h.node("statementSave").handlers.get("click")();
  assert.equal(h.writes.length, 0, "unacknowledged owner writes cannot be treated as the complete server state");
  statementExpenses(h, []);
  await h.node("statementSave").handlers.get("click")();
  assert.equal(h.writes.length, 1);
});

test("a newly synced overlapping transaction requires another review before statement saving", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  statementExpenses(h, []);
  await loadStatement(h, statementHeader + "2027-03-02,Coffee,100,,REF1");
  chooseStatementRows(h, [0]);
  statementExpenses(h, [{ id: "late-manual", title: "Coffee", amountInr: 100, type: "EXPENSE", refNo: "REF1", dateMillis: new Date(2027, 2, 2, 12).getTime() }]);
  await h.node("statementSave").handlers.get("click")();
  assert.equal(h.writes.length, 0);
  assert.equal(h.run("statementDraft.rows[0].selected"), false);
  assert.match(h.node("statementStatus").textContent, /changed.*Review/);
  chooseStatementRows(h, [0]);
  await h.node("statementSave").handlers.get("click")();
  assert.equal(h.writes.length, 1, "an explicit second review can confirm a genuinely separate transaction");
});

test("an owner-expenses listener failure invalidates statement readiness and ignores its late snapshot", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  statementExpenses(h, []);
  await loadStatement(h, statementHeader + "2027-03-02,Coffee,100,,REF1");
  chooseStatementRows(h, [0]);
  const expenses = liveListener(h, "users/alice/expenses");
  expenses[3]({ code: "unavailable" });
  await h.node("statementSave").handlers.get("click")();
  assert.equal(h.writes.length, 0);
  assert.equal(h.node("statementSave").disabled, true);
  emitRows(expenses, []);
  assert.equal(h.run("privateExpensesReady"), false, "a terminated listener cannot enable an import");
});

test("a new overlap arriving during transaction reads prevents the statement commit", async () => {
  const h = appHarness(), reading = deferred();
  await h.state.authCallback(user("alice"));
  statementExpenses(h, []);
  await loadStatement(h, statementHeader + "2027-03-02,Coffee,100,,REF1");
  chooseStatementRows(h, [0]);
  h.state.transact = (callback) => callback({ get: () => reading.promise, set: (ref, data) => h.writes.push({ path: ref.path, data }) });
  const saving = h.node("statementSave").handlers.get("click")();
  statementExpenses(h, [{ id: "late-manual", title: "Coffee", amountInr: 100, type: "EXPENSE", refNo: "REF1", dateMillis: new Date(2027, 2, 2, 12).getTime() }]);
  reading.resolve({ exists: () => false });
  await saving;
  assert.equal(h.writes.length, 0);
  assert.equal(h.run("statementDraft.rows[0].selected"), false);
  assert.match(h.node("statementStatus").textContent, /changed.*Review/);
});

test("statement files and pending transaction reads cannot cross account lifetimes", async () => {
  const h = appHarness(), fileRead = deferred();
  await h.state.authCallback(user("alice"));
  statementExpenses(h, []);
  h.node("statementOpen").handlers.get("click")();
  h.node("statementFile").files = [{ size: 80, text: () => fileRead.promise }];
  const parsing = h.node("statementFile").handlers.get("change")();
  await h.state.authCallback(user("bob"));
  fileRead.resolve(statementHeader + "2027-03-02,Coffee,100,,");
  await parsing;
  assert.equal(h.run("statementDraft"), null);
  await h.state.authCallback(user("alice"));
  statementExpenses(h, []);
  await loadStatement(h, statementHeader + "2027-03-02,Coffee,100,,");
  chooseStatementRows(h, [0]);
  const transactionRead = deferred();
  h.state.transact = (callback) => callback({ get: () => transactionRead.promise, set: (ref, data) => h.writes.push({ path: ref.path, data }) });
  const saving = h.node("statementSave").handlers.get("click")();
  await h.state.authCallback(user("bob"));
  transactionRead.resolve({ exists: () => false });
  await saving;
  assert.equal(h.writes.length, 0);
  assert.equal(h.run("statementDraft"), null);
});

test("statement previews escape malicious descriptions and enforce the transaction batch limit", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  statementExpenses(h, []);
  await loadStatement(h, statementHeader + '2027-03-02,"<img src=x onerror=alert(1)>",100,,');
  assert.doesNotMatch(h.node("statementRows").innerHTML, /<img/);
  assert.match(h.node("statementRows").innerHTML, /&lt;img src=x onerror=alert\(1\)&gt;/);
  const transactions = Array.from({ length: 200 }, (_, index) => `2027-03-02,Entry ${index},1,,`).join("\n");
  assert.equal(statementCsv.parseStatementCsv(statementHeader + transactions).length, 200);
  assert.throws(() => statementCsv.parseStatementCsv(statementHeader + transactions + "\n2027-03-02,Extra,1,,"), /at most 200/);
});

async function saveFixtureKey(h, key, confirmed = false) {
  h.node("geminiKey").value = key;
  h.node("geminiKey").handlers.get("input")();
  h.node("geminiFreeTierConfirmed").checked = confirmed;
  await h.node("geminiFreeTierConfirmed").handlers.get("change")();
  await h.node("btnSaveKey").handlers.get("click")();
}
async function confirmFixtureKey(h, confirmed) {
  h.node("geminiFreeTierConfirmed").checked = confirmed;
  await h.node("geminiFreeTierConfirmed").handlers.get("change")();
  if (confirmed) await h.node("btnSaveKey").handlers.get("click")();
}
function askFixture(h, text = "Tell me a detailed story about a lighthouse") {
  h.node("aiText").value = text;
  return h.node("aiForm").handlers.get("submit")({ preventDefault() {} });
}
function credentialConfiguration(credential) {
  return { key: credential.key, freeTierConfirmed: credential.freeTierConfirmed };
}

test("legacy saved keys cannot send cloud requests while local money answers remain available", async () => {
  const h = appHarness(), requests = [];
  h.credentials.set("alice", "legacy-key");
  h.state.fetch = async (...args) => { requests.push(args); throw new Error("Cloud requests must stay blocked"); };
  await h.state.authCallback(user("alice")); await tick();
  assert.equal(h.run("accountSession.getKey()"), "legacy-key");
  assert.equal(h.run("accountSession.getCloudKey()"), "");
  assert.equal(h.node("geminiFreeTierConfirmed").checked, false);
  await askFixture(h);
  assert.equal(requests.length, 0);
  assert.match(h.run("S.aiCur.msgs.at(-1).x"), /Cloud AI is paused.*confirm/);
  h.run('S.mine.expenses = [{ id: "coffee", type: "EXPENSE", title: "Coffee", amountInr: 125, dateMillis: Date.now() }];');
  await askFixture(h, "How much did I spend this month?");
  assert.match(h.run("S.aiCur.msgs.at(-1).x"), /125/);
  assert.equal(h.run("S.aiCur.msgs.at(-1).l"), true);
  assert.equal(requests.length, 0);
});

test("the masked saved key can be explicitly confirmed and revoked without retyping", async () => {
  const h = appHarness(), requests = [];
  h.credentials.set("alice", "legacy-key");
  await h.state.authCallback(user("alice")); await tick();
  assert.equal(h.node("geminiKey").value, "••••••••");
  h.node("geminiFreeTierConfirmed").checked = true;
  await h.node("geminiFreeTierConfirmed").handlers.get("change")();
  assert.equal(h.run("accountSession.getCloudKey()"), "", "checking alone cannot bypass the saved configuration");
  await h.node("btnSaveKey").handlers.get("click")();
  assert.deepEqual(credentialConfiguration(h.credentials.get("alice")), { key: "legacy-key", freeTierConfirmed: true });
  h.state.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: "Confirmed fixture answer" }] } }] }) };
  };
  await askFixture(h);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].options.headers["x-goog-api-key"], "legacy-key");
  await confirmFixtureKey(h, false);
  assert.equal(h.run("accountSession.getCloudKey()"), "");
  assert.deepEqual(credentialConfiguration(h.credentials.get("alice")), { key: "legacy-key", freeTierConfirmed: false });
  await askFixture(h);
  assert.equal(requests.length, 1);
});

test("editing or replacing a key cannot reuse a previous checkbox confirmation", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice")); await tick();
  await saveFixtureKey(h, "first", true);
  assert.equal(h.run("accountSession.getCloudKey()"), "first");
  h.node("geminiKey").value = "replacement";
  h.node("geminiKey").handlers.get("input")();
  assert.equal(h.node("geminiFreeTierConfirmed").checked, false);
  assert.equal(h.run("accountSession.getCloudKey()"), "");
  await h.node("btnSaveKey").handlers.get("click")();
  assert.deepEqual(credentialConfiguration(h.credentials.get("alice")), { key: "replacement", freeTierConfirmed: false });
  await confirmFixtureKey(h, true);
  // A password manager/script changing the field without an input event must
  // still not bind the old checkbox to a different key on Save.
  h.node("geminiKey").value = "another-key";
  await h.node("btnSaveKey").handlers.get("click")();
  assert.deepEqual(credentialConfiguration(h.credentials.get("alice")), { key: "another-key", freeTierConfirmed: false });
  assert.equal(h.run("accountSession.getCloudKey()"), "");
});

test("pending or failed credential saves keep cloud requests disabled", async () => {
  const h = appHarness(), saving = deferred(), requests = [];
  await h.state.authCallback(user("alice")); await tick();
  await saveFixtureKey(h, "first", true);
  h.state.writeKey = () => saving.promise;
  h.state.fetch = async (...args) => { requests.push(args); throw new Error("Cloud requests must stay blocked"); };
  const pending = saveFixtureKey(h, "replacement", true);
  await tick();
  assert.equal(h.run("accountSession.getCloudKey()"), "");
  assert.equal(h.node("btnSaveKey").disabled, true);
  await askFixture(h);
  assert.equal(requests.length, 0);
  saving.reject(new Error("Fixture disk failure")); await pending;
  assert.equal(h.run("accountSession.getCloudKey()"), "");
  assert.match(h.node("toast").textContent, /Cloud AI stays paused.*retry/);
});

test("a failed revocation stays blocked across account round trips until another explicit save succeeds", async () => {
  const h = appHarness(), requests = [];
  h.credentials.set("alice", { key: "alice-confirmed", freeTierConfirmed: true, revision: "alice-seeded" });
  h.credentials.set("bob", { key: "bob-confirmed", freeTierConfirmed: true, revision: "bob-seeded" });
  await h.state.authCallback(user("alice")); await tick();
  assert.equal(h.run("accountSession.getCloudKey()"), "alice-confirmed");
  h.state.writeKey = async () => { throw new Error("Fixture disk failure"); };
  await confirmFixtureKey(h, false);
  assert.equal(h.run("accountSession.getCloudKey()"), "");
  assert.equal(h.credentials.get("alice").freeTierConfirmed, true, "the failed write leaves an older confirmed record on disk");
  await h.state.authCallback(user("bob")); await tick();
  assert.equal(h.run("accountSession.getCloudKey()"), "bob-confirmed", "Alice's failed save does not block Bob's own confirmation");
  await h.state.authCallback(user("alice")); await tick();
  assert.equal(h.run("accountSession.getCloudKey()"), "");
  assert.equal(h.node("geminiFreeTierConfirmed").checked, false);
  h.state.fetch = async (...args) => { requests.push(args); throw new Error("Revoked requests must stay blocked"); };
  await askFixture(h);
  assert.equal(requests.length, 0);
  h.state.writeKey = async () => {};
  await confirmFixtureKey(h, true);
  assert.equal(h.run("accountSession.getCloudKey()"), "alice-confirmed", "only a successful explicit confirmation re-enables Alice");
});

test("a second tab cannot send with revoked, removed, replaced or unreadable stored credentials even if a notice was missed", async () => {
  for (const change of ["revoke", "remove", "replace", "unreadable"]) {
    const store = new Map(), first = appHarness(store), second = appHarness(store), requests = [];
    await first.state.authCallback(user("alice")); await tick();
    await saveFixtureKey(first, "shared-key", true);
    await second.state.authCallback(user("alice")); await tick();
    assert.equal(second.run("accountSession.getCloudKey()"), "shared-key");
    if (change === "revoke") await confirmFixtureKey(first, false);
    else if (change === "remove") await saveFixtureKey(first, "");
    else if (change === "replace") await saveFixtureKey(first, "replacement", true);
    else second.state.readKey = async () => { throw new Error("Fixture unreadable vault"); };
    // Deliberately deliver no cross-tab notification. The authoritative vault
    // check must still prevent the first HTTP request from this stale tab.
    second.state.fetch = async (...args) => { requests.push(args); throw new Error("Stale credentials must stay blocked"); };
    await askFixture(second);
    assert.equal(requests.length, 0, change);
    assert.equal(second.run("accountSession.getCloudKey()"), "", change);
    assert.equal(second.run("S.aiBusy"), false, change);
  }
});

test("a same-key revoke and reconfirm in another tab cannot revive an old response or quota retry", async () => {
  for (const status of [200, 429]) {
    const store = new Map(), first = appHarness(store), second = appHarness(store), reply = deferred(), requests = [];
    await first.state.authCallback(user("alice")); await tick();
    await saveFixtureKey(first, "shared-key", true);
    await second.state.authCallback(user("alice")); await tick();
    const revision = store.get("alice").revision;
    second.state.fetch = (url, options) => { requests.push({ url, options }); return reply.promise; };
    const sending = askFixture(second); await tick();
    assert.equal(requests.length, 1);
    await confirmFixtureKey(first, false);
    await confirmFixtureKey(first, true);
    assert.notEqual(store.get("alice").revision, revision);
    reply.resolve({ ok: status === 200, status, json: async () => status === 200
      ? { candidates: [{ content: { parts: [{ text: "Stale peer answer" }] } }] }
      : { error: { message: "Late peer quota failure" } } });
    await sending;
    assert.equal(requests.length, 1, "a changed encrypted revision must not retry even with the same confirmed key");
    assert.equal(second.writes.length, 1, "only the original question can be saved");
    assert.equal(second.run('S.aiCur.msgs.some(message => message.x.includes("Stale peer"))'), false);
    assert.equal(second.run("accountSession.getCloudKey()"), "");
    assert.equal(requests[0].options.signal.aborted, true);
  }
});

test("a key-free pending peer notice aborts requests and keeps failed revocations blocked across account round trips", async () => {
  const store = new Map(), first = appHarness(store), second = appHarness(store), save = deferred(), reply = deferred();
  await first.state.authCallback(user("alice")); await tick();
  await saveFixtureKey(first, "shared-key", true);
  await second.state.authCallback(user("alice")); await tick();
  let request;
  second.state.fetch = (url, options) => { request = { url, options }; return reply.promise; };
  const sending = askFixture(second); await tick();
  first.state.writeKey = () => save.promise;
  const revoking = confirmFixtureKey(first, false); await tick();
  second.state.credentialChanged("alice");
  assert.equal(request.options.signal.aborted, true);
  assert.equal(store.get("alice").freeTierConfirmed, true, "the pending notice arrives before the disk write");
  save.reject(new Error("Fixture peer disk failure")); await revoking;
  await second.state.authCallback(user("bob")); await tick();
  await second.state.authCallback(user("alice")); await tick();
  assert.equal(second.run("accountSession.getCloudKey()"), "", "the old disk confirmation must remain blocked");
  reply.resolve({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: "Pending revoked answer" }] } }] }) });
  await sending;
  assert.equal(second.writes.length, 1);
});

test("revocation and same-key reconfirmation cannot revive a late answer or quota fallback", async () => {
  for (const status of [200, 429]) {
    const h = appHarness(), response = deferred(), requests = [];
    await h.state.authCallback(user("alice")); await tick();
    await saveFixtureKey(h, "confirmed-key", true);
    h.state.fetch = (url, options) => { requests.push({ url, options }); return response.promise; };
    const sending = askFixture(h); await tick();
    assert.equal(requests.length, 1);
    await confirmFixtureKey(h, false);
    assert.equal(requests[0].options.signal.aborted, true);
    await confirmFixtureKey(h, true);
    response.resolve({ ok: status === 200, status, json: async () => status === 200
      ? { candidates: [{ content: { parts: [{ text: "Revoked answer must not be saved" }] } }] }
      : { error: { message: "Late quota failure" } } });
    await sending;
    assert.equal(requests.length, 1, "the revoked request must not advance to a fallback model");
    assert.equal(h.writes.length, 1, "only the question preceding revocation is saved");
    assert.equal(h.run('S.aiCur.msgs.some(message => message.x.includes("Revoked answer"))'), false);
    assert.equal(h.run("S.aiBusy"), false);
  }
});

test("cloud eligibility is rechecked after the question's asynchronous history save", async () => {
  const h = appHarness(), writing = deferred(), requests = [];
  await h.state.authCallback(user("alice")); await tick();
  await saveFixtureKey(h, "confirmed-key", true);
  h.state.write = () => writing.promise;
  h.state.fetch = async (...args) => { requests.push(args); throw new Error("Revoked requests must not start"); };
  const sending = askFixture(h); await tick();
  await confirmFixtureKey(h, false);
  writing.resolve(); await sending;
  assert.equal(requests.length, 0);
});

test("a Gemini response arriving after account switching is never saved to the new account", async () => {
  const h = appHarness(), response = deferred();
  await h.state.authCallback(user("alice")); await tick();
  await saveFixtureKey(h, "alice-key", true);
  h.node("aiText").value = "Tell me a detailed story about a lighthouse";
  let request;
  h.state.fetch = (url, options) => { request = { url, options }; return response.promise; };
  const sending = submitAi(h, "Tell me a detailed story about a lighthouse");
  await tick();
  assert.equal(request.options.headers["x-goog-api-key"], "alice-key");
  await h.state.authCallback(user("bob"));
  assert.equal(request.options.signal.aborted, true);
  // Simulate a network adapter that still resolves despite cancellation.
  response.resolve(geminiResponse("Alice's private answer"));
  await sending;
  assert.equal(h.writes.length, 1, "only Alice's original question was saved");
  assert.equal(h.writes[0].path[1], "alice");
  assert.equal(h.run("S.aiChats.length"), 0);
  assert.equal(h.run("accountSession.getKey()"), "");
  const service = h.run("providerService");
  assert.deepEqual(service.getConfiguration().connected, []);
  assert.deepEqual(service.getConfiguration().consents.gemini, ["chat"]);
  assert.deepEqual(service.getConfiguration().usage, {});
});

test("family changes and permission revocation abort AI and tear down every newly mounted workspace", async () => {
  for (const transition of ["family round-trip", "permission downgrade"]) {
    const { h, member } = await familyHarness(), response = deferred(), service = await connectGemini(h);
    let request;
    h.state.fetch = (url, options) => { request = { url, options }; return response.promise; };
    const sending = submitAi(h, "Tell me a detailed story about a lighthouse");
    await tick(); assert.ok(request);
    const previousResets = new Map([...h.panels].map(([name, panel]) => [name, panel.resets]));
    assert.deepEqual([...previousResets.keys()].sort(), ["automations", "balance", "insights", "knowledge", "provider", "services", "vitals"]);
    h.node("aiIncludeContext").checked = true; h.node("geminiKey").value = "unsaved-secret";
    if (transition === "family round-trip") h.run('S.families.push({id:"another"}); switchFamily("another",true); switchFamily("family",true);');
    else emitDocument(member, { uid: "alice", status: "ACTIVE", perms: { finance: "none" } });
    assert.equal(request.options.signal.aborted, true, transition);
    assert.equal(h.node("aiIncludeContext").checked, false); assert.equal(h.node("geminiKey").value, "••••••••", "scope reset clears the draft and displays only the owner vault mask");
    for (const [name, panel] of h.panels) assert.ok(panel.resets > previousResets.get(name), `${transition}: ${name} reset`);
    assert.deepEqual(service.getConfiguration().connected, ["gemini"], "the owner encrypted key survives a family change");
    assert.deepEqual(service.getConfiguration().consents.gemini, ["chat"], "record-context permissions reset with the family");
    response.resolve(geminiResponse("A stale family answer")); await sending;
    assert.equal(h.writes.length, 1, "the cancelled reply is not saved even if the same family is selected again");
    assert.equal(h.run("S.aiCur.msgs.length"), 1);
    assert.equal(h.run("S.aiBusy"), false);
  }
});

test("AI claims the busy latch before its first await and ignores a double submit while saving", async () => {
  const h = appHarness(), initialSave = deferred(), calls = [];
  await h.state.authCallback(user("alice")); await connectGemini(h);
  h.state.write = () => h.writes.length === 1 ? initialSave.promise : Promise.resolve();
  h.state.fetch = async (url, options) => { calls.push({ url, options }); return geminiResponse(); };
  const first = submitAi(h, "Tell me a detailed story about a lighthouse");
  assert.equal(h.run("S.aiBusy"), true, "even the gateway await must be protected from a second submit");
  await tick(); assert.equal(h.writes.length, 1); assert.equal(calls.length, 0);
  await submitAi(h, "A second question that must remain an unsent draft");
  assert.equal(h.writes.length, 1); assert.equal(calls.length, 0);
  assert.equal(h.node("aiText").value, "A second question that must remain an unsent draft");
  initialSave.resolve(); await first;
  assert.equal(calls.length, 1); assert.equal(h.writes.length, 2);
  assert.doesNotMatch(calls[0].options.body, /second question/);
  assert.equal(h.run("S.aiCur.msgs.length"), 2);
  assert.equal(h.run("S.aiBusy"), false); assert.equal(h.run("aiRequestController"), null);
});

test("cancelling an initial AI save cannot start its request or clear a newer request's busy state", async () => {
  const h = appHarness(), initialSave = deferred(), nextResponse = deferred(), calls = [];
  await h.state.authCallback(user("alice")); await connectGemini(h);
  h.state.write = () => h.writes.length === 1 ? initialSave.promise : Promise.resolve();
  h.state.fetch = (url, options) => { calls.push({ url, options }); return nextResponse.promise; };
  const first = submitAi(h, "An old question about the lighthouse");
  await tick(); const oldController = h.run("aiRequestController");
  h.node("aiCancel").handlers.get("click")();
  assert.equal(oldController.signal.aborted, true); assert.equal(h.run("S.aiBusy"), false);
  h.node("aiNew").handlers.get("click")();
  const next = submitAi(h, "A new question about the forest");
  await tick(); assert.equal(calls.length, 1);
  const newController = h.run("aiRequestController");
  assert.notEqual(newController, oldController); assert.equal(newController.signal.aborted, false);
  initialSave.resolve(); await first;
  assert.equal(calls.length, 1, "the old prompt never reaches a provider after cancellation");
  assert.equal(h.run("S.aiBusy"), true); assert.equal(h.run("aiRequestController"), newController);
  assert.equal(h.run("S.aiCur.msgs.length"), 1);
  assert.match(calls[0].options.body, /new question about the forest/); assert.doesNotMatch(calls[0].options.body, /old question/);
  nextResponse.resolve(geminiResponse("The forest answer")); await next;
  assert.equal(h.run("S.aiCur.msgs.at(-1).x"), "The forest answer");
  assert.equal(h.run("S.aiBusy"), false); assert.equal(h.writes.length, 3);
  assert.notEqual(h.writes[0].path.at(-1), h.writes[1].path.at(-1), "new conversations use separate native chat documents");
});

test("late credential restoration cannot cross accounts, and returning reloads only the owner's key", async () => {
  const h = appHarness(), firstKey = deferred();
  h.state.readKey = (uid) => uid === "alice" ? firstKey.promise : Promise.resolve("bob-key");
  await h.state.authCallback(user("alice"));
  await h.state.authCallback(user("bob"));
  firstKey.resolve({ key: "alice-key", freeTierConfirmed: true, revision: "alice-late" });
  await tick();
  assert.equal(h.run("accountSession.getKey()"), "bob-key");
  assert.equal(h.run("accountSession.getCloudKey()"), "", "Alice's late confirmation cannot enable Bob's legacy key");
  await h.state.authCallback(user("alice"));
  await tick();
  assert.equal(h.run("accountSession.getKey()"), "alice-key");
  assert.equal(h.run("accountSession.getCloudKey()"), "alice-key");
  await h.state.authCallback(null);
  assert.equal(h.run("accountSession.getKey()"), "");
});

test("a pending credential save stays in its owner's vault and cannot replace the next account's key", async () => {
  const h = appHarness(), saving = deferred();
  h.credentials.set("bob", "bob-key");
  await h.state.authCallback(user("alice"));
  await tick();
  h.state.writeKey = () => saving.promise;
  h.node("geminiKey").value = "alice-key";
  h.node("geminiKey").handlers.get("input")();
  h.node("geminiFreeTierConfirmed").checked = true;
  await h.node("geminiFreeTierConfirmed").handlers.get("change")();
  const pending = h.node("btnSaveKey").handlers.get("click")();
  await h.state.authCallback(user("bob"));
  await tick();
  saving.resolve();
  await pending;
  assert.deepEqual(credentialConfiguration(h.credentials.get("alice")), { key: "alice-key", freeTierConfirmed: true });
  assert.equal(h.credentials.get("bob"), "bob-key");
  assert.equal(h.run("accountSession.getKey()"), "bob-key");
  assert.equal(h.run("accountSession.getCloudKey()"), "");
});

test("PWA retries only pinned free-tier models without search tools or redirecting credentials", async () => {
  const h = appHarness(), requests = [];
  await h.state.authCallback(user("alice")); await tick();
  await saveFixtureKey(h, "fixture-key", true);
  h.node("aiText").value = "Tell me a detailed story about a lighthouse";
  h.state.fetch = async (url, options) => { requests.push({ url, options }); return { ok: false, status: 429, json: async () => ({ error: { message: "fixture quota exhausted" } }) }; };
  await h.node("aiForm").handlers.get("submit")({ preventDefault() {} });
  assert.deepEqual(requests.map((r) => r.url), ["gemini-3.5-flash-lite", "gemini-3.6-flash"].map((model) =>
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`));
  for (const { options } of requests) {
    assert.equal(options.redirect, "error");
    assert.equal(JSON.parse(options.body).tools, undefined);
    assert.equal(options.headers["x-goog-api-key"], "fixture-key");
  }
});

for (const transition of ["logout", "account", "account round-trip", "family round-trip"]) {
  for (const kind of ["call", "group"]) {
    test(`${kind} media arriving after ${transition} is stopped without reviving the old session`, async () => {
      const h = appHarness(), permission = deferred(), stream = mediaStream();
      await h.state.authCallback(user("alice"));
      h.run('S.familyId = "family-a"; S.families = [{ id: "family-a" }, { id: "family-b" }];');
      h.state.media = () => permission.promise;
      const starting = h.run(kind === "call" ? 'startCall("peer", "Peer", false)' : 'enterGroup("group-a", false, "alice", { alice: "Alice" })');
      if (transition === "family round-trip") h.run('switchFamily("family-b", true); switchFamily("family-a", true);');
      else {
        await h.state.authCallback(transition === "logout" ? null : user("bob"));
        if (transition === "account round-trip") await h.state.authCallback(user("alice"));
      }
      permission.resolve(stream);
      await starting;
      assert.equal(stream.track.stops, 1, "late permission grants must release their microphone/camera");
      assert.equal(h.run(kind === "call" ? "CALL.stream" : "GC.stream"), null);
      assert.equal(h.run(kind === "call" ? "CALL.id" : "GC.id"), null);
      assert.equal(h.peers.length, 0);
      assert.equal(h.writes.length, 0, "the stale call must not send signaling data");
    });
  }
}

test("a late call failure cannot terminate a new account's call", async () => {
  const h = appHarness(), offer = deferred(), oldStream = mediaStream(), newStream = mediaStream();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  h.state.media = async () => oldStream;
  h.state.offer = () => offer.promise;
  const oldCall = h.run('startCall("peer-a", "Peer A", false)');
  await tick();
  await h.state.authCallback(user("bob"));
  h.run('S.familyId = "family-b"');
  h.state.media = async () => newStream;
  h.state.offer = async () => ({ type: "offer", sdp: "new-offer" });
  await h.run('startCall("peer-b", "Peer B", false)');
  const currentId = h.run("CALL.id");
  assert.ok(currentId);
  offer.reject(new Error("old offer failed"));
  await oldCall;
  assert.equal(h.run("CALL.id"), currentId);
  assert.equal(h.run("CALL.stream"), newStream);
  assert.equal(newStream.track.stops, 0);
});

test("incoming-call reads are session-bound and current answers keep the initiating UID", async () => {
  for (const changeAccount of [false, true]) {
    const h = appHarness(), offer = deferred();
    await h.state.authCallback(user("alice"));
    h.run('S.familyId = "family-a"; Object.assign(CALL, { id: "incoming", f: "family-a", scope: captureMediaSession(), role: "callee", video: false });');
    h.state.readServer = () => offer.promise;
    let mediaRequests = 0;
    h.state.media = async () => { mediaRequests++; return mediaStream(); };
    const accepting = h.node("callAccept").handlers.get("click")();
    if (changeAccount) await h.state.authCallback(user("bob"));
    offer.resolve({ data: () => ({ sdp: "fixture-offer" }) });
    await accepting;
    assert.equal(mediaRequests, changeAccount ? 0 : 1);
    assert.equal(h.writes.length, changeAccount ? 0 : 1);
    if (!changeAccount) {
      assert.equal(h.writes[0].path.join("/"), "families/family-a/calls/incoming/signal/answer");
      assert.equal(h.writes[0].data.from, "alice");
      assert.equal(h.updates[0].data.state, "accepted");
    }
  }
});

test("old or cached call answers cannot configure another account's peer connection", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  h.state.media = async () => mediaStream();
  await h.run('startCall("peer-a", "Peer A", false)');
  const oldAnswer = h.listeners.findLast((args) => args[0].path?.at(-1) === "answer")[2];
  await oldAnswer({ metadata: { fromCache: true }, data: () => ({ sdp: "cached-answer" }) });
  assert.equal(h.peers[0].remoteDescription, undefined);
  await h.state.authCallback(user("bob"));
  h.run('S.familyId = "family-b"');
  await h.run('startCall("peer-b", "Peer B", false)');
  await oldAnswer({ metadata: { fromCache: false }, data: () => ({ sdp: "old-account-answer" }) });
  assert.equal(h.peers[1].remoteDescription, undefined);
  const answer = h.listeners.findLast((args) => args[0].path?.at(-1) === "answer")[2];
  await answer({ metadata: { fromCache: false }, data: () => ({ sdp: "current-answer" }) });
  assert.equal(h.peers[1].remoteDescription.sdp, "current-answer");
});

test("group membership writes finishing after switching accounts cannot start media", async () => {
  const h = appHarness(), joining = deferred();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"; S.gcalls = [{ id: "group-a", type: "audio", hostUid: "peer", names: {} }]; GC.ringing = "group-a";');
  h.state.update = () => joining.promise;
  let mediaRequests = 0;
  h.state.media = async () => { mediaRequests++; return mediaStream(); };
  const join = h.node("gcJoin").handlers.get("click")();
  await h.state.authCallback(user("bob"));
  joining.resolve();
  await join;
  assert.equal(mediaRequests, 0);
  assert.equal(h.run("GC.id"), null);
  assert.equal(h.updates[0].path.join("/"), "families/family-a/groupcalls/group-a");
  assert.equal(h.updates[0].data.joined.union, "alice");
});

test("a group offer waiting during an account switch cannot write into the next group's path", async () => {
  const h = appHarness(), offer = deferred();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  h.state.media = async () => mediaStream();
  await h.run('enterGroup("group-a", false, "alice", { alice: "Alice", peer: "Peer" })');
  h.state.offer = () => offer.promise;
  h.run('syncPeers(["alice", "peer"])');
  await tick();
  await h.state.authCallback(user("bob"));
  h.run('S.familyId = "family-b"');
  await h.run('enterGroup("group-b", false, "bob", { bob: "Bob" })');
  offer.resolve({ type: "offer", sdp: "old-offer" });
  await tick();
  assert.equal(h.writes.length, 0);
  assert.equal(h.run("GC.id"), "group-b");
});

test("current group signaling uses the captured owner path and ignores stale listener callbacks", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  h.state.media = async () => mediaStream();
  await h.run('enterGroup("group-a", false, "alice", { alice: "Alice", peer: "Peer" })');
  h.run('syncPeers(["alice", "peer"])');
  await tick();
  const write = h.writes.find((entry) => entry.path.includes("signal"));
  assert.equal(write.path.join("/"), "families/family-a/groupcalls/group-a/signal/alice__peer__offer");
  assert.equal(write.data.from, "alice");
  const oldAnswer = h.listeners.findLast((args) => args[0].path?.at(-1) === "peer__alice__answer")[2];
  await h.state.authCallback(user("bob"));
  h.run('S.familyId = "family-b"');
  await h.run('enterGroup("group-b", false, "bob", { bob: "Bob" })');
  await oldAnswer({ exists: () => true, metadata: { fromCache: false }, data: () => ({ nonce: write.data.nonce, sdp: "stale-answer" }) });
  assert.equal(h.peers[0].remoteDescription, undefined);
  assert.equal(h.run("GC.id"), "group-b");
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

test("CSV exports quote carriage returns in imported descriptions", () => {
  const h = appHarness();
  assert.equal(h.run('csvCell("first" + String.fromCharCode(13) + "second")'), '"first\rsecond"');
  assert.equal(h.run('csvCell("=1+1")'), '"\'=1+1"');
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

const geminiResponse = (text = "An answer from the test provider.") => new Response(JSON.stringify({
  candidates: [{ content: { parts: [{ text }] } }], modelVersion: "gemini-test-version",
  usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 8, totalTokenCount: 20 }
}), { status: 200, headers: { "Content-Type": "application/json" } });
async function connectGemini(h, consents = ["chat"]) {
  await tick();
  await saveFixtureKey(h, "alice-key", true);
  const service = h.run("providerService");
  service.configure({ chosen: "gemini", mode: "manual", consents: { gemini: consents } });
  return service;
}
function submitAi(h, text) {
  h.node("aiText").value = text;
  return h.node("aiForm").handlers.get("submit")({ preventDefault() {} });
}
function seedAiContext(h) {
  const dateMillis = Date.now();
  h.run('S.space = "all"');
  emitRows(liveListener(h, "users/alice/expenses"), [{ id: "private-expense", title: "PRIVATE_PURCHASE_SENTINEL", type: "EXPENSE", category: "PRIVATE_CATEGORY_SENTINEL", amountInr: 12345, dateMillis, account: "PRIVATE_ACCOUNT_SENTINEL" }]);
  emitRows(liveListener(h, "families/family/expenses"), [{ id: "shared-expense", title: "FAMILY_PURCHASE_SENTINEL", type: "EXPENSE", category: "Groceries", amountInr: 80, dateMillis }]);
  emitRows(liveListener(h, "users/alice/items"), [
    { id: "private-reminder", type: "reminder", title: "PRIVATE_REMINDER_SENTINEL", dateMillis },
    { id: "private-note", type: "note", title: "PRIVATE_NOTE_SENTINEL", body: "PRIVATE_NOTE_BODY_SENTINEL" },
    { id: "private-vital", type: "vital", title: "PRIVATE_HEALTH_SENTINEL", value: "77", dateMillis }
  ]);
  const sharedItems = h.listeners.findLast(args => !args.stopped && args[0].path?.join("/") === "families/family/items" && !args[0].constraints?.length);
  emitRows(sharedItems, [{ id: "shared-reminder", type: "reminder", title: "FAMILY_REMINDER_SENTINEL", dateMillis }]);
}


test("general AI questions exclude records and locally answered conversations by default", async () => {
  const { h } = await familyHarness(), calls = [];
  seedAiContext(h); await connectGemini(h);
  h.state.fetch = async (url, options) => { calls.push({ url, options }); return geminiResponse(); };
  assert.equal(h.node("aiIncludeContext").checked, false);
  await submitAi(h, "What are my reminders?");
  assert.equal(calls.length, 0, "the reminder answer is produced locally");
  assert.match(h.run("S.aiCur.msgs.at(-1).x"), /PRIVATE_REMINDER_SENTINEL/);
  const question = "Tell me a detailed story about a lighthouse";
  await submitAi(h, question);
  assert.equal(calls.length, 1);
  const body = JSON.parse(calls[0].options.body);
  assert.deepEqual(body.contents, [{ role: "user", parts: [{ text: question }] }]);
  assert.doesNotMatch(calls[0].options.body, /PRIVATE_|FAMILY_|alice@example|Recent transactions|Open reminders/);
  assert.equal(body.tools, undefined, "ordinary chat does not silently enable web search");
  assert.equal(calls[0].options.headers["x-goog-api-key"], "alice-key");
  assert.equal(calls[0].options.credentials, "omit");
  assert.equal(calls[0].options.referrerPolicy, "no-referrer");
  assert.doesNotMatch(calls[0].url, /alice-key/);
  assert.equal(h.run("S.aiCur.msgs.at(-1).x"), "An answer from the test provider.");
  assert.deepEqual(Array.from(h.run("S.aiCur.msgs.at(-1).webContextSections")), []);
  assert.ok(h.writes.every(write => write.path[0] === "users" && write.path[1] === "alice" && write.path[2] === "aiChats"));
  assert.ok(!JSON.stringify([...h.storage]).includes("alice-key"), "provider credentials never enter browser storage");
});

test("the actual AI handler requires chat and every selected record-context consent before fetch", async () => {
  for (const [consents, includeContext, expected] of [
    [[], false, /Allow chat/],
    [["chat"], true, /Allow chat, family, finance/],
    [["chat", "family"], true, /finance/]
  ]) {
    const { h } = await familyHarness(); seedAiContext(h); await connectGemini(h, consents);
    let fetches = 0;
    h.state.fetch = async () => { fetches++; return geminiResponse(); };
    h.node("aiIncludeContext").checked = includeContext;
    await submitAi(h, "Please give a thoughtful response to my question");
    assert.equal(fetches, 0, `missing consent must block before the network: ${consents.join(",")}`);
    assert.equal(h.run("S.aiCur.msgs.at(-1).e"), true);
    assert.match(h.run("S.aiCur.msgs.at(-1).x"), expected);
    assert.equal(h.run("S.aiBusy"), false);
  }
});

test("record-context consent remains required for history containing a context-derived answer", async () => {
  const { h } = await familyHarness(), calls = [];
  seedAiContext(h); const service = await connectGemini(h, ["chat", "family", "finance"]);
  h.state.fetch = async (url, options) => { calls.push({ url, options }); return geminiResponse("Your PRIVATE_PURCHASE_SENTINEL is in the supplied records."); };
  h.node("aiIncludeContext").checked = true;
  await submitAi(h, "Please help me interpret the information I have chosen to include");
  assert.equal(calls.length, 1);
  for (const marker of ["PRIVATE_PURCHASE_SENTINEL", "PRIVATE_ACCOUNT_SENTINEL", "FAMILY_PURCHASE_SENTINEL", "PRIVATE_REMINDER_SENTINEL", "FAMILY_REMINDER_SENTINEL"]) assert.ok(calls[0].options.body.includes(marker), marker);
  assert.doesNotMatch(calls[0].options.body, /PRIVATE_NOTE_|PRIVATE_HEALTH_/);
  assert.deepEqual(new Set(h.run("S.aiCur.msgs.at(-1).webContextSections")), new Set(["family", "finance"]));
  service.configure({ consents: { gemini: ["chat"] } });
  h.node("aiIncludeContext").checked = false;
  await submitAi(h, "Can you explain that answer more clearly?");
  assert.equal(calls.length, 1, "turning off fresh context does not authorize resending sensitive history");
  assert.match(h.run("S.aiCur.msgs.at(-1).x"), /family, finance/);
  h.node("aiNew").handlers.get("click")();
  await submitAi(h, "Tell me a story about a lighthouse");
  assert.equal(calls.length, 2, "a new conversation may use chat-only consent");
  assert.doesNotMatch(calls[1].options.body, /PRIVATE_|FAMILY_/);
});

test("provider settings use the same authoritative Gemini vault and cannot bypass a missed revocation notice", async () => {
  const h = appHarness(); await h.state.authCallback(user("alice")); await tick();
  const service = h.run("providerService"), calls = [];
  await service.saveCredential("gemini", "shared-vault-key", true);
  assert.equal(h.credentials.get("alice").key, "shared-vault-key");
  assert.equal(h.credentials.get("alice").freeTierConfirmed, true);
  assert.equal(h.node("geminiKey").value, "••••••••");
  h.state.fetch = async (...args) => { calls.push(args); return geminiResponse(); };
  await h.run('requestResearch({topic:"Text research",system:"Use only the question",webSearch:false}, captureMutationScope())');
  assert.equal(calls.length, 1);
  h.credentials.set("alice", { key: "shared-vault-key", freeTierConfirmed: false, revision: "peer-revoked" });
  await assert.rejects(h.run('requestResearch({topic:"Text research",system:"Use only the question",webSearch:false}, captureMutationScope())'), /changed|paused/);
  assert.equal(calls.length, 1); assert.equal(h.run("accountSession.getCloudKey()"), "");
  await service.setKey("gemini", "replacement-without-confirmation");
  assert.equal(h.credentials.get("alice").freeTierConfirmed, false);
  await assert.rejects(service.requestTo("gemini", { messages: [{ role: "user", content: "Model API attempt" }] }), /confirm/i);
  assert.equal(calls.length, 1);
});

test("the retained quick-custom-workout form logs the same private set data and 1RM as Android", async () => {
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

test("a retained quick-workout save cannot reset a new draft after a family round trip", async () => {
  const { h } = await familyHarness(), writing = deferred();
  h.node("gymExercise").value = "Old squat"; h.node("gymWeight").value = "80"; h.node("gymReps").value = "5";
  h.node("gymSetForm").handlers.get("submit")({ preventDefault() {} }); h.node("gymMinutes").value = "30";
  h.state.write = () => writing.promise;
  const saving = h.node("gymSave").handlers.get("click")();
  h.run('S.families.push({id:"another"}); switchFamily("another",true); switchFamily("family",true);');
  h.node("gymExercise").value = "New press"; h.node("gymWeight").value = "40"; h.node("gymReps").value = "8";
  h.node("gymSetForm").handlers.get("submit")({ preventDefault() {} });
  writing.resolve(); await saving;
  assert.equal(h.writes.length, 1); assert.equal(h.writes[0].path[1], "alice");
  assert.equal(h.run("gymSets[0].exercise"), "New press"); assert.equal(h.run("gymSaving"), false);
  assert.doesNotMatch(h.node("gymStatus").textContent, /Workout saved/);
});
