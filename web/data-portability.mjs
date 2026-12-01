/**
 * Android-compatible backups and additive restore plans. This module never reads or writes Firebase.
 * The format is defined in Android's DataToolsScreen.kt (app: FamilyHub, version: 3).
 *
 * Callers must bind scope to the current account/session, fetch every collection from the server,
 * and recheck that session after each await. A restore plan is a preview, not permission to overwrite:
 * execute each operation in a transaction that reads the destination and creates it only if missing.
 */
export const BACKUP_APP = "FamilyHub";
export const BACKUP_VERSION = 3;
export const BACKUP_COLLECTIONS = Object.freeze(["items", "events", "expenses", "tasks", "trips"]);
export const ITEM_TYPES_BY_SECTION = Object.freeze(Object.fromEntries(Object.entries({
  finance: ["subscription", "loan", "account", "card", "debit_card", "policy", "goal", "challenge", "category", "settle", "budget_limit", "merchant_rule"],
  calendar: ["birthday"],
  tasks: ["reminder", "chore", "note", "habit", "meal", "meeting_note", "project", "flashcard"],
  documents: ["document", "knowledge"],
  health: ["health", "medicine", "vital", "food", "workout", "period"],
  home: ["vault", "maintenance", "vehicle", "property", "place", "product", "order"],
  family: ["staff", "emergency", "notice", "pet", "school", "decision"],
  memories: ["memory"],
  travel: [],
  chat: []
}).map(([section, types]) => [section, Object.freeze(types)])));
export const COLLECTION_SECTIONS = Object.freeze({ expenses: "finance", events: "calendar", tasks: "tasks", trips: "travel" });

const itemSections = new Map(Object.entries(ITEM_TYPES_BY_SECTION).flatMap(([section, types]) => types.map((type) => [type, section])));
const forbiddenKeys = new Set(["__proto__", "prototype", "constructor"]);
const MAX_FILE_BYTES = 100 * 1024 * 1024;
const MAX_RECORDS = 100000;
const MAX_DEPTH = 24;
const MAX_PART_CHARS = 850000; // memoryParts limit in firestore.rules; Android normally uses 800000.
const MIN_TIMESTAMP = -62135596800000;
const MAX_TIMESTAMP = 253402300799999;

export class BackupValidationError extends Error {
  constructor(message, path = "backup") {
    super(`${message} (${path})`);
    this.name = "BackupValidationError";
    this.path = path;
  }
}

function requireValue(ok, message, path) {
  if (!ok) throw new BackupValidationError(message, path);
}
function plainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === null || Object.getPrototypeOf(Object.getPrototypeOf(value)) === null);
}
function id(value, path, optional = false) {
  if (optional && (value === "" || value === undefined)) return "";
  requireValue(typeof value === "string" && value.length > 0 && !/[\/\u0000-\u001f]/.test(value) &&
    value !== "." && value !== ".." && !/^__.*__$/.test(value) && new TextEncoder().encode(value).length <= 1500,
  "Invalid document ID", path);
  return value;
}
function timestamp(value, path) {
  requireValue(Number.isSafeInteger(value) && value >= MIN_TIMESTAMP && value <= MAX_TIMESTAMP, "Invalid timestamp", path);
  return value;
}
function scopeValue(scope) {
  requireValue(plainObject(scope), "An account scope is required", "scope");
  return { uid: id(scope.uid, "scope.uid"), familyId: id(scope.familyId, "scope.familyId", true) };
}
function scopedKey(collection, record) {
  return JSON.stringify([collection, record._private === true, record.id]);
}
function recordPath(scope, collection, record) {
  return record._private === true ? ["users", scope.uid, collection, record.id] : ["families", scope.familyId, collection, record.id];
}

