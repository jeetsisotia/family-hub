import { APP_DIRECTORY, appSearchNames, smartDockCards } from "../../web/app-sections.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import * as sessionSecurity from "../../web/session-security.mjs";
import * as chatConversations from "../../web/chat-conversations.mjs";
import * as syncState from "../../web/sync-state.mjs";
import * as syncHealth from "../../web/sync-health.mjs";
import * as dataPortability from "../../web/data-portability.mjs";
import * as recordCatalog from "../../web/record-catalog.mjs";
import * as recordPanels from "../../web/records-panel.mjs";
import * as financeTools from "../../web/finance-tools.mjs";
import * as healthTools from "../../web/health-tools.mjs";
import * as lifeTools from "../../web/life-tools.mjs";
import * as statementCsv from "../../web/statement-csv.mjs";
import * as splitSettlement from "../../web/split-settlement.mjs";
import * as calendarEvents from "../../web/calendar-events.mjs";
import { meetingDocument } from "../../web/meeting-docx.mjs";
import * as shoppingTools from "../../web/shopping-tools.mjs";
import * as familyTimeline from "../../web/family-timeline.mjs";
import * as agentHub from "../../web/agent-hub.mjs";
import * as aiStream from "../../web/ai-stream.mjs";
import * as aiProviders from "../../web/ai-providers.mjs";
import * as freeData from "../../web/free-data.mjs";
import * as taskCentreModule from "../../web/task-centre.mjs";
import * as careerModule from "../../web/career-profile.mjs";
import * as crashLogModule from "../../web/crash-log.mjs";
import * as gmailModule from "../../web/gmail-web.mjs";
import * as taskSummaryModule from "../../web/task-summary.mjs";
import * as whatsNewModule from "../../web/whats-new.mjs";
import { announce as pushAnnounce } from "../../web/push.mjs";
import { sharedGif, gifLabel, normalizeGifText, reactions as gifReactions } from "../../web/chat-gifs.mjs";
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
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, {
      value: "", dataset: {}, style: {}, textContent: "", checked: false, handlers: new Map(),
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      addEventListener(type, fn) { this.handlers.set(type, fn); },
      querySelector() { return node("nested"); }, querySelectorAll() { return []; },
      reset() {}, replaceChildren() {}, appendChild() {}, append() {}, setAttribute() {}, remove() {}, close() {}, showModal() {}, focus() {},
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
    APP_DIRECTORY, appSearchNames, smartDockCards,
    ...sessionSecurity, ...chatConversations, ...syncState, ...syncHealth, ...dataPortability, ...recordCatalog, ...recordPanels, ...financeTools, ...healthTools, ...lifeTools, ...statementCsv, ...splitSettlement, ...calendarEvents, shopping: shoppingTools, agentHub, whatsNew: whatsNewModule, pushAnnounce, ...aiStream, ...aiProviders, taskCentre: taskCentreModule, career: careerModule, crashLog: crashLogModule, gmail: gmailModule, quickAnswer: freeData.quickAnswer, openTasks: taskSummaryModule.openTasks, gSearched: aiStream.searched, buildTimeline: familyTimeline.buildTimeline, filterTimeline: familyTimeline.filterTimeline, TIMELINE_KINDS: familyTimeline.KINDS, sharedGif, gifLabel, normalizeGifText, gifReactions, buildFitnessPlan, console, URLSearchParams, AbortController, Blob, atob,
    meetingDocument, mountRecordsPanel: (_, adapter) => ({ adapter, render() {}, reset() {}, show() {}, type: "reminder" }),
    mountFinancePanel: () => ({ render() {}, reset() {} }), mountHealthPanel: () => ({ render() {}, reset() {} }),
    mountLocalMedia: () => ({ reset() {} }), mountOutdoorTrack: () => ({ pause() {}, reset() {} }),
    mountIntervalTimer: () => ({ pause() {}, reset() {} }),
    mountGstCalculator: () => ({ reset() {} }),
    mountLifePanel: () => ({ render() {}, reset() {} }),
    createFamilyService: () => ({ execute() {}, loadFamilies() {} }), mountFamilyPanel: () => ({ render() {}, reset() {}, refresh() {} }),
    createDataAdapter: () => ({}), mountDataPanel: () => ({ refresh() {}, reset() {}, download() {} }),
    Timestamp: { fromMillis: value => ({ toMillis: () => value }) },
    URL: class extends URL { static createObjectURL() { return "blob:https://app.test/safe"; } static revokeObjectURL(url) { revoked.push(url); } },
    crypto: { randomUUID: () => "test-conversation" },
    localStorage, sessionStorage: { ...localStorage, getItem: () => null },
    location: { search: "", hash: "", origin: "https://app.test" }, history: { replaceState() {} },
    performance: { now: () => 0 }, matchMedia: () => ({ matches: false, addEventListener() {} }),
    Event: class { constructor(type) { this.type = type; } },
    document: { getElementById: node, querySelector: node, querySelectorAll: () => [], addEventListener() {}, dispatchEvent() { return true; }, documentElement: { dataset: {} }, createElement: node, createDocumentFragment: () => ({ append() {} }) },
    window: { addEventListener() {} }, navigator: { mediaDevices: { getUserMedia: (options) => state.media(options) } }, confirm: () => true,
    RTCPeerConnection: PeerConnection,
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {}, requestAnimationFrame() {},
    loadGeminiCredential: async (uid) => {
      const value = await state.readKey(uid);
      return typeof value === "string" ? { key: value, freeTierConfirmed: false, revision: "" } : value || { key: "", freeTierConfirmed: false, revision: "" };
    },
    observeGeminiCredentialChanges: (listener) => { state.credentialChanged = listener; return () => {}; },
    saveGeminiKey: async (uid, key, freeTierConfirmed = false, provider = "gemini") => {
      const credential = { key, freeTierConfirmed, revision: key ? crypto.randomUUID() : "", provider };
      await state.writeKey(uid, key, freeTierConfirmed);
      if (key) credentials.set(uid, credential); else credentials.delete(uid);
      return credential;
    },
    initializeApp: () => ({}), getAuth: () => auth, initializeFirestore: () => ({}), persistentLocalCache: () => ({}), persistentMultipleTabManager: () => ({}),
    onAuthStateChanged: (_, fn) => { state.authCallback = (user) => { auth.currentUser = user; return fn(user); }; },
    signOut: async () => state.authCallback(null),
    GoogleAuthProvider: class { constructor() { this.scopes = []; } addScope(x) { this.scopes.push(x); } setCustomParameters(p) { this.params = p; }
      static credentialFromResult(r) { return r?.credential || null; } },
    reauthenticateWithPopup: async (u, provider) => state.reauth(u, provider),
    runTransaction: async (_, callback) => {
      if (state.transact) return state.transact(callback);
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
    writeBatch: () => {
      const pendingWrites = [], pendingUpdates = [];
      return { set: (ref, data) => pendingWrites.push({ path: ref.path, data }),
        update: (ref, data) => pendingUpdates.push({ path: ref.path, data }),
        commit: () => { writes.push(...pendingWrites); updates.push(...pendingUpdates); return state.commit(); } };
    },
    arrayUnion: (uid) => ({ union: uid }), arrayRemove: (uid) => ({ remove: uid }),
    where: (field, operator, value) => ({ kind: "where", field, operator, value }), orderBy() {}, limit() {}, serverTimestamp: () => 1, deleteField: () => null,
    fetch: (...args) => state.fetch(...args)
  });
  const source = readFileSync(new URL("../../web/app.js", import.meta.url), "utf8").replace(/^import[\s\S]*?;\n/gm, "");
  vm.runInContext(source, context, { filename: "web/app.js" });
  return { context, node, state, writes, deletes, updates, listeners, revoked, storage, credentials, peers, run: (source) => vm.runInContext(source, context) };
}
const user = (uid) => ({ uid, displayName: uid, email: `${uid}@example.test` });
// Auth/session fixtures must opt into the exact family they are exercising.
// Production permission checks remain untouched and must fail closed on switches.
function grantTestFamily(h) {
  h.run("S.access = { uid: S.user.uid, familyId: S.familyId, verified: true, active: true, admin: true, perms: {} }");
}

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
  assert.equal(h.node("sync").dataset.syncState, "saving");
  assert.match(h.node("sync").title, /not confirmed on the server/);
  emitRows(items, [{ id: "note", type: "note" }]);
  assert.notEqual(h.node("sync").dataset.syncState, "saving");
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

