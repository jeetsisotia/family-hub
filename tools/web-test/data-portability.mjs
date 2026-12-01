import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  BACKUP_COLLECTIONS, ITEM_TYPES_BY_SECTION, COLLECTION_SECTIONS, BackupValidationError,
  buildBackupReadPlan, sectionForRecord, encodeBackupValue, decodeBackupValue,
  createBackup, parseBackup, planRestore, missingAfterRestore
} from "../../web/data-portability.mjs";

const scope = { uid: "alice", familyId: "family-a" };
const empty = () => Object.fromEntries(BACKUP_COLLECTIONS.map((collection) => [collection, []]));
const snapshot = (collections = {}, owner = scope) => ({ source: "server", ...owner, collections: { ...empty(), ...collections } });
const backup = (collections = {}, extra = {}) => createBackup({ scope, snapshot: snapshot(collections), familyName: "Our family", createdAt: 1700000000000, ...extra });
const plan = (file, options = {}) => planRestore(file, { scope, snapshot: snapshot(), admin: true, ...options });
const record = (id, isPrivate = false, extra = {}) => ({ id, _private: isPrivate, type: "note", title: id, ...extra });

test("version 3 exports have the Android envelope and preserve unknown fields and tombstones", () => {
  const rows = { items: [record("private", true, { futureField: { steps: ["one", null] } }), record("deleted", false, { isDeleted: true, deletedAt: 17 })],
    events: [{ id: "event", title: "Appointment" }], expenses: [{ id: "expense", amountInr: 123.45 }],
    tasks: [{ id: "task", type: "SHOPPING", isCompleted: true }], trips: [{ id: "trip", destination: "Jaipur" }] };
  const file = backup(rows);
  assert.equal(file.app, "FamilyHub");
  assert.equal(file.version, 3);
  assert.equal(file.byUid, "alice");
  assert.equal(file.familyId, "family-a");
  assert.deepEqual(file.collections, { ...empty(), ...rows });
  assert.deepEqual(parseBackup(JSON.stringify(file)), file);
  file.collections.items[0].futureField.steps.push("two");
  assert.deepEqual(rows.items[0].futureField.steps, ["one", null], "export must not mutate live records");
});

test("Firestore timestamps round-trip through Android's marker at every nesting level", () => {
  class Timestamp { constructor(ms) { this.ms = ms; } toMillis() { return this.ms; } }
  const source = { at: new Timestamp(1700000000123.5), nested: [{ at: new Timestamp(-1) }], ordinary: { __ts: 2, label: "not a timestamp" } };
  const encoded = encodeBackupValue(source);
  assert.deepEqual(encoded, { at: { __ts: 1700000000123 }, nested: [{ at: { __ts: -1 } }], ordinary: source.ordinary });
  assert.throws(() => decodeBackupValue(encoded), /timestamp decoder/);
  const decoded = decodeBackupValue(encoded, (ms) => new Timestamp(ms));
  assert.equal(decoded.at.toMillis(), 1700000000123);
  assert.equal(decoded.nested[0].at.toMillis(), -1);
  assert.deepEqual(decoded.ordinary, source.ordinary);
  for (const ms of [NaN, Infinity, 0.5, 253402300800000]) assert.throws(() => encodeBackupValue({ __ts: ms }), BackupValidationError);
});

test("backup and restore reject stale, incomplete, cached, pending, or differently scoped reads", () => {
  const file = backup();
  for (const invalid of [
    { ...snapshot(), source: "cache" }, { ...snapshot(), fromCache: true }, { ...snapshot(), hasPendingWrites: true },
    { ...snapshot(), uid: "bob" }, { ...snapshot(), familyId: "family-b" },
    { ...snapshot(), collections: { items: [] } }
  ]) {
    assert.throws(() => createBackup({ scope, snapshot: invalid }), BackupValidationError);
    assert.throws(() => plan(file, { snapshot: invalid }), BackupValidationError);
  }
});

test("restore creates only missing scoped IDs and strips transient fields without changing content", () => {
  const file = backup({ items: [record("same", true), record("same"), record("deleted", false), record("new", true, { createdByUid: "alice", updatedAt: { __ts: 12 } })] });
  const current = snapshot({ items: [record("same", false, { title: "Newer title" }), record("deleted", false, { isDeleted: true })] });
  const result = plan(file, { snapshot: current });
  assert.deepEqual(result.additions.map((entry) => entry.path.join("/")), ["users/alice/items/same", "users/alice/items/new"]);
  assert.deepEqual(result.counts, { total: 4, add: 2, private: 2, shared: 0, existing: 2, blocked: 0 });
  assert.equal(result.additions[1].data.id, undefined);
  assert.equal(result.additions[1].data._private, undefined);
  assert.deepEqual(result.additions[1].data.updatedAt, { __ts: 12 });
  assert.ok(result.additions.every((entry) => entry.operation === "create" && entry.precondition === "missing"));
  assert.equal(current.collections.items[0].title, "Newer title");
  assert.equal(current.collections.items[1].isDeleted, true);
});

