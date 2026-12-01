/** Native contracts: MemoryRepository.kt, MemoryMath.kt, ChatMedia.kt and MemoriesModule. */
export const MEMORY_REACTIONS = Object.freeze(["❤️", "😂", "😮", "🎉", "🙏"]);
export const MEMORY_CATEGORIES = Object.freeze(["Milestone", "Birthday", "Anniversary", "Trip", "Festival", "Other"]);
export const MEMORY_MAX_PHOTOS = 12;
export const MEMORY_PART_BYTES = 600000;
export const MEMORY_MAX_PARTS = 8;
export const MEMORY_MAX_BYTES = 4500000;
export const MEMORY_MAX_SIDE = 1280;
const fail = (message) => { throw new Error(message); };
const object = (value) => value && typeof value === "object" && !Array.isArray(value);
const id = (value, label = "Memory") => {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) fail(`${label} identity is invalid. Refresh before trying again.`);
  return value;
};
const text = (value, limit, label, required = false) => {
  if (typeof value !== "string") fail(`Enter a valid ${label}.`);
  const cleaned = value.trim();
  if ((required && !cleaned) || cleaned.length > limit) fail(`${label} must ${required ? "contain text and " : ""}be at most ${limit} characters.`);
  return cleaned;
};
export const memoryKey = (record) => `${record._private === true || record.private === true ? "private" : "family"}:${record.id}`;
export const memorySelector = (record) => ({ id: id(record.id), private: record._private === true || record.private === true });
export function memoryDateInput(ms) {
  const date = new Date(ms); if (!Number.isFinite(date.getTime())) return "";
  return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function memoryDateMillis(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail("Choose a valid memory date.");
  const [year, month, day] = value.split("-").map(Number), date = new Date(0);
  date.setFullYear(year, month - 1, day); date.setHours(0, 0, 0, 0);
  if (year < 1 || memoryDateInput(date.getTime()) !== value) fail("Choose a valid memory date.");
  return date.getTime();
}
export function memoryFields(value) {
  if (!object(value)) fail("Enter the memory details.");
  if (!MEMORY_CATEGORIES.includes(value.category)) fail("Choose one of the memory types.");
  if (!Number.isFinite(value.dateMillis) || !Number.isFinite(new Date(value.dateMillis).getTime())) fail("Choose a valid memory date.");
  return { title: text(value.title, 200, "Title", true), category: value.category,
    album: text(value.album ?? "", 120, "Album name"), dateMillis: value.dateMillis, notes: text(value.notes ?? "", 10000, "Story") };
}
export const memoryFingerprint = (row) => JSON.stringify([row.title || "", row.category || "", row.album || "", row.dateMillis ?? null, row.notes || ""]);
export function memoryPhotos(row) {
  if (row.photos == null) return [];
  if (!Array.isArray(row.photos)) fail("The stored photo list is invalid. Ask an admin to check this memory.");
  const seen = new Set();
  return row.photos.map((photo) => {
    if (!object(photo)) fail("The stored photo details are invalid.");
    id(photo.id, "Photo");
    if (seen.has(photo.id) || !Number.isInteger(photo.parts ?? 1) || (photo.parts ?? 1) < 1 || (photo.parts ?? 1) > MEMORY_MAX_PARTS) fail("The stored photo details are invalid.");
    seen.add(photo.id);
    return { ...photo, parts: photo.parts ?? 1 };
  });
}
export function memoryAlbums(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (row.type !== "memory" || row.isDeleted || typeof row.album !== "string" || !row.album.trim()) continue;
    const album = row.album.trim(), key = `${row._private ? "private" : "family"}:${album.toLowerCase()}`;
    const group = groups.get(key) || { key, album, private: row._private === true, count: 0 }; group.count++; groups.set(key, group);
  }
  return [...groups.values()].sort((left, right) => right.count - left.count || left.album.localeCompare(right.album));
}
export function memoriesOnThisDay(rows, now = Date.now()) {
  const today = new Date(now);
  return rows.filter((row) => row.type === "memory" && !row.isDeleted && Number.isFinite(row.dateMillis)).map((row) => {
    const date = new Date(row.dateMillis), years = today.getFullYear() - date.getFullYear();
    return years >= 1 && date.getMonth() === today.getMonth() && date.getDate() === today.getDate() ? { row, years } : null;
  }).filter(Boolean).sort((left, right) => left.years - right.years);
}
export function splitMemoryJpeg(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 4 || bytes.length > MEMORY_MAX_BYTES || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) fail("Choose a JPEG photo no larger than 4.5 MB after resizing.");
  const parts = [];
  for (let start = 0; start < bytes.length; start += MEMORY_PART_BYTES) {
    const piece = bytes.subarray(start, start + MEMORY_PART_BYTES); let binary = "";
    for (let offset = 0; offset < piece.length; offset += 32768) binary += String.fromCharCode(...piece.subarray(offset, offset + 32768));
    parts.push(btoa(binary));
  }
  return parts;
}
export function validateMemoryPhoto(photo) {
  if (!object(photo)) fail("Choose a photo before uploading.");
  id(photo.id, "Photo");
  if (![photo.w, photo.h].every((value) => Number.isInteger(value) && value > 0 && value <= MEMORY_MAX_SIDE)) fail("Resize the photo to at most 1280 pixels on its longest side.");
  if (!Array.isArray(photo.parts) || !photo.parts.length || photo.parts.length > MEMORY_MAX_PARTS) fail("This photo has an invalid number of parts.");
  let total = 0;
  photo.parts.forEach((part, index) => {
    if (typeof part !== "string" || !part.length || part.length > 800000 || part.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(part)) fail("This photo contains an invalid part.");
    let bytes; try { bytes = atob(part); } catch { fail("This photo contains an invalid part."); }
    if (!bytes.length || bytes.length > MEMORY_PART_BYTES || (index < photo.parts.length - 1 && bytes.length !== MEMORY_PART_BYTES)) fail("The photo parts do not match the native format.");
    if (index === 0 && (bytes.charCodeAt(0) !== 255 || bytes.charCodeAt(1) !== 216 || bytes.charCodeAt(2) !== 255)) fail("Only a decoded JPEG photo can be uploaded.");
    total += bytes.length;
  });
  if (total > MEMORY_MAX_BYTES) fail("This photo is too large to upload.");
  return { id: photo.id, w: photo.w, h: photo.h, parts: [...photo.parts], bytes: total };
}