test("Personal Home derives record scope from the collection through family and account switches", async () => {
  const { h } = await familyHarness();
  const privateItems = liveListener(h, "users/alice/expenses");
  const familyItems = liveListener(h, "families/family/expenses");
  emitRows(privateItems, [{ id: "same", type: "note", title: "Alice personal", _private: false }]);
  emitRows(familyItems, [{ id: "same", type: "note", title: "Family note", _private: true }]);

  h.run('S.space = "personal"');
  assert.equal(h.run('allExpenses().map(row => row.title).join("|")'), "Alice personal");
  h.run('S.space = "family"');
  assert.equal(h.run('allExpenses().map(row => row.title).join("|")'), "Family note");

  h.run('S.families.push({ id: "another" }); switchFamily("another", true);');
  emitRows(familyItems, [{ id: "late", type: "note", title: "Old family callback" }]);
  assert.equal(h.run("allExpenses().length"), 0);

  await h.state.authCallback(user("bob"));
  emitRows(privateItems, [{ id: "late", type: "note", title: "Alice late callback" }]);
  emitRows(liveListener(h, "users/bob/expenses"), [{ id: "same", type: "note", title: "Bob personal" }]);
  h.run('S.space = "personal"');
  assert.equal(h.run('allExpenses().map(row => row.title).join("|")'), "Bob personal");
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
  const memoryListeners = () => h.listeners.filter((args) => !args.stopped && args[0].path?.join("/") === "families/family/items");
  assert.equal(memoryListeners().length, 2, "both the record list and memory album receive verified shared snapshots");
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
  // Firestore errors terminate a listener. Reconnect before exercising a separate permission failure.
  h.run("listen()");
  liveListener(h, "users/alice/expenses")[3]({ code: "permission-denied" });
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
    grantTestFamily(h);
    let reads = 0;
    h.state.read = ({ path }) => path[0] === "families" ? (reads++, reading.promise) : Promise.resolve({ exists: () => false });
    h.node("chatText").value = "Alice's message";
    const sending = h.node("chatForm").handlers.get("submit")({ preventDefault() {} });
    assert.equal(reads, 1, "the send must actually reach the pending family-chat read");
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
  grantTestFamily(h);
  let reads = 0;
  h.state.read = ({ path }) => path[0] === "families" ? (reads++, reading.promise) : Promise.resolve({ exists: () => false });
  h.node("chatText").value = "Private Alice draft";
  const sending = h.node("chatForm").handlers.get("submit")({ preventDefault() {} });
  assert.equal(reads, 1, "a late failed send must reach the awaited network read");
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
  grantTestFamily(h);
  h.node("chatText").value = "Hello";
  await h.node("chatForm").handlers.get("submit")({ preventDefault() {} });
  const message = h.writes.find((write) => write.path.includes("messages"));
  assert.equal(message.path.slice(0, 4).join("/"), "families/family-a/chats/family");
  assert.equal(message.data.senderUid, "alice");
  assert.equal(message.data.senderName, "Alice");
  assert.equal(message.data.replyToId, "reply");
});

test("pasted GIF embed code is sent as its plain link, never HTML", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"; S.profile.name = "Alice";');
  h.state.read = async () => ({ exists: () => true });
  grantTestFamily(h);
  h.node("chatText").value = '<div class="tenor-gif-embed" data-postid="7"><a href="https://tenor.com/view/wave-gif-7">Wave GIF</a></div><script async src="https://tenor.com/embed.js"></script>';
  await h.node("chatForm").handlers.get("submit")({ preventDefault() {} });
  const message = h.writes.find((write) => write.path.includes("messages"));
  assert.equal(message.data.text, "https://tenor.com/view/wave-gif-7");
  const chat = [...h.writes, ...h.updates].find((w) => w.data && "lastText" in w.data);
  assert.ok(!chat || !String(chat.data.lastText).includes("<"), "the chat list never stores HTML");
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

test("trip visibility requires active membership and the current Travel permission", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family"; S.shared.trips = [{ id: "trip", destination: "Pune" }];');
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
    h.run(`S.access = ${JSON.stringify({ uid: "alice", familyId: "family", verified: true, active: member.status === "ACTIVE", admin: member.status === "ACTIVE" && !!(owner || member.isAdmin), perms: member.perms || {} })};`);
    assert.equal(h.run("visibleTrips().length"), visible ? 1 : 0, JSON.stringify(member));
    assert.equal(h.run("canEditTrips()"), editable, JSON.stringify(member));
  }
  h.run("S.access = null;");
  assert.equal(h.run("visibleTrips().length"), 0, "cached ownership without server-verified active membership cannot grant trip access");
});

test("revoked trip access clears cached details and an open editor", async () => {
  for (const revocation of ["permission", "membership", "trip-listener", "member-listener"]) {
    const { h, member } = await familyHarness({ travel: "edit" });
    emitRows(liveListener(h, "families/family/trips"), [{ id: "trip", destination: "Private destination", hotelDetails: "Private booking", documentsNeeded: "Passport details" }]);
    h.run('renderTrips(); openTripEditor(S.shared.trips[0]);');
    let closed = 0;
    h.node("tripDialog").close = () => { closed++; };
    assert.match(h.node("tripList").innerHTML, /Private booking/);
    assert.equal(h.node("tripDocuments").value, "Passport details");
    if (revocation === "permission") emitDocument(member, { uid: "alice", status: "ACTIVE", perms: { travel: "none" } });
    else if (revocation === "membership") emitDocument(member, { uid: "alice", status: "PENDING_APPROVAL" });
    else {
      const collection = revocation === "trip-listener" ? "trips" : "members";
      const listener = liveListener(h, `families/family/${collection}`);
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
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family"; S.access = { uid: "alice", familyId: "family", verified: true, active: true, admin: false, perms: {} }; openTripEditor();');
  h.node("tripHotel").value = "Unsaved private booking";
  const editor = h.run("tripEditor");
  h.run("renderTrips(); renderTrips();");
  assert.equal(h.run("tripEditor"), editor);
  assert.equal(h.node("tripHotel").value, "Unsaved private booking");
  h.run("closeFamilyUi();");
  assert.equal(h.run("tripEditor"), null);
  assert.equal(h.node("tripHotel").value, "");
  h.run('S.familyId = "another"; S.access.familyId = "another"; openTripEditor();');
  h.node("tripDocuments").value = "Another family's private document";
  await h.state.authCallback(user("bob"));
  assert.equal(h.run("tripEditor"), null);
  assert.equal(h.node("tripDocuments").value, "");
  assert.equal(h.node("tripStart").value, "");
});

test("the backup button uses the server-authorized data adapter without a cached-record fallback", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  let exports = 0;
  h.context.recordBackupDownload = () => { exports++; };
  h.context.URL.createObjectURL = () => { throw new Error("The app must not serialize its cached family rows directly"); };
  h.run('S.shared.trips = [{ id: "retained-private-trip", hotelDetails: "Cached booking" }]; dataPanel.download = recordBackupDownload;');
  h.node("btnBackup").handlers.get("click")();
  assert.equal(exports, 1);
  // The actual adapter's authorized/deleted/revoked Travel export contract is
  // exercised in tools/web-test/data-panel.mjs with fresh server reads.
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

const expenseWrites = h => h.writes.filter(write => write.path.includes("expenses"));
test("recording a confirmed settlement twice writes one payment in the opening private space", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  const source = { id: "invoice", _private: true, type: "settle", title: "Lunch", amountInr: 100,
    paidBy: "Asha", paidByUid: "a", splitSharesPaise: { a: 5000, b: 5000 }, updatedAt: 120 };
  const members = [{ uid: "a", name: "Asha", status: "ACTIVE" }, { uid: "b", name: "Ravi", status: "ACTIVE" }];
  h.run(`S.members = ${JSON.stringify(members)}; S.space = "personal";`);
  h.state.read = async ref => {
    const id = ref.path.at(-1);
    const data = id === source.id ? source : h.writes.find(write => write.path.at(-1) === id)?.data;
    return { exists: () => !!data, data: () => data };
  };
  const action = `recordSplitPayment({from:"member:b",to:"member:a",amount:50}, {personal:true,trip:""}, captureMutationScope(), [${JSON.stringify(source)}], settlementMembers())`;
  await h.run(action);
  await h.run(action);
  assert.equal(h.writes.length, 1);
  assert.deepEqual(h.writes[0].path.slice(0, 3), ["users", "alice", "items"]);
  assert.equal(h.writes[0].data.isPayment, true);
  assert.equal(h.writes[0].data.paidByUid, "b");
  assert.equal(h.writes[0].data.splitSharesPaise.a, 5000);
});
test("an instrument type correction keeps linked history and preserves the same unused record", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  const card = { id: "card", _private: true, type: "card", title: "My card", bank: "HDFC", last4: "1234" };
  h.run(`editingSrc = ${JSON.stringify(card)}; editingSourceScope = captureMutationScope();`);
  h.node("srcType").value = "account";
  h.node("srcType").selectedOptions = [{ text: "Bank account" }];
  h.state.read = async ref => ({ exists: () => ref.path.at(-1) === card.id, data: () => card });
  h.run(`S.mine.expenses = [{ id: "archived", isDeleted: true, cardId: "card" }]`);
  const submit = h.node("srcForm").handlers.get("submit");
  await submit({ preventDefault() {} });
  assert.equal(h.updates.length, 0);
  h.run("S.mine.expenses = []");
  await submit({ preventDefault() {} });
  assert.equal(h.updates[0].path.join("/"), "users/alice/items/card");
  assert.equal(h.updates[0].data.type, "account");
  assert.equal(h.updates[0].data.category, "Savings");
  assert.equal(h.updates[0].data.isDeleted, undefined);
  assert.equal(h.updates[0].data.last4, undefined);
});
test("merchant history reuses current account scope and keeps only the selected month", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run(`S.mine.expenses = [
    { id: "private", type: "EXPENSE", merchant: "Private shop", amountInr: 10, dateMillis: noon("2027-01-01") },
    { id: "another-month", type: "EXPENSE", merchant: "Later shop", amountInr: 11, dateMillis: noon("2027-02-01") }
  ]; S.shared.expenses = [
    { id: "family", type: "EXPENSE", merchant: "Family shop", amountInr: 20, dateMillis: noon("2027-01-02") }
  ]; S.space = "personal";`);
  h.node("insMerchantMonth").value = "2027-01";
  h.run("renderMerchantHistory()");
  assert.match(h.node("insMerchantChoice").innerHTML, /Private shop/);
  assert.doesNotMatch(h.node("insMerchantChoice").innerHTML, /Family shop|Later shop/);
  h.run('S.space = "family"; renderMerchantHistory()');
  assert.match(h.node("insMerchantChoice").innerHTML, /Family shop/);
  assert.doesNotMatch(h.node("insMerchantChoice").innerHTML, /Private shop/);
});