test("account and family provenance prevents silent imports into a different destination", () => {
  const file = backup({ items: [record("personal", true), record("shared")] });
  let target = { uid: "bob", familyId: "family-a" };
  let result = planRestore(file, { scope: target, snapshot: snapshot({}, target), admin: true });
  assert.equal(result.additions.length, 1);
  assert.equal(result.skipped[0].reason, "account-mismatch");
  assert.equal(result.additions[0].path.join("/"), "families/family-a/items/shared");
  target = { uid: "alice", familyId: "family-b" };
  result = planRestore(file, { scope: target, snapshot: snapshot({}, target), admin: true });
  assert.equal(result.additions[0].path.join("/"), "users/alice/items/personal");
  assert.equal(result.skipped[0].reason, "family-mismatch");
  result = plan(file, { admin: false });
  assert.equal(result.counts.private, 1);
  assert.equal(result.skipped[0].reason, "admin-required");
});

test("legacy backups remain readable while unverifiable record destinations stay blocked", () => {
  const legacy = parseBackup({ app: "FamilyHub", collections: { items: [record("private", true), record("shared", false, { familyId: "old-family" })] } });
  assert.equal(legacy.version, 1);
  assert.equal(legacy.createdAt, 0);
  assert.deepEqual(legacy.collections.trips, []);
  const result = plan(legacy);
  assert.equal(result.additions.length, 0);
  assert.deepEqual(result.skipped.map((entry) => entry.reason), ["account-unverified", "family-unverified"]);
});

test("validation rejects malformed payloads, path injection, duplicates and unsafe objects", () => {
  for (const value of ["not json", "null", "[]", '{"app":"Other","collections":{}}']) assert.throws(() => parseBackup(value), BackupValidationError);
  for (const value of [4, 0, "3"]) assert.throws(() => parseBackup({ ...backup(), version: value }), BackupValidationError);
  for (const invalid of ["a/b", "..", ".", "", "__system__", "x\u0000y"]) {
    assert.throws(() => backup({ items: [record(invalid)] }), BackupValidationError);
  }
  assert.throws(() => backup({ items: [record("one"), record("one")] }), /Duplicate/);
  assert.throws(() => backup({ items: [{ ...record("one"), _private: "true" }] }), /privacy/);
  assert.throws(() => backup({ items: [{ ...record("one"), type: { wrong: true } }] }), /type must be text/);
  assert.throws(() => backup({ items: [record("one", false, { familyId: "another-family" })] }), /different family/);
  assert.throws(() => parseBackup({ ...backup(), collections: { members: [] } }), /Unsupported collection/);
  assert.throws(() => parseBackup('{"app":"FamilyHub","collections":{"items":[{"id":"a","__proto__":{"polluted":true}}]}}'), /Unsafe object key/);
  assert.equal({}.polluted, undefined);
  const cyclic = {}; cyclic.self = cyclic;
  assert.throws(() => encodeBackupValue(cyclic), /Circular/);
  assert.throws(() => encodeBackupValue({ value: undefined }), /Unsupported/);
  const personal = { uid: "alice", familyId: "" };
  assert.throws(() => createBackup({ scope: personal, snapshot: snapshot({ items: [record("shared")] }, personal) }), /active family/);
  assert.equal(createBackup({ scope: personal, snapshot: snapshot({ items: [record("private", true)] }, personal) }).byUid, "alice");
});

test("restricted member reads skip denied collections and split permitted item types into valid queries", () => {
  const reads = buildBackupReadPlan(scope, { perms: { finance: "none", health: "none", tasks: "view" } });
  assert.equal(reads.filter((entry) => entry.private).length, 5);
  assert.ok(!reads.some((entry) => !entry.private && entry.collection === "expenses"));
  const items = reads.filter((entry) => !entry.private && entry.collection === "items");
  assert.ok(items.length >= 1);
  assert.ok(items.every((entry) => entry.types.length >= 1 && entry.types.length <= 30));
  const types = items.flatMap((entry) => entry.types);
  assert.ok(types.includes("note") && types.includes("memory"));
  assert.ok(!types.includes("card") && !types.includes("medicine"));
  assert.equal(new Set(types).size, types.length);
  const admin = buildBackupReadPlan(scope, { admin: true, perms: { finance: "none" } });
  assert.equal(admin.length, 10);
  assert.ok(admin.every((entry) => entry.types === null));
  assert.equal(buildBackupReadPlan({ uid: "alice", familyId: "" }).length, 5);
  assert.equal(buildBackupReadPlan(scope, { includePrivate: false, includeShared: false }).length, 0);
});

