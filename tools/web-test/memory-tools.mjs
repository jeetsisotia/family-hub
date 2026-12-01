import assert from "node:assert/strict";
import test from "node:test";
import { MEMORY_PART_BYTES, MEMORY_MAX_BYTES, MEMORY_REACTIONS, memoryFields, memoryFingerprint, memoryPhotos, memoryAlbums,
  memoriesOnThisDay, memoryDateMillis, memoryDateInput, splitMemoryJpeg, validateMemoryPhoto, createMemoryService } from "../../web/memory-tools.mjs";

const clone = (value) => value == null ? value : structuredClone(value);
const at = memoryDateMillis;
const memory = (changes = {}) => ({ type: "memory", title: "Our holiday", album: "Goa 2026", category: "Trip", dateMillis: at("2026-01-05"), notes: "A lovely day", familyId: "home", photos: [], isDeleted: false, createdByUid: "alice", ...changes });
const jpg = (size = 20) => { const bytes = new Uint8Array(size); bytes.set([255, 216, 255, 224]); bytes[size - 2] = 255; bytes[size - 1] = 217; return bytes; };
const photo = (id = "photo_alice_01", size = 20) => ({ id, parts: splitMemoryJpeg(jpg(size)), w: 640, h: 480 });
const descriptor = (upload, by = "alice") => ({ id: upload.id, parts: upload.parts.length, w: upload.w, h: upload.h, by });
const selector = { id: "memory1", private: false }, privateSelector = { id: "memory1", private: true };
function base() {
  return {
    "families/home": { id: "home", ownerUid: "owner", name: "Family" },
    "families/home/members/alice": { uid: "alice", familyId: "home", status: "ACTIVE", role: "ADULT", isAdmin: false, perms: {} },
    "families/home/items/memory1": memory(),
    "users/alice/items/memory1": memory({ title: "Private story", familyId: "", visibility: "Only me" })
  };
}
function withPhoto(initial, upload, privateScope = false, by = "alice", memoryId = "memory1") {
  const path = privateScope ? "users/alice" : "families/home";
  initial[`${path}/items/${memoryId}`].photos.push(descriptor(upload, by));
  upload.parts.forEach((part, index) => { initial[`${path}/memoryParts/${upload.id}_${index}`] = { ownerUid: by, memoryId, data: part, at: { seconds: 1 } }; });
  return initial;
}
function harness(initial = base(), options = {}) {
  const docs = new Map(Object.entries(clone(initial))), logs = [], db = {};
  let state = { user: { uid: "alice", name: "Alice" }, familyId: "home", access: { admin: true } }, generation = 0, counter = 0, transactions = 0;
  const ref = (path) => ({ path, id: path.split("/").at(-1) });
  const metadata = (path) => ({ fromCache: options.cached?.has(path) || false, hasPendingWrites: false });
  const snap = (path) => ({ id: path.split("/").at(-1), exists: () => docs.has(path), data: () => clone(docs.get(path)), metadata: metadata(path) });
  async function read(reference, transaction) {
    logs.push({ op: "read", path: reference.path, transaction });
    if (options.denied?.has(reference.path)) throw new Error("permission-denied");
    options.onRead?.(reference.path, { docs, state, changeScope() { generation++; } });
    return snap(reference.path);
  }
  const firestore = {
    doc(first, ...parts) { return first === db ? ref(parts.join("/")) : ref(`${first.path}/generated_${++counter}`); },
    collection(_db, ...parts) { return ref(parts.join("/")); },
    query(reference, ...constraints) { return { ...reference, constraints }; },
    where: (field, operator, value) => ({ field, operator, value }),
    getDocFromServer: (reference) => read(reference),
    async getDocsFromServer(reference) {
      logs.push({ op: "query", path: reference.path, constraints: reference.constraints });
      if (options.denied?.has(reference.path)) throw new Error("permission-denied");
      const prefix = reference.path + "/";
      const rows = [...docs].filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes("/"))
        .filter(([, data]) => (reference.constraints || []).every(({ field, operator, value }) => { assert.equal(operator, "=="); return data[field] === value; }))
        .map(([path, data]) => [path, clone(data)]);
      options.afterQuery?.(docs);
      return { metadata: metadata(reference.path), docs: rows.map(([path, data]) => ({ id: path.split("/").at(-1), data: () => clone(data) })) };
    },
    async runTransaction(_db, action) {
      const number = ++transactions, changes = []; let writing = false;
      const result = await action({
        async get(reference) { assert.equal(writing, false, "all transaction reads precede writes"); return read(reference, number); },
        set(reference, data) { writing = true; changes.push({ op: "set", path: reference.path, data: clone(data), transaction: number }); },
        update(reference, data) { writing = true; changes.push({ op: "update", path: reference.path, data: clone(data), transaction: number }); },
        delete(reference) { writing = true; changes.push({ op: "delete", path: reference.path, transaction: number }); }
      });
      if (options.failCommit?.(number)) throw new Error("unavailable");
      for (const change of changes) {
        if (change.op === "delete") docs.delete(change.path);
        else if (change.op === "update") { assert.ok(docs.has(change.path)); docs.set(change.path, { ...docs.get(change.path), ...change.data }); }
        else docs.set(change.path, change.data);
      }
      logs.push(...changes); options.afterCommit?.(number, docs); return result;
    },
    serverTimestamp: () => ({ seconds: 1796126400, nanoseconds: 0 })
  };
  const captureScope = () => ({ uid: state.user?.uid, familyId: state.familyId, generation });
  const assertScope = (scope) => { if (scope.uid !== state.user?.uid || scope.familyId !== state.familyId || scope.generation !== generation) throw new Error("Session changed"); };
  const service = createMemoryService({ db, firestore, getState: () => state, captureScope, assertScope, now: () => at("2026-12-01") });
  return { ...service, docs, logs, captureScope, setState(next) { state = { ...state, ...next }; }, writes: () => logs.filter((entry) => ["set", "update", "delete"].includes(entry.op)) };
}

