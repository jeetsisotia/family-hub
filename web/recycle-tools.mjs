import { BACKUP_COLLECTIONS, buildBackupReadPlan, sectionForRecord } from "./data-portability.mjs";

/** Restore-only Recently deleted, matching DataToolsScreen and restoreScoped. */
export const RECYCLE_COLLECTIONS = BACKUP_COLLECTIONS;
const fail = (message) => { throw new Error(message); };
const object = (value) => value && typeof value === "object" && !Array.isArray(value);
const identifier = (value, label = "Record") => {
  if (typeof value !== "string" || !value || /[\/\u0000-\u001f]/.test(value) || value === "." || value === ".." || /^__.*__$/.test(value) || new TextEncoder().encode(value).length > 1500) fail(`${label} identity is invalid.`);
  return value;
};
export function recycleDate(value) {
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (object(value) && Number.isFinite(value.seconds)) return value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1e6);
  return Number.isFinite(value) ? value : null;
}
export function isRecoverable(record) { return object(record) && record.isDeleted === true && record.skipped !== true && record.movedToPrivate !== true; }
export function recycleToken(record) {
  return JSON.stringify([record.type || "", record.isDeleted === true, recycleDate(record.deletedAt), record.deletedByUid || "", recycleDate(record.updatedAt), record.skipped === true, record.movedToPrivate === true]);
}
export const recycleKey = (row) => JSON.stringify([row.collection, row.private === true, row.id]);
export function recycleSelector(row) {
  if (!RECYCLE_COLLECTIONS.includes(row.collection) || typeof row.private !== "boolean") fail("Choose a supported deleted record and its privacy scope.");
  return { collection: row.collection, id: identifier(row.id), private: row.private, token: row.token };
}
export function restorePermission(collection, record, access) {
  if (!RECYCLE_COLLECTIONS.includes(collection)) return false;
  if (access?.private === true) return true;
  if (access?.active !== true) return false;
  if (access.admin === true) return true;
  const perms = access.perms;
  if (!object(perms)) return false;
  const section = sectionForRecord(collection, record.type);
  if (section === null) return !Object.values(perms).includes("none");
  return (Object.hasOwn(perms, section) ? perms[section] : "edit") === "edit";
}
export function deletedRows(collection, records, privateScope, access = {}) {
  if (!RECYCLE_COLLECTIONS.includes(collection)) fail("Unsupported deleted-record collection.");
  return records.filter(isRecoverable).map((record) => ({ collection, id: identifier(record.id), private: privateScope,
    token: recycleToken(record), record, canRestore: restorePermission(collection, record, privateScope ? { private: true } : access) }));
}
function snapshotData(snapshot) {
  if (!snapshot || typeof snapshot.exists !== "function" || typeof snapshot.data !== "function" || snapshot.metadata?.fromCache || snapshot.metadata?.hasPendingWrites) fail("The server has not confirmed this record. Try again when online.");
  if (!snapshot.exists()) return null;
  const data = snapshot.data(); if (!object(data)) fail("The server returned an unreadable record.");
  return data;
}

/**
 * SDK: doc, collection, query, where, getDocFromServer, getDocsFromServer,
 * runTransaction, deleteField. State: {user:{uid,name},familyId,demo?}.
 * load returns {rows,errors,access,checkedAt}. A partial read is visible, never
 * silently presented as an empty complete recycle bin. restore accepts one
 * {collection,id,private,token} from that server-confirmed preview.
 */
