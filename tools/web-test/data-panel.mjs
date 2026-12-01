import assert from "node:assert/strict";
import test from "node:test";
import { createDataAdapter } from "../../web/data-panel.mjs";
import { BACKUP_COLLECTIONS, createBackup } from "../../web/data-portability.mjs";

const metadata = { fromCache: false, hasPendingWrites: false };
const empty = () => Object.fromEntries(BACKUP_COLLECTIONS.map((name) => [name, []]));
function backup(items, extra = {}) {
  const scope = { uid: "alice", familyId: "family" };
  return createBackup({ scope, snapshot: { source: "server", ...scope, collections: { ...empty(), items } }, ...extra });
}
function harness(initial = {}) {
  const state = { user: { uid: "alice" }, familyId: "family", generation: 1, readHook: null, beforeTransaction: null, metadata: { ...metadata } };
  const rows = new Map(Object.entries({
    "families/family": { name: "Family", ownerUid: "alice" },
    "families/family/members/alice": { uid: "alice", status: "ACTIVE", perms: {} }, ...initial
  }));
  const reads = [], writes = [], downloads = [];
  const docSnapshot = (path) => ({ exists: () => rows.has(path), data: () => rows.get(path), metadata: state.metadata });
  const ref = (_, ...path) => ({ path: path.join("/") });
  const read = async (reference) => {
    reads.push(reference.path);
    if (state.readHook) await state.readHook(reference);
    return docSnapshot(reference.path);
  };
  class Timestamp { constructor(ms) { this.ms = ms; } toMillis() { return this.ms; } static fromMillis(ms) { return new Timestamp(ms); } }
  const adapter = createDataAdapter({
    getState: () => state,
    captureScope: () => ({ uid: state.user.uid, familyId: state.familyId, generation: state.generation }),
    assertScope: (scope) => {
      if (scope.uid !== state.user?.uid || scope.familyId !== state.familyId || scope.generation !== state.generation) {
        throw Object.assign(new Error("Account or family changed"), { code: "session-changed" });
      }
    },
    db: {}, doc: ref, collection: ref, query: (reference, ...constraints) => ({ ...reference, constraints }),
    where: (field, operator, value) => ({ field, operator, value }),
    getDocFromServer: read,
    getDocsFromServer: async (reference) => {
      reads.push(reference.path);
      if (state.readHook) await state.readHook(reference);
      let documents = [...rows].filter(([path]) => path.startsWith(reference.path + "/") && path.slice(reference.path.length + 1).indexOf("/") === -1);
      for (const constraint of reference.constraints || []) documents = documents.filter(([, data]) => constraint.value.includes(data[constraint.field]));
      return { metadata: state.metadata, docs: documents.map(([path, data]) => ({ id: path.split("/").at(-1), data: () => data })) };
    },
    runTransaction: async (_, action) => {
      if (state.beforeTransaction) await state.beforeTransaction();
      const changes = [];
      const result = await action({ get: read, set: (reference, data) => changes.push({ path: reference.path, data }) });
      for (const change of changes) { rows.set(change.path, change.data); writes.push(change); }
      return result;
    },
    Timestamp, serverTimestamp: () => "server-time", download: (file) => downloads.push(file)
  });
  return { state, rows, reads, writes, downloads, adapter, Timestamp };
}

test("export uses complete server reads and creates Android-compatible records and photo parts", async () => {
  const h = harness({
    "users/alice/items/note": { type: "note", title: "Personal", proofPhoto: "local:abcdefgh" },
    "families/family/items/memory": { type: "memory", title: "Holiday", photos: [{ id: "photo", parts: 1 }] },
    "families/family/memoryParts/photo_0": { memoryId: "memory", data: "/9j/4A==", ownerUid: "alice" },
    "users/alice/trips/private-trip": { destination: "Private trip" }
  });
  const context = h.adapter.capture(), result = await h.adapter.exportBackup(context);
  assert.equal(result.backup.app, "FamilyHub");
  assert.equal(result.backup.version, 3);
  assert.equal(result.backup.collections.items.find((row) => row.id === "note")._private, true);
  assert.equal(result.backup.collections.trips[0].id, "private-trip");
  assert.deepEqual(result.backup.memoryPhotos.photo.parts, ["/9j/4A=="]);
  assert.match(result.warnings[0], /phone-only photo/);
  assert.ok(h.reads.includes("users/alice/events") && h.reads.includes("families/family/events"));
  h.adapter.download(context, result.backup);
  assert.equal(h.downloads.length, 1);
  assert.equal(h.writes.length, 0);
});