/** Decode and resize locally; uploading is a separate, explicit action. SVG is never accepted. */
export async function prepareMemoryPhoto(file) {
  if (!file || !["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"].includes(file.type) || file.size <= 0 || file.size > 20000000) {
    fail("Choose a JPEG, PNG, WebP, GIF or AVIF image up to 20 MB. It will be resized before upload.");
  }
  const url = URL.createObjectURL(file), picture = new Image();
  try {
    picture.src = url; await picture.decode();
    if (!picture.naturalWidth || !picture.naturalHeight || picture.naturalWidth * picture.naturalHeight > 100000000) fail("This photo is too large to process in the browser.");
    const scale = Math.min(1, MEMORY_MAX_SIDE / Math.max(picture.naturalWidth, picture.naturalHeight));
    const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.floor(picture.naturalWidth * scale)); canvas.height = Math.max(1, Math.floor(picture.naturalHeight * scale));
    const context = canvas.getContext("2d"); if (!context) fail("This browser could not prepare the photo.");
    context.fillStyle = "white"; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.78));
    if (!blob) fail("The image could not be converted to JPEG.");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return validateMemoryPhoto({ id: crypto.randomUUID().replaceAll("-", "").slice(0, 24), w: canvas.width, h: canvas.height, parts: splitMemoryJpeg(bytes) });
  } finally { picture.removeAttribute("src"); URL.revokeObjectURL(url); }
}

function serverData(snapshot) {
  if (!snapshot || typeof snapshot.exists !== "function" || typeof snapshot.data !== "function" || snapshot.metadata?.fromCache || snapshot.metadata?.hasPendingWrites) fail("The server has not confirmed the memory. Try again when online.");
  if (!snapshot.exists()) return null;
  const data = snapshot.data(); if (!object(data)) fail("The server returned an unreadable memory document.");
  return data;
}
function recordData(row, selector, familyId, allowDeleted = false) {
  if (!row || row.type !== "memory" || (row.id && row.id !== selector.id) || (!allowDeleted && row.isDeleted)) fail("This memory is no longer available. Refresh the list.");
  if (!selector.private && row.familyId && row.familyId !== familyId) fail("The memory belongs to a different family.");
  return row;
}
const noteData = (row, memoryId) => row && row.memoryId === memoryId && ["comment", "reaction"].includes(row.kind) &&
  typeof row.uid === "string" && typeof row.text === "string" && row.text.length > 0 && row.text.length <= 500;