test("notes on a Family transaction write only to the signed-in user's scoped notes", async () => {
  const { h } = await familyHarness();
  h.run('editing = { id: "same-id", _private: false };');
  h.node("txDialog").open = true;
  h.node("txPrivateNotes").open = true;
  h.state.read = async ({ path }) => ({ exists: () => path.includes("expenses"), data: () =>
    path.length === 2 ? { activeFamilyId: "family" } : path.includes("expenses") ? { amountInr: 77 } : undefined });
  await h.node("txPrivateNotes").handlers.get("toggle")();
  h.node("txPrivateRemark").value = "For my records";
  h.node("txPrivateNotesBody").value = "Private details";
  h.node("txPrivateTags").value = "Tax, tax";
  await h.node("txPrivateNotesSave").handlers.get("click")();
  const notes = h.writes.find(write => write.path.includes("transaction_notes"));
  assert.equal(notes.path.join("/"), "users/alice/transaction_notes/family:family:same-id");
  assert.equal(notes.data.remark, "For my records");
  assert.equal(notes.data.notes, "Private details");
  assert.deepEqual(Array.from(notes.data.tags), ["Tax"]);
  assert.equal(h.writes.some(write => write.path.includes("expenses")), false);
});

test("a late private notes read never fills a new signed-in user's transaction editor", async () => {
  const { h } = await familyHarness();
  const reading = deferred();
  h.run('editing = { id: "same-id", _private: false };');
  h.node("txDialog").open = true;
  h.node("txPrivateNotes").open = true;
  const prior = h.state.read;
  h.state.read = ref => ref.path.includes("transaction_notes") ? reading.promise : prior(ref);
  const loading = h.node("txPrivateNotes").handlers.get("toggle")();
  await h.state.authCallback(user("bob"));
  reading.resolve({ data: () => ({ notes: "Alice only", tags: ["private"] }) });
  await loading;
  assert.equal(h.node("txPrivateNotesBody").value, "");
  assert.equal(h.node("txPrivateTags").value, "");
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
  assert.equal(expenseWrites(h).length, 1);
  assert.equal(expenseWrites(h)[0].path.join("/"), "users/alice/expenses/statement_b");
  assert.equal(expenseWrites(h)[0].data.amountInr, 3.05);
  assert.equal(expenseWrites(h)[0].data.type, "INCOME");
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
  assert.equal(expenseWrites(h).length, 1, "a reviewed possible duplicate remains selectable");
  assert.equal(expenseWrites(h)[0].data.refNo, undefined);
  assert.equal(expenseWrites(h)[0].data.statementReferenceKey, await statementCsv.statementReferenceKey("432112345678"));
  const source = h.writes.find(write => write.path.includes("statement_sources"));
  assert.equal(source.path.slice(0, 3).join("/"), "users/alice/statement_sources");
  assert.match(Object.values(source.data.rows)[0].narration, /UPI.*SWIGGY.*swiggy@yesb/);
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
  assert.equal(expenseWrites(h).length, 2);
  assert.notEqual(expenseWrites(h)[0].path.at(-1), h.writes[1].path.at(-1));
  await h.node("statementSave").handlers.get("click")();
  assert.equal(expenseWrites(h).length, 2, "retry must not overwrite either committed transaction");
  const sourceWrites = h.writes.filter(write => write.path.includes("statement_sources"));
  assert.equal(sourceWrites.length, 1, "retry must not overwrite the selected source rows");
  assert.equal(Object.keys(sourceWrites[0].data.rows).length, 2);
  statementExpenses(h, [...stored].filter(([id]) => id.startsWith("statement_")).map(([id, data]) => ({ id, ...data })));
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
  assert.equal(expenseWrites(h).length, 1);
});

test("Family CSV review is opt-in and links only a same-family renewal with a live expense snapshot", async () => {
  const { h } = await familyHarness();
  const received = new Date();
  const paidAt = new Date(received.getFullYear(), received.getMonth(), received.getDate(), 12);
  const day = [paidAt.getFullYear(), String(paidAt.getMonth() + 1).padStart(2, "0"), String(paidAt.getDate()).padStart(2, "0")].join("-");
  const csv = statementHeader + `${day},UPI/DR/123456789/Music Plus/YESB,299,,RFN123`;
  const [row] = await statementCsv.statementRowsWithIds(statementCsv.parseStatementCsv(csv));
  assert.equal(row.merchant, "Music Plus");
  const subscription = { id: "music", type: "subscription", title: "Music Plus", amountInr: 299, renewalMillis: paidAt.getTime() };
  const privateSubscription = { ...subscription, renewalClaims: { [day.slice(0, 7)]: "private-existing" } };
  statementExpenses(h, [{ id: row.id, dateMillis: paidAt.getTime(), amountInr: 299, type: "EXPENSE", title: "Private" }]);
  emitRows(liveListener(h, "users/alice/items"), [privateSubscription]);
  const sharedExpenses = liveListener(h, "families/family/expenses");
  emitRows(sharedExpenses, []);
  const sharedItems = h.listeners.find(args => !args.stopped && args[0].path?.join("/") === "families/family/items" &&
    (!args[0].constraints || args[0].constraints.some(rule => rule.operator === "in" && rule.value.includes("subscription"))));
  emitRows(sharedItems, [subscription]);
  assert.equal(h.run("S.shared.items.some(row => row.id === 'music')"), true);
  await loadStatement(h, csv);
  assert.equal(h.node("statementDestination").value, "personal");
  assert.equal(h.run("statementDraft.rows[0].alreadySaved"), true);
  assert.equal(h.node("statementSharing").hidden, true);

  h.node("statementDestination").value = "family";
  h.node("statementDestination").handlers.get("change")();
  assert.equal(h.node("statementSharing").hidden, false);
  assert.equal(h.run("statementDraft.rows.length"), 0);
  assert.equal(h.node("statementFile").value, "");
  h.node("statementFile").files = [{ size: Buffer.byteLength(csv), text: async () => csv }];
  await h.node("statementFile").handlers.get("change")();
  assert.equal(h.run("statementDraft.rows[0].alreadySaved"), false, "a private ID cannot suppress a family import");
  chooseStatementRows(h, [0]);
  emitRows(sharedExpenses, [], { ...serverMetadata, fromCache: true });
  assert.equal(h.node("statementSave").disabled, true);
  await h.node("statementSave").handlers.get("click")();
  assert.equal(h.writes.length, 0);

  emitRows(sharedExpenses, []);
  const privatePath = "users/alice/items/music", subPath = "families/family/items/music";
  const db = new Map([["users/alice", { activeFamilyId: "family" }], [privatePath, privateSubscription], [subPath, subscription]]);
  h.state.transact = callback => callback({
    get: async ref => ({ exists: () => db.has(ref.path.join("/")), data: () => db.get(ref.path.join("/")) }),
    set: (ref, data) => { h.writes.push({ path: ref.path, data }); db.set(ref.path.join("/"), data); },
    update: (ref, data) => db.set(ref.path.join("/"), { ...db.get(ref.path.join("/")), ...data })
  });
  await h.node("statementSave").handlers.get("click")();
  assert.equal(expenseWrites(h).length, 1);
  assert.equal(expenseWrites(h)[0].path.join("/"), `families/family/expenses/${row.id}`);
  assert.equal(expenseWrites(h)[0].data.refNo, undefined);
  assert.equal(expenseWrites(h)[0].data.statementReference, undefined);
  const provenancePath = `users/alice/statement_sources/batch:family:family:${row.id}`;
  assert.equal(db.get(provenancePath).rows[row.id].narration, "UPI/DR/123456789/Music Plus/YESB");
  assert.equal(db.get(provenancePath).rows[row.id].reference, "RFN123");
  assert.doesNotMatch(JSON.stringify(expenseWrites(h)[0].data), /123456789|RFN123|YESB/);
  assert.equal(h.writes.filter(write => write.path.includes("statement_sources")).length, 1);
  assert.equal(expenseWrites(h)[0].data.importedRenewal, true);
  assert.equal(db.get(subPath).renewalClaims[day.slice(0, 7)], row.id);
  assert.equal(db.get(privatePath).renewalClaims[day.slice(0, 7)], "private-existing");
});

test("a Family CSV import cannot continue after Finance access is revoked", async () => {
  const { h, member } = await familyHarness();
  emitRows(liveListener(h, "families/family/expenses"), []);
  h.node("statementOpen").handlers.get("click")();
  h.node("statementDestination").value = "family";
  h.node("statementDestination").handlers.get("change")();
  const csv = statementHeader + "2027-03-02,Coffee,100,,REF1";
  h.node("statementFile").files = [{ size: Buffer.byteLength(csv), text: async () => csv }];
  await h.node("statementFile").handlers.get("change")();
  chooseStatementRows(h, [0]);
  const pending = deferred();
  h.state.transact = callback => callback({
    get: async ref => ref.path.length === 2 ? { data: () => ({ activeFamilyId: "family" }) } : pending.promise,
    set: (ref, data) => h.writes.push({ path: ref.path, data })
  });
  const saving = h.node("statementSave").handlers.get("click")();
  emitDocument(member, { uid: "alice", status: "ACTIVE", perms: { finance: "view" } });
  pending.resolve({ exists: () => false });
  await saving;
  assert.equal(h.writes.length, 0);
  assert.equal(h.run("statementDraft"), null);
  h.node("statementOpen").handlers.get("click")();
  assert.equal(h.node("statementDestinationRow").hidden, true);
  assert.equal(h.node("statementDestination").value, "personal");
});