test("native-format backups include authorized deleted trips independently of the view filter and omit denied Travel", async () => {
  const h = harness({
    "families/family": { name: "Family", ownerUid: "another-owner" },
    "families/family/members/alice": { uid: "alice", status: "ACTIVE", perms: { travel: "view" } },
    "families/family/trips/trip": { hotelDetails: "Private booking" },
    "families/family/trips/deleted": { hotelDetails: "Deleted booking", isDeleted: true },
    "users/alice/trips/mine": { destination: "Personal holiday" }
  });
  h.state.space = "personal";
  h.state.shared = { trips: [{ id: "cached", hotelDetails: "Cached shared itinerary" }] };
  const allowed = await h.adapter.exportBackup(h.adapter.capture());
  assert.equal(allowed.backup.app, "FamilyHub"); assert.equal(allowed.backup.version, 3);
  const shared = allowed.backup.collections.trips.filter((row) => !row._private);
  assert.deepEqual(shared.map((row) => row.id), ["trip", "deleted"]);
  assert.equal(shared.find((row) => row.id === "deleted").isDeleted, true, "authorized backups retain recoverable trips");
  assert.ok(allowed.backup.collections.trips.some((row) => row.id === "mine" && row._private));
  h.rows.set("families/family/members/alice", { uid: "alice", status: "ACTIVE", perms: { travel: "none" } }); h.reads.length = 0;
  const denied = await h.adapter.exportBackup(h.adapter.capture());
  assert.deepEqual(denied.backup.collections.trips.map((row) => row.id), ["mine"]);
  assert.ok(!h.reads.includes("families/family/trips"), "denied collections are not queried");
  assert.doesNotMatch(JSON.stringify(denied), /Private booking|Deleted booking|Cached shared itinerary/);
  assert.equal(h.state.shared.trips.length, 1, "retained UI caches cannot authorize a backup");
  h.rows.set("families/family/members/alice", { uid: "alice", status: "PENDING_APPROVAL", perms: { travel: "view" } });
  await assert.rejects(h.adapter.exportBackup(h.adapter.capture()), /Family access is unavailable/);
  const personal = await h.adapter.exportBackup(h.adapter.capture(), { includeShared: false });
  assert.deepEqual(personal.backup.collections.trips.map((row) => row.id), ["mine"]);
  assert.equal(h.downloads.length, 0); assert.equal(h.writes.length, 0);
});

test("a denied fresh Travel read prevents a backup instead of exporting cached itineraries", async () => {
  const h = harness({
    "families/family": { name: "Family", ownerUid: "another-owner" },
    "families/family/members/alice": { uid: "alice", status: "ACTIVE", perms: { travel: "view" } },
    "families/family/trips/trip": { hotelDetails: "Sensitive booking" }
  });
  h.state.shared = { trips: [{ id: "trip", hotelDetails: "Cached itinerary" }] };
  h.state.readHook = async ({ path }) => { if (path === "families/family/trips") throw Object.assign(new Error("Travel read denied"), { code: "permission-denied" }); };
  await assert.rejects(h.adapter.exportBackup(h.adapter.capture()), /Travel read denied/);
  assert.equal(h.downloads.length, 0); assert.equal(h.writes.length, 0);
});

test("restore rechecks the server and transactionally preserves records created after preview", async () => {
  const h = harness();
  const file = backup([{ id: "new", _private: true, type: "note", title: "Backup value" }]);
  const preview = await h.adapter.previewBackup(JSON.stringify(file), h.adapter.capture());
  assert.equal(preview.plan.additions.length, 1);
  h.state.beforeTransaction = () => { h.rows.set("users/alice/items/new", { type: "note", title: "Newer live value" }); h.state.beforeTransaction = null; };
  const result = await h.adapter.restoreBackup(preview);
  assert.equal(result.added, 0);
  assert.equal(result.alreadyPresent, 1);
  assert.equal(result.verified, true);
  assert.equal(result.missing, 0);
  assert.equal(h.rows.get("users/alice/items/new").title, "Newer live value");
  assert.equal(h.writes.length, 0);
});

test("restore writes original scoped IDs, decodes timestamps, and verifies the saved records", async () => {
  const h = harness();
  const file = backup([
    { id: "same", _private: true, type: "note", title: "Personal", updatedAt: { __ts: 123 } },
    { id: "same", _private: false, type: "note", title: "Family" }
  ]);
  const preview = await h.adapter.previewBackup(file, h.adapter.capture());
  const result = await h.adapter.restoreBackup(preview);
  assert.equal(result.added, 2);
  assert.equal(result.verified, true);
  assert.equal(result.missing, 0);
  const personal = h.rows.get("users/alice/items/same");
  assert.equal(personal.title, "Personal");
  assert.equal(personal.updatedAt.toMillis(), 123);
  assert.equal(personal._private, undefined);
  assert.equal(personal.id, undefined);
  assert.equal(h.rows.get("families/family/items/same").title, "Family");
});

