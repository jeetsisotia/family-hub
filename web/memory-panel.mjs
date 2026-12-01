import { MEMORY_REACTIONS, MEMORY_CATEGORIES, MEMORY_MAX_PHOTOS, memoryKey, memorySelector, memoryPhotos,
  memoryAlbums, memoriesOnThisDay, memoryFingerprint, memoryDateInput, memoryDateMillis, prepareMemoryPhoto } from "./memory-tools.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const date = (value) => Number.isFinite(value) ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
const scopeLabel = (row) => row._private === true || row.private === true ? "Only me" : "Family";
const contextKey = (state) => `${state.user?.uid || ""}/${state.familyId || ""}/${state.space || "all"}`;
const uid = () => crypto.randomUUID();
function rowsFor(state) {
  const rows = (state.items || []).filter((row) => row.type === "memory" && !row.isDeleted && (state.space !== "personal" || row._private === true) && (state.space !== "family" || row._private !== true));
  return [...new Map(rows.map((row) => [memoryKey(row), row])).values()].sort((left, right) => (right.dateMillis || 0) - (left.dateMillis || 0));
}
function permissions(state, row) {
  if (!state.user) return { edit: false, admin: false, see: false };
  if (state.demo) return { edit: true, admin: true, see: false };
  if (row?._private === true || row?.private === true) return { edit: true, admin: true, see: true };
  const access = state.access, valid = access?.verified === true && access.active === true && access.uid === state.user.uid && access.familyId === state.familyId;
  const level = access?.perms?.memories ?? "edit", admin = valid && access.admin === true;
  return { edit: valid && (admin || level === "edit"), admin, see: valid && (admin || ["edit", "view"].includes(level)) };
}

