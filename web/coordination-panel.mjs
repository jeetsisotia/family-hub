import { BRIEF_SECTIONS, coordinationRecordKey, settlementOverview, goalStatus, challengeStatus, familyTimeline, weeklyBrief } from "./coordination-tools.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const cash = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const money = (value) => cash.format(value || 0);
const date = (value) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const scopeName = (isPrivate) => isPrivate ? "Only me" : "Family";
const selector = (row) => ({ id: row.id, private: !!row._private });
const contextKey = (state) => `${state.user?.uid || ""}/${state.familyId || ""}/${state.space || "all"}`;
const operationId = () => crypto.randomUUID();
const visible = (row, space) => !["personal", "family"].includes(space) || (row._private === true) === (space === "personal");

/** Same adapter as finance/health:
 * {getState,captureScope,assertScope,canWrite(private,type),commitIntent,
 *  openRecord?(type,row)}. getState includes items,expenses,tasks,events,members,
 * family,user,familyId,space,now?. Host re-reads coordinationPlan.reads before
 * applying mutations and must call reset() on account/family teardown.
 * All monetary actions record history only; this module never moves money.
 */
export function mountCoordinationPanel(container, adapter) {
  if (!container || !adapter?.getState || !adapter.captureScope || !adapter.assertScope || !adapter.canWrite || !adapter.commitIntent) throw new Error("Coordination tools require state, session, permission and transaction adapters.");
  container.dataset.coordinationPanel = "";
  container.innerHTML = `
    <style>
      [data-coordination-panel] .coord-tabs,[data-coordination-panel] .coord-actions { display:flex; flex-wrap:wrap; gap:8px; }
      [data-coordination-panel] .coord-tabs { margin:0 0 16px; }
      [data-coordination-panel] .coord-tabs [aria-pressed="true"] { color:var(--accent); border-color:var(--accent); }
      [data-coordination-panel] .coord-form { display:grid; gap:12px; }
      [data-coordination-panel] .coord-form label { display:grid; gap:5px; }
      [data-coordination-panel] .coord-form :is(input,select,textarea) { width:100%; min-width:0; }
      [data-coordination-panel] .coord-form textarea { font:inherit; color:var(--fg); background:var(--card); border:1px solid var(--line); border-radius:10px; padding:10px; }
      [data-coordination-panel] .coord-number { font-size:1.3rem; font-weight:700; margin:8px 0; }
      [data-coordination-panel] .coord-list li { display:flex; gap:12px; align-items:flex-start; flex-wrap:wrap; }
      [data-coordination-panel] .coord-list li>div:first-child { flex:1 1 12rem; min-width:0; overflow-wrap:anywhere; }
      [data-coordination-panel] progress { display:block; height:9px; width:100%; margin:12px 0; accent-color:var(--accent); }
      [data-coordination-panel] .coord-filters { display:flex; gap:12px; flex-wrap:wrap; align-items:end; margin-bottom:16px; }
      [data-coordination-panel] .coord-filters label { display:grid; gap:5px; min-width:9rem; }
      [data-coordination-panel] .coord-choices { display:flex; flex-wrap:wrap; gap:10px 16px; padding:12px 0; }
      [data-coordination-panel] .coord-choices label { display:flex; align-items:center; gap:6px; }
      [data-coordination-panel] .coord-choices input { width:auto; }
      [data-coordination-panel] .coord-history { max-height:22rem; overflow:auto; }
      [data-coordination-panel] dialog { max-height:calc(100dvh - 32px); overflow:auto; }
      [data-coordination-panel] .coord-brief h4 { margin:0 0 10px; }
      [data-coordination-panel] .coord-brief p { overflow-wrap:anywhere; }
    </style>
    <div class="card"><div class="eyebrow">Better together</div><h3>Shared plans &amp; progress</h3>
      <p class="small muted">Settle shared expenses, record savings and catch up on the week using the same records as your mobile app.</p>
      <p class="small muted" data-c="status" role="status" aria-live="polite"></p></div>
    <nav class="coord-tabs" aria-label="Family coordination">
      ${[["settlements", "Settle up"], ["savings", "Goals & challenges"], ["brief", "Weekly brief"], ["activity", "Family activity"]].map(([key, title]) => `<button type="button" class="btn" data-coord-tab="${key}" aria-pressed="${key === "settlements"}">${title}</button>`).join("")}
    </nav>
    <section data-coord-view="settlements">
      <div class="card"><div class="row wrap"><h3 class="grow">Who owes whom</h3>${adapter.openRecord ? '<button type="button" class="btn" data-coord-add="settle">Add split record</button>' : ""}</div>
        <p class="small muted">Suggested repayments use equal, exact, percentage or share splits. Private and family ledgers stay separate. Record a repayment after paying the person yourself.</p>
        <div class="coord-filters"><label class="small">Ledger<select data-c="ledger"></select></label><label class="small">Trip or group<select data-c="group"></select></label></div>
        <p class="small muted" data-c="splitSummary"></p><div data-c="splitWarnings"></div><div class="grid two" data-c="balances"></div>
      </div><div class="card"><h3>Suggested repayments</h3><ul class="list coord-list" data-c="repayments"></ul></div>
      <div class="card"><h3>Split records</h3><ul class="list coord-list" data-c="splitHistory"></ul></div>
    </section>
    <section data-coord-view="savings" class="hidden"><div class="card"><div class="row wrap"><h3 class="grow">Goals &amp; savings challenges</h3>
      ${adapter.openRecord ? '<button class="btn" type="button" data-coord-add="goal">Add goal</button><button class="btn" type="button" data-coord-add="challenge">Add challenge</button>' : ""}</div>
      <p class="small muted">Contributions and withdrawals update your saved history. They do not move money or create a bank transaction.</p>
      <label class="small"><input type="checkbox" data-c="archived"> Include archived goals</label></div>
      <div class="grid two" data-c="savings"></div>
    </section>
    <section data-coord-view="brief" class="hidden"><div class="card"><h3>Your weekly brief</h3><p class="small muted" data-c="briefIntro"></p>
      <details><summary>Choose sections</summary><div class="coord-choices">${BRIEF_SECTIONS.map((section) => `<label class="small"><input type="checkbox" data-coord-brief="${section}" checked>${section}</label>`).join("")}</div></details></div>
      <div class="grid two" data-c="brief"></div>
    </section>
    <section data-coord-view="activity" class="hidden"><div class="card"><h3>Family activity</h3>
      <p class="small muted">A shared timeline of tasks, calendar, reminders, documents and money entries. Personal, health, identity and note records are excluded. Document numbers and notes stay out of this view.</p>
      <div class="coord-filters"><label class="small">Kind<select data-c="activityKind"><option value="">All activity</option>${["Money", "Tasks", "Calendar", "Reminders", "Documents"].map((kind) => `<option>${kind}</option>`).join("")}</select></label>
        <label class="small">Person<select data-c="activityWho"></select></label></div><ul class="list coord-list" data-c="activity"></ul></div>
    </section>
    <dialog data-c="dialog" aria-label="Record a savings or repayment action"><form class="coord-form" data-c="form">
      <h3 data-c="dialogTitle"></h3><p class="small muted" data-c="dialogDescription"></p>
      <label data-c="directionRow">Action<select data-c="direction"><option value="save">Contribution</option><option value="withdraw">Withdrawal</option></select></label>
      <label data-c="amountRow"><span data-c="amountLabel">Amount (₹)</span><input data-c="amount" type="number" min="0.01" step="0.01" required></label>
      <label data-c="noteRow">Note (optional)<textarea data-c="note" maxlength="1000" rows="2"></textarea></label>
      <p class="small muted" data-c="dialogStatus" role="status" aria-live="polite"></p>
      <div class="coord-actions"><button class="btn primary" data-c="confirm" type="submit">Record contribution</button><button class="btn" data-c="cancel" type="button">Cancel</button></div>
    </form></dialog>`;
  const $ = (name) => container.querySelector(`[data-c="${name}"]`), listeners = [];
  const on = (node, type, handler) => { node.addEventListener(type, handler); listeners.push(() => node.removeEventListener(type, handler)); };
  const html = (node, value) => { if (node.dataset.rendered !== value) { node.innerHTML = value; node.dataset.rendered = value; } };
  const allowed = (privateScope, type) => !!adapter.canWrite(!!privateScope, type);
  let context = "", viewScope = null, revision = 0, disposed = false, busy = false, editor = null, tab = "settlements", currentSplit = null;
  let savings = new Map(), splitRows = new Map(), briefSections = new Set(BRIEF_SECTIONS);
  const say = (value) => { $("status").textContent = value; };
  function assertView() {
    if (!viewScope || context !== contextKey(adapter.getState())) throw new Error("Account or space changed. Reopen this action in the current view.");
    adapter.assertScope(viewScope);
  }
  function current(scope) { try { adapter.assertScope(scope); return !disposed && context === contextKey(adapter.getState()); } catch { return false; } }
  function closeEditor() { if ($("dialog").open) $("dialog").close(); editor = null; $("form").reset(); $("dialogStatus").textContent = ""; $("dialogTitle").textContent = ""; $("dialogDescription").textContent = ""; }
  function reset() {
    revision++; busy = false; context = ""; viewScope = null; currentSplit = null; savings.clear(); splitRows.clear(); closeEditor(); say("");
    $("group").value = ""; $("archived").checked = false; $("activityKind").value = ""; $("activityWho").value = "";
    for (const name of ["ledger", "group", "activityWho"]) { $(name).replaceChildren(); delete $(name).dataset.rendered; }
    for (const name of ["balances", "repayments", "splitHistory", "savings", "brief", "activity", "splitWarnings"]) { $(name).replaceChildren(); delete $(name).dataset.rendered; }
    $("splitSummary").textContent = ""; $("briefIntro").textContent = "";
  }
  function show(next) {
    if (!["settlements", "savings", "brief", "activity"].includes(next)) return;
    tab = next;
    for (const node of container.querySelectorAll("[data-coord-tab]")) node.setAttribute("aria-pressed", String(node.dataset.coordTab === tab));
    for (const node of container.querySelectorAll("[data-coord-view]")) node.classList.toggle("hidden", node.dataset.coordView !== tab);
    render();
  }
  function readPreferences(uid) {
    briefSections = new Set(BRIEF_SECTIONS);
    try { const value = JSON.parse(localStorage.getItem(`sarah_brief_sections:${uid}`)); if (Array.isArray(value)) briefSections = new Set(value.filter((section) => BRIEF_SECTIONS.includes(section))); } catch { /* Preferences are optional. */ }
    for (const node of container.querySelectorAll("[data-coord-brief]")) node.checked = briefSections.has(node.dataset.coordBrief);
  }
  function renderSplits(state) {
    const ledgerChoices = state.space === "personal" || !state.familyId ? [true] : state.space === "family" ? [false] : [false, true];
    const previousLedger = $("ledger").value, chosen = ledgerChoices.includes(previousLedger === "private") && previousLedger ? previousLedger : ledgerChoices[0] ? "private" : "family";
    html($("ledger"), ledgerChoices.map((isPrivate) => `<option value="${isPrivate ? "private" : "family"}">${scopeName(isPrivate)}</option>`).join("")); $("ledger").value = chosen;
    const privateScope = chosen === "private", overview = settlementOverview(state, { private: privateScope });
    let group = $("group").value; if (!overview.groups.includes(group)) group = "";
    html($("group"), '<option value="">All groups</option>' + overview.groups.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join("")); $("group").value = group;
    currentSplit = settlementOverview(state, { private: privateScope, group }); splitRows = new Map(currentSplit.rows.map((row) => [coordinationRecordKey(row), row]));
    $("splitSummary").textContent = `${scopeName(privateScope)} · ${currentSplit.rows.length} open record${currentSplit.rows.length === 1 ? "" : "s"} · Shared costs ${money(currentSplit.sharedCost)} · Repayments recorded ${money(currentSplit.repayments)}`;
    html($("splitWarnings"), currentSplit.skipped.length ? `<p class="small">${currentSplit.skipped.length} record${currentSplit.skipped.length === 1 ? " was" : "s were"} excluded because the payer or split is incomplete. Edit the marked records below to include them.</p>` : "");
    html($("balances"), Object.entries(currentSplit.net).map(([name, value]) => `<div><div class="small muted">${esc(name)} ${value > 0 ? "should receive" : "owes"}</div><div class="coord-number">${money(Math.abs(value))}</div></div>`).join("") || '<p class="small muted">No outstanding balance from the valid records in this ledger.</p>');
    html($("repayments"), currentSplit.suggestions.map((entry, index) => `<li><div><b>${esc(entry.from)} → ${esc(entry.to)}</b><div class="small muted">${money(entry.amount)} · ${esc(group || "All groups")}</div></div>
      ${allowed(privateScope, "settle") && currentSplit.anchor ? `<button type="button" class="btn primary" data-coord-pay="${index}" ${busy ? "disabled" : ""}>Record repayment</button>` : ""}</li>`).join("") || '<li class="muted">No repayment is currently suggested. Add a split record to start tracking shared costs.</li>');
    html($("splitHistory"), [...currentSplit.rows].sort((a, b) => (b.createdAtMillis || b.createdAt || 0) - (a.createdAtMillis || a.createdAt || 0)).map((row) => `<li><div><b>${esc(row.title || "Split record")}</b>
      <div class="small muted">${money(row.amountInr)} · ${row.isPayment ? "Repayment" : esc(row.splitMode || "Equally")} · Paid by ${esc(row.paidBy || "not recorded")}${row.trip ? ` · ${esc(row.trip)}` : ""}</div>
      ${currentSplit.skipped.includes(row.id) ? '<span class="tag">Needs a complete payer and split</span>' : ""}</div>${adapter.openRecord && allowed(row._private, "settle") ? `<button type="button" class="btn" data-coord-edit="${esc(coordinationRecordKey(row))}" data-coord-type="settle" ${busy ? "disabled" : ""}>Edit</button>` : ""}</li>`).join("") || '<li class="muted">No open split records in this ledger.</li>');
  }
  function historyMarkup(status) {
    if (!status.contributions.length) return '<p class="small muted">No contribution history recorded yet.</p>';
    return `<details><summary>Contribution history (${status.contributions.length})</summary><p class="small muted">${status.byMember.map((entry) => `${esc(entry.name)}: ${money(entry.amount)}`).join(" · ")}</p>
      <ul class="list coord-list coord-history">${status.contributions.map((entry) => `<li><div><b>${money(entry.amount)}</b> · ${esc(entry.by || "Someone")}<div class="small muted">${date(entry.at)}${entry.note ? ` · ${esc(entry.note)}` : ""}</div></div></li>`).join("")}</ul></details>`;
  }
  function renderSavings(state) {
    const rows = (state.items || []).filter((row) => row.isDeleted !== true && ["goal", "challenge"].includes(row.type) && visible(row, state.space) && ($("archived").checked || row.archived !== true));
    savings = new Map(rows.map((row) => [coordinationRecordKey(row), row]));
    html($("savings"), rows.map((row) => {
      const key = esc(coordinationRecordKey(row)), challenge = row.type === "challenge", status = challenge ? challengeStatus(row, state.expenses || [], state.now) : goalStatus(row, state.now);
      const canEdit = allowed(row._private, row.type), noSpend = status.noSpend;
      let body = noSpend ? `<div class="coord-number">${noSpend.days} / ${noSpend.goal} days</div><p class="small muted">${noSpend.streak}-day current streak · ${noSpend.spentDays} day${noSpend.spentDays === 1 ? "" : "s"} with spending. From recorded transactions in this record's ${scopeName(row._private).toLowerCase()} space.</p>`
        : `<div class="coord-number">${money(status.saved)} <span class="small muted">of ${money(status.target)}</span></div><progress value="${Math.round(status.progress * 100)}" max="100" aria-label="Savings progress"></progress>
          <p class="small muted">${status.reached ? "Target reached" : `${money(status.remaining)} remaining`}${status.monthlyNeeded !== null && !challenge ? ` · ${money(status.monthlyNeeded)} per month to the saved target date` : ""}</p>`;
      if (challenge) body += `<p class="small muted">${esc(status.kind)} · ${status.step ? `${status.weekly ? "Week" : "Day"} ${status.step} of ${status.length}` : "Starts " + date(status.start)}${status.finished ? " · Schedule finished" : ""}${!status.startRecorded ? " · Start date is missing; edit this challenge for a reliable schedule" : ""}</p>`;
      if (challenge && !noSpend) body += `<p class="small muted">Planned by today ${money(status.dueSoFar)} · ${money(Math.abs(status.versusPlan))} ${status.versusPlan >= 0 ? "ahead of" : "behind"} the saved schedule.</p>`;
      return `<article class="card"><div class="row wrap"><h3 class="grow">${esc(row.title || (challenge ? "Savings challenge" : "Savings goal"))}</h3><span class="tag">${scopeName(row._private)}</span>${row.archived ? '<span class="tag">Archived</span>' : ""}</div>${body}
        <div class="coord-actions">${canEdit && !row.archived && !noSpend ? `<button class="btn primary" type="button" data-coord-contribute="${key}" ${busy ? "disabled" : ""}>Record contribution</button>
          ${challenge && status.stepAmount > 0 && status.step > 0 && !status.finished && status.startRecorded ? `<button class="btn" type="button" data-coord-step="${key}" ${busy ? "disabled" : ""}>Record ${status.weekly ? "week" : "day"} ${status.step}: ${money(status.stepAmount)}</button>` : ""}` : ""}
          ${adapter.openRecord && canEdit ? `<button class="btn" type="button" data-coord-edit="${key}" data-coord-type="${row.type}" ${busy ? "disabled" : ""}>Edit</button>` : ""}
          ${canEdit && !challenge ? `<button class="btn" type="button" data-coord-archive="${key}" ${busy ? "disabled" : ""}>${row.archived ? "Restore" : "Archive"}</button>` : ""}</div>
        ${noSpend ? "" : historyMarkup(status)}</article>`;
    }).join("") || '<div class="card muted">No goals or savings challenges in this space. Add a record to begin.</div>');
  }
  function renderBrief(state) {
    const brief = weeklyBrief(state), tags = (row) => `<span class="tag">${scopeName(row._private)}</span>`;
    $("briefIntro").textContent = `${date(brief.from)} – ${date(brief.to)} · Based on accessible records in ${state.space === "personal" ? "Personal" : state.space === "family" ? "Family" : "Everything"}. Refreshes as synced records change.`;
    const blocks = {
      Events: `<p>${brief.eventCount} event${brief.eventCount === 1 ? "" : "s"} this week${brief.conflicts ? ` · ${brief.conflicts} timed overlap${brief.conflicts === 1 ? "" : "s"}` : ""}.</p>${brief.events.map((entry) => `<p class="small"><b>${esc(entry.rec.title || "Event")}</b> ${tags(entry.rec)}<br><span class="muted">${date(entry.start)} · ${entry.allDay ? "All day" : new Date(entry.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></p>`).join("")}`,
      Tasks: `<p>${brief.tasks.open} open task${brief.tasks.open === 1 ? "" : "s"} · ${brief.tasks.shopping} shopping item${brief.tasks.shopping === 1 ? "" : "s"} remaining.</p>${brief.tasks.due.map((row) => `<p class="small"><b>${esc(row.title || "Task")}</b> ${tags(row)}<br><span class="muted">Due ${date(row.dueDateMillis)}</span></p>`).join("")}`,
      Bills: `<p>${brief.dues.length} open due${brief.dues.length === 1 ? "" : "s"} in the coming week.</p>${brief.dues.slice(0, 6).map((row) => `<p class="small"><b>${esc(row.title)}</b> ${tags(row)}<br><span class="muted">${date(row.dueMillis)} · ${money(row.amount)}${row.projected ? " · Projected" : ""}</span></p>`).join("")}`,
      Documents: `<p>${brief.documents.expired} expired · ${brief.documents.soon} due soon.</p>${brief.documents.next ? `<p class="small"><b>${esc(brief.documents.next.row.title)}</b> ${tags(brief.documents.next.row)}<br><span class="muted">Expires ${date(brief.documents.next.expiry)}</span></p>` : '<p class="small muted">No upcoming expiry within the saved reminder windows.</p>'}`,
      Maintenance: brief.maintenance.map((entry) => `<p class="small"><b>${esc(entry.row.title || "Maintenance")}</b> ${tags(entry.row)}<br><span class="muted">${entry.label}: ${date(entry.at)}${entry.overdue ? " · Overdue" : ""}</span></p>`).join("") || '<p class="small muted">No saved maintenance dates due within 30 days.</p>',
      Activity: `<p>${brief.activity.length} shared update${brief.activity.length === 1 ? "" : "s"} in the last seven days.</p><p class="small muted">Open Family activity to see the timeline. Personal and sensitive records are excluded.</p>`,
      Money: brief.money.map((entry) => `<p><span class="tag">${scopeName(entry.private)}</span></p><p class="small">This month: <b>${money(entry.spent)}</b> spent · ${money(entry.income)} income${entry.budget !== null ? ` · Family budget ${money(entry.budget)}` : ""}.</p>${entry.topCategory ? `<p class="small muted">Largest recorded category: ${esc(entry.topCategory.category)} (${money(entry.topCategory.amount)}).</p>` : ""}`).join("")
    };
    html($("brief"), BRIEF_SECTIONS.filter((section) => briefSections.has(section)).map((section) => `<article class="card coord-brief"><h4>${section}</h4>${blocks[section]}</article>`).join("") || '<p class="card muted">Choose a section above to include it in your brief.</p>');
  }
  function renderActivity(state) {
    const all = familyTimeline(state), chosen = $("activityWho").value, people = [...new Set(all.map((entry) => entry.who))].sort();
    html($("activityWho"), '<option value="">Everyone</option>' + people.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join("")); $("activityWho").value = people.includes(chosen) ? chosen : "";
    const rows = all.filter((entry) => (!$("activityKind").value || entry.kind === $("activityKind").value) && (!$("activityWho").value || entry.who === $("activityWho").value));
    html($("activity"), rows.map((entry) => `<li><div><b>${esc(entry.who)}</b> ${entry.action} ${esc(entry.title)}<div class="small muted">${entry.kind} · ${date(entry.at)} · ${new Date(entry.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}${entry.detail ? ` · ${esc(entry.detail)}` : ""}</div></div></li>`).join("") || `<li class="muted">${state.space === "personal" ? "Choose Family or Everything above to see shared activity." : "No shared activity matches these filters. Entries need a recorded activity timestamp."}</li>`);
  }
  function render() {
    if (disposed) return;
    const state = adapter.getState(), key = contextKey(state);
    if (context && context !== key) reset();
    if (!context) { context = key; readPreferences(state.user?.uid || "signed-out"); }
    viewScope = adapter.captureScope();
    try {
      renderSplits(state); renderSavings(state); renderBrief(state); renderActivity(state);
      for (const button of container.querySelectorAll("[data-coord-add]")) button.disabled = busy || ![true, false].some((isPrivate) => visible({ _private: isPrivate }, state.space) && allowed(isPrivate, button.dataset.coordAdd));
      if (editor && !allowed(editor.private, editor.type)) closeEditor();
      $("confirm").disabled = busy; $("cancel").disabled = busy;
    } catch (error) { say(`Could not calculate these records: ${error.message}`); }
  }
  function openEditor({ intent, type, private: privateScope, title, description, amount = "", note = "", mode }) {
    assertView(); if (busy || !allowed(privateScope, type)) return;
    closeEditor(); editor = { intent, type, private: privateScope, scope: adapter.captureScope(), mode };
    $("dialogTitle").textContent = title; $("dialogDescription").textContent = description; $("amount").value = amount; $("note").value = note; $("direction").value = "save";
    $("amountRow").classList.toggle("hidden", mode === "archive"); $("amount").disabled = mode === "archive"; $("amount").required = mode !== "archive";
    $("directionRow").classList.toggle("hidden", mode !== "contribution"); $("noteRow").classList.toggle("hidden", mode !== "contribution");
    $("amountLabel").textContent = mode === "repayment" ? "Amount already paid (₹)" : "Amount recorded (₹)";
    $("confirm").textContent = mode === "archive" ? (intent.archived ? "Archive goal" : "Restore goal") : mode === "repayment" ? "Record repayment" : "Record contribution";
    $("dialog").showModal();
  }
  async function commit(intent, scope) {
    if (busy) return;
    const rev = revision; busy = true; $("dialogStatus").textContent = "Saving…"; render();
    try {
      assertView(); adapter.assertScope(scope);
      const result = await adapter.commitIntent(intent, scope);
      if (rev !== revision || !current(scope)) return;
      closeEditor(); say(result?.result || "Recorded.");
    } catch (error) { if (rev === revision && current(scope)) (editor ? $("dialogStatus") : $("status")).textContent = error.message || "The action could not be recorded. Try again when online."; }
    finally { if (rev === revision && !disposed) { busy = false; render(); } }
  }
  on(container, "click", (event) => {
    const button = event.target.closest("button"); if (!button || button.disabled) return;
    if (button.dataset.coordTab) { show(button.dataset.coordTab); return; }
    try {
      if (!["coordAdd", "coordEdit", "coordPay", "coordContribute", "coordStep", "coordArchive"].some((key) => Object.hasOwn(button.dataset, key))) return;
      assertView();
      if (button.dataset.coordAdd) { adapter.openRecord?.(button.dataset.coordAdd); return; }
      if (button.dataset.coordEdit) { const row = button.dataset.coordType === "settle" ? splitRows.get(button.dataset.coordEdit) : savings.get(button.dataset.coordEdit); if (row && allowed(row._private, row.type)) adapter.openRecord?.(row.type, row); return; }
      if (Object.hasOwn(button.dataset, "coordPay")) {
        const entry = currentSplit?.suggestions[Number(button.dataset.coordPay)]; if (!entry || !currentSplit.anchor) return;
        openEditor({ mode: "repayment", private: currentSplit.private, type: "settle", amount: entry.amount,
          intent: { kind: "settlement", ...entry, expectedAmount: entry.amount, private: currentSplit.private, group: currentSplit.group, anchor: { ...currentSplit.anchor }, operationId: operationId() },
          title: `${entry.from} → ${entry.to}`, description: `${scopeName(currentSplit.private)} · ${currentSplit.group || "All groups"}. Record only a repayment already made. This does not move money. Choose the specific group before recording if it belongs to one trip.` });
        return;
      }
      const key = button.dataset.coordContribute || button.dataset.coordStep || button.dataset.coordArchive, row = savings.get(key); if (!row) return;
      if (button.dataset.coordArchive) {
        openEditor({ mode: "archive", private: row._private, type: "goal", intent: { kind: "goal-archive", record: selector(row), archived: !row.archived, expectedArchived: !!row.archived },
          title: `${row.archived ? "Restore" : "Archive"} ${row.title || "goal"}`, description: `The ${scopeName(row._private).toLowerCase()} goal and its contribution history will be retained.` }); return;
      }
      const status = row.type === "challenge" ? challengeStatus(row, adapter.getState().expenses || [], adapter.getState().now) : null;
      const step = !!button.dataset.coordStep;
      openEditor({ mode: "contribution", private: row._private, type: row.type,
        intent: { kind: "contribution", record: selector(row), operationId: operationId() }, amount: step ? status.stepAmount : "", note: step ? `${status.weekly ? "Week" : "Day"} ${status.step}` : "",
        title: row.title || "Record savings", description: `${scopeName(row._private)} · Record money you set aside or withdrew yourself. Saved total is ${money(row.savedInr)} and cannot fall below zero.` });
    } catch (error) { say(error.message); }
  });
  on($("form"), "submit", (event) => {
    event.preventDefault(); if (!editor || busy) return;
    try {
      assertView(); adapter.assertScope(editor.scope);
      const intent = { ...editor.intent };
      if (editor.mode !== "archive") { const value = Number($("amount").value); if (!$("amount").value.trim() || !Number.isFinite(value) || value <= 0) throw new Error("Enter a positive amount."); intent.amount = editor.mode === "contribution" && $("direction").value === "withdraw" ? -value : value; }
      if (editor.mode === "contribution") intent.note = $("note").value;
      void commit(intent, editor.scope);
    } catch (error) { $("dialogStatus").textContent = error.message; }
  });
  on($("direction"), "change", () => { $("confirm").textContent = $("direction").value === "withdraw" ? "Record withdrawal" : "Record contribution"; });
  on($("cancel"), "click", () => { if (!busy) closeEditor(); });
  on($("dialog"), "cancel", (event) => { if (busy) event.preventDefault(); else closeEditor(); });
  on($("ledger"), "change", () => { $("group").value = ""; render(); });
  for (const name of ["group", "archived", "activityKind", "activityWho"]) on($(name), "change", render);
  for (const node of container.querySelectorAll("[data-coord-brief]")) on(node, "change", () => {
    if (node.checked) briefSections.add(node.dataset.coordBrief); else briefSections.delete(node.dataset.coordBrief);
    try { localStorage.setItem(`sarah_brief_sections:${adapter.getState().user?.uid || "signed-out"}`, JSON.stringify([...briefSections])); } catch { /* Optional preference. */ }
    render();
  });
  render();
  return Object.freeze({ render, reset, show, destroy() { disposed = true; reset(); for (const off of listeners) off(); container.replaceChildren(); } });
}
