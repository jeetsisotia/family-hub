import { financeOverview, financePlan, duePaymentInfo, dueIdentity, recordKey, dateInput, dateMillis, startOfDay, endOfDay, monthKey, cardCycleActivity, cardPostingLabel, cardStatementBreakdown, rupees } from "./finance-tools.mjs";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const amount = (value) => money.format(value || 0);
const date = (value) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const monthLabel = value => new Date(value).toLocaleDateString("en-IN", { month: "short" });
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const scopeName = (row) => row._private ? "Only me" : "Family";
const selector = (row) => ({ id: row.id, private: !!row._private });
const operationId = () => crypto.randomUUID();

/**
 * Mount with { getState, captureScope, assertScope, canWrite, commitIntent }.
 * getState: {items,expenses,user:{uid,name},familyId,space,now?}, accessible rows
 * carry _private. canWrite(private:boolean) must include family Finance access.
 * commitIntent(intent,scope) re-reads financePlan().reads in a transaction,
 * overlays fresh documents, recomputes, then commits the resulting mutations.
 * Always call reset() when ending an account/family lifetime. No Firestore calls
 * or banking integrations occur here. All button labels describe bookkeeping.
 */
export function mountFinancePanel(container, adapter) {
  if (!container || !adapter?.getState || !adapter.captureScope || !adapter.assertScope || !adapter.canWrite || !adapter.commitIntent) {
    throw new Error("Finance tools require state, scope, permission and transaction adapters.");
  }
  const selectedStatements = new Map();

  function statementChart(card, snapshot) {
    const key = recordKey(card);
    const original = snapshot.items.find(row => row.type === "card" && recordKey(row) === key);
    const history = [...card.history].reverse();
    const selected = history.find(cycle => cycle.statementMillis === selectedStatements.get(key)) || history.at(-1);
    if (!original) return "";
    if (!selected) return `<section class="finance-statement"><h4>Statement history</h4>
      <p class="small muted">No statement has closed since the opening balance date.</p></section>`;
    const max = Math.max(1, ...history.map(cycle => cycle.closing));
    const drilledDown = selectedStatements.has(key);
    const rows = drilledDown ? cardCycleActivity(original, snapshot.expenses, selected.statementMillis) : [];
    const breakdown = cardStatementBreakdown(rows).filter(([, value]) => value !== 0);
    return `<section class="finance-statement">
      <h4>Statement history</h4>
      <div class="finance-statement-chart" role="group" aria-label="Closing balance by statement">
        ${history.map(cycle => `<button type="button" class="btn" data-statement-card="${esc(key)}" data-statement-date="${cycle.statementMillis}"
          aria-label="${date(cycle.statementMillis)}, closing balance ${amount(cycle.closing)}" aria-pressed="${cycle === selected}">
          <span class="finance-statement-track" aria-hidden="true"><span style="height:${Math.round(cycle.closing / max * 100)}%"></span></span>
          <span>${monthLabel(cycle.statementMillis)}</span></button>`).join("")}
      </div>
      <p class="small" aria-live="polite"><b>${date(selected.statementMillis)}</b> · Net charges ${amount(selected.spent)} · Payments ${amount(selected.paid)}
        · ${selected.credit > 0 ? "Closing credit " + amount(selected.credit) : "Closing balance " + amount(selected.closing)}</p>
      ${breakdown.length ? `<dl class="finance-breakdown small">${breakdown.map(([label, value]) =>
        `<div><dt>${label}</dt><dd>${amount(value)}</dd></div>`).join("")}</dl>` : ""}
      ${drilledDown ? `<ul class="list finance-list">${rows.map(posting =>
        `<li><div><b>${esc(posting.row.title || posting.kind)}</b><div class="small muted">${date(posting.at)} · ${cardPostingLabel(posting)}</div></div><span>${amount(rupees(posting.amount))}</span></li>`).join("") ||
        '<li class="small muted">No saved card transactions in this statement.</li>'}</ul>` : ""}
      </section>`;
  }

  container.dataset.financePanel = "";
  container.innerHTML = `
    <style>
      [data-finance-panel] .finance-tabs { display:flex; gap:8px; flex-wrap:wrap; margin:0 0 16px; }
      [data-finance-panel] .finance-tabs [aria-pressed="true"] { border-color:var(--accent); color:var(--accent); }
      [data-finance-panel] .finance-table-wrap { overflow-x:auto; }
      [data-finance-panel] table { width:100%; border-collapse:collapse; font-size:.86rem; }
      [data-finance-panel] th,[data-finance-panel] td { text-align:left; padding:9px 8px; border-bottom:1px solid var(--line); white-space:nowrap; }
      [data-finance-panel] .finance-amount { font-size:1.35rem; font-weight:700; margin:8px 0; }
      [data-finance-panel] .finance-form { display:grid; gap:12px; }
      [data-finance-panel] .finance-form label { display:grid; gap:5px; }
      [data-finance-panel] .finance-form :is(input,select,textarea) { width:100%; min-width:0; }
      [data-finance-panel] .finance-form textarea { font:inherit; color:var(--fg); background:var(--card); border:1px solid var(--line); border-radius:10px; padding:10px; }
      [data-finance-panel] dialog { max-height:calc(100dvh - 32px); overflow:auto; }
      [data-finance-panel] .finance-list li { align-items:flex-start; flex-wrap:wrap; gap:10px; }
      [data-finance-panel] .finance-list li>div:first-child { flex:1 1 14rem; min-width:0; overflow-wrap:anywhere; }
      [data-finance-panel] .finance-actions { display:flex; gap:6px; flex-wrap:wrap; }
      [data-finance-panel] .finance-statement-chart { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:4px; }
      [data-finance-panel] .finance-statement-chart button { display:grid; gap:4px; justify-items:center; min-width:0; padding:6px 2px; font-size:.8rem; }
      [data-finance-panel] .finance-statement-chart button[aria-pressed="true"] { border-color:var(--accent); color:var(--accent); }
      [data-finance-panel] .finance-breakdown { display:grid; gap:4px; margin:8px 0; }
      [data-finance-panel] .finance-breakdown div { display:flex; justify-content:space-between; gap:12px; }
      [data-finance-panel] .finance-breakdown dd { margin:0; font-variant-numeric:tabular-nums; }
      [data-finance-panel] .finance-statement-track { display:flex; align-items:flex-end; width:100%; height:44px; }
      [data-finance-panel] .finance-statement-track span { width:100%; background:var(--accent); opacity:.45; border-radius:4px 4px 0 0; }
      [data-finance-panel] .finance-statement-chart button[aria-pressed="true"] .finance-statement-track span { opacity:1; }
      [data-finance-panel] .finance-panel-state { margin:8px 0; }
    </style>
    <div class="card"><div class="eyebrow">Your financial picture</div><h3>Balances, bills &amp; transfers</h3>
      <p class="small muted">Calculated from your synced records. These tools record payments and transfers you make elsewhere; they do not move money or connect to your bank.</p>
      <p class="small muted finance-panel-state" data-f="status" role="status" aria-live="polite"></p>
    </div>
    <nav class="finance-tabs" aria-label="Finance tools">
      ${[["balances", "Balances"], ["dues", "Dues & payments"], ["loans", "Loan schedules"], ["transfers", "Record transfer"]].map(([key, title]) => `<button type="button" class="btn" data-finance-tab="${key}" aria-pressed="${key === "balances"}">${title}</button>`).join("")}
    </nav>
    <section data-finance-view="balances"><div class="grid two" data-f="accounts"></div><div data-f="cards"></div></section>
    <section data-finance-view="dues" class="hidden"><div class="card">
      <div class="row wrap"><h3 class="grow">Dues &amp; payments</h3><label class="small">Month <input data-f="month" type="month" aria-label="Dues month"></label>
        <label class="small">Show <select data-f="dueFilter"><option value="open">Open dues</option><option value="all">All dues</option><option value="paid">Paid</option><option value="overdue">Overdue</option></select></label></div>
      <p class="small muted" data-f="dueSummary"></p><ul class="list finance-list" data-f="dues"></ul>
    </div></section>
    <section data-finance-view="loans" class="hidden"><div data-f="loans"></div></section>
    <section data-finance-view="transfers" class="hidden"><div class="card"><h3>Record a transfer or card payment</h3>
      <p class="small muted">Save an entry after moving money yourself. Own-account transfers and card bill payments are excluded from income and spending.</p>
      <form class="finance-form" data-f="transferForm"><div class="grid two">
        <label>From account<select data-f="from" required></select></label><label>To account or credit card<select data-f="to" required></select></label>
        <label>Amount (₹)<input data-f="transferAmount" type="number" min="0.01" step="0.01" required></label>
        <label>Date<input data-f="transferDate" type="date" required></label></div>
        <label>Notes (optional)<textarea data-f="transferNotes" rows="2"></textarea></label>
        <p class="small muted" data-f="transferState" role="status"></p><button class="btn primary" type="submit" data-f="transferSave">Record entry</button>
      </form></div></section>
    <dialog data-f="dialog" aria-label="Review Finance entry"><form class="finance-form" data-f="dueForm">
      <h3 data-f="dialogTitle"></h3><p class="small muted" data-f="dialogDescription"></p>
      <label data-f="accountRow">Paid from<select data-f="paymentAccount" required></select></label>
      <label data-f="amountRow">Amount recorded (₹)<input data-f="paymentAmount" type="number" min="0.01" step="0.01" required></label>
      <label data-f="dateRow"><span data-f="dateLabel">Date</span><input data-f="actionDate" type="date" required></label>
      <p class="small muted" data-f="actionState" role="status"></p><div class="row wrap">
        <button class="btn" type="button" data-f="cancel">Cancel</button><button class="btn primary" type="submit" data-f="actionSave">Record payment</button>
      </div></form></dialog>`;
  const $ = (name) => container.querySelector(`[data-f="${name}"]`);
  let currentTab = "balances", contextKey = "", currentDues = new Map(), currentAccounts = new Map(), editor = null, transferId = operationId();
  let revision = 0, transferBusy = false, disposed = false;
  $("month").value = monthKey(Date.now()); $("transferDate").value = dateInput(Date.now());
  const events = [];
  const on = (node, event, handler) => { node.addEventListener(event, handler); events.push(() => node.removeEventListener(event, handler)); };
  const setHtml = (node, html) => { if (node.dataset.rendered !== html) { node.innerHTML = html; node.dataset.rendered = html; } };
  const permitted = (privateScope) => !!adapter.canWrite(!!privateScope);
  function state() {
    const all = adapter.getState();
    const visible = (row) => all.space !== "personal" && all.space !== "family" || (all.space === "personal") === !!row._private;
    return { ...all, items: (all.items || []).filter(visible), expenses: (all.expenses || []).filter(visible) };
  }
  function scopeStillCurrent(scope) { try { adapter.assertScope(scope); return true; } catch { return false; } }
  function options(node, rows, placeholder = "Choose an account") {
    const current = node.value, html = `<option value="">${placeholder}</option>` + rows.map((row) => `<option value="${esc(recordKey(row))}">${esc(row.title || row.id)} · ${scopeName(row)}${row.type === "card" ? " · Credit card" : ""}</option>`).join("");
    if (node.dataset.rendered !== html) { node.innerHTML = html; node.dataset.rendered = html; node.value = current; }
  }
  function transferOptions(snapshot) {
    const rows = snapshot.items.filter((row) => !row.isDeleted && ["account", "card"].includes(row.type));
    options($("from"), rows.filter((row) => row.type === "account" && permitted(row._private)));
    const from = rows.find((row) => recordKey(row) === $("from").value);
    options($("to"), from ? rows.filter((row) => recordKey(row) !== recordKey(from) && !!row._private === !!from._private && permitted(row._private)) : [], "Choose destination");
    $("transferSave").disabled = transferBusy || !from || !$("to").value;
    if (!rows.some((row) => row.type === "account" && permitted(row._private))) $("transferState").textContent = "Add an account with edit access to record a transfer.";
    else if (!transferBusy && $("transferState").textContent.startsWith("Add an account")) $("transferState").textContent = "Choose records in the same privacy space.";
  }
  function render() {
    if (disposed) return;
    const snapshot = state(), nextContext = `${snapshot.user?.uid || ""}|${snapshot.familyId || ""}|${snapshot.space || "all"}`;
    if (contextKey && contextKey !== nextContext) reset();
    contextKey = nextContext;
    try {
      const selectedMonth = /^\d{4}-\d{2}$/.test($("month").value) ? $("month").value : monthKey(Date.now());
      const first = dateMillis(`${selectedMonth}-01`), end = new Date(first); end.setMonth(end.getMonth() + 1, 0);
      const overview = financeOverview(snapshot, startOfDay(first), endOfDay(end.getTime())), now = snapshot.now ?? Date.now();
      currentAccounts = new Map(overview.accounts.map(account => [recordKey(account), account]));
      setHtml($("accounts"), overview.accounts.map((account) => `<article class="card"><div class="row wrap"><h3 class="grow">${esc(account.title)}</h3><span class="tag">${scopeName(account)}</span></div>
        <div class="finance-amount">${amount(account.balance)}</div><div class="small muted">${esc(account.kind)} · Calculated balance</div>
        <div class="small muted">Opening ${amount(account.opening)} · In ${amount(account.moneyIn)} · Out ${amount(account.moneyOut)}</div>
        ${account.reported === undefined ? "" : `<p class="small muted">Reported ${amount(account.reported)} · ${date(account.reportedAt)}${account.reportedSource ? " · " + esc(account.reportedSource) : ""}.  ${Number.isFinite(account.reportedDifference) ? "Difference at report date " + amount(account.reportedDifference) + "." : "This report predates the opening balance."}</p>
        ${Number.isFinite(account.reportedDifference) && account.reportedDifference !== 0 && permitted(account._private)
          ? `<button class="btn" type="button" data-match-account="${esc(recordKey(account))}">Match reported balance</button>` : ""}`}</article>`).join("") || '<div class="card muted">Add bank, cash or wallet accounts in Money to see calculated balances.</div>');
      setHtml($("cards"), overview.cards.map((card) => `<article class="card"><div class="row wrap"><h3 class="grow">${esc(card.title)}</h3><span class="tag">${scopeName(card)}</span></div>
        <div class="grid two"><div><div class="small muted">Outstanding</div><div class="finance-amount">${amount(card.outstanding)}</div></div>
        <div><div class="small muted">Calculated balance remaining · Due ${date(card.dueMillis)}</div><div class="finance-amount">${amount(card.amountDue)}</div></div></div>
        <p class="small muted">Calculated statement ${amount(card.statementAmount)} · Payments since statement ${amount(card.paidSinceStatement)} · Unbilled ${amount(card.unbilled)}${card.available === null ? "" : ` · Available ${amount(card.available)}`}</p>
        ${card.creditBalance > 0 ? `<p class="small muted">Excess credit ${amount(card.creditBalance)}</p>` : ""}
        <p class="small muted">${card.minimumIsEstimate ? "Estimated minimum" : "Recorded minimum"}: ${amount(card.minDue)}. Check the issuer's statement before paying.</p>
        ${card.issuerBill ? `<p class="small muted">Issuer bill ${amount(card.issuerBill.amount)} · Due ${date(card.issuerBill.dueMillis)}${card.issuerBill.minimum === null ? "" : " · Minimum " + amount(card.issuerBill.minimum)}${card.issuerBill.source ? " · " + esc(card.issuerBill.source) : ""}</p>` : ""}
        ${card.issuerCredit ? `<p class="small muted">Issuer-reported available credit ${amount(card.issuerCredit.available)} · ${date(card.issuerCredit.seenAt)}</p>` : ""}
        ${statementChart(card, snapshot)}</article>`).join(""));
      const filter = $("dueFilter").value;
      const displayed = overview.dues.filter((due) => filter === "all" || filter === "paid" && due.status === "PAID" || filter === "overdue" && due.status === "OVERDUE" || filter === "open" && due.status !== "PAID");
      currentDues = new Map(displayed.map((due) => [dueIdentity(due), due]));
      const openCount = overview.dues.filter((due) => due.status !== "PAID" && !due.projected).length;
      $("dueSummary").textContent = `${openCount} open due${openCount === 1 ? "" : "s"} in this month. Card estimates and loan schedules use saved records, not live lender statements.`;
      setHtml($("dues"), displayed.map((due) => {
        const info = duePaymentInfo(due, snapshot, now), key = esc(dueIdentity(due)), canEdit = permitted(due._private) && due.status !== "PAID" && !due.projected;
        const snoozed = due.snoozedUntil && due.snoozedUntil > now ? ` · Snoozed until ${date(due.snoozedUntil)}` : "";
        return `<li><div><b>${esc(due.title)}</b> <span class="tag">${scopeName(due)}</span><div class="small muted">${date(due.dueMillis)} · ${due.projected ? "Projected" : due.renewalRefund > 0 ? (due.amount === 0 ? "Refunded" : "Partly refunded") : due.status === "PAID" ? "Paid" : due.status === "OVERDUE" ? "Overdue" : "Upcoming"}${snoozed}</div>
          <div class="small">${amount(due.amount)}${due.kind === "card" && due.status !== "PAID" ? ` · Remaining ${amount(info.remaining)}` : ""}</div>${due.warning ? `<p class="small muted">${esc(due.warning)}</p>` : ""}</div>
          ${canEdit ? `<div class="finance-actions">${!due.warning && !info.unavailable && (info.remaining > 0 || due.amount === 0) ? `<button class="btn primary" type="button" data-due-action="pay" data-due-key="${key}">Record paid</button>` : ""}
            <button class="btn" type="button" data-due-action="snooze" data-due-key="${key}">Snooze</button><button class="btn" type="button" data-due-action="reschedule" data-due-key="${key}">Change date</button>
            <button class="btn" type="button" data-due-action="skip" data-due-key="${key}">Skip</button></div>` : ""}</li>`;
      }).join("") || '<li class="muted">No dues match this month and filter.</li>');
      setHtml($("loans"), overview.loans.map((loan) => `<article class="card"><div class="row wrap"><h3 class="grow">${esc(loan.title)}</h3><span class="tag">${scopeName(loan)}</span></div>
        <div class="grid two"><div><div class="small muted">Principal remaining</div><div class="finance-amount">${amount(loan.outstandingPrincipal)}</div></div><div><div class="small muted">Monthly EMI</div><div class="finance-amount">${amount(loan.emi)}</div></div></div>
        <p class="small muted">${loan.paidCount} paid · ${loan.remaining} remaining · ${loan.overdue} overdue · Interest remaining ${amount(loan.interestPayable)} · Still to repay ${amount(loan.scheduledLeft || 0)} (principal + interest)</p>
        ${loan.historyProblem ? `<p class="small danger" role="note"><b>Check the EMIs already paid.</b> ${esc(loan.historyProblem)}${loan.suggestedPaidCount ? ` To confirm, edit this loan in Records and set "Number of EMIs already paid" to ${loan.suggestedPaidCount}.` : ""}</p>` : ""}
        ${loan.warning ? `<p class="small muted">${esc(loan.warning)}</p>` : ""}<details><summary>Instalment schedule (${loan.tenure})</summary><div class="finance-table-wrap"><table><thead><tr><th>No.</th><th>Due</th><th>EMI</th><th>Principal</th><th>Interest</th><th>Balance</th><th>Status</th></tr></thead><tbody>
        ${loan.schedule.map((part) => `<tr><td>${part.no}</td><td>${date(part.dueMillis)}</td><td>${amount(part.emi)}</td><td>${amount(part.principal)}</td><td>${amount(part.interest)}</td><td>${amount(part.balanceAfter)}</td><td>${part.status}</td></tr>`).join("")}</tbody></table></div></details></article>`).join("") || '<div class="card muted">No saved loans in this space. Loan records from Android appear here after sync.</div>');
      transferOptions(snapshot);
      if (editor && !permitted(editor.due._private)) closeEditor();
    } catch (error) { $("status").textContent = `Could not calculate finance records: ${error.message}`; }
  }
  function selectTab(tab) {
    currentTab = tab;
    container.querySelectorAll("[data-finance-view]").forEach((section) => section.classList.toggle("hidden", section.dataset.financeView !== tab));
    container.querySelectorAll("[data-finance-tab]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.financeTab === tab)));
    render();
  }
  function closeEditor() { editor = null; if ($("dialog").open) $("dialog").close(); $("dueForm").reset(); $("actionState").textContent = ""; }
  function openEditor(kind, due) {
    if (!due || !permitted(due._private)) return;
    const snapshot = state(), scope = adapter.captureScope(), info = duePaymentInfo(due, snapshot);
    adapter.assertScope(scope);
    editor = { kind, due: { ...due }, scope, operationId: operationId(), revision };
    $("dueForm").reset(); $("actionSave").disabled = false; $("actionState").textContent = "";
    $("dialogTitle").textContent = ({ pay: "Record a payment", snooze: "Snooze this due", reschedule: "Change due date", skip: "Skip this occurrence" })[kind];
    $("dialogDescription").textContent = `${due.title} · ${scopeName(due)} · ${date(due.dueMillis)}. ` + (kind === "pay" ?
      (due.kind === "card" ? "Record a full or partial card payment you already made. " : "Record the full bill or instalment amount you already paid. ") + "No money will be sent." : kind === "skip" ? "This removes only this saved/generated occurrence. It does not cancel a payment or subscription." : "Only the selected due changes.");
    $("accountRow").classList.toggle("hidden", kind !== "pay"); $("amountRow").classList.toggle("hidden", kind !== "pay"); $("dateRow").classList.toggle("hidden", kind === "skip");
    $("paymentAccount").disabled = kind !== "pay"; $("paymentAmount").disabled = kind !== "pay"; $("actionDate").disabled = kind === "skip";
    options($("paymentAccount"), snapshot.items.filter((row) => row.type === "account" && !row.isDeleted && !!row._private === !!due._private && permitted(row._private)));
    $("paymentAmount").value = info.remaining > 0 ? info.remaining : "";
    $("dateLabel").textContent = kind === "pay" ? "Payment date" : kind === "snooze" ? "Remind me on" : "New due date";
    const tomorrow = new Date(snapshot.now ?? Date.now()); tomorrow.setDate(tomorrow.getDate() + 1);
    $("actionDate").value = dateInput(kind === "reschedule" ? due.dueMillis : kind === "snooze" ? tomorrow.getTime() : snapshot.now ?? Date.now());
    $("actionSave").textContent = ({ pay: "Record payment", snooze: "Save snooze", reschedule: "Save due date", skip: "Skip occurrence" })[kind];
    $("dialog").showModal();
  }
  function openBalanceEditor(account) {
    if (!account || !permitted(account._private) || !account.reportedDifference) return;
    const scope = adapter.captureScope();
    adapter.assertScope(scope);
    editor = { kind: "match-balance", due: account, scope, revision };
    $("dueForm").reset();
    $("actionSave").disabled = false;
    $("actionState").textContent = "";
    $("dialogTitle").textContent = "Match reported balance";
    $("dialogDescription").textContent = `${account.title} · ${scopeName(account)} · ${date(account.reportedAt)}. ` +
      `Calculated ${amount(account.recordedAtReport)}. Issuer reported ${amount(account.reported)}. Save an adjustment of ${amount(account.reportedDifference)}.`;
    for (const name of ["accountRow", "amountRow", "dateRow"]) $(name).classList.add("hidden");
    for (const name of ["paymentAccount", "paymentAmount", "actionDate"]) $(name).disabled = true;
    $("actionSave").textContent = "Save adjustment";
    $("dialog").showModal();
  }
  on(container, "click", (event) => {
    const tab = event.target.closest("[data-finance-tab]"); if (tab && container.contains(tab)) { selectTab(tab.dataset.financeTab); return; }
    const statement = event.target.closest("[data-statement-card]");
    if (statement && container.contains(statement)) {
      const { statementCard, statementDate } = statement.dataset;
      selectedStatements.set(statementCard, Number(statementDate));
      render();
      [...container.querySelectorAll("[data-statement-card]")].find(button =>
        button.dataset.statementCard === statementCard && button.dataset.statementDate === statementDate)?.focus();
      return;
    }
    const balance = event.target.closest("[data-match-account]");
    if (balance && container.contains(balance)) {
      try { openBalanceEditor(currentAccounts.get(balance.dataset.matchAccount)); }
      catch (error) { $("status").textContent = error.message; }
      return;
    }
    const action = event.target.closest("[data-due-action]");
    if (action && container.contains(action)) { try { openEditor(action.dataset.dueAction, currentDues.get(action.dataset.dueKey)); } catch (error) { $("status").textContent = error.message; } }
  });
  on($("month"), "change", render); on($("dueFilter"), "change", render);
  on($("from"), "change", () => transferOptions(state())); on($("to"), "change", () => transferOptions(state()));
  on($("cancel"), "click", closeEditor); on($("dialog"), "cancel", closeEditor);
  on($("transferForm"), "submit", async (event) => {
    event.preventDefault(); if (transferBusy) return;
    const snapshot = state(), from = snapshot.items.find((row) => recordKey(row) === $("from").value), to = snapshot.items.find((row) => recordKey(row) === $("to").value);
    if (!from || !to || !permitted(from._private)) return;
    const currentRevision = revision; let scope;
    try {
      scope = adapter.captureScope(); adapter.assertScope(scope);
      const intent = { kind: "transfer", operationId: transferId, from: selector(from), to: selector(to), amount: $("transferAmount").value,
        dateMillis: dateMillis($("transferDate").value), notes: $("transferNotes").value };
      financePlan(intent, snapshot);
      transferBusy = true; $("transferSave").disabled = true; $("transferState").textContent = "Recording entry…";
      const result = await adapter.commitIntent(intent, scope);
      if (currentRevision !== revision || !scopeStillCurrent(scope)) return;
      $("transferForm").reset(); $("transferDate").value = dateInput(Date.now()); transferId = operationId();
      $("transferState").textContent = result?.result || "Entry recorded. No money was moved by SARAH AI.";
    } catch (error) { if (currentRevision === revision && (!scope || scopeStillCurrent(scope))) $("transferState").textContent = error.message || "Could not record this entry."; }
    finally { if (currentRevision === revision) { transferBusy = false; transferOptions(state()); } }
  });
  on($("dueForm"), "submit", async (event) => {
    event.preventDefault(); const active = editor;
    if (!active || $("actionSave").disabled || !permitted(active.due._private)) return;
    try {
      adapter.assertScope(active.scope);
      const snapshot = state(), account = snapshot.items.find((row) => recordKey(row) === $("paymentAccount").value);
      const intent = active.kind === "match-balance"
        ? { kind: active.kind, account: selector(active.due), reportedAmount: active.due.reported, difference: active.due.reportedDifference, reportAt: active.due.reportedAt }
        : { kind: active.kind, due: active.due, operationId: active.operationId,
          ...(active.kind === "pay" ? { amount: $("paymentAmount").value, account: account && selector(account) } : {}),
          ...(active.kind === "skip" ? {} : { dateMillis: dateMillis($("actionDate").value) }) };
      financePlan(intent, snapshot);
      $("actionSave").disabled = true; $("actionState").textContent = "Saving entry…";
      const result = await adapter.commitIntent(intent, active.scope);
      if (editor !== active || active.revision !== revision || !scopeStillCurrent(active.scope)) return;
      closeEditor(); $("status").textContent = result?.result || "Financial entry updated."; render();
    } catch (error) {
      if (editor === active && active.revision === revision && scopeStillCurrent(active.scope)) { $("actionSave").disabled = false; $("actionState").textContent = error.message || "Could not save this entry."; }
    }
  });
  function reset() {
    revision++; transferBusy = false; closeEditor(); currentDues.clear(); currentAccounts.clear(); selectedStatements.clear(); transferId = operationId();
    $("transferForm").reset(); $("transferDate").value = dateInput(Date.now()); $("status").textContent = ""; $("transferState").textContent = "";
    for (const name of ["accounts", "cards", "loans", "dues"]) { $(name).replaceChildren(); delete $(name).dataset.rendered; }
  }
  render();
  return { render, reset, show: selectTab, destroy() { disposed = true; reset(); events.forEach((remove) => remove()); container.replaceChildren(); delete container.dataset.financePanel; } };
}
