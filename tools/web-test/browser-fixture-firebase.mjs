// Imported only by the dedicated localhost fixture route. No real Firebase/provider traffic.
const auth = { currentUser: null }, authListeners = new Set(), listeners = new Set(), records = new Map();
let authGeneration = 0;
const requestedOwner = new URLSearchParams(location.search).get("fixtureOwner");
const runId = /^[a-f0-9-]{36}$/.test(requestedOwner || "") ? requestedOwner : crypto.randomUUID();
const ids = { alice: `fixture-alice-${runId}`, bob: `fixture-bob-${runId}` };
const users = Object.fromEntries(Object.entries(ids).map(([name, uid]) => [uid,
  { uid, displayName: name === "alice" ? "Alice Fixture" : "Bob Fixture", email: `${name}@example.test` }]));
const fixture = window.familyHubFixture = {
  ids, ownerRun: runId, requests: [], writes: [], forbidden: [], errors: [], holdReply: false, heldReply: null,
  holdCredentialNotices: false, heldCredentialNotices: [],
  releaseCredentialNotices() {
    fixture.holdCredentialNotices = false;
    for (const deliver of fixture.heldCredentialNotices.splice(0)) deliver();
  },
  holdDecryptUid: null, heldDecrypt: null, quotaOnce: false,
  async select(name) {
    authGeneration++;
    auth.currentUser = name ? users[ids[name]] : null;
    await Promise.all([...authListeners].map((callback) => callback(auth.currentUser)));
  },
  async selectFamilyFromPhone(alternate) {
    const uid = auth.currentUser.uid;
    const path = `users/${uid}`;
    records.set(path, { ...records.get(path), activeFamilyId: alternate ? `alternate-${uid}` : `family-${uid}` });
    notify();
  },
  activeFamily(name) { return records.get(`users/${ids[name]}`)?.activeFamilyId; },
  refundFailure: null,
  expense(name, id, personal) {
    const owner = personal ? `users/${ids[name]}` : `families/family-${ids[name]}`;
    return structuredClone(records.get(`${owner}/expenses/${id}`));
  },
  history(name) { return [...records].filter(([path]) => path.startsWith(`users/${ids[name]}/aiChats/`)).map(([, value]) => structuredClone(value)); }
};
for (const [name, uid] of Object.entries(ids)) {
  const label = name === "alice" ? "Alice" : "Bob", familyId = `family-${uid}`;
  // The real profile listener renders the saved name after Auth, so keep both fixture identities consistent.
  const alternate = `alternate-${uid}`;
  const due = new Date().setHours(0, 0, 0, 0);
  records.set(`users/${uid}`, { name: users[uid].displayName, activeFamilyId: familyId, familyIds: [familyId, alternate] });
  records.set(`families/${alternate}`, { name: `${label} alternate family`, ownerUid: uid });
  records.set(`families/${alternate}/members/${uid}`, { uid, familyId: alternate, name: label, status: "ACTIVE", role: "OWNER", perms: {} });
  records.set(`users/${uid}/tasks/home-scope`, { type: "TASK", title: `${label} personal task`, dueDateMillis: due });
  records.set(`families/${familyId}/tasks/home-scope`, { type: "TASK", title: `${label} family task`, dueDateMillis: due, _private: true });
  records.set(`families/${alternate}/tasks/home-scope`, { type: "TASK", title: `${label} alternate task`, dueDateMillis: due });
  records.set(`families/${familyId}`, { name: `${label} fixture family`, ownerUid: uid });
  records.set(`families/${familyId}/items/funding`, { type: "account", title: `${label} household account`, last4: "1234" });
  records.set(`users/${uid}/items/funding`, { type: "account", title: `${label} personal account`, last4: "1234" });
  records.set(`users/${uid}/expenses/movable`, { type: "EXPENSE", title: `${label} moving entry`, amountInr: 55, dateMillis: due });
  const testExpenses = `families/${familyId}/expenses`;
  records.set(`${testExpenses}/purchase`, { type: "EXPENSE", title: `${label} refund purchase`, amountInr: 640, dateMillis: due });
  records.set(`${testExpenses}/credit`, { type: "INCOME", title: `${label} partial refund`, amountInr: 140, dateMillis: due });
  records.set(`users/${uid}/expenses/credit`, { type: "INCOME", title: `${label} personal credit`, amountInr: 120, dateMillis: due });
  records.set(`families/${familyId}/members/${uid}`, { uid, familyId, name: label, status: "ACTIVE", role: "OWNER", perms: {} });
  records.set(`users/${uid}/aiChats/fixture-history`, { t: `${label} private history`, u: 1, p: false, ar: false,
    m: JSON.stringify([{ me: true, x: `${label} private history fixture` }, { me: false, x: `${label} saved answer`, l: true }]) });
}
window.addEventListener("error", (event) => { if (event.isTrusted) fixture.errors.push(event.message); });
window.addEventListener("unhandledrejection", (event) => fixture.errors.push(String(event.reason)));

