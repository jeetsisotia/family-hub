import {
  BACKUP_COLLECTIONS, buildBackupReadPlan, createBackup, parseBackup,
  planRestore, decodeBackupValue, missingAfterRestore
} from "./data-portability.mjs";
import { attachmentPartCount } from "./session-security.mjs";

/** Firebase functions are injected so the complete backup/restore path is testable without real data. */
export function createDataAdapter({ getState, captureScope, assertScope, db, doc, collection, query, where,
  getDocsFromServer, getDocFromServer, runTransaction, Timestamp, serverTimestamp, demo = false, download = downloadJson }) {
  const checkServer = (snapshot) => {
    if (snapshot.metadata?.fromCache !== false || snapshot.metadata?.hasPendingWrites === true) {
      throw new Error("Wait for your changes to finish syncing, then try again online.");
    }
    return snapshot;
  };
  function capture() {
    if (demo) throw new Error("Sign in to back up or restore your records.");
    const token = captureScope(), state = getState();
    if (!state.user?.uid) throw new Error("Sign in to use backup and restore.");
    const context = { token, scope: { uid: state.user.uid, familyId: state.familyId || "" } };
    assert(context);
    return context;
  }
  function assert(context) {
    assertScope(context.token);
    const state = getState();
    if (state.user?.uid !== context.scope.uid || (state.familyId || "") !== context.scope.familyId) {
      const error = new Error("The account or family changed. Start again in the selected account.");
      error.code = "session-changed";
      throw error;
    }
  }
  const isCurrent = (context) => { try { assert(context); return true; } catch { return false; } };
  async function readDoc(context, path) {
    assert(context);
    const snapshot = checkServer(await getDocFromServer(doc(db, ...path)));
    assert(context);
    return snapshot;
  }
  async function readSnapshot(context, includeShared = true) {
    assert(context);
    const { uid, familyId } = context.scope;
    let admin = false, perms = {}, familyName = "";
    includeShared = includeShared && !!familyId;
    if (includeShared) {
      const memberSnapshot = await readDoc(context, ["families", familyId, "members", uid]);
      const member = memberSnapshot.exists() ? memberSnapshot.data() : null;
      if (member?.status !== "ACTIVE") throw new Error("Family access is unavailable. Choose a personal backup or wait for approval.");
      const familySnapshot = await readDoc(context, ["families", familyId]);
      if (!familySnapshot.exists()) throw new Error("This family is no longer available.");
      const family = familySnapshot.data();
      familyName = family.name || "";
      admin = family.ownerUid === uid || member.isAdmin === true;
      perms = member.perms && typeof member.perms === "object" && !Array.isArray(member.perms) ? member.perms : {};
    }
    const collections = Object.fromEntries(BACKUP_COLLECTIONS.map((name) => [name, []]));
    const reads = buildBackupReadPlan(context.scope, { admin, perms, includeShared });
    const results = await Promise.all(reads.map(async (read) => {
      assert(context);
      const ref = collection(db, ...read.path);
      const snapshot = checkServer(await getDocsFromServer(read.types ? query(ref, where("type", "in", read.types)) : ref));
      assert(context);
      return { read, rows: snapshot.docs.map((row) => ({ ...row.data(), id: row.id, _private: read.private })) };
    }));
    assert(context);
    for (const { read, rows } of results) collections[read.collection].push(...rows);
    return { snapshot: { source: "server", ...context.scope, collections }, admin, familyName };
  }
  async function exportBackup(context, { includeShared = true } = {}) {
    const fresh = await readSnapshot(context, includeShared), memoryPhotos = {}, localRefs = new Set();
    for (const records of Object.values(fresh.snapshot.collections)) for (const record of records) {
      Object.values(record).filter((value) => typeof value === "string" && value.startsWith("local:")).forEach((ref) => localRefs.add(ref));
      if (record.type !== "memory") continue;
      for (const photo of Array.isArray(record.photos) ? record.photos : []) {
        const count = attachmentPartCount(photo);
        if (memoryPhotos[photo.id]) throw new Error("Two memories reference the same photo ID. Resolve the duplicate before exporting.");
        const parent = record._private ? ["users", context.scope.uid] : ["families", context.scope.familyId];
        const parts = await Promise.all(Array.from({ length: count }, async (_, index) => {
          const snapshot = await readDoc(context, [...parent, "memoryParts", `${photo.id}_${index}`]);
          const part = snapshot.exists() ? snapshot.data() : null;
          if (!part || part.memoryId !== record.id || typeof part.data !== "string" || !part.data) {
            throw new Error("A memory photo is incomplete on the server. The backup was not downloaded.");
          }
          return part.data;
        }));
        memoryPhotos[photo.id] = { memoryId: record.id, private: record._private === true, parts };
      }
    }
    assert(context);
    const backup = createBackup({ scope: context.scope, snapshot: fresh.snapshot, familyName: fresh.familyName, memoryPhotos });
    const warnings = localRefs.size ? [`${localRefs.size} phone-only photo file${localRefs.size === 1 ? " is" : "s are"} on Android. Use Android backup to include those files.`] : [];
    return { backup, warnings };
  }
  const needsFamily = (backup, scope) => backup.familyId === scope.familyId && BACKUP_COLLECTIONS.some((name) => backup.collections[name].some((record) => record._private !== true));
  async function requireSharedRestoreAuthority(transaction, context) {
    assert(context);
    const { uid, familyId } = context.scope;
    const [memberSnapshot, familySnapshot] = await Promise.all([
      transaction.get(doc(db, "families", familyId, "members", uid)),
      transaction.get(doc(db, "families", familyId))
    ]);
    assert(context);
    checkServer(memberSnapshot); checkServer(familySnapshot);
    const member = memberSnapshot.exists() ? memberSnapshot.data() : null;
    const family = familySnapshot.exists() ? familySnapshot.data() : null;
    if (member?.status !== "ACTIVE" || !family || (family.ownerUid !== uid && member.isAdmin !== true)) {
      throw Object.assign(new Error("Shared restore requires current family manager access."), { code: "permission-denied" });
    }
  }
  async function previewBackup(text, context) {
    const backup = parseBackup(text);
    const fresh = await readSnapshot(context, needsFamily(backup, context.scope));
    assert(context);
    return { context, backup, plan: planRestore(backup, { scope: context.scope, snapshot: fresh.snapshot, admin: fresh.admin }) };
  }
  async function restoreBackup(preview, progress = () => {}) {
    const { context } = preview;
    assert(context);
    const backup = parseBackup(preview.backup);
    const fresh = await readSnapshot(context, needsFamily(backup, context.scope));
    const latest = planRestore(backup, { scope: context.scope, snapshot: fresh.snapshot, admin: fresh.admin });
    const approved = new Set(preview.plan.additions.map((entry) => entry.path.join("/")));
    const approvedPhotos = new Set(preview.plan.memoryPhotos.map((photo) => JSON.stringify([photo.id, photo.private])));
    // A record deleted after the preview is not an extra, unreviewed restore candidate.
    const plan = { ...latest, additions: latest.additions.filter((entry) => approved.has(entry.path.join("/"))),
      memoryPhotos: latest.memoryPhotos.filter((photo) => approvedPhotos.has(JSON.stringify([photo.id, photo.private]))) };
    let added = 0, alreadyPresent = latest.skipped.filter((entry) => entry.reason === "already-exists" && approved.has(
      [...(entry.private ? ["users", context.scope.uid] : ["families", context.scope.familyId]), entry.collection, entry.id].join("/"))).length,
      photoPartsAdded = 0, failed = 0;
    const total = plan.additions.length + plan.memoryPhotos.reduce((sum, photo) => sum + photo.parts.length, 0);
    let finished = 0;
    const step = () => { assert(context); progress({ finished: ++finished, total }); };
    const failure = (error) => {
      assert(context);
      if (["permission-denied", "unavailable", "unauthenticated"].includes(error.code)) {
        throw new Error(`Restore stopped after ${added} records were added because access or connectivity changed. Choose the backup again to safely retry missing entries.`);
      }
      failed++;
    };
    for (const entry of plan.additions) {
      try {
        const created = await runTransaction(db, async (transaction) => {
          assert(context);
          if (!entry.private) await requireSharedRestoreAuthority(transaction, context);
          const ref = doc(db, ...entry.path), existing = await transaction.get(ref);
          assert(context);
          if (existing.exists()) return false;
          transaction.set(ref, decodeBackupValue(entry.data, (ms) => Timestamp.fromMillis(ms)));
          return true;
        });
        assert(context);
        if (created) added++; else alreadyPresent++;
      } catch (error) { failure(error); }
      step();
    }
    for (const photo of plan.memoryPhotos) for (const part of photo.parts) {
      try {
        const parent = photo.private ? ["users", context.scope.uid] : ["families", context.scope.familyId];
        const created = await runTransaction(db, async (transaction) => {
          assert(context);
          if (!photo.private) await requireSharedRestoreAuthority(transaction, context);
          const ref = doc(db, ...part.path);
          const [memory, existing] = await Promise.all([
            transaction.get(doc(db, ...parent, "items", photo.memoryId)), transaction.get(ref)
          ]);
          assert(context);
          const metadata = memory.exists() && memory.data().type === "memory" && Array.isArray(memory.data().photos)
            ? memory.data().photos.find((entry) => entry.id === photo.id && (entry.parts ?? 1) === photo.parts.length) : null;
          if (!metadata || existing.exists()) return false;
          transaction.set(ref, { ...part.data, at: serverTimestamp() });
          return true;
        });
        assert(context);
        if (created) photoPartsAdded++;
      } catch (error) { failure(error); }
      step();
    }
    assert(context);
    let missing = plan.additions.length, missingPhotoParts = 0, verified = false;
    try {
      const after = await readSnapshot(context, needsFamily(backup, context.scope));
      missing = missingAfterRestore(plan, after.snapshot).length;
      for (const photo of plan.memoryPhotos) for (const part of photo.parts) {
        const snapshot = await readDoc(context, part.path), data = snapshot.exists() ? snapshot.data() : null;
        if (!data || data.memoryId !== photo.memoryId || typeof data.data !== "string" || !data.data) missingPhotoParts++;
      }
      verified = true;
    } catch { assert(context); }
    assert(context);
    return { added, alreadyPresent, photoPartsAdded, failed, missing, missingPhotoParts, verified,
      blocked: latest.counts.blocked, warnings: plan.warnings };
  }
  return { capture, assert, isCurrent, exportBackup, previewBackup, restoreBackup,
    status: () => ({ signedIn: !demo && !!getState().user, familyId: getState().familyId || "" }),
    download: (context, backup) => { assert(context); download(backup); } };
}

