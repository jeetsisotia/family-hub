import assert from "node:assert/strict";
import test from "node:test";
import { RECYCLE_COLLECTIONS, isRecoverable, recycleToken, recycleKey, deletedRows, restorePermission, createRecycleService } from "../../web/recycle-tools.mjs";

const copy = (value) => value == null ? value : structuredClone(value);
const tombstone = (extra = {}) => ({ title: "Deleted entry", isDeleted: true, deletedAt: 1000, deletedByUid: "alice", updatedAt: 1000, ...extra });
const base = () => ({
  "families/home": { id: "home", ownerUid: "owner" },
  "families/home/members/alice": { uid: "alice", familyId: "home", status: "ACTIVE", isAdmin: false, perms: {} },
  "families/home/items/note": tombstone({ type: "note", familyId: "home" }),
  "users/alice/items/note": tombstone({ type: "note", title: "My deleted note" })
});
function harness(initial = base(), options = {}) {
  const docs = new Map(Object.entries(copy(initial))), log = [], db = {};
  let state = { user: { uid: "alice", name: "Alice" }, familyId: "home", access: { admin: true } }, generation = 0;
  const reference = (path) => ({ path });
  const metadata = (path) => ({ fromCache: options.cached?.has(path) || false, hasPendingWrites: false });
  async function read(ref) {
    log.push({ op: "read", path: ref.path }); if (options.denied?.has(ref.path)) throw new Error("permission-denied");
    options.onRead?.(ref.path, { docs, changeScope() { generation++; } });
    return { exists: () => docs.has(ref.path), data: () => copy(docs.get(ref.path)), metadata: metadata(ref.path) };
  }
  const sdk = {
    doc: (_, ...path) => reference(path.join("/")), collection: (_, ...path) => reference(path.join("/")),
    query: (ref, ...constraints) => ({ ...ref, constraints }), where: (field, operator, value) => ({ field, operator, value }),
    getDocFromServer: read,
    async getDocsFromServer(ref) {
      log.push({ op: "query", path: ref.path, constraints: ref.constraints }); if (options.denied?.has(ref.path)) throw new Error("permission-denied");
      const prefix = ref.path + "/"; let entries = [...docs].filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes("/"));
      for (const constraint of ref.constraints || []) { assert.equal(constraint.operator, "in"); entries = entries.filter(([, row]) => constraint.value.includes(row[constraint.field])); }
      return { metadata: metadata(ref.path), docs: entries.map(([path, data]) => ({ id: path.split("/").at(-1), data: () => copy(data) })) };
    },
    async runTransaction(_, action) {
      const changes = []; let writing = false;
      const result = await action({
        get(ref) { assert.equal(writing, false, "every read must precede writes"); return read(ref); },
        update(ref, data) { writing = true; changes.push({ op: "update", path: ref.path, data }); },
        set() { throw new Error("Restore must never create missing records"); }, delete() { throw new Error("Restore must never delete records"); }
      });
      for (const entry of changes) {
        const row = docs.get(entry.path); assert.ok(row);
        for (const [key, value] of Object.entries(entry.data)) { if (value?.deleteField === true) delete row[key]; else row[key] = value; }
      }
      log.push(...changes); return result;
    },
    deleteField: () => ({ deleteField: true })
  };
  const captureScope = () => ({ uid: state.user.uid, familyId: state.familyId, generation });
  const assertScope = (scope) => { if (scope.uid !== state.user.uid || scope.familyId !== state.familyId || scope.generation !== generation) throw new Error("Account changed"); };
  const service = createRecycleService({ db, firestore: sdk, getState: () => state, captureScope, assertScope, now: () => 2000 });
  return { ...service, docs, log, captureScope, setState(next) { state = { ...state, ...next }; }, writes: () => log.filter((entry) => entry.op === "update") };
}
const selected = (h, collection = "items", id = "note", privateScope = false) => ({ collection, id, private: privateScope,
  token: recycleToken(h.docs.get(`${privateScope ? "users/alice" : "families/home"}/${collection}/${id}`)) });