test("restore never adds a record that was present at review but was deleted later", async () => {
  const h = harness({ "users/alice/items/old": { type: "note", title: "Live" } });
  const file = backup([{ id: "old", _private: true, type: "note", title: "Old backup" }, { id: "approved", _private: true, type: "note", title: "Approved" }]);
  const preview = await h.adapter.previewBackup(file, h.adapter.capture());
  h.rows.delete("users/alice/items/old");
  const result = await h.adapter.restoreBackup(preview);
  assert.equal(result.added, 1);
  assert.equal(h.rows.has("users/alice/items/old"), false);
  assert.equal(h.rows.has("users/alice/items/approved"), true);
});

test("pending writes and account changes stop backup/restore before a download or mutation", async () => {
  const h = harness();
  h.state.metadata.hasPendingWrites = true;
  await assert.rejects(h.adapter.exportBackup(h.adapter.capture()), /finish syncing/);
  h.state.metadata.hasPendingWrites = false;
  const context = h.adapter.capture();
  h.state.readHook = async () => { h.state.user = { uid: "bob" }; h.state.generation++; };
  await assert.rejects(h.adapter.exportBackup(context), /Account or family changed/);
  assert.equal(h.downloads.length, 0);
  assert.equal(h.writes.length, 0);
  const restoring = harness();
  const preview = await restoring.adapter.previewBackup(backup([{ id: "one", _private: true, type: "note" }]), restoring.adapter.capture());
  restoring.state.beforeTransaction = () => { restoring.state.user = { uid: "bob" }; restoring.state.generation++; };
  await assert.rejects(restoring.adapter.restoreBackup(preview), /Account or family changed/);
  assert.equal(restoring.writes.length, 0);
});

test("cloud photo restore preserves existing parts and checks parent references in the transaction", async () => {
  const memory = { id: "memory", _private: true, type: "memory", photos: [{ id: "photo", parts: 2 }] };
  const file = backup([memory], { memoryPhotos: { photo: { memoryId: "memory", private: true, parts: ["YWJj", "ZA=="] } } });
  const h = harness({
    "users/alice/items/memory": { type: "memory", photos: memory.photos },
    "users/alice/memoryParts/photo_0": { memoryId: "memory", data: "existing", ownerUid: "alice" }
  });
  let preview = await h.adapter.previewBackup(file, h.adapter.capture());
  let result = await h.adapter.restoreBackup(preview);
  assert.equal(result.photoPartsAdded, 1);
  assert.equal(result.missingPhotoParts, 0);
  assert.equal(h.rows.get("users/alice/memoryParts/photo_0").data, "existing");
  assert.deepEqual(h.rows.get("users/alice/memoryParts/photo_1"), { ownerUid: "alice", memoryId: "memory", data: "ZA==", at: "server-time" });
  h.rows.delete("users/alice/memoryParts/photo_1");
  preview = await h.adapter.previewBackup(file, h.adapter.capture());
  h.state.beforeTransaction = () => { h.rows.set("users/alice/items/memory", { type: "memory", photos: [] }); h.state.beforeTransaction = null; };
  result = await h.adapter.restoreBackup(preview);
  assert.equal(result.photoPartsAdded, 0);
  assert.equal(h.rows.has("users/alice/memoryParts/photo_1"), false);
  assert.equal(result.missingPhotoParts, 1);
});

test("non-admin restore includes only its own private records and export uses permitted queries", async () => {
  const h = harness({
    "families/family": { name: "Family", ownerUid: "someone-else" },
    "families/family/members/alice": { status: "ACTIVE", perms: { finance: "none" } },
    "families/family/items/card": { type: "card", title: "Hidden" },
    "families/family/items/note": { type: "note", title: "Visible" }
  });
  const exported = await h.adapter.exportBackup(h.adapter.capture());
  assert.deepEqual(exported.backup.collections.items.map((row) => row.id), ["note"]);
  assert.ok(!h.reads.includes("families/family/expenses"));
  const preview = await h.adapter.previewBackup(backup([{ id: "private", _private: true, type: "note" }, { id: "shared", type: "note" }]), h.adapter.capture());
  assert.equal(preview.plan.counts.blocked, 1);
  const result = await h.adapter.restoreBackup(preview);
  assert.equal(result.added, 1);
  assert.ok(h.rows.has("users/alice/items/private"));
  assert.ok(!h.rows.has("families/family/items/shared"));
});

test("admin access is rechecked inside each shared restore transaction", async () => {
  const h = harness();
  const preview = await h.adapter.previewBackup(backup([{ id: "shared", type: "note", _private: false }]), h.adapter.capture());
  h.state.beforeTransaction = () => { h.rows.set("families/family", { name: "Family", ownerUid: "someone-else" }); h.state.beforeTransaction = null; };
  await assert.rejects(h.adapter.restoreBackup(preview), /access or connectivity changed/);
  assert.equal(h.writes.length, 0);
  assert.ok(!h.rows.has("families/family/items/shared"));
});

