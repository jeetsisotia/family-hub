import { RECORD_SPECS, recordDateToMillis, pickedDateInput } from "./record-catalog.mjs";
import { APP_DIRECTORY } from "./app-sections.mjs";
import { occasionsFromCalendar } from "./calendar-events.mjs";
import { splitBalance, splitPartyName } from "./split-settlement.mjs";

const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const money = value => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value) || 0);
const millis = value => { try { return recordDateToMillis(value?.toMillis ? value.toMillis() : value); } catch { return null; } };
const date = value => { const ms = millis(value); return ms ? new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : ""; };
const groupPaths = {
  money: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18m-6 5h2"/>',
  home: '<path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-7h6v7"/>',
  family: '<circle cx="9" cy="7" r="3"/><path d="M3 21v-4a6 6 0 0 1 12 0v4m1-17a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v4"/>',
  health: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/><path d="M5 12h4l2-4 2 8 2-4h4"/>',
  plan: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18m-13 5h3"/>',
  tools: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  learning: '<path d="M12 5c-3-3-7-2-10-1v16c3-1 7-2 10 1 3-3 7-2 10-1V4c-3-1-7-2-10 1Zm0 0v16"/>',
};
export function recordIcon(group) { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${groupPaths[group] || groupPaths.tools}</svg>`; }

export function recordShortcutMarkup(group) {
  return Object.entries(RECORD_SPECS).filter(([, spec]) => spec.group === group).map(([type, spec]) => `<a href="#records/${type}">${escape(spec.moduleTitle)}</a>`).join("");
}

export function homeQuickToolsMarkup() {
  return [["reminder", "Add a reminder", "plan"], ["goal", "Savings goals", "money"], ["medicine", "Medicines", "health"], ["document", "Documents", "tools"]]
    .map(([type, label, group]) => `<a href="#records/${type}" class="quick-tool">${recordIcon(group)}<span>${label}</span></a>`).join("");
}

/** Scope-filtered rows are provided by the host; record flags never grant access. */
export function mountRecordsPanel(container, adapter) {
  let activeType = "reminder", search = "", sort = "updated", destroyed = false;
  const rowByKey = new Map();
  let settlementTrip = "", settlementScope = null;
  const paymentByIndex = new Map();
  let exportScope;
  const keyFor = record => `${record._private ? "p" : "f"}:${record.id}`;
  const allowed = record => adapter.canWrite(Boolean(record?._private), activeType);
  const canAdd = () => adapter.canWrite(true, activeType) || adapter.canWrite(false, activeType);

  function show(type) {
    if (!RECORD_SPECS[type]) return false;
    if (activeType !== type) { activeType = type; search = ""; sort = "updated"; settlementTrip = ""; }
    render(true); return true;
  }

  function render(resetLayout = false) {
    if (destroyed) return;
    const spec = RECORD_SPECS[activeType];
    if (resetLayout || container.dataset.recordType !== activeType) {
      container.dataset.recordType = activeType;
      const workspace = APP_DIRECTORY.find(([, routes]) => routes.includes(`records/${activeType}`))?.[0];
      container.innerHTML = `<div class="records-toolbar"><div class="intro"><p class="section-kicker">${escape(workspace || "Your records")}</p><h3>${escape(spec.moduleTitle)}</h3><p>${escape(spec.emptyText || `Keep your ${spec.moduleTitle.toLowerCase()} up to date across your devices.`)}</p></div><button class="btn primary" data-record-action="add">＋ Add ${escape(spec.title.toLowerCase())}</button></div><div class="records-filter"><input type="search" data-record-search placeholder="Search ${escape(spec.moduleTitle.toLowerCase())}" aria-label="Search records"><select data-record-sort aria-label="Sort records"><option value="updated">Recently updated</option><option value="name">Name</option><option value="date">Next date</option></select><span class="small muted" data-record-count aria-live="polite"></span></div><div data-record-calendar></div><div data-record-recurring></div><div data-record-settlement></div><div data-record-list class="record-grid"></div><p class="small muted" data-record-notice></p>`;
      container.querySelector("[data-record-search]").value = search;
      container.querySelector("[data-record-sort]").value = sort;
    }
    if (activeType === "subscription") adapter.renderRecurring?.(container.querySelector("[data-record-recurring]"));
    const all = (adapter.getState().items || []).filter(record => !record.isDeleted && record.type === activeType);
    if (activeType === "settle") renderSettlements(all);
    const words = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const rows = all.filter(record => {
      const text = spec.fields.map(([key]) => String(record[key] ?? "")).join(" ").toLowerCase();
      return words.every(word => text.includes(word));
    });
    const calendar = activeType === "birthday" ? occasionsFromCalendar(adapter.getCalendarEvents?.()) : [];
    const visibleOccasions = calendar.filter(event => words.every(word => `${event.title} ${event.category}`.toLowerCase().includes(word)));
    container.querySelector("[data-record-calendar]").innerHTML = visibleOccasions.length
      ? `<section class="card"><h3>From Calendar</h3><ul class="list">${visibleOccasions.map(event =>
        `<li><div><b>${escape(event.title)}</b><div class="small muted">${escape(event.category)} · ${escape(date(event.date))}${event._private ? " · Only me" : ""}</div></div></li>`).join("")}</ul><a class="btn" href="#plan">Open Calendar</a></section>` : "";
    const nextDate = record => Math.min(...(spec.dateKeys || []).map(({ key }) => millis(record[key])).filter(Boolean), Infinity);
    rows.sort((a, b) => sort === "name" ? String(a[spec.titleKey] || "").localeCompare(String(b[spec.titleKey] || "")) : sort === "date" ? nextDate(a) - nextDate(b) : millis(b.updatedAt || b.createdAt) - millis(a.updatedAt || a.createdAt));
    exportScope = activeType === "meeting_note" ? adapter.captureScope() : undefined;
    rowByKey.clear(); rows.forEach(record => rowByKey.set(keyFor(record), record));
    const add = container.querySelector('[data-record-action="add"]');
    add.disabled = !canAdd();
    container.querySelector("[data-record-count]").textContent = visibleOccasions.length && !rows.length ? "" : `${rows.length}${rows.length !== all.length ? ` of ${all.length}` : ""} ${all.length === 1 ? "record" : "records"}`;
    container.querySelector("[data-record-notice]").textContent = spec.note || "";
    container.querySelector("[data-record-list]").innerHTML = rows.length ? rows.map(record => {
      const title = record[spec.titleKey || "title"] || spec.title;
      const subtitle = (spec.subtitleKeys || []).map(key => record[key]).filter(value => value !== undefined && value !== null && value !== "").join(" · ");
      const details = (spec.dateKeys || []).filter(({ key }) => millis(record[key])).map(({ key, label }) => `<div><dt>${escape(label)}</dt><dd>${escape(date(activeType === "medicine" ? recordDateToMillis(pickedDateInput(millis(record[key]))) : record[key]))}</dd></div>`);
      if (spec.amountKey && record[spec.amountKey] != null) details.unshift(`<div><dt>Amount</dt><dd>${escape(money(record[spec.amountKey]))}</dd></div>`);
      if (record.status) details.push(`<div><dt>Status</dt><dd>${escape(record.status)}</dd></div>`);
      const complete = spec.doneKey ? Boolean(record[spec.doneKey]) : false;
      return `<article class="card record-card"><div class="record-card-head"><h3>${escape(title)}</h3><span class="tag">${record._private ? "Only me" : "Family"}</span></div>${subtitle ? `<p class="record-subtitle">${escape(subtitle.length > 260 ? subtitle.slice(0, 257) + "…" : subtitle)}</p>` : ""}${details.length ? `<dl class="record-details">${details.join("")}</dl>` : ""}<div class="record-actions"><button class="btn" data-record-action="edit" data-record-key="${escape(keyFor(record))}">${allowed(record) ? "Edit details" : "View details"}</button>${spec.doneKey ? `<button class="btn ${complete ? "" : "primary"}" data-record-action="toggle" data-record-key="${escape(keyFor(record))}" ${allowed(record) ? "" : "disabled"}>${complete ? "Mark incomplete" : "Mark complete"}</button>` : ""}${activeType === "medicine" || activeType === "habit" || activeType === "workout" || activeType === "food" ? '<a class="btn" href="#health">Daily tracking</a>' : ""}${["account", "card", "loan", "policy", "subscription"].includes(activeType) ? '<a class="btn" href="#money">Balances & payments</a>' : ""}${activeType === "meeting_note" ? `<button class="btn" data-record-action="docx" data-record-key="${escape(keyFor(record))}">Download Word document</button>` : ""}${activeType === "flashcard" ? '<a class="btn" href="#learning">Study cards</a>' : ""}</div></article>`;
    }).join("") : visibleOccasions.length ? "" : `<div class="record-empty"><h3>${search ? "No matching records" : `Your ${escape(spec.moduleTitle.toLowerCase())} start here`}</h3><p>${search ? "Try another name, date or detail." : escape(spec.emptyText || `Add your first ${spec.title.toLowerCase()} and it will be available on your other devices.`)}</p>${!search && canAdd() ? `<button class="btn primary" data-record-action="add">Add ${escape(spec.title.toLowerCase())}</button>` : ""}</div>`;
  }

  function renderSettlements(records) {
    settlementScope = adapter.captureScope();
    paymentByIndex.clear();
    const open = records.filter(row => !row.settled);
    const trips = [...new Set(open.map(row => String(row.trip || "").trim()).filter(Boolean))].sort();
    if (settlementTrip && !trips.includes(settlementTrip)) settlementTrip = "";
    const selected = open.filter(row => !settlementTrip || String(row.trip || "").trim().toLowerCase() === settlementTrip.toLowerCase());
    const members = adapter.settlementMembers?.() || [];
    const groups = [false, true].map(personal => {
      const rows = selected.filter(row => !!row._private === personal);
      if (!rows.length) return "";
      const result = splitBalance(rows, members), who = key => splitPartyName(key, members, rows);
      const balances = result.net.map(([key, amount]) => `<li>${escape(who(key))} ${amount < 0 ? "owes" : "gets back"} ${escape(money(Math.abs(amount)))}</li>`);
      const payments = result.payments.map(payment => {
        const id = String(paymentByIndex.size);
        paymentByIndex.set(id, { payment, group: { personal, trip: settlementTrip }, rows });
        return `<li><span>${escape(who(payment.from))} pays ${escape(who(payment.to))} ${escape(money(payment.amount))}</span>
          <button class="btn" type="button" data-record-action="settlement-payment" data-payment="${id}"${adapter.canWrite(personal, "settle") ? "" : " disabled"}>Record payment</button></li>`;
      });
      return `<section class="card"><h3>${personal ? "Personal" : "Family"}</h3><p>Shared spending ${escape(money(result.spent))}</p>
        ${result.skipped ? `<p>Review ${result.skipped} split(s) that need confirmed participants or valid amounts.</p>` :
        !payments.length ? "<p>Everyone is settled up.</p>" : ""}
        <ul class="list">${[...balances, ...payments].join("")}</ul></section>`;
    }).join("");
    const host = container.querySelector("[data-record-settlement]");
    host.innerHTML = groups ? `<div class="stack">${trips.length ? `<label>Trip <select data-settlement-trip><option value="">All trips</option>${trips.map(trip =>
      `<option value="${escape(trip)}"${trip === settlementTrip ? " selected" : ""}>${escape(trip)}</option>`).join("")}</select></label>` : ""}
      <div class="grid two">${groups}</div></div>` : "";
  }

  const onInput = event => {
    if (event.target.matches("[data-record-search]")) { search = event.target.value; render(); }
    else if (event.target.matches("[data-record-sort]")) { sort = event.target.value; render(); }
    else if (event.target.matches("[data-settlement-trip]")) { settlementTrip = event.target.value; render(); }
  };
  const onClick = async event => {
    const button = event.target.closest("[data-record-action]");
    if (!button || button.disabled) return;
    const action = button.dataset.recordAction, record = rowByKey.get(button.dataset.recordKey);
    if (action === "add" && canAdd()) adapter.onEdit(activeType, null);
    else if (action === "edit" && record) adapter.onEdit(activeType, record);
    else if (action === "settlement-payment" && activeType === "settle") {
      const entry = paymentByIndex.get(button.dataset.payment);
      if (!entry) return;
      button.disabled = true;
      try { await adapter.recordSettlement(entry.payment, entry.group, settlementScope, entry.rows); }
      catch (error) { adapter.onError?.(error); }
      finally { if (button.isConnected) button.disabled = false; }
    }
    else if (action === "docx" && activeType === "meeting_note" && record) {
      try { adapter.exportMeeting(record.id, Boolean(record._private), exportScope); }
      catch (error) { adapter.onError?.(error); }
    }
    else if (action === "toggle" && record && allowed(record)) {
      button.disabled = true;
      try { await adapter.onToggle(activeType, record, RECORD_SPECS[activeType].doneKey); }
      catch (error) { adapter.onError?.(error); }
      finally { if (button.isConnected) button.disabled = false; }
    }
  };
  container.addEventListener("input", onInput);
  container.addEventListener("change", onInput);
  container.addEventListener("click", onClick);
  return { show, render, reset() { search = ""; sort = "updated"; settlementTrip = ""; settlementScope = null; paymentByIndex.clear(); rowByKey.clear(); container.innerHTML = ""; delete container.dataset.recordType; }, destroy() { destroyed = true; container.removeEventListener("input", onInput); container.removeEventListener("change", onInput); container.removeEventListener("click", onClick); container.innerHTML = ""; }, get type() { return activeType; } };
}