test("CSV balances retain signed paise and require one value on the latest reported date", () => {
  const header = `Date,Description,Debit,Credit,Balance
`;
  const rows = statementCsv.parseStatementCsv(header +
    `2027-03-01,Fuel,300,,-170.05
2027-03-02,Refund,,25,-145.05
2027-03-03,Store,10,,`);
  assert.equal(rows[1].balanceMinor, -14505);
  assert.deepEqual(statementCsv.statementBalance(rows), { day: "2027-03-02", amount: -145.05 });
  assert.equal(statementCsv.statementBalance([...rows, { ...rows[1], balanceMinor: -15505 }]), null);
  assert.equal(statementCsv.parseStatementCsv(header + "2027-03-01,Fuel,300,,-")[0].error, "Check the reported balance.");
});

test("the selected CSV account receives the posting and a newer dated balance atomically", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  statementExpenses(h, []);
  const account = { id: "bank", type: "account", title: "Savings", last4: "1234",
    lastSeenBalance: 75, lastSeenBalanceAt: new Date(2026, 0, 1, 12).getTime() };
  const ref = "users/alice/items/bank";
  const rows = new Map([[ref, account]]);
  h.run(`S.mine.items = ${JSON.stringify([account])}; S.shared.items = [{...S.mine.items[0], title: "Family bank"}];`);
  await loadStatement(h, `Date,Description,Debit,Credit,Balance
2026-01-31,Fuel,300,,-170.05`);
  assert.match(h.node("statementAccount").innerHTML, /Savings/);
  assert.doesNotMatch(h.node("statementAccount").innerHTML, /Family bank/);
  h.node("statementAccount").value = "bank";
  h.node("statementAccount").handlers.get("change")();
  h.state.transact = callback => callback({
    get: async path => ({ exists: () => rows.has(path.path.join("/")), data: () => rows.get(path.path.join("/")) }),
    set: (path, data) => { h.writes.push({ path: path.path, data }); rows.set(path.path.join("/"), data); },
    update: (path, data) => rows.set(path.path.join("/"), { ...rows.get(path.path.join("/")), ...data })
  });
  chooseStatementRows(h, [0]);
  await h.node("statementSave").handlers.get("click")();
  assert.equal(expenseWrites(h).length, 1);
  assert.equal(expenseWrites(h)[0].data.accountId, "bank");
  assert.equal(expenseWrites(h)[0].data.account, "Savings");
  assert.equal(rows.get(ref).lastSeenBalance, -170.05);
  assert.equal(rows.get(ref).lastSeenBalanceAt, new Date(2026, 0, 31, 12).getTime());
  assert.equal(rows.get(ref).lastSeenBalanceFrom, "Statement");

  await loadStatement(h, `Date,Description,Debit,Credit,Balance
2026-01-15,Food,150,,500`);
  h.node("statementAccount").value = "bank";
  h.node("statementAccount").handlers.get("change")();
  chooseStatementRows(h, [0]);
  await h.node("statementSave").handlers.get("click")();
  assert.equal(expenseWrites(h).length, 2);
  assert.equal(rows.get(ref).lastSeenBalance, -170.05, "an older statement cannot overwrite a newer report");
});

test("a card settlement already saved from the bank is held for review even with a different statement reference", () => {
  const payment = { type: "CARD_PAYMENT", day: "2026-12-03", minor: 20000, cardId: "card-a", reference: "BANK123" };
  const otherSource = { ...payment, reference: "CARD987" };
  assert.equal(statementCsv.statementPossibleMatch(payment, otherSource), true);
  assert.equal(statementCsv.statementPossibleMatch(payment, { ...otherSource, cardId: "card-b" }), false);
  assert.equal(statementCsv.statementPossibleMatch(payment, { ...otherSource, title: "Unlinked payment", cardId: "" }), true);
});
test("bank CSV repayments leave spending and use only the matching scoped card", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  statementExpenses(h, []);
  const bank = { id: "bank", type: "account", title: "Savings" };
  const card = { id: "card", type: "card", title: "My card", bank: "HDFC Bank", last4: "4321" };
  const other = { ...card, id: "axis", bank: "Axis" };
  h.run(`S.mine.items = ${JSON.stringify([bank, card, other])}; S.shared.items = [{ ...S.mine.items[1], id: "family" }];`);
  await loadStatement(h, statementHeader +
    "2026-12-01,CREDIT CARD PAYMENT HDFC XX4321,600,,PAY12345\n" +
    "2026-12-02,CREDIT CARD PAYMENT HDFC REF 4321,200,,PAY23456\n" +
    "2026-12-03,AUTOPAY DEBIT CARD STREAMING,100,,SUB12345\n");
  h.node("statementAccount").value = bank.id;
  h.node("statementAccount").handlers.get("change")();
  assert.match(h.node("statementRows").innerHTML, /Card payment to My card/);
  assert.match(h.node("statementRows").innerHTML, /card not identified/);
  chooseStatementRows(h, [0, 1, 2]);
  const byId = { bank, card };
  h.state.read = async ref => {
    const item = ref.path.includes("items") ? byId[ref.path.at(-1)] : undefined;
    return { exists: () => !!item, data: () => item };
  };
  byId.card = { ...card, last4: "4322" };
  await h.node("statementSave").handlers.get("click")();
  assert.equal(expenseWrites(h).length, 0);
  assert.match(h.node("statementStatus").textContent, /matched card changed/);
  byId.card = card;
  await h.node("statementSave").handlers.get("click")();
  const entries = expenseWrites(h).map(write => write.data);
  assert.deepEqual(entries.map(entry => entry.type), ["CARD_PAYMENT", "CARD_PAYMENT", "EXPENSE"]);
  assert.equal(entries[0].cardId, card.id);
  assert.equal(entries[0].accountId, bank.id);
  assert.equal(entries[1].cardId, undefined);
  assert.equal(entries[1].notExpense, true);
});
test("legacy CSV correction requires private issuer evidence and a second click, then allows undo", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  const expense = { id: "legacy", _private: true, source: "statement_csv", hasStatementSource: true,
    type: "EXPENSE", amountInr: 600, accountId: "bank", dateMillis: 1796126400000 };
  const narration = "CREDIT CARD PAYMENT HDFC XX4321";
  const repair = statementCsv.legacySettlementChange(expense, narration, false);
  assert.deepEqual(repair, { type: "CARD_PAYMENT", statementSettlementCorrected: true });
  assert.equal(statementCsv.legacySettlementChange({ ...expense, dueKey: "linked" }, narration, false), null);
  assert.equal(statementCsv.legacySettlementChange(expense, "CARD BILLING FEE", false), null);
  assert.equal(statementCsv.legacySettlementChange(expense, narration, true), null);
  const corrected = { ...expense, ...repair, cardId: "new-link" };
  assert.deepEqual(statementCsv.legacySettlementChange(corrected, narration, true),
    { type: "EXPENSE", statementSettlementCorrected: false, cardId: "", card: "" });
  h.run(`editing = ${JSON.stringify(expense)}`);
  h.node("txDialog").open = true;
  let original = { narration };
  h.state.read = async ref => {
    const data = ref.path.includes("statement_sources") ? original : expense;
    return { exists: () => !!data, data: () => data };
  };
  const reveal = h.node("txStatementSourceButton").handlers.get("click");
  const apply = h.node("txStatementCorrection").handlers.get("click");
  await reveal();
  assert.equal(h.node("txStatementCorrection").hidden, false);
  await apply();
  assert.equal(h.updates.length, 0);
  original = null;
  await apply();
  assert.equal(h.updates.length, 0);
  original = { narration };
  await apply();
  assert.equal(h.updates[0].path.join("/"), "users/alice/expenses/legacy");
  assert.equal(h.updates[0].data.type, "CARD_PAYMENT");
  assert.equal(h.updates[0].data.accountId, undefined, "the existing bank posting is untouched");
});
test("credit-card CSV writes posted charges, refunds and settlements without counting card credits as income", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  statementExpenses(h, []);
  const card = { id: "credit-card", title: "Savings Visa", type: "card", last4: "4321" };
  h.run(`S.mine.items = [${JSON.stringify(card)}]; S.shared.items = [{ ...S.mine.items[0], title: "Family card" }];`);
  const header = "Date,Description,Debit,Credit,Reference,Balance\n";
  await loadStatement(h, header +
    "2026-12-01,Bookshop,600,,BK12345,1600\n2026-12-02,Payment Received,,200,PAY12345,1400\n" +
    "2026-12-03,Bookshop Refund,,100,RF12345,1300");
  assert.match(h.node("statementAccount").innerHTML, /Savings Visa/);
  assert.doesNotMatch(h.node("statementAccount").innerHTML, /Family card/);
  h.node("statementAccount").value = card.id;
  h.node("statementAccount").handlers.get("change")();
  assert.match(h.node("statementRows").innerHTML, /Card payment/);
  chooseStatementRows(h, [0, 1, 2]);
  h.state.read = async ref => ({ exists: () => ref.path.includes("items"), data: () => ref.path.includes("items") ? card : undefined });
  await h.node("statementSave").handlers.get("click")();
  const entries = expenseWrites(h).map(write => write.data);
  assert.deepEqual(entries.map(entry => entry.type), ["EXPENSE", "CARD_PAYMENT", "INCOME"]);
  assert.equal(entries.every(entry => entry.cardId === card.id && !entry.accountId), true);
  assert.equal(entries[0].paymentMethod, "Credit card");
  assert.equal(entries[1].notExpense, true);
  assert.equal(entries[2].notExpense, true);
  assert.equal(entries[2].isRefund, true);
  assert.equal(h.updates.some(update => update.path.includes("items")), false, "a CSV running balance is not the amount due");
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
  assert.equal(expenseWrites(h).length, 1, "an explicit second review can confirm a genuinely separate transaction");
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

test("Groq and OpenRouter keys use one pinned free model, bearer auth and no redirects", async () => {
  for (const [provider, url, model] of [["groq", "https://api.groq.com/openai/v1/chat/completions", "qwen/qwen3.8-27b"],
    ["openrouter", "https://openrouter.ai/api/v1/chat/completions", "openrouter/free"]]) {
    const h = appHarness(), requests = [];
    await h.state.authCallback(user("alice")); await tick();
    h.node("aiProvider").value = provider; h.node("aiProvider").handlers.get("change")();
    await saveFixtureKey(h, provider + "-key", true);
    assert.equal(h.credentials.get("alice").provider, provider);
    h.state.fetch = async (u, options) => { requests.push({ u, options }); return { ok: false, status: 429, json: async () => ({ error: { message: "fixture quota" } }) }; };
    await askFixture(h);
    assert.deepEqual(requests.map((r) => r.u), [url], provider);
    const { options } = requests[0], sent = JSON.parse(options.body);
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer " + provider + "-key");
    assert.equal(options.headers["x-goog-api-key"], undefined);
    assert.equal(sent.model, model); assert.equal(sent.tools, undefined);
    if (provider === "openrouter") {
      assert.equal(sent.provider.allow_fallbacks, false);
      assert.deepEqual(sent.provider.max_price, { prompt: 0, completion: 0, request: 0, image: 0 });
    }
  }
});

test("switching provider pauses cloud AI and needs a new key and confirmation", async () => {
  const h = appHarness(), requests = [];
  await h.state.authCallback(user("alice")); await tick();
  await saveFixtureKey(h, "gemini-key", true);
  assert.equal(h.run("accountSession.getCloudKey()"), "gemini-key");
  h.node("aiProvider").value = "groq"; h.node("aiProvider").handlers.get("change")();
  assert.equal(h.run("accountSession.getCloudKey()"), "");
  assert.equal(h.node("geminiKey").value, "");
  assert.equal(h.node("geminiFreeTierConfirmed").checked, false);
  h.state.fetch = async (...args) => { requests.push(args); throw new Error("paused"); };
  await askFixture(h);
  assert.equal(requests.length, 0);
});

test("a stored credential for another provider stops a request before it is sent", async () => {
  const h = appHarness(), requests = [];
  await h.state.authCallback(user("alice")); await tick();
  await saveFixtureKey(h, "same-key", true);
  // Another tab re-labels the same key and revision for a different provider: the vault check must fail closed.
  const stored = h.credentials.get("alice"); h.credentials.set("alice", { ...stored, provider: "groq" });
  h.state.fetch = async (...args) => { requests.push(args); throw new Error("must not send"); };
  await askFixture(h);
  assert.equal(requests.length, 0);
  assert.equal(h.run("accountSession.getCloudKey()"), "");
});

test("task centre: unlocks with the right passphrase, refuses a wrong one, and drops the tasks on sign-out", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice")); await tick();
  const env = await taskSummaryModule.sealTasks("alice", "correct horse battery", [{ id: "a", t: "Book <b>flights</b>", s: "BLOCKED", u: 5, b: "Needs OTP" }], 100000);
  let reads = 0;
  h.state.readServer = async (ref) => { reads++; assert.deepEqual([].concat(ref.path), ["users", "alice", "private", "taskSummary"]); return { exists: () => true, data: () => ({ ...env, updatedAt: 7 }) }; };
  const submit = () => h.node("taskCentreForm").handlers.get("submit")({ preventDefault() {} });
  h.node("taskCentrePass").value = "wrong passphrase!"; await submit();
  assert.match(h.node("taskCentreStatus").textContent, /does not unlock/);
  assert.equal(h.node("taskCentreList").innerHTML, "");
  h.node("taskCentrePass").value = "correct horse battery"; await submit();
  assert.equal(reads, 2);
  assert.ok(h.node("taskCentreList").innerHTML.includes("Blocked") && h.node("taskCentreList").innerHTML.includes("&lt;b&gt;flights"));
  assert.equal(h.node("taskCentrePass").value, "", "the passphrase is not kept");
  await h.node("btnSignOut").handlers.get("click")();
  assert.equal(h.node("taskCentreList").innerHTML, "");
});