/** Converts Firebase Timestamp instances to the exact {__ts: milliseconds} marker Android uses. */
export function encodeBackupValue(value, path = "value", depth = 0, ancestors = new Set()) {
  requireValue(depth <= MAX_DEPTH, "The backup is nested too deeply", path);
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    requireValue(Number.isFinite(value), "Numbers must be finite", path);
    return value;
  }
  requireValue(typeof value === "object" && value !== null, "Unsupported backup value", path);
  requireValue(!ancestors.has(value), "Circular backup data", path);
  if (value instanceof Date) return { __ts: timestamp(value.getTime(), path) };
  if (!plainObject(value) && typeof value.toMillis === "function") {
    return { __ts: timestamp(Math.floor(value.toMillis()), path) };
  }
  ancestors.add(value);
  try {
    if (Array.isArray(value)) return value.map((entry, index) => encodeBackupValue(entry, `${path}[${index}]`, depth + 1, ancestors));
    requireValue(plainObject(value), "Unsupported backup object", path);
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      requireValue(!forbiddenKeys.has(key), "Unsafe object key", `${path}.${key}`);
      out[key] = encodeBackupValue(entry, `${path}.${key}`, depth + 1, ancestors);
    }
    if (Object.keys(out).length === 1 && Object.hasOwn(out, "__ts")) timestamp(out.__ts, path);
    return out;
  } finally {
    ancestors.delete(value);
  }
}

/** Supply Firebase Timestamp.fromMillis before writing; markers must never be stored as plain maps. */
export function decodeBackupValue(value, timestampFromMillis) {
  const clean = encodeBackupValue(value);
  function decode(entry) {
    if (entry === null || typeof entry !== "object") return entry;
    if (Array.isArray(entry)) return entry.map(decode);
    if (Object.keys(entry).length === 1 && Object.hasOwn(entry, "__ts")) {
      requireValue(typeof timestampFromMillis === "function", "A timestamp decoder is required", "timestampFromMillis");
      return timestampFromMillis(entry.__ts);
    }
    return Object.fromEntries(Object.entries(entry).map(([key, nested]) => [key, decode(nested)]));
  }
  return decode(clean);
}

export function sectionForRecord(collection, type) {
  requireValue(BACKUP_COLLECTIONS.includes(collection), "Unsupported collection", "collection");
  return collection === "items" ? itemSections.get(type) || null : COLLECTION_SECTIONS[collection];
}

/** Mirrors Permissions.kt: private reads are owner-only; restricted shared items use <=30 type values. */
export function buildBackupReadPlan(scope, { admin = false, perms = {}, includeShared = true, includePrivate = true } = {}) {
  const target = scopeValue(scope), reads = [];
  const visible = (section) => admin || perms[section] !== "none";
  if (includePrivate) for (const collection of BACKUP_COLLECTIONS) {
    reads.push({ collection, private: true, path: ["users", target.uid, collection], types: null });
  }
  if (!includeShared || !target.familyId) return reads;
  for (const collection of BACKUP_COLLECTIONS) {
    const path = ["families", target.familyId, collection];
    if (collection !== "items") {
      if (visible(COLLECTION_SECTIONS[collection])) reads.push({ collection, private: false, path, types: null });
    } else if (!admin && Object.values(perms).includes("none")) {
      const allowed = Object.entries(ITEM_TYPES_BY_SECTION).filter(([section]) => visible(section)).flatMap(([, types]) => types);
      for (let index = 0; index < allowed.length; index += 30) {
        reads.push({ collection, private: false, path, types: allowed.slice(index, index + 30) });
      }
    } else reads.push({ collection, private: false, path, types: null });
  }
  return reads;
}

function collectionsValue(value, { complete = false, familyId = "", verifyFamily = true } = {}) {
  requireValue(plainObject(value), "Collections must be an object", "collections");
  for (const collection of Object.keys(value)) requireValue(BACKUP_COLLECTIONS.includes(collection), "Unsupported collection", `collections.${collection}`);
  let count = 0;
  const out = {}, seen = new Set();
  for (const collection of BACKUP_COLLECTIONS) {
    const rows = value[collection] ?? (complete ? undefined : []);
    requireValue(Array.isArray(rows), "Every collection must be an array", `collections.${collection}`);
    count += rows.length;
    requireValue(count <= MAX_RECORDS, "This backup has too many records", "collections");
    out[collection] = rows.map((entry, index) => {
      const path = `collections.${collection}[${index}]`;
      requireValue(plainObject(entry), "Records must be objects", path);
      const record = encodeBackupValue(entry, path);
      id(record.id, `${path}.id`);
      requireValue(!Object.hasOwn(record, "_private") || typeof record._private === "boolean", "Record privacy must be true or false", `${path}._private`);
      requireValue(!Object.hasOwn(record, "type") || typeof record.type === "string", "Record type must be text", `${path}.type`);
      requireValue(!verifyFamily || record._private === true || !record.familyId || record.familyId === familyId, "Record belongs to a different family", `${path}.familyId`);
      const key = scopedKey(collection, record);
      requireValue(!seen.has(key), "Duplicate record ID in the same scope", `${path}.id`);
      seen.add(key);
      return record;
    });
  }
  return out;
}