function downloadJson(backup) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `familyhub-backup-${new Date().toISOString().slice(0, 16).replace(/:/g, "")}.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Mount into Settings' #dataTools. Call refresh after account/family changes; no page-wide listeners. */
export function mountDataPanel(root, adapter) {
  if (!root) return { refresh() {}, dispose() {}, download: async () => {} };
  root.innerHTML = `<section class="card data-tools"><h3>Backup &amp; restore</h3>
    <p class="muted small">Use the same backup file on Android and the web. Includes records in Items, Calendar, Money, Tasks and Travel, plus cloud memory photos.</p>
    <label class="field">Backup scope<select data-backup-scope><option value="all">Personal + current family</option><option value="personal">Only my personal records</option></select></label>
    <div class="row wrap"><button class="btn" type="button" data-backup-export>Download backup</button><button class="btn" type="button" data-backup-open>Choose backup to restore</button></div>
    <input data-backup-file type="file" accept=".json,application/json" hidden>
    <p class="small muted" role="status" aria-live="polite" data-backup-status>Restore adds missing records after your review. Existing records stay as they are.</p>
    <section data-backup-review hidden><h4>Review restore</h4><p data-backup-summary></p><ul class="small muted" data-backup-notices></ul>
      <div class="row wrap"><button class="btn primary" type="button" data-backup-restore>Restore missing records</button><button class="btn" type="button" data-backup-cancel>Cancel</button></div>
    </section></section>`;
  const node = (name) => root.querySelector(`[data-backup-${name}]`);
  let preview = null, active = null, busy = false, disposed = false, serial = 0;
  function refresh() {
    if (disposed) return;
    if (active && !adapter.isCurrent(active)) {
      serial++; active = null; preview = null; busy = false; node("file").value = "";
      node("review").hidden = true; node("status").textContent = "Account or family changed. Choose the backup again to review this account's data.";
    }
    const status = adapter.status();
    for (const name of ["export", "open", "scope"]) node(name).disabled = busy || !status.signedIn;
    node("restore").disabled = busy || !preview || !(preview.plan.additions.length || preview.plan.memoryPhotos.length);
    node("cancel").disabled = busy;
    if (!status.familyId) node("scope").value = "personal";
  }
  async function start(action) {
    if (disposed || busy) return;
    const operation = ++serial;
    try {
      active = adapter.capture(); busy = true; refresh();
      await action(active, operation);
    } catch (error) {
      if (operation === serial && active && adapter.isCurrent(active)) node("status").textContent = error.message || "Could not finish. Please try again.";
    } finally {
      if (operation === serial) { busy = false; refresh(); }
    }
  }
  async function download() {
    return start(async (context, operation) => {
      node("status").textContent = "Reading the latest records and cloud photos from the server…";
      const result = await adapter.exportBackup(context, { includeShared: node("scope").value === "all" });
      if (disposed || operation !== serial || !adapter.isCurrent(context)) return;
      adapter.download(context, result.backup);
      const count = Object.values(result.backup.collections).reduce((sum, rows) => sum + rows.length, 0);
      node("status").textContent = `Backup downloaded: ${count} records. It includes personal data; keep the file private. ${result.warnings.join(" ")}`;
    });
  }
  const onExport = () => void download();
  const onOpen = () => node("file").click();
  const onCancel = () => { preview = null; node("file").value = ""; node("review").hidden = true; refresh(); };
  const onFile = () => {
    const file = node("file").files?.[0];
    if (!file) return;
    void start(async (context, operation) => {
      preview = null; node("review").hidden = true;
      node("status").textContent = "Validating the file and comparing with current server data…";
      if (file.size > 100 * 1024 * 1024) throw new Error("This backup is larger than 100 MB. Use the Android app to restore it.");
      const text = await file.text();
      adapter.assert(context);
      const result = await adapter.previewBackup(text, context);
      if (disposed || operation !== serial || !adapter.isCurrent(context)) return;
      preview = result;
      const counts = result.plan.counts;
      node("summary").textContent = `${result.backup.familyName || "Personal data"}: ${counts.add} missing records (${counts.private} personal, ${counts.shared} shared). ${counts.existing} records already present stay unchanged. ${result.plan.memoryPhotos.length} cloud photos can be checked for missing parts.`;
      const notices = [...result.plan.warnings];
      if (counts.blocked) notices.push(`${counts.blocked} records cannot be restored in this account or family, or require a family manager.`);
      if (!counts.add && !result.plan.memoryPhotos.length) notices.push("There are no missing records to restore here.");
      node("notices").replaceChildren(...notices.map((text) => { const item = root.ownerDocument.createElement("li"); item.textContent = text; return item; }));
      node("review").hidden = false;
      node("status").textContent = "Review the totals, then choose Restore to add the missing data.";
    });
  };
  const onRestore = () => {
    if (!preview || busy) return;
    const reviewed = preview;
    void start(async (context, operation) => {
      adapter.assert(reviewed.context);
      node("status").textContent = "Checking current server data before restoring…";
      const result = await adapter.restoreBackup(reviewed, ({ finished, total }) => {
        if (operation === serial && adapter.isCurrent(context)) node("status").textContent = `Restoring ${finished} of ${total} records and photo parts…`;
      });
      if (disposed || operation !== serial || !adapter.isCurrent(context)) return;
      preview = null; node("review").hidden = true; node("file").value = "";
      node("status").textContent = `Restored ${result.added} records and ${result.photoPartsAdded} photo parts. ${result.alreadyPresent} existing records were kept.` +
        (result.failed || result.blocked ? ` ${result.failed} operations failed; ${result.blocked} records were blocked.` : "") +
        (result.verified && !result.missing && !result.missingPhotoParts ? " Verified on the server." : " Some results could not be verified. Choose the backup again to safely retry missing entries.");
    });
  };
  const bindings = [["export", "click", onExport], ["open", "click", onOpen], ["cancel", "click", onCancel], ["file", "change", onFile], ["restore", "click", onRestore]];
  bindings.forEach(([name, event, handler]) => node(name).addEventListener(event, handler));
  refresh();
  return { refresh, download, reset() { serial++; preview = null; active = null; busy = false; node("file").value = ""; node("review").hidden = true; node("summary").textContent = ""; node("notices").replaceChildren(); node("status").textContent = "Restore adds missing records after your review. Existing records stay as they are."; refresh(); }, dispose() { disposed = true; serial++; preview = null; active = null;
    bindings.forEach(([name, event, handler]) => node(name).removeEventListener(event, handler)); root.replaceChildren(); } };
}
