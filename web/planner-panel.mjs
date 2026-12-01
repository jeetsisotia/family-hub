import {
  EVENT_CATEGORIES, EVENT_ALERTS, EVENT_REPEATS, SHOPPING_CATEGORIES, plannerDateInput, plannerRecordKey,
  plannerDraft, plannerPlan, calendarOverview, tasksOverview, shoppingState, shoppingListName, shoppingQuantity
} from "./planner-tools.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dateLabel = (at) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const timeLabel = (at) => new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const money = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value || 0);
const ref = (row, collection) => ({ collection, id: row.id, private: row._private === true });
const FIELDS = {
  event: [["title", "Event title", "text", true], ["category", "Category", EVENT_CATEGORIES], ["startTimeMillis", "Date", "date", true],
    ["time", "Starts at (blank for all day)", "time"], ["endTime", "Ends at (optional)", "time"], ["ownerName", "Whose event", "member"],
    ["participants", "Others attending (names, comma separated)", "text"], ["alert", "Alert preference", EVENT_ALERTS], ["recurrence", "Repeats", EVENT_REPEATS], ["notes", "Notes", "area"]],
  TASK: [["title", "Task", "text", true], ["subtitle", "Details", "area"], ["assignedToName", "Assigned to", "member"], ["dueDateMillis", "Due date (optional)", "date"]],
  SHOPPING: [["title", "Item", "text", true], ["qty", "Quantity (for example 2 kg)", "text"], ["listName", "List", "list"],
    ["category", "Category", SHOPPING_CATEGORIES], ["estPrice", "Estimated price each (₹)", "number"], ["assignedToName", "Who buys it", "member"],
    ["status", "Availability", ["Pending", "Unavailable"]], ["subtitle", "Note (optional)", "area"]]
};

