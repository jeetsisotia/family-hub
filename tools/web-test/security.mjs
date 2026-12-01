import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import * as sessionSecurity from "../../web/session-security.mjs";
import * as syncState from "../../web/sync-state.mjs";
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
  let resolve, reject;
  const promise = new Promise((r, j) => { resolve = r; reject = j; });
  return { promise, resolve, reject };
}

// Execute the actual app with inert UI/Firebase adapters; tests exercise its async event handlers.
function appHarness() {
  const nodes = new Map(), writes = [], deletes = [], updates = [], listeners = [], revoked = [], storage = new Map([["fh_gemini", "ownerless-legacy-key"]]);
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, {
      value: "", dataset: {}, style: {}, textContent: "", checked: false, handlers: new Map(),
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      addEventListener(type, fn) { this.handlers.set(type, fn); },
      querySelector() { return node("nested"); }, querySelectorAll() { return []; },
      reset() {}, replaceChildren() {}, appendChild() {}, remove() {}, close() {}, focus() {},
      removeAttribute() {}, pause() {}, load() {}, matches() { return false; }
    });
    return nodes.get(id);
  }
  const auth = { currentUser: null };
  const credentials = new Map();
  const state = { authCallback: null, readKey: async (uid) => credentials.get(uid) || "", read: async () => ({ exists: () => false, data: () => ({}) }),
    readServer: null, writeKey: async () => {}, write: async () => {}, remove: async () => {}, update: async () => {}, commit: async () => {},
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
    ...sessionSecurity, ...syncState, buildFitnessPlan, console, URLSearchParams, AbortController, Blob, atob,
    URL: { createObjectURL: () => "blob:https://app.test/safe", revokeObjectURL: (url) => revoked.push(url) },
    crypto: { randomUUID: () => "test-conversation" },
    localStorage, sessionStorage: { ...localStorage, getItem: () => null },
    location: { search: "", hash: "", origin: "https://app.test" }, history: { replaceState() {} },
    performance: { now: () => 0 }, matchMedia: () => ({ matches: false, addEventListener() {} }),
    document: { getElementById: node, querySelector: node, querySelectorAll: () => [], addEventListener() {}, documentElement: { dataset: {} }, createElement: node },
    window: { addEventListener() {} }, navigator: { mediaDevices: { getUserMedia: (options) => state.media(options) } }, confirm: () => true,
    RTCPeerConnection: PeerConnection,
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {}, requestAnimationFrame() {},
    loadGeminiKey: (uid) => state.readKey(uid),
    saveGeminiKey: async (uid, key) => { await state.writeKey(uid, key); if (key) credentials.set(uid, key); else credentials.delete(uid); },
    initializeApp: () => ({}), getAuth: () => auth, initializeFirestore: () => ({}), persistentLocalCache: () => ({}), persistentMultipleTabManager: () => ({}),
    onAuthStateChanged: (_, fn) => { state.authCallback = (user) => { auth.currentUser = user; return fn(user); }; },
    signOut: async () => state.authCallback(null),
    doc: (parent, ...path) => ({ path: parent?.path ? [...parent.path, ...(path.length ? path : ["auto-id"])] : path }), collection: (_, ...path) => ({ path }), query: (ref) => ref,
    getDoc: (ref) => state.read(ref),
    getDocFromServer: (ref) => (state.readServer || state.read)(ref),
    setDoc: async (ref, data) => { writes.push({ path: ref.path, data }); return state.write(ref, data); },
    updateDoc: async (ref, data) => { updates.push({ path: ref.path, data }); return state.update(ref, data); },
    deleteDoc: async (ref) => { deletes.push(ref.path); return state.remove(ref); },
    onSnapshot: (...args) => { listeners.push(args); return () => {}; },
    writeBatch: () => {
      const pendingWrites = [], pendingUpdates = [];
      return { set: (ref, data) => pendingWrites.push({ path: ref.path, data }),
        update: (ref, data) => pendingUpdates.push({ path: ref.path, data }),
        commit: () => { writes.push(...pendingWrites); updates.push(...pendingUpdates); return state.commit(); } };
    },
    arrayUnion: (uid) => ({ union: uid }), arrayRemove: (uid) => ({ remove: uid }),
    where() {}, orderBy() {}, limit() {}, serverTimestamp: () => 1,
    fetch: (...args) => state.fetch(...args)
  });
  const source = readFileSync(new URL("../../web/app.js", import.meta.url), "utf8").replace(/^import[\s\S]*?;\n/gm, "");
  vm.runInContext(source, context, { filename: "web/app.js" });
  return { context, node, state, writes, deletes, updates, listeners, revoked, storage, credentials, peers, run: (source) => vm.runInContext(source, context) };
}
const user = (uid) => ({ uid, displayName: uid, email: `${uid}@example.test` });
const tick = () => new Promise((r) => setImmediate(r));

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
  const h = appHarness();
  h.state.read = ({ path }) => Promise.resolve({ exists: () => true, data: () =>
    path[0] === "users" ? { activeFamilyId: "family" } : { name: "Family" } });
  await h.state.authCallback(user("alice"));
  const latestExpenses = () => h.listeners.findLast((args) => args[0].path?.join("/") === "families/family/expenses");
  const docs = [{ id: "private-to-alice", data: () => ({ title: "Fixture" }) }];
  latestExpenses()[2]({ docs, metadata: { fromCache: false } });
  assert.equal(h.run("S.shared.expenses.length"), 1);
  await h.state.authCallback(user("bob"));
  latestExpenses()[2]({ docs, metadata: { fromCache: true } });
  assert.equal(h.run("S.shared.expenses.length"), 0);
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

test("late credential restoration cannot cross accounts, and returning reloads only the owner's key", async () => {
  const h = appHarness(), firstKey = deferred();
  h.state.readKey = (uid) => uid === "alice" ? firstKey.promise : Promise.resolve("bob-key");
  await h.state.authCallback(user("alice"));
  await h.state.authCallback(user("bob"));
  firstKey.resolve("alice-key");
  await tick();
  assert.equal(h.run("accountSession.getKey()"), "bob-key");
  await h.state.authCallback(user("alice"));
  await tick();
  assert.equal(h.run("accountSession.getKey()"), "alice-key");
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
  const pending = h.node("btnSaveKey").handlers.get("click")();
  await h.state.authCallback(user("bob"));
  await tick();
  saving.resolve();
  await pending;
  assert.equal(h.credentials.get("alice"), "alice-key");
  assert.equal(h.credentials.get("bob"), "bob-key");
  assert.equal(h.run("accountSession.getKey()"), "bob-key");
});

test("PWA retries only pinned free-tier models without search tools or redirecting credentials", async () => {
  const h = appHarness(), requests = [];
  await h.state.authCallback(user("alice"));
  h.run('accountSession.setKey("fixture-key")');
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