function checkedSnapshot(scope, snapshot) {
  requireValue(plainObject(snapshot) && snapshot.source === "server" && snapshot.fromCache !== true && snapshot.hasPendingWrites !== true,
    "Read every collection from the server after pending changes finish", "snapshot");
  requireValue(snapshot.uid === scope.uid && snapshot.familyId === scope.familyId, "The account or family changed; read the server again", "snapshot.scope");
  const collections = collectionsValue(snapshot.collections, { complete: true, familyId: scope.familyId });
  requireValue(scope.familyId || Object.values(collections).every((records) => records.every((record) => record._private === true)),
    "Shared records require an active family", "snapshot.scope");
  return collections;
}

function base64(value, path, maxLength = 16000000) {
  requireValue(typeof value === "string" && value.length > 0 && value.length <= maxLength &&
    value.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value),
  "Invalid photo data", path);
  return value;
}

/** Validates without evaluating file content; unknown record fields are preserved for Android parity. */
export function parseBackup(input) {
  let raw = input;
  if (typeof input === "string") {
    requireValue(new TextEncoder().encode(input).length <= MAX_FILE_BYTES, "The backup file is too large", "backup");
    try { raw = JSON.parse(input); } catch { throw new BackupValidationError("The file is not valid JSON"); }
  }
  requireValue(plainObject(raw), "The backup must be an object", "backup");
  const data = encodeBackupValue(raw, "backup");
  requireValue(data.app === BACKUP_APP, "This is not a Sarah AI backup file", "app");
  const version = data.version ?? 1;
  requireValue(Number.isInteger(version) && version >= 1 && version <= BACKUP_VERSION, "Unsupported backup version; update the app first", "version");
  const familyId = id(data.familyId, "familyId", true), byUid = id(data.byUid, "byUid", true);
  requireValue(data.familyName === undefined || typeof data.familyName === "string", "Invalid family name", "familyName");
  const createdAt = data.createdAt ?? 0;
  timestamp(createdAt, "createdAt");
  const collections = collectionsValue(data.collections, { familyId, verifyFamily: !!familyId });
  const photos = data.photos ?? {}, memoryPhotos = data.memoryPhotos ?? {};
  requireValue(plainObject(photos), "Photos must be an object", "photos");
  for (const [ref, photo] of Object.entries(photos)) {
    requireValue(/^local:[A-Za-z0-9-]{8,64}$/.test(ref), "Invalid phone photo reference", `photos.${ref}`);
    base64(photo, `photos.${ref}`);
  }
  requireValue(plainObject(memoryPhotos), "Memory photos must be an object", "memoryPhotos");
  const memoryRecords = new Map(collections.items.filter((record) => record.type === "memory").map((record) => [scopedKey("items", record), record]));
  for (const [photoId, photo] of Object.entries(memoryPhotos)) {
    id(photoId, "memoryPhotos.photoId");
    id(`${photoId}_0`, "memoryPhotos.partId");
    requireValue(plainObject(photo), "Invalid memory photo", `memoryPhotos.${photoId}`);
    id(photo.memoryId, `memoryPhotos.${photoId}.memoryId`);
    requireValue(typeof photo.private === "boolean", "Photo privacy must be true or false", `memoryPhotos.${photoId}.private`);
    requireValue(Array.isArray(photo.parts) && photo.parts.length >= 1 && photo.parts.length <= 8, "A memory photo must have 1 to 8 parts", `memoryPhotos.${photoId}.parts`);
    photo.parts.forEach((part, index) => base64(part, `memoryPhotos.${photoId}.parts[${index}]`, MAX_PART_CHARS));
    const memory = memoryRecords.get(scopedKey("items", { id: photo.memoryId, _private: photo.private }));
    const metadata = Array.isArray(memory?.photos) ? memory.photos.find((entry) => entry?.id === photoId) : null;
    requireValue(metadata && (metadata.parts ?? 1) === photo.parts.length, "Photo parts do not match a memory in this backup", `memoryPhotos.${photoId}`);
  }
  return { app: BACKUP_APP, version, createdAt, familyId, familyName: data.familyName ?? "", byUid, collections, photos, memoryPhotos };
}