test("demo memory actions never read or write Firestore", async () => {
  const h = harness(); h.setState({ demo: true });
  const result = await h.execute({ kind: "create", private: true, fields: { title: "Preview memory" } });
  assert.equal(result.demo, true); assert.match(result.result, /not saved/); assert.equal(h.logs.length, 0);
});

test("native JPEG parts round-trip at 600,000 bytes and preserve the 4.5 MB/8-part limit", () => {
  const bytes = jpg(MEMORY_PART_BYTES + 17), parts = splitMemoryJpeg(bytes);
  assert.equal(parts.length, 2); assert.equal(parts[0].length, 800000); assert.equal(atob(parts[1]).length, 17);
  assert.deepEqual(Uint8Array.from(parts.map((part) => atob(part)).join(""), (character) => character.charCodeAt(0)), bytes);
  assert.equal(validateMemoryPhoto({ ...photo(), parts }).bytes, bytes.length);
  assert.throws(() => splitMemoryJpeg(jpg(MEMORY_MAX_BYTES + 1)), /4.5 MB/);
  assert.throws(() => splitMemoryJpeg(new Uint8Array([1, 2, 3, 4])), /JPEG/);
});
test("photo validation rejects oversized dimensions, path injection, missing/noncanonical parts and active formats", () => {
  for (const bad of [{ ...photo(), id: "other/parts" }, { ...photo(), w: 1281 }, { ...photo(), parts: [] },
    { ...photo(), parts: ["<svg onload=alert(1)>"] }, { ...photo(), parts: [photo().parts[0], photo().parts[0]] }, { ...photo(), parts: [btoa("not a jpeg")] }]) {
    assert.throws(() => validateMemoryPhoto(bad));
  }
  assert.throws(() => memoryPhotos({ photos: [{ id: "x", parts: 9 }] }));
});
test("dates support older family memories and albums separate identical names by privacy", () => {
  assert.equal(memoryDateInput(at("1965-02-28")), "1965-02-28"); assert.equal(memoryDateInput(at("2024-02-29")), "2024-02-29");
  assert.throws(() => at("2025-02-29"));
  const rows = [memory({ id: "one", album: "Goa", dateMillis: at("2020-12-01") }), memory({ id: "two", album: "goa", dateMillis: at("2026-12-01") }), memory({ id: "three", album: "Goa", _private: true, dateMillis: at("2022-12-01") })];
  assert.equal(memoryAlbums(rows).length, 2); assert.equal(memoryAlbums(rows)[0].count, 2);
  assert.deepEqual(memoriesOnThisDay(rows, at("2026-12-01")).map((entry) => entry.years), [4, 6]);
  assert.deepEqual(memoryAlbums([memory({ album: {} })]), []);
});
test("private create uses native fields and never queries or writes a family", async () => {
  const h = harness(); const result = await h.execute({ kind: "create", private: true, fields: memoryFields(memory()) });
  const stored = h.docs.get(`users/alice/items/${result.memory.id}`);
  assert.equal(stored.type, "memory"); assert.equal(stored.visibility, "Only me"); assert.equal(stored.familyId, "");
  assert.equal(stored.createdByUid, "alice"); assert.deepEqual(stored.photos, []);
  assert.equal(h.logs.some((entry) => entry.path.startsWith("families/")), false);
});
test("shared creation rechecks actual section access without reading a nonexistent restricted item", async () => {
  const initial = base(); initial["families/home/members/alice"].perms = { health: "none", memories: "edit" };
  const h = harness(initial); const result = await h.execute({ kind: "create", private: false, fields: memoryFields(memory()) });
  assert.equal(h.docs.get(`families/home/items/${result.memory.id}`).visibility, "Family");
  assert.equal(h.logs.filter((entry) => entry.op === "read").length, 2);
});
test("cached admin claims never authorize writes when authoritative membership is view-only, absent or malformed", async () => {
  for (const level of ["view", "none", "", "invalid"]) {
    const initial = base(); initial["families/home/members/alice"].perms = { memories: level };
    const h = harness(initial); await assert.rejects(h.execute({ kind: "create", private: false, fields: memoryFields(memory()) })); assert.equal(h.writes().length, 0);
  }
  const initial = base(); delete initial["families/home/members/alice"];
  await assert.rejects(harness(initial).execute({ kind: "delete", memory: selector }), /approved/);
});
test("metadata edits preserve photos and unknown fields while detecting another writer's changed story", async () => {
  const initial = withPhoto(base(), photo()); initial["families/home/items/memory1"].futureField = "keep me";
  const h = harness(initial), original = h.docs.get("families/home/items/memory1");
  await h.execute({ kind: "edit", memory: selector, expected: memoryFingerprint(original), fields: memoryFields({ ...original, title: "Edited title" }) });
  const updated = h.docs.get("families/home/items/memory1"); assert.equal(updated.photos.length, 1); assert.equal(updated.futureField, "keep me");
  await assert.rejects(h.execute({ kind: "edit", memory: selector, expected: memoryFingerprint(original), fields: memoryFields(original) }), /changed while/);
});
test("shared delete follows Recently deleted semantics and retains media for native restore", async () => {
  const h = harness(withPhoto(base(), photo())); await h.execute({ kind: "delete", memory: selector });
  const row = h.docs.get("families/home/items/memory1"); assert.equal(row.isDeleted, true); assert.equal(row.deletedByUid, "alice"); assert.ok(row.deletedAt);
  assert.equal(row.photos.length, 1); assert.equal(h.docs.has("families/home/memoryParts/photo_alice_01_0"), true);
});
test("upload atomically creates exact native part documents and attaches photo metadata", async () => {
  const h = harness(), upload = photo("upload_once", MEMORY_PART_BYTES + 1);
  await h.execute({ kind: "add-photo", memory: selector, photo: upload });
  assert.deepEqual(h.docs.get("families/home/items/memory1").photos, [descriptor(upload)]);
  const parts = h.writes().filter((write) => write.path.includes("memoryParts")); assert.equal(parts.length, 2);
  for (const part of parts) { assert.deepEqual(Object.keys(part.data).sort(), ["at", "data", "memoryId", "ownerUid"]); assert.equal(part.data.ownerUid, "alice"); assert.equal(part.data.memoryId, "memory1"); }
  assert.equal(new Set(h.writes().map((entry) => entry.transaction)).size, 1);
});
test("a failed photo transaction leaves no orphan parts and a retried acknowledged upload is idempotent", async () => {
  const failed = harness(base(), { failCommit: () => true }); await assert.rejects(failed.execute({ kind: "add-photo", memory: selector, photo: photo() }));
  assert.equal(failed.docs.size, Object.keys(base()).length); assert.deepEqual(failed.docs.get("families/home/items/memory1").photos, []);
  const h = harness(); const intent = { kind: "add-photo", memory: selector, photo: photo() }; await h.execute(intent);
  const count = h.writes().length, result = await h.execute(intent); assert.equal(result.alreadyRecorded, true); assert.equal(h.writes().length, count);
});
test("fresh server photo count, foreign part owners and conflicting bytes all block uploads", async () => {
  const full = base(); full["families/home/items/memory1"].photos = Array.from({ length: 12 }, (_, index) => ({ id: `photo_${index}`, parts: 1, by: "alice" }));
  await assert.rejects(harness(full).execute({ kind: "add-photo", memory: selector, photo: photo() }), /12 photos/);
  for (const conflicting of [{ ownerUid: "bob", memoryId: "memory1", data: photo().parts[0] }, { ownerUid: "alice", memoryId: "memory1", data: "wrong bytes" }, { ownerUid: "alice", memoryId: "different", data: photo().parts[0] }]) {
    const initial = base(); initial["families/home/memoryParts/photo_alice_01_0"] = conflicting; const h = harness(initial);
    await assert.rejects(h.execute({ kind: "add-photo", memory: selector, photo: photo() })); assert.equal(h.writes().length, 0);
  }
});
test("identical private and family memory/photo IDs never cross scope", async () => {
  const h = harness(); await h.execute({ kind: "add-photo", memory: privateSelector, photo: photo() });
  assert.equal(h.docs.has("users/alice/memoryParts/photo_alice_01_0"), true); assert.equal(h.docs.has("families/home/memoryParts/photo_alice_01_0"), false);
  assert.deepEqual(h.docs.get("families/home/items/memory1").photos, []);
});
test("photo removal requires uploader or admin and verifies the actual stored part owner and memory", async () => {
  const foreign = harness(withPhoto(base(), photo(), false, "bob"));
  await assert.rejects(foreign.execute({ kind: "remove-photo", memory: selector, photoId: "photo_alice_01" }), /person who added/); assert.equal(foreign.writes().length, 0);
  const misleading = withPhoto(base(), photo()); misleading["families/home/memoryParts/photo_alice_01_0"].ownerUid = "bob";
  await assert.rejects(harness(misleading).execute({ kind: "remove-photo", memory: selector, photoId: "photo_alice_01" }), /photo owner/);
  const mismatch = withPhoto(base(), photo()); mismatch["families/home/memoryParts/photo_alice_01_0"].memoryId = "elsewhere";
  mismatch["families/home/members/alice"].isAdmin = true;
  await assert.rejects(harness(mismatch).execute({ kind: "remove-photo", memory: selector, photoId: "photo_alice_01" }), /different memory/);
});
test("admin photo removal and uploader removal atomically update metadata and delete only referenced parts", async () => {
  const initial = withPhoto(base(), photo(), false, "bob"); initial["families/home/members/alice"].isAdmin = true;
  initial["families/home/memoryParts/unrelated_0"] = { ownerUid: "bob", memoryId: "other", data: "keep" };
  const h = harness(initial); await h.execute({ kind: "remove-photo", memory: selector, photoId: "photo_alice_01" });
  assert.deepEqual(h.docs.get("families/home/items/memory1").photos, []); assert.equal(h.docs.has("families/home/memoryParts/photo_alice_01_0"), false);
  assert.equal(h.docs.has("families/home/memoryParts/unrelated_0"), true); assert.equal(new Set(h.writes().map((entry) => entry.transaction)).size, 1);
});
test("private deletion removes one photo per transaction before deleting the record", async () => {
  const initial = withPhoto(withPhoto(base(), photo("one"), true), photo("two"), true), h = harness(initial);
  await h.execute({ kind: "delete", memory: privateSelector });
  assert.equal(h.docs.has("users/alice/items/memory1"), false); assert.equal(h.docs.has("users/alice/memoryParts/one_0"), false); assert.equal(h.docs.has("users/alice/memoryParts/two_0"), false);
  assert.equal(h.docs.has("families/home/items/memory1"), true); assert.equal(new Set(h.writes().map((entry) => entry.transaction)).size, 3);
  assert.equal(h.writes().at(-1).path, "users/alice/items/memory1");
});
test("private deletion preserves a concurrently added photo and reports completed partial work", async () => {
  const initial = withPhoto(base(), photo("one"), true);
  const h = harness(initial, { afterCommit(count, docs) { if (count === 1) docs.get("users/alice/items/memory1").photos.push({ id: "new_photo", parts: 1, by: "alice" }); } });
  const result = await h.execute({ kind: "delete", memory: privateSelector }); assert.equal(result.partial, true); assert.match(result.result, /new photo was added/);
  assert.equal(h.docs.has("users/alice/items/memory1"), true); assert.equal(h.docs.get("users/alice/items/memory1").photos[0].id, "new_photo");
});
test("shared view access permits native comments and stable comment IDs make retries safe", async () => {
  const initial = base(); initial["families/home/members/alice"].perms = { memories: "view" };
  const h = harness(initial), intent = { kind: "comment", memory: selector, text: " Lovely day! ", operationId: "comment_0001" };
  await h.execute(intent); const note = h.docs.get("families/home/memoryNotes/web_comment_0001");
  assert.deepEqual(Object.keys(note).sort(), ["at", "clientAt", "kind", "memoryId", "name", "text", "uid"]); assert.equal(note.text, "Lovely day!"); assert.equal(note.uid, "alice");
  assert.equal((await h.execute(intent)).alreadyRecorded, true);
  await assert.rejects(h.execute({ ...intent, text: "different" }), /already used/);
  await assert.rejects(h.execute({ ...intent, operationId: "comment_0002", text: "x".repeat(501) }), /500/);
});
test("private memories never read or create shared comments and reactions", async () => {
  const h = harness();
  for (const intent of [{ kind: "comment", text: "private text", operationId: "comment_private" }, { kind: "reaction", emoji: "❤️", expectedCurrent: "" }, { kind: "delete-note", noteId: "x" }]) {
    await assert.rejects(h.execute({ ...intent, memory: privateSelector }), /Private memories/);
  }
  await assert.rejects(h.loadNotes(privateSelector), /Private memories/); assert.equal(h.logs.length, 0);
});
test("reactions use native per-person IDs, stable desired state and stale-device protection", async () => {
  assert.deepEqual(MEMORY_REACTIONS, ["❤️", "😂", "😮", "🎉", "🙏"]);
  const h = harness(), intent = { kind: "reaction", memory: selector, emoji: "❤️", expectedCurrent: "" };
  await h.execute(intent); const path = "families/home/memoryNotes/memory1_alice_r";
  assert.equal(h.docs.get(path).kind, "reaction"); assert.equal((await h.execute(intent)).alreadyRecorded, true);
  await assert.rejects(h.execute({ ...intent, emoji: "😂" }), /changed on another device/);
  await h.execute({ ...intent, emoji: "", expectedCurrent: "❤️" }); assert.equal(h.docs.has(path), false);
  await assert.rejects(h.execute({ ...intent, emoji: "<img>" }), /available reactions/);
});
test("comment deletion is author/admin-only and cannot remove another memory's note", async () => {
  const initial = base(); initial["families/home/memoryNotes/bob_note"] = { memoryId: "memory1", uid: "bob", kind: "comment", text: "Hello" };
  const h = harness(initial); await assert.rejects(h.execute({ kind: "delete-note", memory: selector, noteId: "bob_note" }), /author or a family admin/);
  h.docs.get("families/home/members/alice").isAdmin = true; await h.execute({ kind: "delete-note", memory: selector, noteId: "bob_note" }); assert.equal(h.docs.has("families/home/memoryNotes/bob_note"), false);
  h.docs.set("families/home/memoryNotes/other", { memoryId: "other_memory", uid: "alice", kind: "comment", text: "Do not delete" });
  await assert.rejects(h.execute({ kind: "delete-note", memory: selector, noteId: "other" }), /different memory/);
});
test("scope changes, denied reads, mismatched identity and cache-only data fail closed", async () => {
  const stale = harness(base(), { onRead(path, ctx) { if (path === "families/home") ctx.changeScope(); } });
  await assert.rejects(stale.execute({ kind: "add-photo", memory: selector, photo: photo() }), /Session changed/); assert.equal(stale.writes().length, 0);
  const denied = harness(base(), { denied: new Set(["families/home/items/memory1"]) }); await assert.rejects(denied.execute({ kind: "delete", memory: selector }), /permission-denied/);
  const cached = harness(base(), { cached: new Set(["families/home/members/alice"]) }); await assert.rejects(cached.execute({ kind: "delete", memory: selector }), /server has not confirmed/);
  const mismatch = base(); mismatch["families/home/items/memory1"].familyId = "other"; await assert.rejects(harness(mismatch).execute({ kind: "delete", memory: selector }), /different family/);
  const signedOut = harness(); signedOut.setState({ user: null }); await assert.rejects(signedOut.execute({ kind: "delete", memory: selector }), /Sign in/);
});
test("album rename/ungroup uses typed queries and preserves the other scope, photos and stories", async () => {
  const initial = withPhoto(base(), photo()); initial["families/home/items/memory2"] = memory({ album: "goa 2026", title: "Second" });
  initial["families/home/items/other"] = memory({ album: "Different" });
  const h = harness(initial); await h.execute({ kind: "album", private: false, album: "Goa 2026", nextAlbum: "Our travels" });
  assert.equal(h.docs.get("families/home/items/memory1").album, "Our travels"); assert.equal(h.docs.get("families/home/items/memory2").album, "Our travels");
  assert.equal(h.docs.get("users/alice/items/memory1").album, "Goa 2026"); assert.equal(h.docs.get("families/home/items/other").album, "Different");
  assert.deepEqual(h.logs.find((entry) => entry.op === "query").constraints, [{ field: "type", operator: "==", value: "memory" }]);
  await h.execute({ kind: "album", private: false, album: "Our travels", nextAlbum: "" });
  const row = h.docs.get("families/home/items/memory1"); assert.equal(row.album, ""); assert.equal(row.photos.length, 1); assert.equal(row.notes, "A lovely day");
});
test("album updates skip moved records and report partial progress if a later batch fails", async () => {
  const h = harness(base(), { afterQuery(docs) { docs.get("families/home/items/memory1").album = "Changed elsewhere"; } });
  const result = await h.execute({ kind: "album", private: false, album: "Goa 2026", nextAlbum: "New album" });
  assert.match(result.result, /1 changed entries were skipped/); assert.equal(h.docs.get("families/home/items/memory1").album, "Changed elsewhere");
  const initial = base(); for (let index = 2; index <= 26; index++) initial[`families/home/items/memory${index}`] = memory();
  const partial = harness(initial, { failCommit: (count) => count > 1 }); const outcome = await partial.execute({ kind: "album", private: false, album: "Goa 2026", nextAlbum: "New album" });
  assert.equal(outcome.partial, true); assert.match(outcome.result, /Updated 25 memories/);
});
test("notes reads verify membership/source, scope the query to one memory and reject cache-only data", async () => {
  const initial = base(); initial["families/home/memoryNotes/c1"] = { memoryId: "memory1", uid: "bob", name: "Bob", kind: "comment", text: "One", clientAt: 10 };
  initial["families/home/memoryNotes/c2"] = { memoryId: "different", uid: "bob", kind: "comment", text: "Other" };
  initial["families/home/memoryNotes/fake_reaction"] = { memoryId: "memory1", uid: "bob", kind: "reaction", text: "❤️" };
  const h = harness(initial), notes = await h.loadNotes(selector); assert.deepEqual(notes.map((note) => note.id), ["c1"]);
  assert.deepEqual(h.logs.find((entry) => entry.op === "query").constraints, [{ field: "memoryId", operator: "==", value: "memory1" }]);
  await assert.rejects(harness(initial, { cached: new Set(["families/home/memoryNotes"]) }).loadNotes(selector), /server to confirm/);
});