/** Mount mode "calendar" or "tasks" using the shared scoped transaction adapter protocol. */
export function mountPlannerPanel(container, adapter, { mode = "calendar" } = {}) {
  if (!container || !["calendar", "tasks"].includes(mode) || !adapter?.getState || !adapter.captureScope || !adapter.assertScope || !adapter.canWrite || !adapter.commitIntent) {
    throw new Error("Planner tools require scoped state, permissions and transaction adapters.");
  }
  container.dataset.plannerPanel = mode;
  container.innerHTML = `<style>
    [data-planner-panel] .planner-toolbar {display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:12px 0}
    [data-planner-panel] .planner-toolbar label {display:grid;gap:4px;min-width:140px;flex:1}
    [data-planner-panel] .planner-tabs {display:flex;gap:6px;flex-wrap:wrap}
    [data-planner-panel] [aria-pressed="true"] {border-color:var(--accent);color:var(--accent)}
    [data-planner-panel] .planner-weekdays,[data-planner-panel] .planner-month {display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}
    [data-planner-panel] .planner-weekdays {text-align:center;font-size:.75rem;color:var(--muted);margin:12px 0 8px}
    [data-planner-panel] .planner-day {min-height:64px;border:1px solid transparent;border-radius:12px;background:transparent;color:var(--fg);font:inherit;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px}
    [data-planner-panel] .planner-day.today {background:var(--accent-soft,rgba(115,104,245,.1))}
    [data-planner-panel] .planner-day[aria-pressed="true"] {border-color:var(--accent);background:var(--accent-soft,rgba(115,104,245,.1))}
    [data-planner-panel] .planner-day small {font-size:.65rem}
    [data-planner-panel] .planner-day.has-clash small,[data-planner-panel] .planner-clash {color:var(--danger,#b84354)}
    [data-planner-panel] .planner-list li {gap:12px;align-items:flex-start;flex-wrap:wrap}
    [data-planner-panel] .planner-list .grow {min-width:0;flex:1 1 170px;overflow-wrap:anywhere}
    [data-planner-panel] .planner-list .done {text-decoration:line-through;opacity:.65}
    [data-planner-panel] .planner-note {white-space:pre-wrap;overflow-wrap:anywhere}
    [data-planner-panel] .planner-actions {display:flex;gap:6px;flex-wrap:wrap}
    [data-planner-panel] .planner-form,[data-planner-panel] .planner-fields {display:grid;gap:12px}
    [data-planner-panel] .planner-form label {display:grid;gap:5px}
    [data-planner-panel] .planner-form :is(input,textarea,select) {width:100%;min-width:0}
    [data-planner-panel] textarea {font:inherit;background:var(--card);color:var(--fg);padding:10px;border:1px solid var(--line);border-radius:10px;min-height:85px;resize:vertical}
    [data-planner-panel] dialog {width:min(560px,calc(100vw - 28px));max-height:calc(100dvh - 28px);overflow:auto}
    [data-planner-panel] .planner-list input[type="checkbox"] {width:20px;height:20px;margin-top:3px}
    @media(max-width:600px) {[data-planner-panel] .planner-day {min-height:49px}[data-planner-panel] .planner-toolbar label {min-width:120px}}
  </style><div class="card"><div class="eyebrow">${mode === "calendar" ? "Make room for what matters" : "Share the everyday"}</div>
    <div class="row wrap"><h3 class="grow">${mode === "calendar" ? "Your family calendar" : "Tasks & shopping lists"}</h3><button type="button" class="btn primary" data-p="add">${mode === "calendar" ? "Add event" : "Add task"}</button></div>
    <p class="small muted">${mode === "calendar" ? "Plans, birthdays and repeating events, with overlap checks. Alert preferences sync to Android; this view does not schedule browser background notifications." : "Keep tasks, quantities, prices and who is doing what together, in the same lists as Android."}</p>
    <p data-p="status" class="small muted" role="status" aria-live="polite"></p>
    ${mode === "calendar" ? `<nav class="planner-tabs" aria-label="Calendar view"><button class="btn" type="button" data-view="Month">Month</button><button class="btn" type="button" data-view="Week">Week</button><button class="btn" type="button" data-view="Agenda">Agenda</button></nav>
      <div class="planner-toolbar"><button class="btn" type="button" data-p="previous" aria-label="Previous period">←</button><b class="grow" data-p="period"></b><button class="btn" type="button" data-p="next" aria-label="Next period">→</button><button class="btn" type="button" data-p="today">Today</button></div>
      <div class="planner-toolbar"><label class="small">Member<select data-p="member"><option value="">Everyone</option></select></label><label class="small">Category<select data-p="category"><option value="">All categories</option></select></label></div>
      <p class="small planner-clash" data-p="clashes"></p><div data-p="grid"></div>`
      : `<nav class="planner-tabs" aria-label="Task type"><button class="btn" type="button" data-kind="TASK">Tasks</button><button class="btn" type="button" data-kind="SHOPPING">Shopping</button></nav>
      <div class="planner-toolbar"><label class="small">Search<input type="search" data-p="search" placeholder="Items, lists or people"></label><label class="small" data-p="listLabel">Shopping list<select data-p="list"><option value="">All lists</option></select></label>
      <label class="small">Completed<select data-p="completed"><option value="hide">Hide completed</option><option value="show">Show completed</option></select></label></div>`}
  </div><div class="card"><h4 data-p="listTitle"></h4><p class="small muted" data-p="summary"></p><ul class="list planner-list" data-p="rows"></ul></div>
  <dialog data-p="dialog"><form class="planner-form" data-p="form"><h3 data-p="heading"></h3><div class="planner-fields" data-p="fields"></div>
    <label>Space<select data-p="privacy"><option value="family">Family</option><option value="private">Only me</option></select></label>
    <p class="small muted" data-p="editorNote"></p><p class="small muted" data-p="editorStatus" role="status" aria-live="polite"></p>
    <div class="row wrap"><button class="btn" type="button" data-p="delete">Delete</button><span class="grow"></span><button class="btn" type="button" data-p="cancel">Cancel</button><button class="btn primary" type="submit" data-p="save">Save</button></div>
  </form></dialog>`;
  const $ = (name) => container.querySelector(`[data-p="${name}"]`);
  const events = [], on = (node, event, handler) => { node.addEventListener(event, handler); events.push(() => node.removeEventListener(event, handler)); };
  let disposed = false, contextKey = "", generation = 0, busy = false, editor = null, deleteArmed = false;
  let view = "Month", offset = 0, picked = "", taskKind = "TASK", visible = new Map();
  const context = (state) => JSON.stringify([state.user?.uid || "", state.familyId || "", state.space || "all"]);
  const canWrite = (isPrivate, kind) => adapter.canWrite(isPrivate, kind) === true;
  const rawRows = (state) => mode === "calendar" ? state.events || [] : state.tasks || [];
  function reset() {
    generation++; busy = false; editor = null; deleteArmed = false; visible.clear(); offset = 0; picked = "";
    if ($("dialog").open) $("dialog").close();
    $("form").reset(); $("fields").replaceChildren(); $("rows").replaceChildren(); $("status").textContent = ""; $("editorStatus").textContent = "";
    if (mode === "calendar") { $("member").value = ""; $("category").value = ""; }
    else { $("search").value = ""; $("list").value = ""; }
  }
  function choices(node, values, allLabel) {
    const selected = node.value, options = [...new Set(values.filter(Boolean))];
    const html = `<option value="">${allLabel}</option>` + options.map((value) => `<option value="${esc(value)}">${esc(value)}</option>`).join("");
    if (node.innerHTML !== html) node.innerHTML = html;
    node.value = options.includes(selected) ? selected : "";
  }
  function render() {
    if (disposed) return;
    const state = adapter.getState(), next = context(state);
    if (contextKey && contextKey !== next) reset();
    contextKey = next;
    const kind = mode === "calendar" ? "event" : taskKind;
    $("add").disabled = busy || !state.user || (!canWrite(true, kind) && !canWrite(false, kind));
    $("add").textContent = mode === "calendar" ? "Add event" : taskKind === "SHOPPING" ? "Add shopping item" : "Add task";
    if (mode === "calendar") renderCalendar(state); else renderTasks(state);
    if (editor) {
      const allowed = canWrite(editor.row ? editor.row._private === true : $("privacy").value === "private", editor.kind);
      $("save").disabled = busy || !allowed;
      $("delete").disabled = busy || !allowed;
      $("cancel").disabled = busy;
    }
  }
  function renderCalendar(state) {
    const names = [...(state.members || []).map((member) => member.name || member.displayName), ...rawRows(state).map((row) => row.ownerName)];
    choices($("member"), names, "Everyone");
    choices($("category"), [...EVENT_CATEGORIES, ...rawRows(state).map((row) => row.category)], "All categories");
    const overview = calendarOverview(state, { view, offset, member: $("member").value, category: $("category").value });
    container.querySelectorAll("[data-view]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.view === view)));
    $("period").textContent = view === "Month" ? new Date(overview.from).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : `${dateLabel(overview.from)} – ${dateLabel(overview.to)}`;
    $("previous").disabled = $("next").disabled = view === "Agenda" || busy;
    $("clashes").textContent = overview.conflicts.length ? `${overview.conflicts.length} overlap${overview.conflicts.length === 1 ? "" : "s"} in this view and the next 30 days: ` +
      overview.conflicts.slice(0, 2).map(([a, b]) => `${a.rec.title} / ${b.rec.title} (${dateLabel(a.start)})`).join("; ") : "";
    if (view === "Month") {
      if (picked && !overview.cells.some((cell) => cell?.key === picked)) picked = "";
      const gridHtml = `<div class="planner-weekdays">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => `<span>${day}</span>`).join("")}</div>
        <div class="planner-month">${overview.cells.map((cell) => cell ? `<button type="button" class="planner-day${cell.key === plannerDateInput(state.now ?? Date.now()) ? " today" : ""}${cell.clash ? " has-clash" : ""}" data-day="${cell.key}" aria-pressed="${picked === cell.key}" aria-label="${esc(dateLabel(cell.date))}, ${cell.occurrences.length} events${cell.clash ? ", overlapping events" : ""}">
          <span>${cell.day}</span>${cell.occurrences.length ? `<small>${cell.occurrences.length} ${cell.clash ? "!" : "•"}</small>` : ""}</button>` : '<span aria-hidden="true"></span>').join("")}</div>`;
      if ($("grid").innerHTML !== gridHtml) $("grid").innerHTML = gridHtml;
    } else $("grid").replaceChildren();
    const rows = view === "Month" && picked ? overview.shown.filter((entry) => plannerDateInput(entry.start) === picked) : overview.shown;
    $("listTitle").textContent = picked && view === "Month" ? dateLabel(new Date(`${picked}T12:00:00`).getTime()) : view === "Month" ? "This month" : view === "Week" ? "This week" : "Next 30 days";
    $("summary").textContent = `${rows.length} event${rows.length === 1 ? "" : "s"}${view === "Month" ? " · Select a date above to focus the list" : ""}`;
    visible = new Map(rows.filter((entry) => !entry.rec._fromBirthday).map((entry) => [plannerRecordKey(entry.rec, "events"), entry.rec]));
    const html = rows.map((entry) => `<li><div class="grow"><b>${esc(entry.rec.title || "Event")}</b><div class="small muted">${esc(dateLabel(entry.start))} · ${entry.allDay ? "All day" : esc(timeLabel(entry.start) + " – " + timeLabel(entry.end))} · ${entry.rec._private ? "Only me" : "Family"}</div>
      <div class="small muted">${[entry.rec.category, entry.rec.ownerName, entry.rec.participants].filter(Boolean).map(esc).join(" · ")}</div>
      ${entry.rec.notes ? `<p class="small planner-note">${esc(entry.rec.notes)}</p>` : ""}${overview.clashKeys.has(entry.key) ? '<span class="small planner-clash">Overlaps another event</span>' : ""}</div>
      ${entry.rec._fromBirthday ? '<span class="chip">Birthday</span>' : `<button type="button" class="btn" data-edit="${esc(plannerRecordKey(entry.rec, "events"))}" ${busy || !canWrite(entry.rec._private === true, "event") ? "disabled" : ""}>Edit</button>`}</li>`).join("") || '<li class="muted">Nothing planned in this view.</li>';
    if ($("rows").innerHTML !== html) $("rows").innerHTML = html;
  }
  function renderTasks(state) {
    const all = tasksOverview(state, { kind: "SHOPPING" });
    choices($("list"), all.lists.map((list) => list.name), "All lists");
    $("listLabel").hidden = taskKind !== "SHOPPING";
    container.querySelectorAll("[data-kind]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.kind === taskKind)));
    const overview = tasksOverview(state, { kind: taskKind, list: $("list").value, search: $("search").value, showCompleted: $("completed").value === "show" });
    visible = new Map(overview.rows.map((row) => [plannerRecordKey(row), row]));
    $("listTitle").textContent = taskKind === "SHOPPING" ? $("list").value || "All shopping lists" : "Household tasks";
    $("summary").textContent = `${overview.summary.pending} pending · ${overview.summary.completed} ${taskKind === "SHOPPING" ? "bought" : "completed"}` +
      (taskKind === "SHOPPING" ? ` · ${overview.summary.unavailable} unavailable · Estimated to buy: ${money(overview.summary.estimate)}` : "");
    const html = overview.rows.map((row) => {
      const key = esc(plannerRecordKey(row)), allowed = canWrite(row._private === true, taskKind), unavailable = shoppingState(row) === "UNAVAILABLE";
      const subtitle = [row._private ? "Only me" : "Family", taskKind === "SHOPPING" ? shoppingListName(row) : null, row.assignedToName,
        taskKind === "SHOPPING" ? row.qty || row.subtitle : row.dueDateMillis ? `Due ${dateLabel(row.dueDateMillis)}` : null,
        taskKind === "SHOPPING" && typeof row.estPrice === "number" ? `${money(row.estPrice)} each · ${money(row.estPrice * shoppingQuantity(row))} estimated` : null].filter(Boolean).map(esc).join(" · ");
      return `<li><input type="checkbox" data-toggle="${key}" aria-label="${esc(`${row.isCompleted ? "Mark incomplete" : taskKind === "SHOPPING" ? "Mark bought" : "Complete"}: ${row.title}`)}" ${row.isCompleted ? "checked" : ""} ${busy || !allowed ? "disabled" : ""}>
        <div class="grow"><b class="${row.isCompleted ? "done" : ""}">${esc(row.title)}</b><div class="small muted">${subtitle}</div>
        ${row.subtitle && (taskKind !== "SHOPPING" || row.subtitle !== row.qty) ? `<div class="small planner-note">${esc(row.subtitle)}</div>` : ""}
        ${unavailable ? '<span class="chip">Unavailable</span>' : ""}</div><div class="planner-actions">
        ${taskKind === "SHOPPING" && !row.isCompleted ? `<button type="button" class="btn" data-availability="${key}" ${busy || !allowed ? "disabled" : ""}>${unavailable ? "Available again" : "Not in shop"}</button>` : ""}
        <button type="button" class="btn" data-edit="${key}" ${busy || !allowed ? "disabled" : ""}>Edit</button></div></li>`;
    }).join("") || `<li class="muted">${taskKind === "SHOPPING" ? "No items match this shopping view." : "No tasks match this view."}</li>`;
    if ($("rows").innerHTML !== html) $("rows").innerHTML = html;
  }
  function openEditor(row = null) {
    if (busy) return;
    const state = adapter.getState();
    if (context(state) !== contextKey) { reset(); render(); return; }
    const kind = mode === "calendar" ? "event" : row?.type === "SHOPPING" ? "SHOPPING" : taskKind;
    const isPrivate = row ? row._private === true : state.space === "personal" || !state.familyId || !canWrite(false, kind);
    if (!canWrite(isPrivate, kind)) return;
    try {
      const scope = adapter.captureScope(); adapter.assertScope(scope);
      const fields = plannerDraft(kind, row || {}, state.now ?? Date.now());
      if (!row && mode === "calendar" && picked) fields.startTimeMillis = picked;
      if (!row && kind === "SHOPPING" && $("list").value) fields.listName = $("list").value;
      editor = { kind, row, fields, scope, operationId: crypto.randomUUID(), generation };
      deleteArmed = false; $("editorStatus").textContent = ""; $("delete").textContent = "Delete"; $("delete").hidden = !row;
      $("heading").textContent = `${row ? "Edit" : "Add"} ${kind === "event" ? "event" : kind === "SHOPPING" ? "shopping item" : "task"}`;
      const memberListId = `planner-members-${mode}`, shoppingListId = `planner-lists-${mode}`;
      $("fields").innerHTML = FIELDS[kind].map(([key, label, control, required]) => {
        const value = fields[key] ?? "", attrs = `data-planner-field="${key}" ${required ? "required" : ""}`;
        let input;
        if (Array.isArray(control)) {
          const values = [...control]; if (value && !values.includes(value)) values.push(value);
          input = `<select ${attrs}>${values.map((option) => `<option value="${esc(option)}" ${option === value ? "selected" : ""}>${esc(option)}</option>`).join("")}</select>`;
        } else if (control === "area") input = `<textarea ${attrs}>${esc(value)}</textarea>`;
        else input = `<input ${attrs} type="${["member", "list"].includes(control) ? "text" : control}" value="${esc(value)}" ${control === "number" ? 'min="0" step="0.01"' : ""}
          ${control === "member" ? `list="${memberListId}"` : control === "list" ? `list="${shoppingListId}"` : ""}>`;
        return `<label>${label}${input}</label>`;
      }).join("") + `<datalist id="${memberListId}">${(state.members || []).map((member) => `<option value="${esc(member.name || member.displayName || "")}">`).join("")}</datalist>
        <datalist id="${shoppingListId}">${tasksOverview(state, { kind: "SHOPPING" }).lists.map((list) => `<option value="${esc(list.name)}">`).join("")}</datalist>`;
      $("privacy").value = isPrivate ? "private" : "family"; $("privacy").disabled = !!row;
      $("privacy").querySelector('[value="family"]').disabled = !state.familyId || !canWrite(false, kind);
      $("editorNote").textContent = kind === "event" ? "Changes to a repeating event apply to the whole series. Alert preferences sync with Android." : row ? "This entry keeps its current space." : "Only me keeps this entry private to your account.";
      $("dialog").showModal(); render();
    } catch (error) { $("status").textContent = error.message; }
  }
  function closeEditor() { editor = null; deleteArmed = false; if ($("dialog").open) $("dialog").close(); $("form").reset(); }
  async function perform(intent, scope, onSaved = () => {}) {
    if (busy || disposed) return;
    const lifetime = generation;
    if (context(adapter.getState()) !== contextKey) { reset(); render(); return; }
    const feedback = editor ? $("editorStatus") : $("status");
    try {
      scope ||= adapter.captureScope(); adapter.assertScope(scope);
      const plan = plannerPlan(intent, adapter.getState());
      if (plan.mutations.some((change) => !canWrite(change.private, change.recordType))) throw new Error("Edit access is needed for this action.");
      busy = true; feedback.textContent = "Saving…"; render();
      const result = await adapter.commitIntent(intent, scope); adapter.assertScope(scope);
      if (disposed || lifetime !== generation) return;
      onSaved(); $("status").textContent = result.result || "Saved.";
    } catch (error) {
      if (disposed || lifetime !== generation) return;
      try { if (scope) adapter.assertScope(scope); } catch { return; }
      feedback.textContent = error.message || "Could not save. Please try again.";
    } finally { if (!disposed && lifetime === generation) { busy = false; render(); } }
  }
  on($("add"), "click", () => openEditor());
  on($("cancel"), "click", closeEditor);
  on($("dialog"), "cancel", (event) => { if (busy) event.preventDefault(); else editor = null; });
  on($("privacy"), "change", render);
  on($("form"), "submit", (event) => {
    event.preventDefault(); if (!editor) return;
    const current = editor, fields = Object.fromEntries([...$("fields").querySelectorAll("[data-planner-field]")].map((input) => [input.dataset.plannerField, input.value]));
    void perform({ kind: current.kind === "event" ? "event-save" : "task-save", taskType: current.kind, operationId: current.operationId,
      record: current.row ? ref(current.row, current.kind === "event" ? "events" : "tasks") : undefined,
      private: $("privacy").value === "private", fields, base: current.row ? current.fields : undefined }, current.scope, closeEditor);
  });
  on($("delete"), "click", () => {
    if (!editor?.row || busy) return;
    if (!deleteArmed) {
      deleteArmed = true; $("delete").textContent = editor.row._private ? "Delete permanently" : "Move to deleted";
      $("editorStatus").textContent = editor.kind === "event" ? "Choose the delete button again to remove this event and every repeat." : "Choose the delete button again to remove this entry.";
      return;
    }
    void perform({ kind: "planner-delete", record: ref(editor.row, editor.kind === "event" ? "events" : "tasks"), expectedUpdatedAt: editor.row.updatedAt ?? null }, editor.scope, closeEditor);
  });
  on($("rows"), "click", (event) => {
    const edit = event.target.closest("[data-edit]"), availability = event.target.closest("[data-availability]");
    if (edit && !edit.disabled) { const row = visible.get(edit.dataset.edit); if (row) openEditor(row); }
    else if (availability && !availability.disabled) {
      const row = visible.get(availability.dataset.availability);
      if (row) void perform({ kind: "shopping-status", record: ref(row, "tasks"), status: shoppingState(row) === "UNAVAILABLE" ? "Pending" : "Unavailable" });
    }
  });
  if (mode === "calendar") {
    container.querySelectorAll("[data-view]").forEach((button) => on(button, "click", () => { view = button.dataset.view; offset = 0; picked = ""; render(); }));
    on($("previous"), "click", () => { offset--; picked = ""; render(); });
    on($("next"), "click", () => { offset++; picked = ""; render(); });
    on($("today"), "click", () => { offset = 0; picked = plannerDateInput(adapter.getState().now ?? Date.now()); render(); });
    for (const name of ["member", "category"]) on($(name), "change", render);
    on($("grid"), "click", (event) => { const button = event.target.closest("[data-day]"); if (button) { const day = button.dataset.day; picked = picked === day ? "" : day; render(); $("grid").querySelector(`[data-day="${day}"]`)?.focus(); } });
  } else {
    container.querySelectorAll("[data-kind]").forEach((button) => on(button, "click", () => { taskKind = button.dataset.kind; render(); }));
    on($("search"), "input", render); for (const name of ["list", "completed"]) on($(name), "change", render);
    on($("rows"), "change", (event) => {
      const input = event.target.closest("[data-toggle]"); if (!input || input.disabled) return;
      const row = visible.get(input.dataset.toggle); if (row) void perform({ kind: "task-toggle", record: ref(row, "tasks"), completed: input.checked });
    });
  }
  render();
  return { render, reset, open: openEditor, destroy() { disposed = true; reset(); events.forEach((remove) => remove()); container.replaceChildren(); delete container.dataset.plannerPanel; } };
}