// Delay delivery from the native channel only when a scenario requests it.
// The peer still uses real IndexedDB, encryption and actual BroadcastChannel.
const NativeBroadcastChannel = window.BroadcastChannel;
window.BroadcastChannel = class extends NativeBroadcastChannel {
  set onmessage(listener) {
    this.fixtureListener = listener;
    super.onmessage = (event) => {
      const deliver = () => { if (typeof listener === "function") listener.call(this, event); };
      if (this.name === "sarah-ai-credential-changes" && fixture.holdCredentialNotices) fixture.heldCredentialNotices.push(deliver);
      else deliver();
    };
  }
  get onmessage() { return this.fixtureListener || null; }
};

// Use the native decrypt operation and delay only its result to reproduce a late credential load.
const decrypt = crypto.subtle.decrypt.bind(crypto.subtle);
crypto.subtle.decrypt = async (algorithm, key, data) => {
  const result = decrypt(algorithm, key, data);
  const encodedOwner = new TextDecoder().decode(algorithm.additionalData);
  let owner = encodedOwner;
  try {
    const versioned = JSON.parse(encodedOwner);
    if (Array.isArray(versioned) && versioned[0] === "sarah-ai-credentials" && versioned[1] === 2) owner = versioned[2];
  } catch { /* Legacy credentials bind directly to the UID. */ }
  if (owner !== fixture.holdDecryptUid) return result;
  fixture.holdDecryptUid = null;
  const plaintext = await result;
  return new Promise((resolve) => { fixture.heldDecrypt = () => { fixture.heldDecrypt = null; resolve(plaintext); }; });
};
const localFetch = window.fetch.bind(window);
window.fetch = async (input, options = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url, location.href);
  if (url.origin === location.origin) return localFetch(input, options);
  // The app streams (Gemini SSE); the fixture answers in the same event-stream format.
  const model = url.pathname.match(/^\/v1beta\/models\/([^/]+):streamGenerateContent$/)?.[1];
  if (model && url.searchParams.get("alt") !== "sse") { fixture.forbidden.push(url.href); throw new Error("Fixture expects alt=sse"); }
  if (url.origin !== "https://generativelanguage.googleapis.com" || !["gemini-3.5-flash-lite", "gemini-3.6-flash"].includes(model)) {
    fixture.forbidden.push(url.href);
    throw new Error("Fixture blocked an external request");
  }
  const request = { uid: auth.currentUser?.uid, model, url: url.href, key: options.headers?.["x-goog-api-key"],
    body: JSON.parse(options.body || "{}"), redirect: options.redirect, signal: options.signal };
  fixture.requests.push(request);
  const answer = () => new Response("data: " + JSON.stringify({ candidates: [{ content: { parts: [{ text: "Fixture answer " }] } }] }) + "\n\n" +
    "data: " + JSON.stringify({ candidates: [{ content: { parts: [{ text: `for ${users[request.uid]?.displayName || "signed out"}` }] } }] }) + "\n\n",
    { status: 200, headers: { "Content-Type": "text/event-stream" } });
  if (fixture.quotaOnce) { fixture.quotaOnce = false; return new Response(JSON.stringify({ error: { message: "Fixture free quota exhausted" } }), { status: 429 }); }
  if (!fixture.holdReply) return answer();
  fixture.holdReply = false;
  // Deliberately resolve even after AbortSignal cancellation; the app must still reject stale results.
  return new Promise((resolve) => { fixture.heldReply = () => { fixture.heldReply = null; resolve(answer()); }; });
};