test("the portable section/type catalog stays aligned with Android permissions", () => {
  const android = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/family/Permissions.kt", import.meta.url), "utf8");
  const sections = [...android.matchAll(/Section\("([^"]+)", "[^"]+", (listOf\(([^)]*)\)|emptyList\(\))(?:, listOf\(([^)]*)\))?\)/g)];
  assert.equal(sections.length, Object.keys(ITEM_TYPES_BY_SECTION).length);
  for (const [, section, , values = "", collections = ""] of sections) {
    const types = [...values.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(ITEM_TYPES_BY_SECTION[section], types);
    for (const type of types) assert.equal(sectionForRecord("items", type), section);
    for (const [, collection] of collections.matchAll(/"([^"]+)"/g)) assert.equal(COLLECTION_SECTIONS[collection], section);
  }
  assert.equal(sectionForRecord("items", "future-type"), null, "unknown data must survive a full admin/owner backup");
});

function photoBackup(isPrivate = false) {
  return backup({ items: [record("memory", isPrivate, { type: "memory", photos: [{ id: "photo", parts: 2, w: 10, h: 10 }] })] }, {
    photos: { "local:abcdefgh": "YWJj" },
    memoryPhotos: { photo: { memoryId: "memory", private: isPrivate, parts: ["YWJj", "ZA=="] } }
  });
}

test("cloud photo planning preserves scope, references, per-part create checks, and Android-only photo notice", () => {
  const file = photoBackup(true), result = plan(file);
  assert.equal(result.memoryPhotos.length, 1);
  assert.deepEqual(result.memoryPhotos[0].parts.map((entry) => entry.path.join("/")), ["users/alice/memoryParts/photo_0", "users/alice/memoryParts/photo_1"]);
  assert.ok(result.memoryPhotos[0].parts.every((entry) => entry.precondition === "missing" && entry.data.ownerUid === "alice"));
  assert.deepEqual(result.memoryPhotos[0].parts[0].serverTimestampFields, ["at"]);
  assert.deepEqual(result.localPhotos, ["local:abcdefgh"]);
  assert.match(result.warnings[0], /Android app/);
  const current = snapshot({ items: [record("memory", true, { type: "memory", photos: [] })] });
  const changed = plan(file, { snapshot: current });
  assert.equal(changed.memoryPhotos.length, 0);
  assert.equal(changed.skippedPhotos[0].reason, "no-longer-referenced");
  const other = { uid: "bob", familyId: "family-a" };
  const denied = planRestore(file, { scope: other, snapshot: snapshot({}, other), admin: true });
  assert.equal(denied.memoryPhotos.length, 0);
  assert.equal(denied.skippedPhotos[0].reason, "record-not-allowed");
});

test("photo bytes must match a scoped memory and stay within Firestore's part contract", () => {
  assert.equal(parseBackup({ ...photoBackup(), memoryPhotos: { photo: { memoryId: "memory", private: false, parts: ["AAAA".repeat(200000), "ZA=="] } } }).memoryPhotos.photo.parts[0].length, 800000);
  for (const change of [
    { memoryId: "wrong", private: false, parts: ["YWJj", "ZA=="] },
    { memoryId: "memory", private: true, parts: ["YWJj", "ZA=="] },
    { memoryId: "memory", private: false, parts: ["bad data", "ZA=="] },
    { memoryId: "memory", private: false, parts: ["YWJj"] },
    { memoryId: "memory", private: false, parts: Array(9).fill("YWJj") },
    { memoryId: "memory", private: false, parts: ["AAAA".repeat(212501), "ZA=="] }
  ]) assert.throws(() => parseBackup({ ...photoBackup(), memoryPhotos: { photo: change } }), BackupValidationError);
  assert.throws(() => parseBackup({ ...photoBackup(), photos: { "local:../../escape": "YWJj" } }), BackupValidationError);
});

test("server verification cannot confuse equal shared/private IDs or a new account", () => {
  const result = plan(backup({ items: [record("same"), record("same", true)] }));
  const after = snapshot({ items: [record("same")] });
  assert.deepEqual(missingAfterRestore(result, after).map((entry) => entry.path.join("/")), ["users/alice/items/same"]);
  assert.deepEqual(missingAfterRestore(result, snapshot({ items: [record("same"), record("same", true)] })), []);
  assert.throws(() => missingAfterRestore(result, snapshot({}, { uid: "bob", familyId: "family-a" })), /account or family changed/);
});