test("trip exports use current server access and never fall back to retained cached trips", async () => {
  const memberPath = "families/family/members/alice";
  const h = harness({
    "families/family": { name: "Family", ownerUid: "bob" },
    [memberPath]: { uid: "alice", status: "ACTIVE", perms: { travel: "view" } },
    "families/family/trips/live": { destination: "Server trip" },
    "families/family/trips/deleted": { destination: "Deleted server trip", isDeleted: true }
  });
  h.state.space = "personal";
  h.state.shared = { trips: [{ id: "cached", destination: "Retained private itinerary" }] };
  const context = h.adapter.capture();
  const allowed = await h.adapter.exportBackup(context);
  assert.deepEqual(allowed.backup.collections.trips.map((trip) => trip.id), ["live", "deleted"],
    "the complete backup includes authorized family trips independently of the UI space filter");
  assert.equal(allowed.backup.collections.trips[1].isDeleted, true);
  assert.doesNotMatch(JSON.stringify(allowed.backup), /Retained private itinerary/);

  h.rows.set(memberPath, { uid: "alice", status: "ACTIVE", perms: { travel: "none" } });
  h.reads.length = 0;
  const revoked = await h.adapter.exportBackup(context);
  assert.deepEqual(revoked.backup.collections.trips, []);
  assert.ok(!h.reads.includes("families/family/trips"), "revoked Travel access must exclude the server query");
  assert.doesNotMatch(JSON.stringify(revoked.backup), /Server trip|Retained private itinerary/);

  h.rows.set(memberPath, { uid: "alice", status: "PENDING_APPROVAL", perms: { travel: "view" } });
  await assert.rejects(h.adapter.exportBackup(context), /Family access is unavailable/);
  h.rows.set(memberPath, { uid: "alice", status: "ACTIVE", perms: { travel: "view" } });
  h.state.readHook = (reference) => {
    if (reference.path === "families/family/trips") throw Object.assign(new Error("Server denied trips"), { code: "permission-denied" });
  };
  await assert.rejects(h.adapter.exportBackup(context), /Server denied trips/);
  assert.equal(h.downloads.length, 0, "failed reads cannot produce a cached backup download");
  assert.equal(h.state.shared.trips[0].destination, "Retained private itinerary", "the stale cache remains present for this regression");
});

test("shared restore stops when admin access is revoked after the server preview", async () => {
  const h = harness({
    "families/family": { name: "Family", ownerUid: "bob" },
    "families/family/members/alice": { uid: "alice", status: "ACTIVE", isAdmin: true, perms: {} }
  });
  const preview = await h.adapter.previewBackup(backup([
    { id: "first", type: "note", title: "First shared record" },
    { id: "second", type: "note", title: "Second shared record" }
  ]), h.adapter.capture());
  let transactions = 0;
  h.state.beforeTransaction = () => {
    if (++transactions === 2) h.rows.set("families/family/members/alice", { uid: "alice", status: "ACTIVE", isAdmin: false, perms: {} });
  };
  await assert.rejects(h.adapter.restoreBackup(preview), /Restore stopped after 1 records were added/);
  assert.equal(h.writes.length, 1, "only the write authorized before demotion may commit");
  assert.ok(h.rows.has("families/family/items/first"));
  assert.ok(!h.rows.has("families/family/items/second"), "remaining default section edit access does not authorize a shared restore");
});

test("shared photo restore rechecks current ownership and active membership inside the transaction", async () => {
  const memory = { id: "memory", type: "memory", photos: [{ id: "photo", parts: 1 }] };
  const file = backup([memory], { memoryPhotos: { photo: { memoryId: "memory", private: false, parts: ["YWJj"] } } });
  for (const revoke of ["ownership", "membership"]) {
    const h = harness({ "families/family/items/memory": { type: "memory", photos: memory.photos } });
    const preview = await h.adapter.previewBackup(file, h.adapter.capture());
    assert.equal(preview.plan.additions.length, 0);
    assert.equal(preview.plan.memoryPhotos.length, 1);
    h.state.beforeTransaction = () => {
      if (revoke === "ownership") h.rows.set("families/family", { name: "Family", ownerUid: "bob" });
      else h.rows.set("families/family/members/alice", { uid: "alice", status: "PENDING_APPROVAL", isAdmin: true });
    };
    await assert.rejects(h.adapter.restoreBackup(preview), /Restore stopped after 0 records were added/, revoke);
    assert.equal(h.writes.length, 0, revoke);
    assert.ok(!h.rows.has("families/family/memoryParts/photo_0"), revoke);
  }
});