test("plan reminder box saves only a known repeat value, in the signed-in account", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice")); await tick();
  const add = async (repeat) => {
    h.node("remTitle").value = "Pay rent"; h.node("remDate").value = "2026-12-20"; h.node("remTime").value = "09:00";
    h.node("remRepeat").value = repeat; h.node("remPrivate").checked = true;
    await h.node("remForm").handlers.get("submit")({ preventDefault() {} }); await tick();
    return h.writes.at(-1);
  };
  const monthly = await add("Monthly");
  assert.deepEqual([].concat(monthly.path).slice(0, 3), ["users", "alice", "items"]);
  assert.equal(monthly.data.repeat, "Monthly");
  assert.equal((await add("Every 2 seconds")).data.repeat, "None");
});

test("gmail: token only in memory, calls only Gmail, nothing to the AI until chosen, dropped on account change", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice")); await tick();
  let scopes;
  h.state.reauth = async (u, provider) => { scopes = provider.scopes; assert.equal(u.uid, "alice"); return { credential: { accessToken: "gm-token" } }; };
  const urls = [];
  h.state.fetch = async (url, opt) => { urls.push(url); assert.equal(opt.headers.Authorization, "Bearer gm-token"); assert.equal(opt.credentials, "omit");
    return new URL(url).pathname.endsWith("/messages") ? { ok: true, status: 200, json: async () => ({ messages: [{ id: "m1" }] }) }
      : { ok: true, status: 200, json: async () => ({ id: "m1", snippet: "Rent due", payload: { headers: [{ name: "Subject", value: "<b>Rent</b>" }] } }) }; };
  await h.node("gmailConnect").handlers.get("click")(); await tick();
  assert.deepEqual(scopes, ["https://www.googleapis.com/auth/gmail.readonly"]);
  h.node("gmailQuery").value = "rent";
  await h.node("gmailSearch").handlers.get("submit")({ preventDefault() {} }); await tick();
  assert.ok(urls.every((u) => new URL(u).host === "gmail.googleapis.com"));
  assert.ok(h.node("gmailList").innerHTML.includes("&lt;b&gt;Rent"));
  assert.equal(h.node("aiText").value, "");
  assert.ok(![...h.storage.values()].some((v) => String(v).includes("gm-token")), "token never stored");
  await h.state.authCallback(user("bob")); await tick();
  assert.equal(h.node("gmailList").innerHTML, "");
  const before = urls.length;
  await h.node("gmailSearch").handlers.get("submit")({ preventDefault() {} }); await tick();
  assert.equal(urls.length, before, "bob cannot use alice's Gmail access");
});

test("the local problem report is cleared on sign-out and when another account signs in", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice")); await tick();
  h.storage.set("sarah.crashlog.v1", JSON.stringify([{ t: 1, kind: "error", message: "alice's private note", count: 1 }]));
  await h.node("btnSignOut").handlers.get("click")(); await tick();
  assert.equal(h.storage.has("sarah.crashlog.v1"), false);
  await h.state.authCallback(user("alice")); await tick();
  h.storage.set("sarah.crashlog.v1", JSON.stringify([{ t: 1, kind: "error", message: "alice's private note", count: 1 }]));
  await h.state.authCallback(user("bob")); await tick();
  assert.equal(h.storage.has("sarah.crashlog.v1"), false);
});

test("built-in free connectors answer without any AI key and send only the typed pair, never family data", async () => {
  const h = appHarness(), urls = [];
  await h.state.authCallback(user("alice")); await tick();
  h.state.fetch = async (url, options) => { urls.push(url); assert.equal(options.credentials, "omit"); assert.equal(options.headers, undefined); return { ok: true, json: async () => ({ rate: 80 }) }; };
  await askFixture(h, "10 usd to inr");
  assert.deepEqual(urls, ["https://api.frankfurter.dev/v2/rate/USD/INR"]);
  const chat = JSON.parse(JSON.stringify(h.run("S.aiCur.msgs")));
  assert.match(chat.at(-1).x, /800\.00 INR/); assert.equal(chat.at(-1).l, true);
});

