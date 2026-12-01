import { RECYCLE_COLLECTIONS, recycleKey, recycleDate, recycleSelector, restorePermission } from "./recycle-tools.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const labels = { items: "Saved records", events: "Calendar", expenses: "Finance", tasks: "Tasks", trips: "Travel" };
const date = (value) => { const ms = recycleDate(value); return ms == null ? "Date unavailable" : new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }); };
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const keyFor = (state) => JSON.stringify([state.user?.uid || "", state.familyId || "", state.access?.verified === true, state.access?.active === true, state.access?.admin === true, state.access?.perms || {}]);

/** Restore-only panel. No permanent-delete, purge, reset or bulk action exists. */
export function mountRecyclePanel(container, adapter) {
  if (!container || !["getState", "captureScope", "assertScope", "load", "restore"].every((key) => typeof adapter?.[key] === "function")) throw new Error("Recently deleted requires state, session and restore adapters.");
  container.dataset.recyclePanel = "";
  container.innerHTML = `<style>
      [data-recycle-panel] .recycle-filters { display:flex; gap:12px; align-items:end; flex-wrap:wrap; margin:14px 0; }
      [data-recycle-panel] .recycle-filters label { display:grid; gap:5px; flex:1 1 130px; }
      [data-recycle-panel] .recycle-list li { flex-wrap:wrap; gap:12px; align-items:center; }
      [data-recycle-panel] .recycle-list li>div:first-child { flex:1 1 18rem; min-width:0; overflow-wrap:anywhere; }
      [data-recycle-panel] .recycle-list p { margin:5px 0; }
    </style><div class="card"><div class="row wrap"><div class="grow"><div class="eyebrow">Bring back what you need</div><h3>Recently deleted</h3></div>
      <button type="button" class="btn" data-recycle="refresh">Refresh deleted records</button></div>
      <p class="small muted">Restore saved records, calendar entries, transactions, tasks and trips to their original space. Family restoration follows your section access.</p>
      <p class="small" data-recycle="status" role="status" aria-live="polite"></p><p class="small muted" data-recycle="checked"></p>
      <div class="recycle-filters"><label class="small">Space<select data-recycle="space"><option value="all">Both spaces</option><option value="private">Only me</option><option value="family">Family</option></select></label>
        <label class="small">Section<select data-recycle="collection"><option value="all">All sections</option>${RECYCLE_COLLECTIONS.map((key) => `<option value="${key}">${labels[key]}</option>`).join("")}</select></label>
        <label class="small">Find a record<input type="search" data-recycle="search" placeholder="Search titles"></label></div>
      <ul class="list recycle-list" data-recycle="list"></ul><p class="small muted" data-recycle="limit"></p>
    </div>`;
  const $ = (key) => container.querySelector(`[data-recycle="${key}"]`), listeners = [];
  const on = (element, event, handler) => { element.addEventListener(event, handler); listeners.push(() => element.removeEventListener(event, handler)); };
  let context = "", revision = 0, loaded = null, busy = false, selectedScope = null, destroyed = false;
  function reset() {
    revision++; context = ""; loaded = null; selectedScope = null; busy = false;
    $("status").textContent = ""; $("checked").textContent = ""; $("list").replaceChildren(); $("limit").textContent = "";
    $("search").value = ""; $("space").value = "all"; $("collection").value = "all";
  }
  async function refresh() {
    if (busy || destroyed) return;
    const state = adapter.getState(); if (!state.user || state.demo) return;
    const scope = adapter.captureScope(), rev = revision; busy = true; loaded = null; selectedScope = null;
    $("status").textContent = "Checking the server for deleted records…"; render();
    try {
      const result = await adapter.load(scope); adapter.assertScope(scope);
      if (rev !== revision || destroyed) return;
      loaded = result; selectedScope = scope;
      $("status").textContent = result.errors.length ? `Some sections could not refresh. ${result.errors.join(" ")}` : `${result.rows.length} deleted record${result.rows.length === 1 ? "" : "s"} found.`;
    } catch (error) { if (rev === revision && !destroyed) $("status").textContent = error.message || "Could not refresh Recently deleted."; }
    finally { if (rev === revision && !destroyed) { busy = false; render(); } }
  }
  function liveAccess(state) {
    const access = state.access;
    return !!state.user?.uid && !!state.familyId && access?.verified === true && access.uid === state.user.uid && access.familyId === state.familyId
      ? { active: access.active === true, admin: access.admin === true, perms: access.perms || {} }
      : { active: false, admin: false, perms: {} };
  }
  function render() {
    if (destroyed) return;
    const state = adapter.getState(), key = keyFor(state);
    if (key !== context) { reset(); context = key; $("space").value = state.space === "personal" ? "private" : state.space === "family" ? "family" : "all"; }
    const access = liveAccess(state), space = $("space").value, collection = $("collection").value, term = $("search").value.trim().toLowerCase();
    const rows = (loaded?.rows || []).filter((row) => (row.private || access.active) && (space === "all" || row.private === (space === "private")) &&
      (collection === "all" || row.collection === collection) && (!term || [row.record.title, row.record.name, row.record.destination, row.record.type].some((value) => String(value || "").toLowerCase().includes(term))));
    $("list").innerHTML = rows.slice(0, 300).map((row) => {
      const record = row.record, title = record.title || record.name || record.destination || "Untitled record";
      const allowed = restorePermission(row.collection, record, row.private ? { private: true } : access);
      const detail = [row.private ? "Only me" : "Family", labels[row.collection], record.type && String(record.type).replaceAll("_", " "), `Deleted ${date(record.deletedAt)}`].filter(Boolean).join(" · ");
      return `<li><div><b>${esc(title)}</b><p class="small muted">${esc(detail)}</p>${row.collection === "expenses" && Number.isFinite(record.amountInr) ? `<p class="small">${esc(money.format(record.amountInr))}${record.isPaid === false ? " · Unpaid" : ""}</p>` : ""}
        ${allowed ? "" : '<p class="small muted">View only. A member with edit access or a family admin can restore this record.</p>'}</div><button type="button" class="btn" data-recycle-restore="${esc(recycleKey(row))}" ${busy || !allowed ? "disabled" : ""}>Restore</button></li>`;
    }).join("") || `<li class="muted">${busy ? "Loading deleted records…" : !loaded ? "Refresh to see records that can be restored." : loaded.errors.length ? "No matching records from the sections that loaded. Some sections need another refresh." : "No deleted records match this view."}</li>`;
    $("limit").textContent = rows.length > 300 ? `Showing the first 300 of ${rows.length} matches. Narrow the filters to find another record.` : "";
    $("checked").textContent = loaded ? `Checked ${new Date(loaded.checkedAt).toLocaleString("en-IN")}. Skipped occurrences and records moved into private space are excluded.` : "";
    $("refresh").disabled = busy || !state.user || state.demo === true;
    for (const key of ["space", "collection", "search"]) $(key).disabled = busy;
  }
  on($("refresh"), "click", () => void refresh());
  for (const key of ["space", "collection"]) on($(key), "change", render);
  on($("search"), "input", render);
  on($("list"), "click", async (event) => {
    const button = event.target.closest("[data-recycle-restore]"); if (!button || busy || !loaded || !selectedScope) return;
    const row = loaded.rows.find((entry) => recycleKey(entry) === button.dataset.recycleRestore); if (!row) return;
    const scope = selectedScope, rev = revision; busy = true; render();
    if (rev !== revision || destroyed) return;
    try {
      adapter.assertScope(scope); const result = await adapter.restore(recycleSelector(row), scope);
      if (rev !== revision || destroyed) return;
      loaded.rows = loaded.rows.filter((entry) => recycleKey(entry) !== recycleKey(row)); $("status").textContent = result.result || "Record restored.";
    } catch (error) { if (rev === revision && !destroyed) $("status").textContent = error.message || "The record could not be restored."; }
    finally { if (rev === revision && !destroyed) { busy = false; render(); } }
  });
  render();
  return { render, reset, refresh, destroy() { destroyed = true; reset(); listeners.forEach((remove) => remove()); container.replaceChildren(); delete container.dataset.recyclePanel; } };
}