export function createRecycleService({ db, firestore, getState, captureScope, assertScope, now = () => Date.now() }) {
  const { doc, collection, query, where, getDocFromServer, getDocsFromServer, runTransaction, deleteField } = firestore || {};
  if (![doc, collection, query, where, getDocFromServer, getDocsFromServer, runTransaction, deleteField, getState, captureScope, assertScope].every((entry) => typeof entry === "function")) fail("Recently deleted requires server reads, transactions and session adapters.");
  const ref = (...path) => doc(db, ...path);
  function actor(scope) {
    assertScope(scope); const state = getState();
    if (!state.user?.uid || state.demo) fail("Sign in to restore your records.");
    const current = { uid: identifier(state.user.uid, "Account"), familyId: state.familyId || "", name: String(state.user.name || state.user.displayName || "").slice(0, 160) };
    if ((scope?.session?.uid && scope.session.uid !== current.uid) || (scope?.uid && scope.uid !== current.uid)) fail("The signed-in account changed.");
    if (current.familyId) identifier(current.familyId, "Family");
    return current;
  }
  function check(scope, current) { const next = actor(scope); if (next.uid !== current.uid || next.familyId !== current.familyId) fail("Your account or family changed. Refresh Recently deleted."); }
  async function authority(read, current) {
    if (!current.familyId) return { active: false, admin: false, perms: {} };
    const member = await read(ref("families", current.familyId, "members", current.uid));
    if (!member) return { active: false, admin: false, perms: {} };
    if ((member.uid && member.uid !== current.uid) || (member.familyId && member.familyId !== current.familyId)) fail("Your family member identity is inconsistent.");
    if (member.status !== "ACTIVE") return { active: false, admin: false, perms: {} };
    const family = await read(ref("families", current.familyId));
    if (!family || (family.id && family.id !== current.familyId) || !family.ownerUid) fail("The family could not be verified.");
    const perms = member.perms ?? {}; if (!object(perms)) fail("The server returned invalid section permissions.");
    return { active: true, admin: family.ownerUid === current.uid || member.isAdmin === true, perms };
  }
  async function load(scope = captureScope()) {
    const current = actor(scope), errors = []; let access = { active: false, admin: false, perms: {} };
    try { access = await authority(async (reference) => snapshotData(await getDocFromServer(reference)), current); }
    catch (error) { check(scope, current); errors.push(`Family access could not be checked: ${error.message}`); }
    check(scope, current);
    const plan = buildBackupReadPlan(current, { admin: access.admin, perms: access.perms, includeShared: access.active, includePrivate: true });
    const responses = await Promise.allSettled(plan.map(async (entry) => {
      const source = collection(db, ...entry.path), snapshot = await getDocsFromServer(entry.types ? query(source, where("type", "in", entry.types)) : source);
      check(scope, current);
      if (snapshot.metadata?.fromCache || snapshot.metadata?.hasPendingWrites || !Array.isArray(snapshot.docs)) fail("Waiting for server confirmation.");
      const records = snapshot.docs.map((snapshot) => ({ ...snapshot.data(), id: snapshot.id }));
      for (const record of records) if (!entry.private && record.familyId && record.familyId !== current.familyId) fail("A record has a different family identity.");
      return deletedRows(entry.collection, records, entry.private, access);
    }));
    check(scope, current); const rows = [];
    responses.forEach((response, index) => {
      if (response.status === "fulfilled") rows.push(...response.value);
      else errors.push(`${plan[index].private ? "Only me" : "Family"} ${plan[index].collection}: ${response.reason?.message || "Could not refresh."}`);
    });
    return { rows: [...new Map(rows.map((row) => [recycleKey(row), row])).values()].sort((left, right) => (recycleDate(right.record.deletedAt) || 0) - (recycleDate(left.record.deletedAt) || 0)), errors, access, checkedAt: now() };
  }
  async function restore(input, scope = captureScope()) {
    const current = actor(scope), selected = recycleSelector(input);
    if (typeof selected.token !== "string" || selected.token.length > 10000) fail("Refresh Recently deleted before restoring this record.");
    if (!selected.private && !current.familyId) fail("Choose the family this record belongs to.");
    const source = ref(...(selected.private ? ["users", current.uid] : ["families", current.familyId]), selected.collection, selected.id);
    return runTransaction(db, async (transaction) => {
      const read = async (reference) => snapshotData(await transaction.get(reference));
      const [record, access] = await Promise.all([read(source), selected.private ? { private: true } : authority(read, current)]);
      if (!record) fail("This record was permanently removed and cannot be restored here.");
      if (record.id && record.id !== selected.id) fail("The record identity changed. Refresh the list.");
      if (!selected.private && record.familyId && record.familyId !== current.familyId) fail("This record belongs to a different family.");
      if (!restorePermission(selected.collection, record, access)) fail("You need edit access to this shared section to restore the record.");
      if (record.skipped === true || record.movedToPrivate === true) fail("Skipped occurrences and records moved to private space cannot be restored here.");
      if (record.isDeleted !== true) return { result: "This record is already restored.", alreadyRestored: true };
      if (recycleToken(record) !== selected.token) fail("This deleted record changed after the preview. Refresh and review it before restoring.");
      check(scope, current);
      transaction.update(source, { isDeleted: false, deletedAt: deleteField(), deletedByUid: deleteField(), skipped: deleteField(),
        updatedAt: now(), updatedByUid: current.uid, updatedByName: current.name });
      return { result: selected.private ? "Record restored to Only me." : "Record restored to this family." };
    });
  }
  return Object.freeze({ load, restore });
}