/** Standalone authoring UI; pass openPhotos(row) to reuse the host's JPEG viewer. */
export function mountMemoryPanel(container, adapter) {
  if (!container || !["getState", "captureScope", "assertScope", "commitIntent", "loadNotes"].every((key) => typeof adapter?.[key] === "function")) throw new Error("Memory tools require state, session, transaction and notes adapters.");
  container.dataset.memoryPanel = "";
  container.innerHTML = `
    <style>
      [data-memory-panel] .memory-actions { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
      [data-memory-panel] .memory-form { display:grid; gap:12px; }
      [data-memory-panel] .memory-form label { display:grid; gap:5px; }
      [data-memory-panel] .memory-form :is(input,select,textarea) { width:100%; min-width:0; }
      [data-memory-panel] textarea { font:inherit; color:var(--fg); background:var(--card); border:1px solid var(--line); border-radius:10px; padding:10px; }
      [data-memory-panel] .memory-story { white-space:pre-wrap; overflow-wrap:anywhere; }
      [data-memory-panel] .memory-albums { display:flex; gap:8px; flex-wrap:wrap; margin:12px 0; }
      [data-memory-panel] [aria-pressed="true"] { border-color:var(--accent); color:var(--accent); }
      [data-memory-panel] .memory-previews { display:grid; grid-template-columns:repeat(auto-fill,minmax(110px,1fr)); gap:10px; margin:12px 0; }
      [data-memory-panel] .memory-preview img { width:100%; aspect-ratio:1; object-fit:cover; border-radius:12px; }
      [data-memory-panel] .memory-preview span { display:block; font-size:.75rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      [data-memory-panel] .memory-list li { flex-wrap:wrap; gap:10px; }
      [data-memory-panel] .memory-list li>div:first-child { flex:1 1 14rem; min-width:0; overflow-wrap:anywhere; }
      [data-memory-panel] .memory-comment { margin:5px 0; white-space:pre-wrap; overflow-wrap:anywhere; }
      [data-memory-panel] dialog { max-height:calc(100dvh - 32px); overflow:auto; }
    </style>
    <div class="card"><div class="row wrap"><div class="grow"><div class="eyebrow">Moments worth keeping</div><h3>Memories &amp; albums</h3></div><button class="btn primary" type="button" data-memory="new">New memory</button></div>
      <p class="small muted">Keep a story, add photos, and choose who can see it. Album names bring related memories together.</p><p class="small" role="status" aria-live="polite" data-memory="status"></p>
      <p class="small muted" data-memory="anniversaries"></p><div class="memory-albums" data-memory="albums" aria-label="Filter albums"></div>
      <label class="small">Choose a memory<select data-memory="select" aria-label="Choose a memory"></select></label>
    </div>
    <div class="card" data-memory="detail"><div class="row wrap"><h3 class="grow" data-memory="title"></h3><span class="pill" data-memory="scope"></span></div>
      <p class="small muted" data-memory="meta"></p><p class="memory-story" data-memory="story"></p>
      <div class="memory-actions"><button type="button" class="btn" data-memory="edit">Edit story</button><button type="button" class="btn" data-memory="photos">View photos</button>
        <button type="button" class="btn" data-memory="renameAlbum">Rename album</button><button type="button" class="btn" data-memory="removeAlbum">Remove album name</button><button type="button" class="btn" data-memory="delete">Delete memory</button></div>
      <h4>Photos <span class="muted" data-memory="photoCount"></span></h4><ul class="list memory-list" data-memory="photoList"></ul>
      <form class="memory-form" data-memory="uploadForm"><label>Choose photos<input data-memory="files" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,image/avif"></label>
        <p class="small muted" data-memory="uploadNote"></p><div class="memory-previews" data-memory="previews"></div>
        <div class="memory-actions"><button class="btn primary" type="submit" data-memory="upload">Upload selected photos</button><button class="btn" type="button" data-memory="clearFiles">Clear selection</button></div>
      </form>
    </div>
    <div class="card" data-memory="discussion"><div class="row wrap"><h3 class="grow">Family conversation</h3><button type="button" class="btn" data-memory="refreshNotes">Refresh comments</button></div>
      <p class="small muted" role="status" data-memory="notesState"></p><div class="memory-actions" data-memory="reactions"></div><ul class="list memory-list" data-memory="comments"></ul>
      <form class="memory-form" data-memory="commentForm"><label>Add a comment<textarea data-memory="comment" maxlength="500" rows="2" required placeholder="Share a thought with this family"></textarea></label><button class="btn primary" type="submit">Post comment</button></form>
    </div>
    <dialog data-memory="editor" aria-label="Memory details"><form class="memory-form" data-memory="editForm">
      <h3 data-memory="editTitle">New memory</h3><label>Title<input data-memory="fieldTitle" maxlength="200" required></label>
      <div class="grid two"><label>Who can see it?<select data-memory="fieldPrivacy"><option value="private">Only me</option><option value="family">This family</option></select></label>
      <label>Type<select data-memory="fieldCategory">${MEMORY_CATEGORIES.map((type) => `<option value="${type}">${type}</option>`).join("")}</select></label>
      <label>Date<input data-memory="fieldDate" type="date" required></label><label>Album name (optional)<input data-memory="fieldAlbum" maxlength="120" list="memory-album-names"></label></div>
      <datalist id="memory-album-names" data-memory="albumNames"></datalist><label>The story<textarea data-memory="fieldNotes" maxlength="10000" rows="5"></textarea></label>
      <p class="small" data-memory="editStatus" role="status"></p><div class="memory-actions"><button class="btn" type="button" data-memory="editCancel">Cancel</button><button class="btn primary" type="submit" data-memory="save">Save memory</button></div>
    </form></dialog>
    <dialog data-memory="confirmDialog" aria-label="Confirm memory change"><form class="memory-form" data-memory="confirmForm"><h3 data-memory="confirmTitle"></h3><p class="small muted" data-memory="confirmText"></p>
      <label class="hidden" data-memory="albumNameRow">New album name<input data-memory="nextAlbum" maxlength="120"></label><p class="small" data-memory="confirmStatus" role="status"></p>
      <div class="memory-actions"><button type="button" class="btn" data-memory="confirmCancel">Cancel</button><button type="submit" class="btn primary" data-memory="confirm">Confirm</button></div>
    </form></dialog>`;
  const $ = (key) => container.querySelector(`[data-memory="${key}"]`), listeners = [];
  const on = (element, event, handler) => { element.addEventListener(event, handler); listeners.push(() => element.removeEventListener(event, handler)); };
  let context = "", revision = 0, selected = "", pendingSelection = false, albumFilter = "", busy = false, destroyed = false, renderedScope = null;
  let editor = null, confirmation = null, prepared = [], uploadScope = null, noteRows = [], notesKey = "", stopNotes = null, commentId = uid();
  function currentRow() { return rowsFor(adapter.getState()).find((row) => memoryKey(row) === selected); }
  function status(value) { $("status").textContent = value; }
  function assertView() {
    if (!renderedScope || contextKey(adapter.getState()) !== context) throw new Error("Account or space changed. Refresh the view before continuing.");
    adapter.assertScope(renderedScope); return renderedScope;
  }
  function clearFiles() { for (const entry of prepared) URL.revokeObjectURL(entry.preview); prepared = []; uploadScope = null; $("files").value = ""; $("previews").replaceChildren(); }
  function closeEditor() { editor = null; if ($("editor").open) $("editor").close(); $("editStatus").textContent = ""; }
  function closeConfirmation() { confirmation = null; if ($("confirmDialog").open) $("confirmDialog").close(); $("confirmStatus").textContent = ""; }
  function endNotes() { stopNotes?.(); stopNotes = null; noteRows = []; notesKey = ""; $("comment").value = ""; $("notesState").textContent = ""; commentId = uid(); }
  function reset() {
    revision++; busy = false; context = ""; renderedScope = null; selected = ""; pendingSelection = false; albumFilter = "";
    closeEditor(); closeConfirmation(); clearFiles(); endNotes(); status("");
    $("select").replaceChildren(); $("comments").replaceChildren(); $("reactions").replaceChildren(); $("photoList").replaceChildren();
    $("title").textContent = ""; $("story").textContent = ""; $("meta").textContent = ""; $("albums").replaceChildren();
    $("albumNames").replaceChildren();
    for (const key of ["confirmTitle", "confirmText", "editTitle", "anniversaries", "uploadNote", "photoCount", "scope"]) $(key).textContent = "";
    $("editForm").reset(); $("confirmForm").reset();
  }
  function changeSelection(key) { if (key === selected) return; selected = key; pendingSelection = false; clearFiles(); endNotes(); render(); }
  async function refreshNotes() {
    try { assertView(); } catch (error) { $("notesState").textContent = error.message; return; }
    const row = currentRow(); if (!row || row._private) return;
    const scope = renderedScope, rev = revision, key = selected;
    $("notesState").textContent = "Checking family comments…";
    try { const notes = await adapter.loadNotes(memorySelector(row), scope); adapter.assertScope(scope); if (rev !== revision || key !== selected || destroyed) return; noteRows = notes; $("notesState").textContent = ""; renderNotes(); }
    catch (error) { if (rev === revision && key === selected && !destroyed) { noteRows = []; $("notesState").textContent = error.message || "Could not load comments."; renderNotes(); } }
  }
  function ensureNotes(row) {
    const key = row && !row._private && permissions(adapter.getState(), row).see ? selected : "";
    if (key === notesKey) return;
    endNotes(); notesKey = key;
    if (!key) return;
    const rev = revision, scope = adapter.captureScope(); $("notesState").textContent = "Loading family comments…";
    if (typeof adapter.watchNotes === "function") stopNotes = adapter.watchNotes(memorySelector(row), scope, (notes) => {
      if (rev !== revision || key !== selected || destroyed) return;
      noteRows = notes; $("notesState").textContent = ""; renderNotes();
    }, (error) => { if (rev === revision && key === selected && !destroyed) $("notesState").textContent = error.message || "Comments could not sync."; });
    else void refreshNotes();
  }
  function renderNotes() {
    const state = adapter.getState(), row = currentRow(), permission = permissions(state, row), mine = noteRows.find((note) => note.kind === "reaction" && note.uid === state.user?.uid)?.text || "";
    $("reactions").innerHTML = MEMORY_REACTIONS.map((emoji) => `<button type="button" class="btn" data-memory-reaction="${emoji}" aria-label="React ${emoji}" aria-pressed="${mine === emoji}" ${busy || !permission.see ? "disabled" : ""}>${emoji} ${noteRows.filter((note) => note.kind === "reaction" && note.text === emoji).length || ""}</button>`).join("");
    $("comments").innerHTML = noteRows.filter((note) => note.kind === "comment").map((note) => `<li><div><b>${esc(note.name || "Family member")}</b><span class="small muted"> · ${esc(date(note.clientAt))}</span><p class="memory-comment">${esc(note.text)}</p></div>
      ${note.uid === state.user?.uid || permission.admin ? `<button class="btn" type="button" data-memory-remove-note="${esc(note.id)}" ${busy ? "disabled" : ""}>Remove</button>` : ""}</li>`).join("") || '<li class="muted">No comments yet. Share the first thought.</li>';
    for (const element of $("commentForm").querySelectorAll("button,textarea")) element.disabled = busy || !permission.see;
  }
  async function commit(intent, scope = renderedScope, target = "status") {
    if (busy) return;
    try { assertView(); adapter.assertScope(scope); } catch (error) { $(target).textContent = error.message; return; }
    const rev = revision; busy = true; render();
    if (rev !== revision || destroyed) return;
    try {
      adapter.assertScope(scope); const result = await adapter.commitIntent(intent, scope);
      if (rev !== revision || destroyed) return;
      status(result?.result || "Saved."); closeEditor(); closeConfirmation();
      if (result?.memory) { selected = memoryKey(result.memory); pendingSelection = true; albumFilter = ""; clearFiles(); endNotes(); }
      if (intent.kind === "comment") { $("comment").value = ""; commentId = uid(); }
      if (["comment", "reaction", "delete-note"].includes(intent.kind)) void refreshNotes();
    } catch (error) { if (rev === revision && !destroyed) $(target).textContent = error.message || "Could not save this change."; }
    finally { if (rev === revision && !destroyed) { busy = false; render(); } }
  }
  function openEditor(row = null) {
    let scope; try { scope = assertView(); } catch (error) { status(error.message); return; }
    closeEditor(); editor = { row: row && { ...row }, scope };
    $("editTitle").textContent = row ? "Edit memory" : "New memory";
    $("fieldTitle").value = row?.title || ""; $("fieldPrivacy").value = row && !row._private ? "family" : "private";
    $("fieldCategory").value = MEMORY_CATEGORIES.includes(row?.category) ? row.category : "Other";
    $("fieldDate").value = memoryDateInput(row?.dateMillis ?? Date.now()); $("fieldAlbum").value = row?.album || ""; $("fieldNotes").value = row?.notes || "";
    $("fieldPrivacy").querySelector('[value="family"]').disabled = !permissions(adapter.getState(), { _private: false }).edit;
    $("fieldPrivacy").disabled = !!row; $("editor").showModal();
  }
  function confirm(intent, title, description, label, rename = false) {
    let scope; try { scope = assertView(); } catch (error) { status(error.message); return; }
    closeConfirmation(); confirmation = { intent, scope, rename };
    $("confirmTitle").textContent = title; $("confirmText").textContent = description; $("confirm").textContent = label;
    $("albumNameRow").classList.toggle("hidden", !rename); $("nextAlbum").required = rename; $("nextAlbum").value = rename ? intent.album : "";
    $("confirmDialog").showModal();
  }
  function render() {
    if (destroyed) return;
    const state = adapter.getState(), key = contextKey(state); if (key !== context) { reset(); context = key; }
    renderedScope = state.user ? adapter.captureScope() : null;
    const all = rowsFor(state), albums = memoryAlbums(all);
    if (albumFilter && !albums.some((group) => group.key === albumFilter)) albumFilter = "";
    const filtered = albumFilter ? all.filter((row) => `${row._private ? "private" : "family"}:${String(row.album || "").trim().toLowerCase()}` === albumFilter) : all;
    if (all.some((row) => memoryKey(row) === selected)) pendingSelection = false;
    if (!filtered.some((row) => memoryKey(row) === selected) && !pendingSelection) { selected = filtered[0] ? memoryKey(filtered[0]) : ""; clearFiles(); endNotes(); }
    $("select").innerHTML = filtered.map((row) => `<option value="${esc(memoryKey(row))}">${esc(row.title || "Memory")} · ${scopeLabel(row)} · ${esc(date(row.dateMillis))}</option>`).join("") || '<option value="">No memories in this space</option>';
    $("select").value = selected;
    $("albums").innerHTML = `<button class="btn" type="button" data-memory-album="" aria-pressed="${!albumFilter}">All memories (${all.length})</button>` + albums.map((group) => `<button class="btn" type="button" data-memory-album="${esc(group.key)}" aria-pressed="${albumFilter === group.key}">${esc(group.album)} · ${group.private ? "Only me" : "Family"} (${group.count})</button>`).join("");
    const anniversaries = memoriesOnThisDay(all, state.now ?? Date.now());
    $("anniversaries").textContent = anniversaries.length ? "On this day: " + anniversaries.slice(0, 4).map(({ row, years }) => `${row.title} · ${years} year${years === 1 ? "" : "s"} ago`).join("; ") : "";
    $("albumNames").innerHTML = [...new Set(albums.map((group) => group.album))].map((album) => `<option value="${esc(album)}"></option>`).join("");
    const row = currentRow(), permission = permissions(state, row); let photos = [];
    try { photos = row ? memoryPhotos(row) : []; } catch (error) { status(error.message); }
    $("detail").classList.toggle("hidden", !row); $("discussion").classList.toggle("hidden", !row || row._private === true || !permission.see);
    $("title").textContent = row?.title || "Memory"; $("scope").textContent = row ? scopeLabel(row) : "";
    $("meta").textContent = row ? [date(row.dateMillis), row.category, row.album && `Album: ${row.album}`].filter(Boolean).join(" · ") : "";
    $("story").textContent = row?.notes || ""; $("photoCount").textContent = `(${photos.length}/${MEMORY_MAX_PHOTOS})`;
    $("photoList").innerHTML = photos.map((photo, index) => `<li><div><b>Photo ${index + 1}</b><p class="small muted">${photo.w && photo.h ? `${esc(photo.w)} × ${esc(photo.h)} pixels` : "Saved photo"}</p></div>
      ${permission.edit && (row._private || permission.admin || photo.by === state.user?.uid) ? `<button type="button" class="btn" data-memory-remove-photo="${esc(photo.id)}">Remove photo</button>` : ""}</li>`).join("") || '<li class="muted">No photos yet. Choose photos below to add them.</li>';
    $("uploadForm").classList.toggle("hidden", !permission.edit);
    $("uploadNote").textContent = row?._private ? "Uploads stay in your private memory. Photos are resized to 1280 pixels, converted to JPEG and stripped of original file metadata before upload."
      : "Uploads will be visible to this family. Photos are resized to 1280 pixels and converted to JPEG before upload. You can add up to 12 photos per memory.";
    $("previews").innerHTML = prepared.map((entry) => `<div class="memory-preview"><img src="${esc(entry.preview)}" alt="Selected photo preview"><span>${esc(entry.name)}</span></div>`).join("");
    $("upload").textContent = prepared.length ? `Upload ${prepared.length} photo${prepared.length === 1 ? "" : "s"} ${row?._private ? "privately" : "to this family"}` : "Upload selected photos";
    const disabled = busy || !state.user;
    for (const element of container.querySelectorAll("button,input,select,textarea")) element.disabled = disabled;
    $("select").disabled = disabled || !filtered.length; $("edit").disabled = disabled || !permission.edit; $("delete").disabled = disabled || !permission.edit;
    for (const key of ["renameAlbum", "removeAlbum"]) { $(key).disabled = disabled || !permission.edit; $(key).classList.toggle("hidden", !row?.album); }
    $("photos").disabled = disabled || !photos.length || typeof adapter.openPhotos !== "function";
    $("files").disabled = disabled || !permission.edit || photos.length >= MEMORY_MAX_PHOTOS;
    $("upload").disabled = disabled || state.demo === true || !permission.edit || !prepared.length; $("clearFiles").disabled = disabled || !prepared.length;
    if (state.demo) { $("files").disabled = true; $("uploadNote").textContent = "Demo preview: forms can be explored; photos are not uploaded and changes are not saved."; }
    if (editor) $("fieldPrivacy").disabled = disabled || !!editor.row;
    ensureNotes(row); renderNotes();
  }
  on($("new"), "click", () => openEditor()); on($("edit"), "click", () => { const row = currentRow(); if (row) openEditor(row); });
  on($("select"), "change", () => changeSelection($("select").value));
  on($("photos"), "click", () => { try { assertView(); const row = currentRow(); if (row) adapter.openPhotos?.(row); } catch (error) { status(error.message); } });
  on($("editCancel"), "click", closeEditor); on($("confirmCancel"), "click", closeConfirmation);
  on($("editor"), "cancel", (event) => { if (busy) event.preventDefault(); else closeEditor(); });
  on($("confirmDialog"), "cancel", (event) => { if (busy) event.preventDefault(); else closeConfirmation(); });
  on($("editForm"), "submit", (event) => {
    event.preventDefault(); if (!editor) return;
    try {
      const fields = { title: $("fieldTitle").value, category: $("fieldCategory").value, dateMillis: memoryDateMillis($("fieldDate").value), album: $("fieldAlbum").value, notes: $("fieldNotes").value };
      const intent = editor.row ? { kind: "edit", memory: memorySelector(editor.row), expected: memoryFingerprint(editor.row), fields } : { kind: "create", private: $("fieldPrivacy").value === "private", fields };
      void commit(intent, editor.scope, "editStatus");
    } catch (error) { $("editStatus").textContent = error.message; }
  });
  on($("delete"), "click", () => { const row = currentRow(); if (row) confirm({ kind: "delete", memory: memorySelector(row) }, `Delete ${row.title || "this memory"}?`, row._private ? "This deletes your private story and its photos. Each photo is removed separately; if a removal fails, the memory stays available to retry." : "This moves the family memory to Recently deleted. Photos stay with the memory so a family admin can restore it.", "Delete memory"); });
  for (const [key, rename] of [["renameAlbum", true], ["removeAlbum", false]]) on($(key), "click", () => {
    const row = currentRow(); if (!row?.album) return;
    confirm({ kind: "album", private: !!row._private, album: row.album, nextAlbum: "" }, rename ? `Rename ${row.album}` : `Remove the album name ${row.album}?`,
      `This updates matching ${row._private ? "private" : "family"} memories. Their stories and photos stay in place. The other privacy scope is unchanged.`, rename ? "Rename album" : "Remove album name", rename);
  });
  on($("confirmForm"), "submit", (event) => { event.preventDefault(); if (!confirmation) return; const intent = { ...confirmation.intent }; if (confirmation.rename) intent.nextAlbum = $("nextAlbum").value; void commit(intent, confirmation.scope, "confirmStatus"); });
  on($("clearFiles"), "click", () => { clearFiles(); render(); });
  on($("files"), "change", async () => {
    try { assertView(); } catch (error) { clearFiles(); status(error.message); return; }
    if (adapter.getState().demo) { clearFiles(); status("Photo uploads are disabled in the demo preview."); return; }
    const row = currentRow(), files = [...$("files").files]; if (!row || !files.length || busy) return;
    const scope = renderedScope, rev = revision, key = selected;
    clearFiles();
    let count; try { count = memoryPhotos(row).length; } catch (error) { status(error.message); return; }
    if (count + files.length > MEMORY_MAX_PHOTOS) { status("Choose fewer photos. A memory holds at most 12."); return; }
    busy = true; render();
    try {
      for (const file of files) {
        status(`Preparing ${file.name}…`); const photo = await prepareMemoryPhoto(file); adapter.assertScope(scope);
        if (rev !== revision || key !== selected || destroyed) return;
        const bytes = photo.parts.map((part) => Uint8Array.from(atob(part), (character) => character.charCodeAt(0)));
        prepared.push({ photo, name: file.name, preview: URL.createObjectURL(new Blob(bytes, { type: "image/jpeg" })) });
      }
      uploadScope = scope; status(`${prepared.length} photos prepared locally. Review them, then choose Upload.`);
    } catch (error) { if (rev === revision && !destroyed) { clearFiles(); status(error.message || "Could not prepare the selected photos."); } }
    finally { if (rev === revision && !destroyed) { busy = false; render(); } }
  });
  on($("uploadForm"), "submit", async (event) => {
    event.preventDefault(); try { assertView(); } catch (error) { status(error.message); return; }
    if (adapter.getState().demo) { status("Photo uploads are disabled in the demo preview."); return; }
    const row = currentRow(); if (!row || !prepared.length || !uploadScope || busy) return;
    const scope = uploadScope, rev = revision, key = selected; let completed = 0; busy = true; render();
    try {
      while (prepared.length) {
        adapter.assertScope(scope); const next = prepared[0]; status(`Uploading photo ${completed + 1}…`);
        await adapter.commitIntent({ kind: "add-photo", memory: memorySelector(row), photo: next.photo }, scope);
        if (rev !== revision || key !== selected || destroyed) return;
        prepared.shift(); URL.revokeObjectURL(next.preview); completed++;
      }
      uploadScope = null; status(`${completed} photo${completed === 1 ? "" : "s"} uploaded ${row._private ? "privately" : "to this family"}.`);
    } catch (error) { if (rev === revision && !destroyed) status(`${completed ? `${completed} photos uploaded. ` : ""}${error.message || "Upload failed."} The remaining selection is ready to retry.`); }
    finally { if (rev === revision && !destroyed) { busy = false; render(); } }
  });
  on($("refreshNotes"), "click", () => void refreshNotes());
  on($("comment"), "input", () => { commentId = uid(); });
  on($("commentForm"), "submit", (event) => { event.preventDefault(); const row = currentRow(); if (row) void commit({ kind: "comment", memory: memorySelector(row), text: $("comment").value, operationId: commentId }); });
  on(container, "click", (event) => {
    if (busy) return; const row = currentRow(), button = event.target.closest("[data-memory-album],[data-memory-remove-photo],[data-memory-reaction],[data-memory-remove-note]");
    if (!button || !container.contains(button)) return;
    if (button.hasAttribute("data-memory-album")) { albumFilter = button.dataset.memoryAlbum; selected = ""; pendingSelection = false; clearFiles(); endNotes(); render(); return; }
    if (!row) return;
    if (button.dataset.memoryRemovePhoto) confirm({ kind: "remove-photo", memory: memorySelector(row), photoId: button.dataset.memoryRemovePhoto }, "Remove this photo?", "The photo and its stored parts will be deleted from this memory.", "Remove photo");
    else if (button.dataset.memoryRemoveNote) confirm({ kind: "delete-note", memory: memorySelector(row), noteId: button.dataset.memoryRemoveNote }, "Remove this comment?", "The comment will be removed from this family's conversation.", "Remove comment");
    else if (button.dataset.memoryReaction) { const current = noteRows.find((note) => note.kind === "reaction" && note.uid === adapter.getState().user?.uid)?.text || ""; void commit({ kind: "reaction", memory: memorySelector(row), emoji: current === button.dataset.memoryReaction ? "" : button.dataset.memoryReaction, expectedCurrent: current }); }
  });
  render();
  return { render, reset, refreshNotes, destroy() { destroyed = true; reset(); listeners.forEach((remove) => remove()); container.replaceChildren(); delete container.dataset.memoryPanel; } };
}