test("PWA retries only pinned free-tier models without search tools or redirecting credentials", async () => {
  const h = appHarness(), requests = [];
  await h.state.authCallback(user("alice")); await tick();
  await saveFixtureKey(h, "fixture-key", true);
  h.node("aiText").value = "Tell me a detailed story about a lighthouse";
  h.state.fetch = async (url, options) => { requests.push({ url, options }); return { ok: false, status: 429, json: async () => ({ error: { message: "fixture quota exhausted" } }) }; };
  await h.node("aiForm").handlers.get("submit")({ preventDefault() {} });
  assert.deepEqual(requests.map((r) => r.url), ["gemini-3.5-flash-lite", "gemini-3.6-flash"].map((model) =>
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`));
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
      grantTestFamily(h);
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
  grantTestFamily(h);
  h.state.media = async () => oldStream;
  h.state.offer = () => offer.promise;
  const oldCall = h.run('startCall("peer-a", "Peer A", false)');
  await tick();
  await h.state.authCallback(user("bob"));
  h.run('S.familyId = "family-b"');
  grantTestFamily(h);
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
    grantTestFamily(h);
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
  grantTestFamily(h);
  h.state.media = async () => mediaStream();
  await h.run('startCall("peer-a", "Peer A", false)');
  const oldAnswer = h.listeners.findLast((args) => args[0].path?.at(-1) === "answer")[2];
  await oldAnswer({ metadata: { fromCache: true }, data: () => ({ sdp: "cached-answer" }) });
  assert.equal(h.peers[0].remoteDescription, undefined);
  await h.state.authCallback(user("bob"));
  h.run('S.familyId = "family-b"');
  grantTestFamily(h);
  await h.run('startCall("peer-b", "Peer B", false)');
  await oldAnswer({ metadata: { fromCache: false }, data: () => ({ sdp: "old-account-answer" }) });
  assert.equal(h.peers[1].remoteDescription, undefined);
  const answer = h.listeners.findLast((args) => args[0].path?.at(-1) === "answer")[2];
  await answer({ metadata: { fromCache: false }, data: () => ({ sdp: "current-answer" }) });
  assert.equal(h.peers[1].remoteDescription.sdp, "current-answer");
});

test("group membership writes finishing after switching accounts leave no live media", async () => {
  const h = appHarness(), joining = deferred();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"; S.gcalls = [{ id: "group-a", type: "audio", hostUid: "peer", names: {} }]; GC.ringing = "group-a";');
  grantTestFamily(h);
  h.state.update = () => joining.promise;
  const stream = mediaStream();
  h.state.media = async () => stream; // asked before anyone sees me as joined
  const join = h.node("gcJoin").handlers.get("click")();
  await tick();
  await h.state.authCallback(user("bob"));
  joining.resolve();
  await join;
  assert.equal(stream.track.stops, 1, "the microphone granted before the switch is stopped");
  assert.equal(h.run("GC.id"), null);
  assert.equal(h.run("GC.stream"), null, "the old account's call never starts");
  assert.equal(h.updates[0].path.join("/"), "families/family-a/groupcalls/group-a");
  assert.equal(h.updates[0].data.joined.union, "alice");
});

test("an account switch while the microphone prompt is open writes no join", async () => {
  const h = appHarness(), prompt = deferred();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"; S.gcalls = [{ id: "group-a", type: "audio", hostUid: "peer", names: {} }]; GC.ringing = "group-a";');
  grantTestFamily(h);
  const stream = mediaStream();
  h.state.media = () => prompt.promise;
  const join = h.node("gcJoin").handlers.get("click")();
  await h.state.authCallback(user("bob"));
  prompt.resolve(stream);
  await join; await tick();
  assert.equal(stream.track.stops, 1, "the late grant is released");
  assert.equal(h.updates.length, 0, "nothing is written for the old account");
});

test("a group offer waiting during an account switch cannot write into the next group's path", async () => {
  const h = appHarness(), offer = deferred();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  grantTestFamily(h);
  h.state.media = async () => mediaStream();
  await h.run('enterGroup("group-a", false, "alice", { alice: "Alice", peer: "Peer" })');
  h.state.offer = () => offer.promise;
  h.run('syncPeers(["alice", "peer"])');
  await tick();
  await h.state.authCallback(user("bob"));
  h.run('S.familyId = "family-b"');
  grantTestFamily(h);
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
  grantTestFamily(h);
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
  grantTestFamily(h);
  await h.run('enterGroup("group-b", false, "bob", { bob: "Bob" })');
  await oldAnswer({ exists: () => true, metadata: { fromCache: false }, data: () => ({ nonce: write.data.nonce, sdp: "stale-answer" }) });
  assert.equal(h.peers[0].remoteDescription, undefined);
  assert.equal(h.run("GC.id"), "group-b");
});

// AR-01 (group): a group call belongs to the account and family that joined it, not to the selected chat
// or the media cache. Changing conversation must neither orphan its media nor skip its leave writes.
async function liveGroupCall(h, { joined = ["alice", "peer"], members = ["alice", "peer"] } = {}) {
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"; S.families = [{ id: "family-a" }, { id: "family-b" }];');
  grantTestFamily(h);
  h.run(`S.members = ${JSON.stringify(members.map(uid => ({ uid, status: "ACTIVE" })))};`);
  h.run(`S.gcalls = [{ id: "group-a", type: "audio", hostUid: "alice", state: "open", memberUids: ["alice", "peer"], joined: ${JSON.stringify(joined)}, names: {} }];`);
  const stream = mediaStream();
  h.state.media = async () => stream;
  await h.run('enterGroup("group-a", false, "alice", { alice: "Alice", peer: "Peer" })');
  await tick();
  return stream;
}
// JSON round trip: objects built inside the app context have that context's prototypes.
const groupUpdates = (h) => JSON.parse(JSON.stringify(h.updates.filter(u => u.path.join("/").startsWith("families/family-a/groupcalls/group-a")).map(u => u.data)));

test("a group call survives a conversation change and the automatic DM fallback", async () => {
  const h = appHarness();
  const stream = await liveGroupCall(h);
  assert.equal(h.peers.length, 1, "connects to the other participant");
  // A private chat is selected, then the app falls back to the family chat (as when a DM peer is removed).
  h.run('activeChatId = "dm_alice_peer"; selectChatConversation("family");');
  assert.equal(h.run("GC.id"), "group-a", "the call is still the current group call");
  assert.equal(h.run("isGroupCurrent(GC.scope)"), true);
  assert.equal(stream.track.stops, 0, "the microphone keeps running for the live call");
  assert.equal(h.peers[0].closed, undefined, "the peer connection stays open");
  await h.node("gcLeave").handlers.get("click")();
  await tick();
  assert.equal(stream.track.stops, 1, "Leave stops the microphone");
  assert.equal(h.peers[0].closed, true, "Leave closes the peer connection");
  assert.deepEqual(groupUpdates(h), [{ joined: { remove: "alice" } }], "Leave is written for the call");
  assert.ok(h.deletes.some(p => p.join("/") === "families/family-a/groupcalls/group-a/signal/alice__peer__offer"), "own signals are removed");
});

test("the last participant leaving after a conversation change ends the group call for everyone", async () => {
  const h = appHarness();
  const stream = await liveGroupCall(h, { joined: ["alice"] });
  h.run('clearMediaCache();');
  await h.node("gcLeave").handlers.get("click")();
  await tick();
  assert.equal(stream.track.stops, 1);
  const data = groupUpdates(h);
  assert.deepEqual(data[0], { joined: { remove: "alice" } });
  assert.equal(data[1]?.state, "ended", "no one is left, so the call is ended");
});

// AR-05 (web): a refused microphone/camera never rings the family, never leaves me "joined", and says
// in plain words how to allow it.
const denied = () => Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
test("starting a group call with the microphone refused rings no one", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"; S.families = [{ id: "family-a" }];');
  grantTestFamily(h);
  h.run('S.members = [{ uid: "alice", status: "ACTIVE" }, { uid: "peer", status: "ACTIVE" }];');
  h.node("gcPeople").querySelectorAll = () => [{ value: "peer", dataset: { name: "Peer" } }];
  h.state.media = async () => { throw denied(); };
  await h.run("startGroup(false)");
  await tick();
  assert.equal(h.writes.filter(w => w.path.join("/").includes("groupcalls")).length, 0, "no group call is created");
  assert.equal(h.run("GC.id"), null);
  assert.match(h.node("toast").textContent, /Allow the microphone for SARAH AI/);
});
test("joining a group call with the camera refused does not mark me as joined", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"; S.families = [{ id: "family-a" }];');
  grantTestFamily(h);
  h.run('S.members = [{ uid: "alice", status: "ACTIVE" }, { uid: "host", status: "ACTIVE" }];');
  h.run('S.gcalls = [{ id: "group-b", type: "video", hostUid: "host", state: "open", memberUids: ["host", "alice"], joined: ["host"], names: {} }]; GC.ringing = "group-b";');
  h.state.media = async () => { throw denied(); };
  await h.node("gcJoin").handlers.get("click")();
  await tick();
  assert.equal(h.updates.filter(u => u.path.join("/").includes("groupcalls")).length, 0, "joined is never written");
  assert.equal(h.run("GC.id"), null);
  assert.match(h.node("toast").textContent, /Allow the microphone and camera/);
});

test("switching family leaves the old family's group call completely", async () => {
  for (const joined of [["alice", "peer"], ["alice"]]) {
    const h = appHarness();
    const stream = await liveGroupCall(h, { joined });
    h.run('switchFamily("family-b", false)');
    await tick(); await tick();
    assert.equal(h.run("S.familyId"), "family-b");
    assert.equal(h.run("GC.id"), null);
    assert.equal(stream.track.stops, 1, "media stops on the family switch");
    assert.equal(h.peers.length, joined.length - 1);
    assert.ok(h.peers.every(pc => pc.closed), "every peer connection closes");
    const data = groupUpdates(h);
    assert.deepEqual(data[0], { joined: { remove: "alice" } }, "the leave is written to the call's own family");
    assert.equal(data.some(d => d.state === "ended"), joined.length === 1, "the call ends only if no one else is in it");
    assert.ok(!h.updates.some(u => u.path.join("/").startsWith("families/family-b")), "nothing is written into the new family");
    assert.ok(h.deletes.some(p => p.join("/") === "families/family-a/groupcalls/group-a/signal/alice__peer__offer"));
  }
});

test("an account change during a group leave stops further writes", async () => {
  const h = appHarness(), leaving = deferred();
  const stream = await liveGroupCall(h, { joined: ["alice"] });
  h.state.update = () => leaving.promise;
  const leave = h.node("gcLeave").handlers.get("click")();
  assert.equal(stream.track.stops, 1, "media stops before any write is awaited");
  await h.state.authCallback(user("bob"));
  leaving.resolve();
  await leave; await tick();
  assert.deepEqual(groupUpdates(h), [{ joined: { remove: "alice" } }], "no end write after the account changed");
  assert.equal(h.deletes.length, 0, "no signal deletes after the account changed");
});

test("a removed or deactivated member's group connection closes; an unloaded member list keeps it", async () => {
  const h = appHarness();
  await liveGroupCall(h, { joined: ["alice", "peer", "third"], members: ["alice", "peer", "third"] });
  assert.equal(h.peers.length, 2);
  const third = h.peers.find(pc => !pc.closed && pc !== h.peers[0]);
  h.run('S.members = [];');
  h.run('syncPeers(["alice", "peer", "third"])');
  assert.equal(h.peers.filter(pc => pc.closed).length, 0, "while membership is unknown no connection is dropped");
  h.run('S.members = [{ uid: "alice", status: "ACTIVE" }, { uid: "peer", status: "ACTIVE" }, { uid: "third", status: "REMOVED" }];');
  h.run('syncPeers(["alice", "peer", "third"])');
  assert.equal(third.closed, true, "the deactivated member no longer receives media");
  assert.equal(h.peers[0].closed, undefined, "active members stay connected");
  assert.equal(h.peers.length, 2, "no new connection is offered to the removed member");
});

test("the live member list closes group media to a member the admin removes", async () => {
  const { h } = await familyHarness();
  const members = liveListener(h, "families/family/members");
  assert.ok(members, "the family member list is being watched");
  emitRows(members, [{ id: "alice", status: "ACTIVE" }, { id: "peer", status: "ACTIVE" }]);
  h.run('S.gcalls = [{ id: "group-f", type: "audio", hostUid: "alice", state: "open", memberUids: ["alice", "peer"], joined: ["alice", "peer"], names: {} }];');
  const stream = mediaStream();
  h.state.media = async () => stream;
  await h.run('enterGroup("group-f", false, "alice", { alice: "Alice", peer: "Peer" })');
  await tick();
  assert.equal(h.peers.length, 1);
  assert.equal(h.peers[0].closed, undefined);
  emitRows(members, [{ id: "alice", status: "ACTIVE" }, { id: "peer", status: "REMOVED" }]);
  assert.equal(h.peers[0].closed, true, "the removed member's connection closes");
  assert.equal(h.run("GC.id"), "group-f", "the call itself continues for the remaining members");
  assert.equal(stream.track.stops, 0);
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

function expenseReads(h, source) {
  h.state.read = async ({ path }) => {
    const id = path.at(-1);
    if (path.length === 2) return { id, exists: () => true, data: () => ({ activeFamilyId: "family-a" }) };
    const data = await source(path.join("/"));
    return { id, exists: () => data != null, data: () => data };
  };
}

test("transaction move stops before either write on account switch during fresh read", async () => {
  const h = appHarness(), reading = deferred();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  expenseReads(h, () => reading.promise);
  const moving = h.run('moveTx({ id: "transaction", title: "Original", _private: false }, true)');
  const rejected = assert.rejects(moving, /Account or family changed/);
  await tick();
  await h.state.authCallback(user("bob"));
  reading.resolve({ title: "Original" }); await rejected;
  assert.equal(h.writes.length + h.deletes.length + h.updates.length, 0);
});

test("bulk move stops on a family round-trip and preserves the new selection", async () => {
  const h = appHarness(), copying = deferred();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"; S.families = [{ id: "family-a" }, { id: "family-b" }]; S.shared.expenses = [{ id: "one" }, { id: "two" }]; S.sel = new Set(["one|false", "two|false"]);');
  expenseReads(h, () => copying.promise);
  const moving = h.run("bulkMove(true)");
  await tick();
  h.run('switchFamily("family-b", true); switchFamily("family-a", true); S.sel.add("new-selection|false");');
  copying.resolve({}); await moving;
  assert.equal(h.writes.length + h.updates.length, 0, "no record may move after switching families");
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

test("atomic moves preserve source identity and stable destination IDs in both directions", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  expenseReads(h, path => ["families/family-a/expenses/one", "users/alice/expenses/two"].includes(path) ? {} : null);
  await h.run('moveTx({ id: "one", _private: false }, true)');
  assert.equal(h.writes[0].path.join("/"), "users/alice/expenses/one");
  assert.equal(h.updates[0].path.join("/"), "families/family-a/expenses/one");
  assert.equal(h.updates[0].data.deletedByUid, "alice");
  assert.equal(h.updates[0].data.isDeleted, true);
  await h.run('moveTx({ id: "two", _private: true }, false)');
  assert.equal(h.writes[1].path.join("/"), "families/family-a/expenses/two");
  assert.equal(h.deletes[0].join("/"), "users/alice/expenses/two");
});

test("legacy Web cannot move a protected Money transaction or ignore a changed scope revision", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  for (const fromPrivate of [true, false]) {
    expenseReads(h, path => path === (fromPrivate ? "users/alice/expenses/one" : "families/family-a/expenses/one") ? { scopeSchema: 1, scopeRevision: 2 } : null);
    await assert.rejects(h.run(`moveTx({id:"one", _private:${fromPrivate}}, ${!fromPrivate})`), /protected Money scope/);
  }
  assert.equal(h.writes.length + h.deletes.length + h.updates.length, 0);
  assert.throws(() => h.run('assertUnchangedRecord("document", {type:"document", scopeSchema:1, scopeRevision:1}, {type:"document", scopeSchema:1, scopeRevision:2})'), /changed on another device/);
});

test("missing source, concurrent bank allocation and destination collision abort before either write", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  for (const [source, destination, error] of [[null, null, /not found/], [{ type: "EMI", principalPaise: 123 }, null, /changed/], [{}, {}, /already exists/]]) {
    expenseReads(h, path => path.startsWith("users/") ? destination : source);
    await assert.rejects(h.run('moveTx({ id: "one", _private: false }, true)'), error);
  }
  assert.equal(h.writes.length + h.deletes.length + h.updates.length, 0);
});

test("the generic transaction editor cannot overwrite a newly linked bank debit", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  expenseReads(h, () => ({ type: "EMI", principalPaise: 10000, amountInr: 110 }));
  await assert.rejects(h.run('saveExistingTx({id:"one",type:"EXPENSE",amountInr:110}, false, {amountInr:50}, captureMutationScope())'), /changed/);
  assert.equal(h.updates.length, 0);
  await h.run('saveExistingTx({id:"one",type:"EMI",principalPaise:10000,amountInr:110}, false, {title:"Loan", amountInr:110, accountId:"other"}, captureMutationScope())');
  assert.deepEqual(Object.keys(h.updates[0].data), ["title"]);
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

// Calendar editing (web parity, Dec 2026): edits are bound to the account/family that opened them and never
// overwrite a newer change from another device.
async function calendarEdit(h, serverUpdatedAt = 111) {
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"; S.families = [{ id: "family-a" }];');
  grantTestFamily(h);
  h.run('S.shared.events = [{ id: "ev1", title: "School play", startTimeMillis: 1765000000000, endTimeMillis: 1765003600000, recurrence: "NONE", updatedAt: 111 }];');
  h.run('CAL.editing = { id: "ev1", priv: false, updatedAt: 111, scope: captureMutationScope() };');
  Object.assign(h.node("evEditTitle"), { value: "School play (Hall B)" });
  h.node("evEditDate").value = "2026-12-12"; h.node("evEditTime").value = "17:00"; h.node("evEditDur").value = "120";
  h.node("evEditRepeat").value = "NONE"; h.node("evEditCat").value = "School"; h.node("evEditRemind").value = "60";
  h.state.readServer = async () => ({ exists: () => true, data: () => ({ updatedAt: serverUpdatedAt, isDeleted: false }) });
}
const saveEvent = (h) => h.node("evEditForm").handlers.get("submit")({ preventDefault() {} });

test("editing a family event writes the family's own event with attribution", async () => {
  const h = appHarness();
  await calendarEdit(h);
  await saveEvent(h); await tick();
  const u = h.updates.find(x => x.path.join("/") === "families/family-a/events/ev1");
  assert.ok(u, "the event in the opening family is updated");
  assert.equal(u.data.title, "School play (Hall B)");
  assert.equal(u.data.category, "School");
  assert.equal(u.data.reminderMinutesBefore, 60);
  assert.equal(u.data.updatedByUid, "alice");
  assert.equal(h.updates.length, 1);
});
test("an event changed on another device is not overwritten", async () => {
  const h = appHarness();
  await calendarEdit(h, 222);
  await saveEvent(h); await tick();
  assert.equal(h.updates.length, 0);
  assert.match(h.node("evEditStatus").textContent, /changed on another device/);
});
test("an account switch while the event editor is open stops the save", async () => {
  const h = appHarness();
  await calendarEdit(h);
  await h.state.authCallback(user("bob"));
  await saveEvent(h); await tick();
  assert.equal(h.updates.length, 0, "nothing is written for the old account");
});

test("Word download requires the current meeting, account, family, space and read access", async () => {
  const { h, member } = await familyHarness({ tasks: "view" });
  h.run(`var downloads = [], meetingScope = captureMutationScope();
    download = (name, blob) => downloads.push(blob);
    S.mine.items = [{ id: "same", type: "meeting_note", title: "Owner-only note" }];
    S.shared.items = [{ id: "same", type: "meeting_note", title: "Shared note" }];`);
  const exportFile = (privateScope, scope = "meetingScope") =>
    h.run(`recordsPanel.adapter.exportMeeting("same", ${privateScope}, ${scope})`);
  exportFile(true); exportFile(false);
  assert.match(await h.run("downloads[0].text()"), /Owner-only note/);
  assert.doesNotMatch(await h.run("downloads[0].text()"), /Shared note/);
  assert.match(await h.run("downloads[1].text()"), /Shared note/);
  h.run('S.space = "personal"');
  assert.throws(() => exportFile(false));
  h.run('S.space = "all"; S.mine.items[0].isDeleted = true;');
  assert.throws(() => exportFile(true));
  emitDocument(member, { uid: "alice", status: "ACTIVE", perms: { tasks: "none" } });
  assert.throws(() => exportFile(false));
  assert.throws(() => exportFile(false, "captureMutationScope()"));
  await h.state.authCallback(user("bob"));
  assert.throws(() => exportFile(true));
  assert.equal(h.run("downloads.length"), 2);
});

// Shopping (web parity, Dec 2026): edits use Android field names, stay in the opening family and never overwrite
// a newer change; "bought" records who and when, like the phone.
async function shoppingEdit(h, serverUpdatedAt = 5) {
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"; S.families = [{ id: "family-a" }]; S.profile.name = "Alice";');
  grantTestFamily(h);
  h.run('S.shared.tasks = [{ id: "s1", type: "SHOPPING", title: "Rice", listName: "Groceries", status: "Pending", isCompleted: false, updatedAt: 5 }];');
  h.run('SHOP.editing = { id: "s1", priv: false, updatedAt: 5, scope: captureMutationScope() };');
  const set = (id, v) => { h.node(id).value = v; };
  set("shopTitle", "Basmati rice"); set("shopQty", "5 kg"); set("shopListField", "Groceries"); set("shopCat", "Grocery");
  set("shopPrice", "110"); set("shopWho", "Ravi"); set("shopStatus", "Unavailable"); set("shopNote", "");
  h.state.readServer = async () => ({ exists: () => true, data: () => ({ updatedAt: serverUpdatedAt }) });
}
const saveShop = (h) => h.node("shopForm").handlers.get("submit")({ preventDefault() {} });
test("a shopping edit writes Android fields to the opening family", async () => {
  const h = appHarness();
  await shoppingEdit(h);
  await saveShop(h); await tick();
  const u = h.updates.find((x) => x.path.join("/") === "families/family-a/tasks/s1");
  assert.ok(u);
  assert.equal(u.data.qty, "5 kg"); assert.equal(u.data.estPrice, 110); assert.equal(u.data.status, "Unavailable");
  assert.equal(u.data.assignedToName, "Ravi"); assert.equal(u.data.updatedByUid, "alice");
});
test("a shopping item changed on another device is not overwritten", async () => {
  const h = appHarness();
  await shoppingEdit(h, 9);
  await saveShop(h); await tick();
  assert.equal(h.updates.length, 0);
  assert.match(h.node("shopStatusLine").textContent, /changed on another device/);
});
test("an account switch with the shopping editor open writes nothing", async () => {
  const h = appHarness();
  await shoppingEdit(h);
  await h.state.authCallback(user("bob"));
  await saveShop(h); await tick();
  assert.equal(h.updates.length, 0);
});

test("the family timeline shows only shared family records, and nothing in the personal space", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"; S.families = [{ id: "family-a" }]; S.space = "all";');
  grantTestFamily(h);
  h.run(`S.shared.tasks = [{ id: "s", type: "TASK", title: "Shared chore", createdAt: Date.now() - 1000, createdByName: "Asha" }];
    S.mine.tasks = [{ id: "m", type: "TASK", title: "My secret", createdAt: Date.now() - 1000, createdByName: "Alice" }];
    S.shared.items = [{ id: "h", type: "medicine", title: "Thyroxine", createdAt: Date.now() - 1000 }];`);
  h.run("renderTimeline()");
  const html = h.node("timelineList").innerHTML;
  assert.match(html, /Shared chore/);
  assert.doesNotMatch(html, /My secret/);
  assert.doesNotMatch(html, /Thyroxine/);
  h.run('S.space = "personal"; renderTimeline();');
  assert.equal(h.node("timelineList").innerHTML, "");
  assert.equal(h.node("timelineCard").hidden, true);
});

test("statement import atomically claims the subscription and keeps one private expense across import files", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  const day = "2026-01-31";
  const sub = { id: "music", type: "subscription", title: "Music", isDeleted: false, amountInr: 299, cycle: "Monthly",
    renewalMillis: new Date(2026, 0, 31, 12).getTime() };
  const db = new Map([["users/alice/items/music", sub]]);
  h.state.transact = callback => callback({
    get: async ref => ({ exists: () => db.has(ref.path.join("/")), data: () => db.get(ref.path.join("/")) }),
    set: (ref, data) => db.set(ref.path.join("/"), data),
    update: (ref, data) => db.set(ref.path.join("/"), { ...db.get(ref.path.join("/")), ...data })
  });
  h.run(`privateExpensesReady = true; S.mine.items = ${JSON.stringify([sub])};`);
  const importPayment = async id => {
    h.run(`statementDraft = { uid: "alice", session: accountSession.capture(), reviewed: true, rows: [
      { id: "${id}", day: "${day}", title: "Music", type: "EXPENSE", minor: 29900, reference: "PAYMENT01" }] };`);
    chooseStatementRows(h, [0]);
    await h.node("statementSave").handlers.get("click")();
  };
  await importPayment("statement_first");
  await importPayment("statement_retry");
  const payment = db.get("users/alice/expenses/statement_first");
  assert.equal(payment.dueKey, "sub:music:2026-01");
  assert.equal(payment.importedRenewal, true);
  assert.equal(db.get("users/alice/items/music").renewalClaims["2026-01"], "statement_first");
  assert.equal(db.has("users/alice/expenses/statement_retry"), false);
  assert.ok([...db.keys()].every(path => path.startsWith("users/alice/")));
});

test("manual renewal review changes only the selected existing expense and a same-space claim", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  const paidAt = new Date(2026, 0, 31, 12).getTime();
  const sub = { id: "music", type: "subscription", title: "Music Plus", amountInr: 299, renewalMillis: paidAt };
  const payment = { id: "old", type: "EXPENSE", title: "New bank description", amountInr: 350, dateMillis: paidAt,
    refundAmount: 11, category: "Entertainment", isPaid: true };
  const paymentPath = "users/alice/expenses/old", subPath = "users/alice/items/music";
  const db = new Map([[subPath, sub], [paymentPath, payment]]);
  const edits = [];
  h.state.transact = callback => callback({
    get: async ref => ({ exists: () => db.has(ref.path.join("/")), data: () => db.get(ref.path.join("/")) }),
    update: (ref, data) => { const path = ref.path.join("/"); edits.push(path); db.set(path, { ...db.get(path), ...data }); }
  });
  h.run(`S.mine.items = ${JSON.stringify([sub])}; S.mine.expenses = ${JSON.stringify([payment])};
    S.shared.items = [{ ...S.mine.items[0], title: "Family copy" }];
    openTx({ ...S.mine.expenses[0], _private: true });`);
  assert.match(h.node("txRenewalChoice").innerHTML, /Music Plus/);
  assert.doesNotMatch(h.node("txRenewalChoice").innerHTML, /Family copy/);
  h.node("txRenewalChoice").value = "0";
  const apply = h.node("txRenewalLink").handlers.get("click");
  const marker = "users/alice/expenses/web_due_sub%3Amusic%3A2026-01";
  db.set(marker, { isPaid: true, dueKey: "sub:music:2026-01" });
  await apply();
  assert.equal(edits.length, 0);
  assert.match(h.node("txRenewalStatus").textContent, /already has a payment/);
  db.delete(marker);
  await apply();
  await apply();
  assert.deepEqual(edits, [subPath, paymentPath]);
  assert.equal(db.get(paymentPath).amountInr, 350);
  assert.equal(db.get(paymentPath).refundAmount, 11);
  assert.equal(db.get(paymentPath).category, "Entertainment");
  assert.equal(db.get(paymentPath).dueKey, "sub:music:2026-01");
  assert.equal(db.get(subPath).renewalClaims["2026-01"], payment.id);
  h.run(`openTx(${JSON.stringify({ ...payment, importedRenewal: true, subscriptionId: "music", dueKey: "sub:music:2026-01", _private: true })});`);
  const unlink = h.node("txRenewalUnlink").handlers.get("click");
  await unlink();
  await unlink();
  assert.equal(db.get(subPath).renewalClaims["2026-01"], undefined);
  assert.equal(db.get(paymentPath).dueKey, null);
  assert.equal(db.get(paymentPath).refundAmount, 11);
  assert.equal(db.get(paymentPath).category, "Entertainment");
});


test("Smart Dock ranks due, pinned and time-based shortcuts without crossing family scope", () => {
  const morning = smartDockCards(8, true, false, "finance", ["assistant"]);
  assert.deepEqual(morning.map(card => card.id), ["finance", "reminders", "calendar", "health"]);
  assert.equal(morning.find(card => card.id === "calendar").reason, "Start of the day");
  const evening = smartDockCards(20, false, true, "health");
  assert.deepEqual(evening.map(card => card.id), ["calendar", "finance", "assistant"]);
  assert.equal(evening[0].reason, "Review today's plans");
});

test("two clients: a fresh allocation stops stale delete and bulk changes in either space", async () => {
  const h = appHarness();
  await h.state.authCallback(user("alice"));
  h.run('S.familyId = "family-a"');
  for (const personal of [true, false]) {
    const opened = { id: "debit", type: "EXPENSE", amountInr: 110, _private: personal };
    for (const link of [{ type: "EMI", principalPaise: 10000 }, { refundAmount: 10 }, { mergedInto: "other" }, { pendingLoanCredit: true }]) {
      const linked = { ...opened, ...link };
      expenseReads(h, () => linked);
      for (const patch of ["null", '{category:"Other"}']) {
        await assert.rejects(h.run(`changeExistingExpenses([${JSON.stringify(opened)}],captureMutationScope(),${patch})`), /changed/);
      }
      await assert.rejects(h.run(`changeExistingExpenses([${JSON.stringify(linked)}],captureMutationScope(),null)`), /Unlink/);
    }
  }
  assert.equal(h.updates.length + h.deletes.length + h.writes.length, 0);
  expenseReads(h, () => ({ type: "EXPENSE" }));
  await h.run('changeExistingExpenses([{id:"x",type:"EXPENSE"},{id:"x",type:"EXPENSE",_private:true}],captureMutationScope(),null)');
  assert.equal(h.updates[0].path.join("/"), "families/family-a/expenses/x");
  assert.equal(h.deletes[0].join("/"), "users/alice/expenses/x");
});