/** A snapshot includes {source:"server", uid, familyId, collections:{all five collections}}. */
export function createBackup({ scope, snapshot, familyName = "", photos = {}, memoryPhotos = {}, createdAt = Date.now() }) {
  const target = scopeValue(scope);
  const collections = checkedSnapshot(target, snapshot);
  return parseBackup({ app: BACKUP_APP, version: BACKUP_VERSION, createdAt, familyId: target.familyId,
    familyName, byUid: target.uid, collections, photos, memoryPhotos });
}

/**
 * Produces scoped create-only operations. Existing records (including tombstones) are never changed.
 * Shared restore requires an admin. Missing/foreign provenance is readable but never silently imported.
 * Photos stored only on Android remain in the file; callers must explain that limitation to the user.
 */
export function planRestore(input, { scope, snapshot, admin = false }) {
  const backup = parseBackup(input), target = scopeValue(scope), current = checkedSnapshot(target, snapshot);
  const existing = new Map(BACKUP_COLLECTIONS.flatMap((collection) => current[collection].map((record) => [scopedKey(collection, record), record])));
  const additions = [], skipped = [], allowed = new Map();
  function blocked(record) {
    if (record._private === true) return !backup.byUid ? "account-unverified" : backup.byUid !== target.uid ? "account-mismatch" : null;
    if (!backup.familyId) return "family-unverified";
    if (backup.familyId !== target.familyId) return "family-mismatch";
    return admin ? null : "admin-required";
  }
  for (const collection of BACKUP_COLLECTIONS) for (const record of backup.collections[collection]) {
    const key = scopedKey(collection, record), reason = blocked(record);
    if (reason) {
      skipped.push({ collection, id: record.id, private: record._private === true, reason });
      continue;
    }
    const live = existing.get(key);
    allowed.set(key, live || record);
    if (live) {
      skipped.push({ collection, id: record.id, private: record._private === true, reason: "already-exists" });
      continue;
    }
    const { id: recordId, _private, ...data } = record;
    additions.push({ operation: "create", precondition: "missing", collection, id: recordId, private: _private === true,
      path: recordPath(target, collection, record), data });
  }
  const memoryPhotos = [], skippedPhotos = [];
  for (const [photoId, photo] of Object.entries(backup.memoryPhotos)) {
    const record = allowed.get(scopedKey("items", { id: photo.memoryId, _private: photo.private }));
    const metadata = Array.isArray(record?.photos) ? record.photos.find((entry) => entry?.id === photoId) : null;
    if (!metadata || (metadata.parts ?? 1) !== photo.parts.length || record.type !== "memory") {
      skippedPhotos.push({ id: photoId, reason: record ? "no-longer-referenced" : "record-not-allowed" });
      continue;
    }
    // These are separate candidates: the executor must server-read every part, preserve existing parts,
    // and use a server timestamp for `at`. No missing-collection assumption is made by this planner.
    memoryPhotos.push({ id: photoId, memoryId: photo.memoryId, private: photo.private, parts: photo.parts.map((data, index) => ({
      operation: "create", precondition: "missing", path: recordPath(target, "memoryParts", { id: `${photoId}_${index}`, _private: photo.private }),
      data: { ownerUid: target.uid, memoryId: photo.memoryId, data }, serverTimestampFields: ["at"]
    })) });
  }
  return {
    scope: target, additions, skipped, memoryPhotos, skippedPhotos,
    localPhotos: Object.keys(backup.photos),
    warnings: Object.keys(backup.photos).length ? ["Phone-only receipt and payment photos stay in the backup file. Restore them with the Android app."] : [],
    counts: { total: additions.length + skipped.length, add: additions.length,
      private: additions.filter((record) => record.private).length, shared: additions.filter((record) => !record.private).length,
      existing: skipped.filter((record) => record.reason === "already-exists").length,
      blocked: skipped.filter((record) => record.reason !== "already-exists").length }
  };
}

/** Verify the actual server result in the same account/family before reporting a restore as complete. */
export function missingAfterRestore(plan, snapshot) {
  const target = scopeValue(plan.scope), current = checkedSnapshot(target, snapshot);
  const existing = new Set(BACKUP_COLLECTIONS.flatMap((collection) => current[collection].map((record) => scopedKey(collection, record))));
  return plan.additions.filter((entry) => !existing.has(scopedKey(entry.collection, { id: entry.id, _private: entry.private })));
}