test("native recycle list includes five collections and excludes skipped/moved entries", () => {
  assert.deepEqual(RECYCLE_COLLECTIONS, ["items", "events", "expenses", "tasks", "trips"]);
  assert.equal(isRecoverable(tombstone()), true); assert.equal(isRecoverable(tombstone({ skipped: true })), false);
  assert.equal(isRecoverable(tombstone({ movedToPrivate: true })), false); assert.equal(isRecoverable({ isDeleted: false }), false);
  const rows = deletedRows("items", [{ id: "one", ...tombstone() }, { id: "skip", ...tombstone({ skipped: true }) }], true);
  assert.equal(rows.length, 1); assert.equal(rows[0].canRestore, true);
});
test("private/family and collection ID collisions remain separate", () => {
  const row = { id: "same", collection: "items", private: true };
  assert.notEqual(recycleKey(row), recycleKey({ ...row, private: false })); assert.notEqual(recycleKey(row), recycleKey({ ...row, collection: "expenses" }));
});
test("member section edit access, active admin and private-owner permissions mirror native rules", () => {
  const member = { active: true, admin: false, perms: { finance: "view", health: "none" } };
  assert.equal(restorePermission("expenses", {}, member), false); assert.equal(restorePermission("items", { type: "health" }, member), false);
  assert.equal(restorePermission("items", { type: "note" }, member), true); assert.equal(restorePermission("trips", {}, member), true);
  assert.equal(restorePermission("items", { type: "unknown" }, member), false);
  assert.equal(restorePermission("items", { type: "unknown" }, { ...member, perms: { finance: "view" } }), true);
  assert.equal(restorePermission("items", {}, { ...member, admin: true }), true);
  assert.equal(restorePermission("expenses", {}, { private: true }), true);
  assert.equal(restorePermission("items", {}, { ...member, active: false, admin: true }), false);
});
test("server loading includes tombstones from all five private/family collections and excludes protected markers", async () => {
  const initial = base();
  for (const col of RECYCLE_COLLECTIONS.filter((col) => col !== "items")) { initial[`families/home/${col}/deleted`] = tombstone(); initial[`users/alice/${col}/deleted`] = tombstone(); }
  initial["families/home/items/skip"] = tombstone({ type: "subscription", skipped: true }); initial["users/alice/items/moved"] = tombstone({ movedToPrivate: true });
  const h = harness(initial), result = await h.load(); assert.equal(result.rows.length, 10); assert.deepEqual(result.errors, []);
  assert.equal(h.log.filter((entry) => entry.op === "query").length, 10); assert.equal(h.writes().length, 0);
});
test("restricted family loading uses type-filtered chunks and skips denied section collections", async () => {
  const initial = base(); initial["families/home/members/alice"].perms = { health: "none", finance: "none" };
  initial["families/home/items/health"] = tombstone({ type: "health" });
  const h = harness(initial), result = await h.load(); assert.equal(result.rows.some((row) => row.id === "health"), false);
  const sharedQueries = h.log.filter((entry) => entry.op === "query" && entry.path.startsWith("families/"));
  assert.equal(sharedQueries.some((entry) => entry.path.endsWith("/expenses")), false);
  for (const entry of sharedQueries.filter((entry) => entry.path.endsWith("/items"))) { assert.ok(entry.constraints[0].value.length <= 30); assert.equal(entry.constraints[0].value.includes("health"), false); }
});
test("failed family verification and failed individual reads never reuse stale records or pretend completeness", async () => {
  const h = harness(base(), { denied: new Set(["families/home", "users/alice/tasks"]) }), result = await h.load();
  assert.equal(result.rows.every((row) => row.private), true); assert.equal(result.errors.length, 2);
  assert.equal(h.log.some((entry) => entry.op === "query" && entry.path.startsWith("families/")), false);
});
test("pending/removed family members can still read their own recycle bin without family record access", async () => {
  for (const status of ["PENDING_APPROVAL", null]) {
    const initial = base(); if (status) initial["families/home/members/alice"].status = status; else delete initial["families/home/members/alice"];
    const h = harness(initial), result = await h.load(); assert.equal(result.rows.length, 1); assert.equal(result.rows[0].private, true);
    assert.equal(h.log.some((entry) => entry.path === "families/home"), false);
  }
});
test("restore changes only deletion/audit fields and preserves exact financial meaning and unknown data", async () => {
  const initial = base(); initial["families/home/expenses/payment"] = tombstone({ type: "CARD_PAYMENT", amountInr: 987.65, accountId: "a", cardId: "c", isPaid: true, notExpense: true, future: { keep: "yes" } });
  const h = harness(initial); await h.restore(selected(h, "expenses", "payment")); const row = h.docs.get("families/home/expenses/payment");
  assert.equal(row.isDeleted, false); assert.equal("deletedAt" in row, false); assert.equal("deletedByUid" in row, false);
  assert.equal(row.amountInr, 987.65); assert.equal(row.type, "CARD_PAYMENT"); assert.equal(row.accountId, "a"); assert.equal(row.cardId, "c");
  assert.equal(row.isPaid, true); assert.equal(row.notExpense, true); assert.deepEqual(row.future, { keep: "yes" }); assert.equal(row.updatedByUid, "alice");
});
test("private restore touches only current-account path and never the same family ID", async () => {
  const h = harness(); await h.restore(selected(h, "items", "note", true));
  assert.equal(h.docs.get("users/alice/items/note").isDeleted, false); assert.equal(h.docs.get("families/home/items/note").isDeleted, true);
  assert.equal(h.log.some((entry) => entry.path.startsWith("families/")), false);
});
test("fresh permission downgrade and forged OWNER role defeat cached admin claims", async () => {
  const initial = base(); Object.assign(initial["families/home/members/alice"], { role: "OWNER", perms: { tasks: "view" } });
  const h = harness(initial); await assert.rejects(h.restore(selected(h)), /edit access/); assert.equal(h.writes().length, 0);
  h.docs.get("families/home/members/alice").isAdmin = true; await h.restore(selected(h)); assert.equal(h.docs.get("families/home/items/note").isDeleted, false);
});
test("already restored records are no-ops, and missing records are never recreated", async () => {
  const h = harness(), preview = selected(h); await h.restore(preview); const count = h.writes().length;
  assert.equal((await h.restore(preview)).alreadyRestored, true); assert.equal(h.writes().length, count);
  h.docs.delete("families/home/items/note"); await assert.rejects(h.restore(preview), /permanently removed/); assert.equal(h.docs.has("families/home/items/note"), false);
});
test("a record deleted again or changed since preview requires a new review", async () => {
  const h = harness(), preview = selected(h); h.docs.get("families/home/items/note").deletedAt = 1500;
  await assert.rejects(h.restore(preview), /changed after the preview/); assert.equal(h.writes().length, 0);
});
test("skipped occurrences and moved-to-private rows cannot be resurrected even with a forged selector", async () => {
  for (const field of ["skipped", "movedToPrivate"]) {
    const initial = base(); initial["families/home/items/note"][field] = true; const h = harness(initial);
    await assert.rejects(h.restore(selected(h)), /cannot be restored here/); assert.equal(h.writes().length, 0);
  }
});
test("cross-family body identities, unsafe IDs, wrong collections and stale scope fail closed", async () => {
  const mismatch = base(); mismatch["families/home/items/note"].familyId = "other"; const h = harness(mismatch);
  await assert.rejects(h.restore(selected(h)), /different family/);
  await assert.rejects(h.restore({ ...selected(h), id: "../other" }), /identity is invalid/);
  await assert.rejects(h.restore({ ...selected(h), collection: "users" }), /supported/);
  const stale = harness(base(), { onRead(path, ctx) { if (path === "families/home") ctx.changeScope(); } });
  await assert.rejects(stale.restore(selected(stale)), /Account changed/); assert.equal(stale.writes().length, 0);
});
test("cache-only sources, denied reads and demo mode cannot restore records", async () => {
  const cached = harness(base(), { cached: new Set(["families/home/items/note"]) }); await assert.rejects(cached.restore(selected(cached)), /server has not confirmed/);
  const denied = harness(base(), { denied: new Set(["families/home/members/alice"]) }); await assert.rejects(denied.restore(selected(denied)), /permission-denied/);
  const demo = harness(); demo.setState({ demo: true }); await assert.rejects(demo.restore(selected(demo)), /Sign in/);
  assert.equal(cached.writes().length + denied.writes().length + demo.writes().length, 0);
});