/**
 * getState: {user:{uid,name},familyId,items,access,space,demo?}.
 * execute has create/edit/delete/add-photo/remove-photo/comment/reaction/
 * delete-note/album intents. Every existing record action includes
 * memory:{id,private}; its privacy is never changed by editing metadata.
 * Existing JPEG viewer may be reused; this service does not fetch photo bytes.
 */
export function createMemoryService({ db, firestore, getState, captureScope, assertScope, now = () => Date.now() }) {
  const { doc, collection, getDocFromServer, getDocsFromServer, query, where, runTransaction, serverTimestamp, onSnapshot } = firestore || {};
  if (![doc, collection, getDocFromServer, getDocsFromServer, query, where, runTransaction, serverTimestamp, getState, captureScope, assertScope].every((fn) => typeof fn === "function")) fail("Memory tools require server, transaction and session adapters.");
  const ref = (...path) => doc(db, ...path), read = async (tx, reference) => serverData(await tx.get(reference));
  function actor(scope) {
    assertScope(scope); const state = getState(), uid = state.user?.uid;
    if (!uid || state.demo) fail("Sign in to manage your memories."); id(uid, "Account");
    if ((scope?.session?.uid && scope.session.uid !== uid) || (scope?.uid && scope.uid !== uid)) fail("Your signed-in account changed.");
    return { uid, familyId: state.familyId || "", name: String(state.user.name || state.user.displayName || "Family member").slice(0, 160) };
  }
  function check(scope, current) { const next = actor(scope); if (next.uid !== current.uid || next.familyId !== current.familyId) fail("Your account or active family changed."); }
  function selection(value) { if (!object(value) || typeof value.private !== "boolean") fail("Choose the memory's privacy scope."); return { id: id(value.id), private: value.private }; }
  const parent = (current, privateScope) => privateScope ? ["users", current.uid] : ["families", id(current.familyId, "Family")];
  const itemRef = (current, memory) => ref(...parent(current, memory.private), "items", memory.id);
  const audit = (current) => ({ updatedAt: now(), updatedByUid: current.uid, updatedByName: current.name });
  async function authority(readDocument, current, privateScope, edit = false) {
    if (privateScope) return { admin: true, edit: true };
    id(current.familyId, "Family");
    const [family, member] = await Promise.all([readDocument(ref("families", current.familyId)), readDocument(ref("families", current.familyId, "members", current.uid))]);
    if (!family || !member || member.status !== "ACTIVE" || (member.uid && member.uid !== current.uid) || (member.familyId && member.familyId !== current.familyId) || (family.id && family.id !== current.familyId)) fail("An approved family membership is required.");
    id(family.ownerUid, "Family owner");
    const perms = member.perms ?? {}; if (!object(perms)) fail("The server returned invalid section permissions.");
    const admin = family.ownerUid === current.uid || member.isAdmin === true, level = Object.hasOwn(perms, "memories") ? perms.memories : "edit";
    if (!admin && (level === "none" || !["edit", "view"].includes(level) || (edit && level !== "edit"))) fail(edit ? "You have view-only or no access to shared memories." : "You do not have access to shared memories.");
    return { admin, edit: admin || level === "edit" };
  }
  function cleanNotes(snapshot, memoryId) {
    if (snapshot.metadata?.fromCache || snapshot.metadata?.hasPendingWrites || !Array.isArray(snapshot.docs)) fail("Waiting for the server to confirm family comments.");
    return snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id })).filter((entry) => noteData(entry, memoryId) &&
      (entry.kind !== "reaction" || entry.id === `${memoryId}_${entry.uid}_r`)).sort((left, right) => (left.clientAt || 0) - (right.clientAt || 0));
  }
  async function noteSource(memory, scope) {
    const current = actor(scope), selector = selection(memory);
    if (selector.private) fail("Private memories do not have family comments or reactions.");
    const readDocument = async (reference) => serverData(await getDocFromServer(reference));
    const [record] = await Promise.all([readDocument(itemRef(current, selector)), authority(readDocument, current, false)]);
    recordData(record, selector, current.familyId); check(scope, current);
    return { current, selector, source: query(collection(db, "families", current.familyId, "memoryNotes"), where("memoryId", "==", selector.id)) };
  }
  async function loadNotes(memory, scope = captureScope()) {
    const context = await noteSource(memory, scope), snapshot = await getDocsFromServer(context.source);
    check(scope, context.current); return cleanNotes(snapshot, context.selector.id);
  }
  function watchNotes(memory, scope, onNotes, onError) {
    let stopped = false, unsubscribe = null;
    void noteSource(memory, scope).then(async (context) => {
      if (stopped) return;
      if (typeof onSnapshot !== "function") { const rows = await loadNotes(memory, scope); if (!stopped) onNotes(rows); return; }
      unsubscribe = onSnapshot(context.source, { includeMetadataChanges: true }, (snapshot) => {
        if (stopped) return;
        try { check(scope, context.current); if (snapshot.metadata?.fromCache || snapshot.metadata?.hasPendingWrites) return; onNotes(cleanNotes(snapshot, context.selector.id)); }
        catch (error) { stopped = true; unsubscribe?.(); onNotes([]); onError?.(error); }
      }, (error) => { if (!stopped) { stopped = true; onNotes([]); onError?.(error); } });
    }).catch((error) => { if (!stopped) { onNotes([]); onError?.(error); } });
    return () => { stopped = true; unsubscribe?.(); };
  }
  async function execute(intent, scope = captureScope()) {
    if (!object(intent)) fail("Choose a memory action.");
    assertScope(scope);
    if (getState().demo) return { result: "Demo preview: this change is not saved.", demo: true };
    const current = actor(scope);
    if (intent.kind === "create") {
      if (typeof intent.private !== "boolean") fail("Choose Only me or Family before creating a memory.");
      const fields = memoryFields(intent.fields), reference = doc(collection(db, ...parent(current, intent.private), "items"));
      return runTransaction(db, async (tx) => {
        await authority((reference) => read(tx, reference), current, intent.private, true);
        check(scope, current);
        tx.set(reference, { ...fields, type: "memory", familyId: intent.private ? "" : current.familyId, visibility: intent.private ? "Only me" : "Family", isDeleted: false, photos: [],
          createdByUid: current.uid, createdByName: current.name, ...audit(current) });
        return { result: intent.private ? "Private memory created. Only you can see it." : "Memory created for this family.", memory: { id: reference.id, private: intent.private } };
      });
    }
    if (intent.kind === "album") {
      if (typeof intent.private !== "boolean") fail("Choose the album's privacy scope.");
      const from = text(intent.album, 120, "Album name", true), to = text(intent.nextAlbum, 120, "New album name");
      const readDocument = async (reference) => serverData(await getDocFromServer(reference));
      await authority(readDocument, current, intent.private, true); check(scope, current);
      const snapshot = await getDocsFromServer(query(collection(db, ...parent(current, intent.private), "items"), where("type", "==", "memory")));
      if (snapshot.metadata?.fromCache || snapshot.metadata?.hasPendingWrites || !Array.isArray(snapshot.docs)) fail("The server has not confirmed the album.");
      const matches = snapshot.docs.filter((entry) => { const row = entry.data(); return row.type === "memory" && !row.isDeleted && String(row.album || "").trim().toLowerCase() === from.toLowerCase(); });
      let changed = 0, skipped = 0;
      for (let offset = 0; offset < matches.length; offset += 25) {
        const batch = matches.slice(offset, offset + 25).map((entry) => ({ id: id(entry.id), private: intent.private }));
        try {
          const result = await runTransaction(db, async (tx) => {
            const [permission, rows] = await Promise.all([authority((reference) => read(tx, reference), current, intent.private, true), Promise.all(batch.map((memory) => read(tx, itemRef(current, memory))))]);
            void permission; check(scope, current); let count = 0;
            rows.forEach((row, index) => {
              if (!row || row.isDeleted || String(row.album || "").trim().toLowerCase() !== from.toLowerCase()) return;
              recordData(row, batch[index], current.familyId);
              tx.update(itemRef(current, batch[index]), { album: to, ...audit(current) }); count++;
            });
            return count;
          });
          changed += result; skipped += batch.length - result;
        } catch (error) {
          if (!changed) throw error;
          return { result: `Updated ${changed} memories. The remaining album entries could not update: ${error.message}`, partial: true };
        }
      }
      check(scope, current);
      return { result: `${to ? "Album name updated" : "Album name removed"} on ${changed} memories. Photos and stories were kept.${skipped ? ` ${skipped} changed entries were skipped.` : ""}` };
    }
    if (!["edit", "delete", "add-photo", "remove-photo", "comment", "reaction", "delete-note"].includes(intent.kind)) fail("This memory action is not supported.");
    const selector = selection(intent.memory), reference = itemRef(current, selector), notesAction = ["comment", "reaction", "delete-note"].includes(intent.kind);
    if (notesAction && selector.private) fail("Private memories do not have family comments or reactions.");
    if (intent.kind === "delete" && selector.private) {
      // A twelve-photo memory can exceed Firestore's transaction-size limit.
      // Remove each photo and its metadata atomically, keeping the memory
      // available for retry if any removal fails. Delete the record only when
      // a fresh transaction confirms that no photo was added concurrently.
      const record = recordData(serverData(await getDocFromServer(reference)), selector, current.familyId);
      check(scope, current); let removed = 0;
      for (const photo of memoryPhotos(record)) {
        try { await execute({ kind: "remove-photo", memory: selector, photoId: photo.id }, scope); removed++; }
        catch (error) {
          if (!removed) throw error;
          return { result: `Removed ${removed} photos. The memory was kept because the remaining photos could not be removed: ${error.message}`, partial: true };
        }
      }
      try {
        return await runTransaction(db, async (tx) => {
          const row = await read(tx, reference);
          if (!row) return { result: "This private memory was already deleted.", alreadyRecorded: true };
          recordData(row, selector, current.familyId);
          if (memoryPhotos(row).length) fail("A new photo was added while deleting. Refresh and review the memory before trying again.");
          check(scope, current); tx.delete(reference); return { result: "Private memory and its photos deleted." };
        });
      } catch (error) {
        if (!removed) throw error;
        return { result: `Removed ${removed} photos. The memory was kept: ${error.message}`, partial: true };
      }
    }
    const photo = intent.kind === "add-photo" ? validateMemoryPhoto(intent.photo) : null;
    const fields = intent.kind === "edit" ? memoryFields(intent.fields) : null;
    const operation = intent.kind === "comment" ? id(intent.operationId, "Comment") : null;
    return runTransaction(db, async (tx) => {
      const [raw, permission] = await Promise.all([read(tx, reference), authority((ref) => read(tx, ref), current, selector.private, !notesAction)]);
      const row = recordData(raw, selector, current.familyId);
      if (intent.kind === "edit") {
        if (intent.expected !== memoryFingerprint(row)) fail("This story changed while you were editing. Reopen it to keep the latest version.");
        check(scope, current); tx.update(reference, { ...fields, ...audit(current) });
        return { result: "Memory details saved. Its privacy and photos are unchanged." };
      }
      if (intent.kind === "delete" && !selector.private) {
        check(scope, current); tx.update(reference, { isDeleted: true, deletedAt: now(), deletedByUid: current.uid, ...audit(current) });
        return { result: "Memory moved to Recently deleted. A family admin can restore it; photos were kept." };
      }
      if (intent.kind === "add-photo" || intent.kind === "remove-photo") {
        const photos = memoryPhotos(row), target = intent.kind === "remove-photo" ? photos.find((entry) => entry.id === id(intent.photoId, "Photo")) : null;
        if (intent.kind === "remove-photo" && !target) return { result: "This photo was already removed.", alreadyRecorded: true };
        if (target && !selector.private && !permission.admin && target.by !== current.uid) fail("Only the person who added this photo or a family admin can remove it.");
        const existing = photo && photos.find((entry) => entry.id === photo.id);
        if (photo && !existing && photos.length >= MEMORY_MAX_PHOTOS) fail("A memory holds at most 12 photos. Remove one before adding another.");
        if (existing && (existing.parts !== photo.parts.length || existing.by !== current.uid || existing.w !== photo.w || existing.h !== photo.h)) fail("This photo identifier is already used by another upload.");
        const descriptors = photo ? [{ id: photo.id, parts: photo.parts.length }] : [target];
        const parts = await Promise.all(descriptors.flatMap((descriptor) => Array.from({ length: descriptor.parts }, (_, index) => ({ descriptor, index,
          reference: ref(...parent(current, selector.private), "memoryParts", `${descriptor.id}_${index}`) }))).map(async (part) => ({ ...part, data: await read(tx, part.reference) })));
        for (const part of parts) if (part.data) {
          if (part.data.memoryId !== selector.id) fail("A photo part belongs to a different memory. No changes were made.");
          if (photo && (part.data.ownerUid !== current.uid || part.data.data !== photo.parts[part.index])) fail("A photo part conflicts with an existing upload.");
          if (!photo && !selector.private && !permission.admin && part.data.ownerUid !== current.uid) fail("Only the photo owner or a family admin can remove these parts.");
        }
        check(scope, current);
        if (photo) {
          for (const part of parts) if (!part.data) tx.set(part.reference, { ownerUid: current.uid, memoryId: selector.id, data: photo.parts[part.index], at: serverTimestamp() });
          if (!existing) tx.update(reference, { photos: [...photos, { id: photo.id, parts: photo.parts.length, w: photo.w, h: photo.h, by: current.uid }], ...audit(current) });
          return { result: existing ? "Photo already saved; its parts were verified." : "Photo uploaded to this memory.", alreadyRecorded: !!existing };
        }
        for (const part of parts) if (part.data) tx.delete(part.reference);
        tx.update(reference, { photos: photos.filter((entry) => entry.id !== target.id), ...audit(current) });
        return { result: "Photo and its stored parts removed." };
      }
      const noteId = intent.kind === "reaction" ? `${selector.id}_${current.uid}_r` : intent.kind === "comment" ? `web_${operation}` : id(intent.noteId, "Comment");
      const noteRef = ref("families", current.familyId, "memoryNotes", noteId), existing = await read(tx, noteRef);
      if (existing && !noteData(existing, selector.id)) fail("This comment or reaction belongs to a different memory or has invalid data.");
      if (intent.kind === "delete-note") {
        if (!existing) return { result: "This comment was already removed.", alreadyRecorded: true };
        if (existing.uid !== current.uid && !permission.admin) fail("Only the author or a family admin can remove this comment.");
        check(scope, current); tx.delete(noteRef); return { result: "Comment removed." };
      }
      if (existing && existing.uid !== current.uid) fail("This note belongs to another family member.");
      if (intent.kind === "reaction" && existing && existing.kind !== "reaction") fail("This reaction identifier is occupied by another kind of note.");
      let body;
      if (intent.kind === "comment") {
        body = text(intent.text, 500, "Comment", true);
        if (existing) {
          if (existing.kind === "comment" && existing.text === body) return { result: "Comment already posted.", alreadyRecorded: true };
          fail("This comment identifier was already used. Refresh before posting a new comment.");
        }
      } else {
        if (intent.emoji !== "" && !MEMORY_REACTIONS.includes(intent.emoji)) fail("Choose one of the available reactions.");
        body = intent.emoji;
        if ((existing?.text || "") === body) return { result: body ? "Reaction already saved." : "Reaction already removed.", alreadyRecorded: true };
        if ((existing?.text || "") !== intent.expectedCurrent) fail("Your reaction changed on another device. Refresh before choosing again.");
        if (!body) { check(scope, current); tx.delete(noteRef); return { result: "Reaction removed." }; }
      }
      check(scope, current); tx.set(noteRef, { memoryId: selector.id, uid: current.uid, name: current.name, kind: intent.kind === "comment" ? "comment" : "reaction", text: body, clientAt: now(), at: serverTimestamp() });
      return { result: intent.kind === "comment" ? "Comment posted to the family." : "Reaction saved." };
    });
  }
  return Object.freeze({ execute, loadNotes, watchNotes });
}
