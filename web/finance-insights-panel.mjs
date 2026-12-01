import { financialHealth, budgetLines, recurringSuggestions, recurringKey, recurringFingerprint, budgetFingerprint,
  financeInsightsPlan, insightMonthStart, RECURRING_FREQUENCIES } from "./finance-insights.mjs";
import { DAY, recordKey, dateInput, dateMillis, monthKey } from "./finance-tools.mjs";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const amount = (value) => money.format(value || 0);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const date = (value) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const context = (state) => `${state.user?.uid || ""}|${state.familyId || ""}|${state.space || "all"}`;
const scopeLabel = (privateScope) => privateScope ? "Only me" : "Family";
const selector = (row) => ({ id: row.id, private: row._private === true });

/**
 * Mount in #financeInsightsWorkspace. Adapter: getState, captureScope,
 * assertScope, canWrite(private,type), commitIntent(intent,scope).
 * Host uses financeInsightsPlan + withFinanceInsightsDocuments and fresh
 * items/expenses before the read-overlay-recompute transaction protocol.
 */
export function mountFinanceInsightsPanel(container, adapter) {
  if (!container || !["getState", "captureScope", "assertScope", "canWrite", "commitIntent"].every((key) => typeof adapter?.[key] === "function")) throw new Error("Financial insights require state, scope, permission and transaction adapters.");
  container.dataset.financeInsights = "";
  container.innerHTML = `
    <style>
      [data-finance-insights] .insight-actions { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
      [data-finance-insights] .insight-actions [aria-pressed="true"] { border-color:var(--accent); color:var(--accent); }
      [data-finance-insights] .insight-value { font-size:clamp(1.6rem,3vw,2.2rem); line-height:1.2; font-weight:750; margin:10px 0; letter-spacing:-.04em; }
      [data-finance-insights] .insight-form { display:grid; gap:12px; }
      [data-finance-insights] .insight-form label { display:grid; gap:5px; }
      [data-finance-insights] .insight-form :is(input,select) { width:100%; min-width:0; }
      [data-finance-insights] .insight-list li { align-items:flex-start; gap:12px; flex-wrap:wrap; }
      [data-finance-insights] .insight-list li>div:first-child { flex:1 1 14rem; min-width:0; overflow-wrap:anywhere; }
      [data-finance-insights] .insight-meter { height:6px; border-radius:6px; overflow:hidden; background:var(--line); margin:8px 0; }
      [data-finance-insights] .insight-meter>span { display:block; height:100%; background:var(--accent); border-radius:6px; }
      [data-finance-insights] dialog { max-height:calc(100dvh - 32px); overflow:auto; }
      [data-finance-insights] .insight-split { display:flex; justify-content:space-between; align-items:baseline; gap:12px; flex-wrap:wrap; }
    </style>
    <div class="card"><div class="eyebrow">Make sense of your records</div><h3>Financial health &amp; planning</h3>
      <p class="small muted" data-insight="coverage"></p><p class="small muted" data-insight="status" role="status" aria-live="polite"></p>
      <nav class="insight-actions" aria-label="Financial insights">${[["health", "Financial health"], ["budgets", "Category budgets"], ["recurring", "Recurring review"]].map(([key, title]) => `<button class="btn" type="button" data-insight-tab="${key}" aria-pressed="${key === "health"}">${title}</button>`).join("")}</nav>
    </div>
    <section data-insight-view="health"><div class="grid two" data-insight="health"></div><div class="card"><h3>What the score uses</h3>
      <p class="small muted">This is a guide based on saved records. Missing components are left out, so a score based on fewer records may change as you add more. It is not a credit score.</p>
      <ul class="list insight-list" data-insight="parts"></ul><p class="small muted" data-insight="warnings"></p></div>
      <div class="card"><h3>Subscription check-in</h3><p class="small muted" data-insight="subscriptionsSummary"></p>
        <ul class="list insight-list" data-insight="subscriptions"></ul><p class="small muted">Matches use the saved subscription name or provider and recorded payment titles. A missing match does not establish that a service is unused or unpaid.</p></div>
    </section>
    <section data-insight-view="budgets" class="hidden"><div class="card"><div class="insight-split"><h3>Category limits</h3><div class="insight-actions">
      <label class="small">Month <input data-insight="month" type="month" aria-label="Budget month"></label><button class="btn primary" type="button" data-insight="newBudget">Add limit</button></div></div>
      <p class="small muted" data-insight="budgetCoverage"></p><ul class="list insight-list" data-insight="budgets"></ul></div></section>
    <section data-insight-view="recurring" class="hidden"><div class="card"><div class="insight-split"><h3>Payments that may repeat</h3><button class="btn" type="button" data-insight="showDismissed">Show dismissed</button></div>
      <p class="small muted">Similar payees, amounts and intervals create suggestions for review. Confirm the name, amount and next date before tracking one. This creates a saved subscription or reminder; it never makes a payment.</p>
      <ul class="list insight-list" data-insight="recurring"></ul></div></section>
    <dialog data-insight="budgetDialog" aria-label="Category limit"><form class="insight-form" data-insight="budgetForm">
      <h3 data-insight="budgetTitle">Category limit</h3><label>Category<input data-insight="category" list="finance-insight-categories" maxlength="80" required></label><datalist id="finance-insight-categories" data-insight="categories"></datalist>
      <div class="grid two"><label>Amount (₹)<input data-insight="budgetAmount" type="number" min="0.01" step="0.01" required></label><label>Period<select data-insight="period"><option>Monthly</option><option>Yearly</option></select></label></div>
      <label>Save in<select data-insight="privacy"><option value="private">Only me</option><option value="family">Family</option></select></label>
      <p class="small muted">Only me counts your private entries and shared spending assigned to you. A family limit counts the visible ledger. A yearly limit is divided by 12 for the monthly comparison. Existing limits keep their category and privacy.</p>
      <p class="small muted" data-insight="budgetStatus" role="status"></p><div class="insight-actions"><button class="btn" type="button" data-insight="cancelBudget">Cancel</button><button class="btn primary" type="submit" data-insight="saveBudget">Save limit</button></div>
    </form></dialog>
    <dialog data-insight="recurringDialog" aria-label="Review recurring payment"><form class="insight-form" data-insight="recurringForm">
      <h3>Review recurring payment</h3><p class="small muted" data-insight="recurringEvidence"></p>
      <label>Name<input data-insight="payee" maxlength="120" required></label><div class="grid two">
        <label>Amount (₹)<input data-insight="recurringAmount" type="number" min="0.01" step="0.01" required></label><label>Frequency<select data-insight="frequency">${RECURRING_FREQUENCIES.map((row) => `<option value="${row.key}">${row.label}</option>`).join("")}</select></label></div>
      <label>Next payment date<input data-insight="nextDate" type="date" required></label><p class="small muted" data-insight="trackingDescription"></p>
      <p class="small muted" data-insight="recurringStatus" role="status"></p><div class="insight-actions"><button class="btn" type="button" data-insight="cancelRecurring">Cancel</button><button class="btn primary" type="submit" data-insight="saveRecurring">Save subscription</button></div>
    </form></dialog>`;
  const $ = (name) => container.querySelector(`[data-insight="${name}"]`), events = [];
  const on = (node, event, handler) => { node.addEventListener(event, handler); events.push(() => node.removeEventListener(event, handler)); };
  let renderedContext = "", renderedScope = null, revision = 0, editor = null, busy = false, destroyed = false;
  let currentTab = "health", rows = new Map(), patterns = new Map(), dismissed = new Set();
  const allowed = (privateScope, type) => !!adapter.canWrite(privateScope, type);
  function state() {
    const snapshot = adapter.getState(), visible = (row) => snapshot.space !== "personal" && snapshot.space !== "family" || (snapshot.space === "personal") === !!row._private;
    return { ...snapshot, items: (snapshot.items || []).filter(visible), expenses: (snapshot.expenses || []).filter(visible) };
  }
  function assertView() {
    if (!renderedScope || context(state()) !== renderedContext) throw new Error("Account or space changed. Refresh this view before continuing.");
    adapter.assertScope(renderedScope); return renderedScope;
  }
  function isCurrent(active) {
    if (destroyed || active !== editor || active.revision !== revision || context(state()) !== renderedContext) return false;
    try { adapter.assertScope(active.scope); return true; } catch { return false; }
  }
  function closeEditor() {
    editor = null;
    for (const key of ["budgetDialog", "recurringDialog"]) if ($(key).open) $(key).close();
    $("budgetForm").reset(); $("recurringForm").reset();
    for (const key of ["budgetTitle", "budgetStatus", "recurringStatus", "recurringEvidence", "trackingDescription"]) $(key).textContent = "";
  }
  function reset() {
    revision++; renderedContext = ""; renderedScope = null; busy = false; rows.clear(); patterns.clear(); dismissed.clear(); closeEditor();
    for (const key of ["health", "parts", "subscriptions", "budgets", "recurring", "categories"]) $(key).replaceChildren();
    for (const key of ["coverage", "status", "warnings", "subscriptionsSummary", "budgetCoverage"]) $(key).textContent = "";
    $("month").value = monthKey(Date.now());
  }
  function render() {
    if (destroyed) return;
    const snapshot = state(), key = context(snapshot);
    if (renderedContext && renderedContext !== key) reset();
    renderedContext = key; renderedScope = snapshot.user ? adapter.captureScope() : null;
    const scope = snapshot.space === "family" ? "Family records" : snapshot.space === "personal" ? "Your private records" : "All records you can see, including your private entries";
    $("coverage").textContent = `${scope}. Calculations follow the saved ledger and do not use live bank data.`;
    if (!$("month").value) $("month").value = monthKey(snapshot.now ?? Date.now());
    try {
      const health = financialHealth(snapshot), parts = health.parts.filter((row) => row.known).length;
      $("health").innerHTML = `<article class="card"><div class="eyebrow">Recorded financial health</div><div class="insight-value">${health.score === null ? "More data needed" : `${health.score}<span class="small muted"> / 100</span>`}</div>
        <p class="small muted">${parts} of 5 components available · ${health.months.length} complete recorded month${health.months.length === 1 ? "" : "s"} considered.</p></article>
        <article class="card"><div class="eyebrow">Recorded net worth</div><div class="insight-value">${health.netWorthKnown ? amount(health.netWorth) : "More data needed"}</div>
          <p class="small muted">Accounts ${amount(health.liquid)} + goal savings ${amount(health.goals)} − debts ${amount(health.debts)}. Avoid counting the same savings in both accounts and goals.</p></article>
        <article class="card"><div class="eyebrow">Emergency reserve</div><div class="insight-value">${health.emergencyKnown ? `${health.emergencyMonths.toFixed(1)} <span class="small muted">months</span>` : "More data needed"}</div>
          <p class="small muted">${health.emergencyKnown ? `Six-month reference: ${amount(health.emergencyTarget)}. Closing the recorded gap over 12 months would mean ${amount(health.monthlyToTarget12)} a month.` : "Add account balances and enough spending history to estimate the reserve."}</p></article>
        <article class="card"><div class="eyebrow">Usual recorded month</div><div class="insight-value">${health.months.length ? amount(health.usualSpend) : "More data needed"}</div>
          <p class="small muted">${health.months.length ? `Median spending · Median income ${amount(health.usualIncome)}. ${health.spendingExceedsIncome ? "Recorded spending exceeded income across the months considered." : "Based on up to three complete recorded months."}` : "A partial first month is excluded from the history estimate."}</p></article>`;
      $("parts").innerHTML = health.parts.map((row) => `<li><div><b>${esc(row.label)}</b><p class="small muted">${esc(row.detail)}</p></div><span class="tag">${row.known ? `${row.points} / ${row.max}` : "More data needed"}</span></li>`).join("");
      $("warnings").textContent = health.warnings.join(" ");
      $("subscriptionsSummary").textContent = `${health.subscriptions.active} active subscription${health.subscriptions.active === 1 ? "" : "s"} · ${amount(health.subscriptions.monthly)} a month equivalent. Paused and cancelled entries are excluded.`;
      $("subscriptions").innerHTML = health.subscriptions.rows.map((row) => `<li><div><b>${esc(row.title || "Subscription")}</b> <span class="tag">${scopeLabel(row._private)}</span><p class="small muted">${amount(row.monthly)} monthly equivalent · ${row.noRecentPayment ? "No matching payment found in the last two billing cycles" : row.recentMatch ? "A matching recent entry exists" : !row.known ? "Add a creation date and clear name to review payment history" : "Not enough elapsed history to flag a missing match"}</p></div></li>`).join("") || '<li class="muted">No active subscriptions saved in this space.</li>';
      const month = /^\d{4}-\d{2}$/.test($("month").value) ? $("month").value : monthKey(snapshot.now ?? Date.now()), from = insightMonthStart(dateMillis(`${month}-01`));
      const to = month === monthKey(snapshot.now ?? Date.now()) ? snapshot.now ?? Date.now() : insightMonthStart(from, 1) - 1;
      const limits = budgetLines(snapshot, { from, to }); rows = new Map(limits.map((row) => [recordKey(row), row]));
      $("budgetCoverage").textContent = `Family limits count ${snapshot.space === "all" || !snapshot.space ? "the visible shared and private ledger" : snapshot.space === "personal" ? "the visible private ledger" : "the visible family ledger"}. Only me limits count your private entries plus shared entries assigned to you. Standalone refunds reduce total spending, while category comparisons follow their original expense category totals.`;
      $("budgets").innerHTML = limits.map((row) => `<li><div><div class="insight-split"><b>${esc(row.category)}</b><span class="tag">${scopeLabel(row._private)} · ${row.state === "OVER" ? "Over limit" : row.state === "NEAR" ? "Near limit" : "Within limit"}</span></div>
        <p class="small">${amount(row.actual)} spent / ${amount(row.planned)} monthly limit</p><div class="insight-meter" role="meter" aria-label="${esc(row.category)} budget used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(Math.max(0, Math.min(100, row.planned > 0 ? row.actual / row.planned * 100 : 0)))}"><span style="width:${Math.max(0, Math.min(100, row.planned > 0 ? row.actual / row.planned * 100 : 0))}%"></span></div>
        <p class="small muted">${row.remaining < 0 ? `${amount(-row.remaining)} over` : `${amount(row.remaining)} remaining`}${row.period === "Yearly" ? ` · ${amount(row.amountInr)} yearly limit` : ""}</p></div>
        ${allowed(row._private === true, "budget_limit") ? `<button class="btn" type="button" data-insight-budget="${esc(recordKey(row))}">Edit limit</button>` : ""}</li>`).join("") || '<li class="muted">Set a category limit to compare planned and recorded spending.</li>';
      const categories = [...new Set([...snapshot.expenses, ...snapshot.items].map((row) => typeof row.category === "string" ? row.category.trim() : "").filter(Boolean))].sort();
      $("categories").innerHTML = categories.map((category) => `<option value="${esc(category)}"></option>`).join("");
      const suggestions = recurringSuggestions(snapshot, { dismissed }); patterns = new Map(suggestions.map((row) => [recurringKey(row), row]));
      $("recurring").innerHTML = suggestions.map((row) => `<li><div><b>${esc(row.payee)}</b> <span class="tag">${scopeLabel(row._private)}</span><p class="small">About ${amount(row.amount)} · ${row.frequency.label}</p>
        <p class="small muted">${row.count} similar payments · Last ${date(row.lastMillis)} · Estimated next ${date(row.nextMillis)}</p></div><div class="insight-actions">
        ${allowed(row._private, row.frequency.key === "WEEKLY" ? "reminder" : "subscription") ? `<button class="btn primary" type="button" data-insight-recurring="${esc(recurringKey(row))}">Review &amp; track</button>` : '<span class="small muted">Edit access is needed to track this</span>'}
        <button class="btn" type="button" data-insight-dismiss="${esc(recurringKey(row))}">Dismiss for this view</button></div></li>`).join("") || '<li class="muted">No untracked recurring patterns found. Monthly patterns need at least three similar payments; weekly patterns need four.</li>';
      $("showDismissed").disabled = busy || dismissed.size === 0;
      $("newBudget").disabled = busy || !(allowed(true, "budget_limit") || snapshot.familyId && allowed(false, "budget_limit"));
      for (const name of ["saveBudget", "saveRecurring"]) $(name).disabled = busy;
      if (editor && !isCurrent(editor)) closeEditor();
    } catch (error) {
      rows.clear(); patterns.clear();
      for (const key of ["health", "parts", "subscriptions", "budgets", "recurring"]) $(key).replaceChildren();
      $("status").textContent = `Could not calculate these records: ${error.message}`;
    }
  }
  function openBudget(row = null) {
    if (busy) return;
    const scope = assertView(), snapshot = state(); closeEditor();
    const privateScope = row ? row._private === true : snapshot.space !== "family";
    if (!allowed(privateScope, "budget_limit")) throw new Error("Edit access is needed for category limits in this space.");
    editor = { kind: "budget", row: row && { ...row }, scope, revision, operationId: crypto.randomUUID() };
    $("budgetTitle").textContent = row ? `Edit ${row.category} limit` : "Add a category limit";
    $("category").value = row?.category || ""; $("category").disabled = !!row;
    $("budgetAmount").value = row?.amountInr ?? ""; $("period").value = row?.period === "Yearly" ? "Yearly" : "Monthly";
    $("privacy").value = privateScope ? "private" : "family"; $("privacy").disabled = !!row;
    $("privacy").querySelector('[value="family"]').disabled = !snapshot.familyId || !allowed(false, "budget_limit");
    $("privacy").querySelector('[value="private"]').disabled = !allowed(true, "budget_limit");
    $("saveBudget").disabled = false; $("budgetDialog").showModal();
  }
  function trackingDescription() {
    if (editor?.kind !== "recurring") return;
    const weekly = $("frequency").value === "WEEKLY", type = weekly ? "reminder" : "subscription";
    $("trackingDescription").textContent = `${scopeLabel(editor.suggestion._private)} · ${weekly ? "Saves a weekly reminder in Tasks." : "Saves a subscription in Finance."} This keeps the source payment privacy. No payment is made.`;
    $("saveRecurring").textContent = weekly ? "Save weekly reminder" : "Save subscription";
    $("saveRecurring").disabled = busy || !allowed(editor.suggestion._private, type);
  }
  function openRecurring(suggestion) {
    if (busy) return;
    const scope = assertView(); if (!suggestion) return; closeEditor();
    editor = { kind: "recurring", suggestion: { ...suggestion }, expected: recurringFingerprint(suggestion, state()), scope, revision, operationId: crypto.randomUUID() };
    $("payee").value = suggestion.payee.slice(0, 120); $("recurringAmount").value = suggestion.amount.toFixed(2); $("frequency").value = suggestion.frequency.key; $("nextDate").value = dateInput(suggestion.nextMillis);
    $("recurringEvidence").textContent = `${suggestion.count} similar recorded payments. Last payment: ${date(suggestion.lastMillis)}. The next date is an estimate—check it against the actual renewal.`;
    trackingDescription(); $("recurringDialog").showModal();
  }
  async function save(active, intent, statusKey) {
    if (busy || !isCurrent(active)) return;
    try {
      assertView(); adapter.assertScope(active.scope);
      const type = intent.kind === "budget" ? "budget_limit" : intent.frequency === "WEEKLY" ? "reminder" : "subscription";
      if (!allowed(intent.private, type)) throw new Error("Edit access changed. Review your current permissions.");
      financeInsightsPlan(intent, state()); busy = true; $(statusKey).textContent = "Saving…"; render();
      if (!isCurrent(active)) return;
      const result = await adapter.commitIntent(intent, active.scope);
      if (!isCurrent(active)) return;
      adapter.assertScope(active.scope); closeEditor(); $("status").textContent = result?.result || "Saved.";
    } catch (error) { if (isCurrent(active)) $(statusKey).textContent = error.message || "Could not save this change."; }
    finally { if (active.revision === revision && context(state()) === renderedContext && !destroyed) { busy = false; render(); } }
  }
  function show(tab) {
    currentTab = ["health", "budgets", "recurring"].includes(tab) ? tab : "health";
    container.querySelectorAll("[data-insight-view]").forEach((node) => node.classList.toggle("hidden", node.dataset.insightView !== currentTab));
    container.querySelectorAll("[data-insight-tab]").forEach((node) => node.setAttribute("aria-pressed", String(node.dataset.insightTab === currentTab))); render();
  }
  on(container, "click", (event) => {
    const button = event.target.closest("[data-insight-tab],[data-insight-budget],[data-insight-recurring],[data-insight-dismiss]"); if (!button || !container.contains(button)) return;
    try {
      if (button.dataset.insightTab) { show(button.dataset.insightTab); return; }
      assertView();
      if (button.dataset.insightBudget) openBudget(rows.get(button.dataset.insightBudget));
      else if (button.dataset.insightRecurring) openRecurring(patterns.get(button.dataset.insightRecurring));
      else if (button.dataset.insightDismiss && patterns.has(button.dataset.insightDismiss)) { dismissed.add(button.dataset.insightDismiss); render(); }
    } catch (error) { $("status").textContent = error.message; }
  });
  on($("newBudget"), "click", () => { try { openBudget(); } catch (error) { $("status").textContent = error.message; } });
  on($("showDismissed"), "click", () => { try { assertView(); dismissed.clear(); render(); } catch (error) { $("status").textContent = error.message; } });
  on($("month"), "change", render);
  on($("cancelBudget"), "click", () => { if (!busy) closeEditor(); }); on($("cancelRecurring"), "click", () => { if (!busy) closeEditor(); });
  for (const key of ["budgetDialog", "recurringDialog"]) on($(key), "cancel", (event) => { if (busy) event.preventDefault(); else closeEditor(); });
  on($("frequency"), "change", () => {
    if (editor?.kind !== "recurring" || !isCurrent(editor)) return;
    const frequency = RECURRING_FREQUENCIES.find((row) => row.key === $("frequency").value);
    if (frequency) $("nextDate").value = dateInput(editor.suggestion.lastMillis + frequency.days * DAY); trackingDescription();
  });
  on($("budgetForm"), "submit", (event) => {
    event.preventDefault(); const active = editor; if (!active || active.kind !== "budget") return;
    try {
      assertView(); adapter.assertScope(active.scope);
      const intent = { kind: "budget", private: $("privacy").value === "private", category: $("category").value, amount: $("budgetAmount").value, period: $("period").value,
        operationId: active.operationId, ...(active.row ? { record: selector(active.row), expected: budgetFingerprint(active.row) } : {}) };
      void save(active, intent, "budgetStatus");
    } catch (error) { $("budgetStatus").textContent = error.message; }
  });
  on($("recurringForm"), "submit", (event) => {
    event.preventDefault(); const active = editor; if (!active || active.kind !== "recurring") return;
    try {
      assertView(); adapter.assertScope(active.scope);
      void save(active, { kind: "recurring", private: active.suggestion._private, key: active.suggestion.key, expected: active.expected, title: $("payee").value,
        amount: $("recurringAmount").value, frequency: $("frequency").value, nextMillis: dateMillis($("nextDate").value), operationId: active.operationId }, "recurringStatus");
    } catch (error) { $("recurringStatus").textContent = error.message; }
  });
  render();
  return { render, reset, show, destroy() { destroyed = true; reset(); events.forEach((remove) => remove()); container.replaceChildren(); delete container.dataset.financeInsights; } };
}