const pathOf = (parent, parts) => [...(parent?.path || []), ...parts];
const allowed = (ref) => {
  const [root, owner] = ref.path;
  if (!auth.currentUser || (root === "users" && owner !== auth.currentUser.uid) ||
      (root === "families" && owner !== `family-${auth.currentUser.uid}` && owner !== `alternate-${auth.currentUser.uid}`)) throw Object.assign(new Error("Fixture owner denied"), { code: "permission-denied" });
};
const snapshot = (ref) => {
  const value = records.get(ref.path.join("/"));
  return { id: ref.path.at(-1), exists: () => value !== undefined, data: () => structuredClone(value), metadata: { fromCache: false, hasPendingWrites: false } };
};
const collectionSnapshot = (ref) => {
  const prefix = ref.path.join("/") + "/";
  const docs = [...records.keys()].filter((path) => path.startsWith(prefix) && !path.slice(prefix.length).includes("/"))
    .map((path) => snapshot({ path: path.split("/") }));
  return { docs, metadata: { fromCache: false, hasPendingWrites: false } };
};
function publish(listener) {
  if (!listener.active) return;
  try {
    allowed(listener.ref);
    listener.next(listener.ref.kind === "collection" ? collectionSnapshot(listener.ref) : snapshot(listener.ref));
  } catch (error) { listener.error?.(error); }
}
function notify() { for (const listener of listeners) queueMicrotask(() => publish(listener)); }
export const initializeApp = () => ({}), getAuth = () => auth, initializeFirestore = () => ({ path: [] });
export const persistentLocalCache = () => ({}), persistentMultipleTabManager = () => ({});
export class GoogleAuthProvider { setCustomParameters() {} }
export const signInWithPopup = () => fixture.select("alice"), signInWithRedirect = signInWithPopup, reauthenticateWithPopup = async () => { throw Object.assign(new Error("fixture"), { code: "auth/popup-closed-by-user" }); };
export const signOut = () => fixture.select(null);
export function onAuthStateChanged(_, callback) { authListeners.add(callback); queueMicrotask(() => callback(auth.currentUser)); return () => authListeners.delete(callback); }
export const doc = (parent, ...parts) => {
  const path = pathOf(parent, parts.length ? parts : [crypto.randomUUID()]);
  return { path, id: path.at(-1), kind: "document" };
};
export const collection = (parent, ...parts) => ({ path: pathOf(parent, parts), kind: "collection" });
export const query = (ref) => ref, orderBy = () => ({}), limit = () => ({}), where = () => ({});
export async function getDoc(ref) { allowed(ref); return snapshot(ref); }
export const getDocFromServer = getDoc;
export async function getDocsFromServer(ref) { allowed(ref); return collectionSnapshot(ref); }
export class Timestamp {
  constructor(seconds, nanoseconds = 0) { this.seconds = seconds; this.nanoseconds = nanoseconds; }
  static fromMillis(value) { const seconds = Math.floor(value / 1000); return new Timestamp(seconds, Math.round((value - seconds * 1000) * 1000000)); }
  toMillis() { return this.seconds * 1000 + this.nanoseconds / 1000000; }
}
export function onSnapshot(ref, ...args) {
  const functions = args.filter((arg) => typeof arg === "function");
  const listener = { ref, next: functions[0], error: functions[1], active: true };
  listeners.add(listener); queueMicrotask(() => publish(listener));
  return () => { listener.active = false; listeners.delete(listener); };
}
export async function setDoc(ref, value, options = {}) {
  allowed(ref);
  const path = ref.path.join("/");
  records.set(path, structuredClone(options.merge ? { ...records.get(path), ...value } : value));
  fixture.writes.push({ path, uid: auth.currentUser.uid }); notify();
}
export const updateDoc = (ref, value) => setDoc(ref, value, { merge: true });
export async function deleteDoc(ref) { allowed(ref); records.delete(ref.path.join("/")); notify(); }
export function writeBatch() {
  const pending = [];
  return { set: (...args) => pending.push(() => setDoc(...args)), update: (...args) => pending.push(() => updateDoc(...args)),
    delete: (...args) => pending.push(() => deleteDoc(...args)), commit: async () => { for (const apply of pending) await apply(); } };
}
export async function runTransaction(_, callback) {
  const generation = authGeneration, pending = [];
  const current = () => { if (generation !== authGeneration) throw new Error("Fixture transaction account changed"); };
  const result = await callback({
    async get(ref) { current(); allowed(ref); return snapshot(ref); },
    delete(ref) { current(); allowed(ref); pending.push({ ref, remove: true }); },
    set(ref, value) { current(); allowed(ref); pending.push({ ref, value: structuredClone(value) }); },
    update(ref, value) { current(); allowed(ref); pending.push({ ref, value: structuredClone(value), merge: true }); }
  });
  current();
  for (const { ref } of pending) allowed(ref);
  const interrupted = fixture.refundFailure;
  fixture.refundFailure = null;
  const unavailable = () => Object.assign(new Error("Fixture connection interrupted"), { code: "unavailable" });
  if (interrupted === "before") throw unavailable();
  for (const { ref, value, merge, remove } of pending) {
    const path = ref.path.join("/");
    if (remove) records.delete(path);
    else records.set(path, merge ? { ...records.get(path), ...value } : value);
    fixture.writes.push({ path, uid: auth.currentUser.uid });
  }
  if (pending.length) notify();
  if (interrupted === "after") throw unavailable();
  return result;
}
export const serverTimestamp = () => Date.now(), arrayUnion = (...values) => values, arrayRemove = () => [], deleteField = () => null;
