import { AUTOMATION_LIMITS, AUTOMATION_TRIGGERS, AUTOMATION_ACTIONS, AUTOMATION_TYPES, AUTOMATION_TEMPLATES, automationContextKey, normalizeAutomationRule, evaluateAutomations, validateAutomationPending } from "./automation-tools.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const choices = (values) => Object.entries(values).map(([value, label]) => `<option value="${esc(value)}">${esc(label)}</option>`).join("");
const describe = (rule) => `${AUTOMATION_TRIGGERS[rule.trigger]}${rule.types.length ? ` · ${rule.types.map((type) => AUTOMATION_TYPES[type]).join(", ")}` : " · any supported type"}${rule.trigger === "DUE_SOON" ? ` · within ${rule.withinDays} days` : rule.trigger === "DAILY" ? ` · after ${String(rule.hour).padStart(2, "0")}:00` : ""}${rule.minAmount !== null ? ` · at least ₹${rule.minAmount.toLocaleString("en-IN")}` : ""}${rule.keyword ? ` · title contains “${rule.keyword}”` : ""}`;
const localDay = (at) => { const day = new Date(at); day.setHours(0, 0, 0, 0); return day.getTime(); };

/** Rules, pending approvals, notices and day focus belong only to this mounted
 * session. Saved outputs use the scoped transaction adapter; nothing writes as
 * a consequence of simply evaluating a rule. */
export function mountAutomationPanel(container, adapter) {
  if (!container || !["getState", "captureScope", "assertScope", "commitIntent"].every((key) => typeof adapter?.[key] === "function")) throw new Error("Automations require scoped source and save adapters.");
  container.dataset.automationPanel = "";
  container.innerHTML = `<style>
    [data-automation-panel] .automation-grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(280px,.85fr);gap:18px;align-items:start}
    [data-automation-panel] .automation-list{display:grid;gap:12px}
    [data-automation-panel] .automation-entry{border:1px solid var(--line);border-radius:15px;padding:16px;overflow-wrap:anywhere}
    [data-automation-panel] .automation-entry h4{margin:0 0 7px}[data-automation-panel] .automation-entry p{margin:7px 0}
    [data-automation-panel] .automation-meta{display:flex;gap:9px;flex-wrap:wrap;font-size:.75rem;color:var(--muted)}
    [data-automation-panel] .automation-pill{display:inline-block;background:var(--bg);padding:4px 9px;border-radius:20px;border:1px solid var(--line)}
    [data-automation-panel] .automation-form{display:grid;gap:12px}[data-automation-panel] label{display:grid;gap:5px;font-size:.85rem}
    [data-automation-panel] .automation-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
    [data-automation-panel] .automation-types{display:flex;gap:8px;flex-wrap:wrap}
    [data-automation-panel] .automation-check{display:flex;align-items:center;gap:7px;background:var(--bg);padding:7px 9px;border-radius:10px}
    [data-automation-panel] .automation-check input{width:17px;height:17px;accent-color:var(--accent)}
    [data-automation-panel] textarea{width:100%;min-height:140px;resize:vertical;font:inherit;padding:12px;background:var(--card);color:var(--fg);border:1px solid var(--line);border-radius:12px}
    [data-automation-panel] .automation-error{color:var(--danger,#b84354)}
    @media(max-width:850px){[data-automation-panel] .automation-grid{grid-template-columns:1fr}}
    @media(max-width:480px){[data-automation-panel] .automation-fields{grid-template-columns:1fr}}
  </style><section class="card"><div class="eyebrow">A little help with the follow-through</div><div class="row wrap"><h3 class="grow">Automations</h3><button type="button" class="btn" data-a="pause">Pause checks</button><button type="button" class="btn primary" data-a="check">Check now</button></div>
    <p class="small muted">Rules check the current space when this view opens, its data updates, or you press Check now. This tab must be open; exact timing and closed-tab delivery are not promised. Every proposed action waits for you to review it.</p>
    <p class="small muted">Rules, pending approvals, notices and day focus stay in this tab and clear on account, family or space changes or reload. Approved reminders and tasks save to Personal and sync with Android.</p>
    <div class="automation-meta" data-a="summary"></div><p class="small muted" role="status" aria-live="polite" data-a="status"></p></section>
    <div class="automation-grid"><div><section class="card"><div class="row wrap"><h3 class="grow">Waiting for you</h3><span class="pill" data-a="pendingCount"></span></div><div class="automation-list" data-a="pending"></div></section>
      <section class="card"><div class="row wrap"><h3 class="grow">Your rules in this tab</h3><button type="button" class="btn" data-a="newRule">New rule</button></div><div class="automation-list" data-a="rules"></div></section>
      <section class="card" data-a="editor" hidden><h3 data-a="editorTitle">New rule</h3><form class="automation-form" data-a="ruleForm">
        <label>Rule name<input type="text" maxlength="120" required data-a="name" placeholder="An easy-to-remember name"></label>
        <label>When<select data-a="trigger">${choices(AUTOMATION_TRIGGERS)}</select></label>
        <div data-a="typeFields"><p class="small muted">Record types · leave unchecked for any supported type</p><div class="automation-types">${Object.entries(AUTOMATION_TYPES).map(([type, label]) => `<label class="automation-check"><input type="checkbox" value="${type}" data-automation-type>${label}</label>`).join("")}</div></div>
        <div class="automation-fields"><label data-a="withinField">Days before<input type="number" min="0" max="365" step="1" data-a="within" value="7"></label><label data-a="hourField">Hour in your local time (0–23)<input type="number" min="0" max="23" step="1" data-a="hour" value="8"></label><label data-a="amountField">Minimum amount (₹, optional)<input type="number" min="0" max="50000000" step="0.01" data-a="amount"></label></div>
        <label data-a="keywordField">Title contains (optional)<input type="text" maxlength="200" data-a="keyword"></label><label>Then<select data-a="act">${choices(AUTOMATION_ACTIONS)}</select></label>
        <p class="small muted" data-a="triggerHelp"></p><p class="small muted">Cloud records are always private and require your approval. Notices and day focus appear only here.</p>
        <div class="row wrap"><button type="submit" class="btn primary">Save rule in this tab</button><button type="button" class="btn" data-a="cancelEdit">Cancel</button><button type="button" class="btn danger" data-a="deleteRule" hidden>Delete rule</button></div>
      </form></section>
      <section class="card"><h3>Templates from Android</h3><div class="automation-list" data-a="templates"></div></section>
    </div><div><section class="card"><h3>Your day focus</h3><p class="small muted">A working note for today, kept only in this tab. A daily rule fills an empty focus after you approve its summary.</p><textarea maxlength="10000" data-a="focus" aria-label="Today's local day focus" placeholder="What would make today feel complete?"></textarea><div class="row wrap" style="margin-top:10px"><button type="button" class="btn small" data-a="clearFocus">Clear focus</button></div></section>
      <section class="card"><h3>This tab’s activity</h3><p class="small muted">Notices, approvals and dismissals from this session. No system notification permission is requested.</p><div class="automation-list" data-a="history"></div></section></div></div>`;
  const node = (id) => container.querySelector(`[data-a="${id}"]`), typeNodes = () => [...container.querySelectorAll("[data-automation-type]")], listeners = [];
  const on = (id, event, fn) => { const el = node(id); el.addEventListener(event, fn); listeners.push([el, event, fn]); };
  let contextKey = "", ownerScope = null, epoch = 0, disposed = false, editId = null, focusDay = null, focus = "", history = [], saving = new Set();
  let session = { rules: [], pending: [], done: new Set(), recentRuns: [], lastDaily: {}, paused: false }, pendingScopes = new Map();
  const nowOf = (state) => state.now ?? Date.now();
  const status = (message, error = false) => { node("status").textContent = message; node("status").className = `small ${error ? "automation-error" : "muted"}`; };
  function owned() {
    const state = adapter.getState();
    if (!state.user?.uid) throw new Error("Sign in before adding a rule.");
    if (automationContextKey(state) !== contextKey) throw new Error("The account or space changed. Start a new rule.");
    if (!ownerScope) ownerScope = adapter.captureScope(); adapter.assertScope(ownerScope); return state;
  }
  function record(message, title = "") { history.unshift({ message, title, at: nowOf(adapter.getState()) }); history = history.slice(0, 100); }
  function reset() {
    epoch++; ownerScope = null; session = { rules: [], pending: [], done: new Set(), recentRuns: [], lastDaily: {}, paused: false }; pendingScopes.clear(); saving.clear(); history = []; focus = ""; focusDay = null; editId = null;
    node("editor").hidden = true; node("focus").value = "";
    for (const name of ["name", "amount", "keyword"]) node(name).value = "";
    typeNodes().forEach((el) => { el.checked = false; }); node("trigger").value = "DUE_SOON"; node("within").value = "7"; node("hour").value = "8"; node("act").value = "NOTIFY";
    status(""); contextKey = automationContextKey(adapter.getState()); paint();
  }
  function check() {
    if (disposed) return 0;
    const state = owned(), now = nowOf(state); if (session.paused) return 0;
    session.recentRuns = session.recentRuns.filter((at) => now - at < 3600000);
    const additions = evaluateAutomations(session, state, now);
    if (additions.omittedSources) status(`${additions.omittedSources} sources have more than ${AUTOMATION_LIMITS.dependencies} linked records and need manual review in their original module. Other rules were checked.`, true);
    for (const pending of additions) {
      const scope = adapter.captureScope(); adapter.assertScope(scope); pendingScopes.set(pending.id, scope);
      session.pending.push(pending); session.done.add(pending.runKey); session.recentRuns.push(now);
      if (pending.rule.trigger === "DAILY") session.lastDaily[pending.rule.id] = Math.trunc(now / 86400000);
    }
    // Once this bounded session history fills, retain all keys still displayed.
    while (session.done.size > AUTOMATION_LIMITS.rememberedRuns) {
      const key = [...session.done].find((entry) => !session.pending.some((pending) => pending.runKey === entry));
      if (!key) break; session.done.delete(key);
    }
    return additions.length;
  }
  function paint() {
    if (disposed) return;
    const state = adapter.getState(), now = nowOf(state), used = session.recentRuns.filter((at) => now - at < 3600000).length;
    if (focusDay !== localDay(now)) { focusDay = localDay(now); focus = ""; node("focus").value = ""; }
    node("summary").innerHTML = `<span class="automation-pill">${esc(state.space === "personal" ? "Personal sources" : state.space === "family" ? "Family sources" : "Everything you can access")}</span><span class="automation-pill">${session.rules.filter((rule) => rule.enabled).length} active rules</span><span class="automation-pill">${Math.max(0, AUTOMATION_LIMITS.perHour - used)} of 20 new actions left this hour</span><span class="automation-pill">${session.paused ? "Paused" : "Review before every action"}</span>`;
    node("pause").textContent = session.paused ? "Resume checks" : "Pause checks"; node("check").disabled = session.paused || !state.user?.uid; node("newRule").disabled = !state.user?.uid;
    node("pendingCount").textContent = String(session.pending.length);
    node("pending").innerHTML = session.pending.map((pending) => `<article class="automation-entry"><div class="eyebrow">${esc(pending.rule.name)}</div><h4>${esc(pending.item.title)}</h4><p class="small">${esc(AUTOMATION_ACTIONS[pending.rule.act])}</p><p class="small muted">${pending.item.dueMillis !== null ? `Due ${esc(new Date(pending.item.dueMillis).toLocaleDateString())} · ` : ""}${pending.item.refs.some((ref) => !ref.private) ? "Includes family source data" : "Personal source data"}${["CREATE_TASK", "CREATE_REMINDER"].includes(pending.rule.act) ? " · destination: Personal" : " · stays in this tab"}</p><div class="row wrap"><button type="button" class="btn primary small" data-automation-approve="${pending.id}"${session.paused || saving.has(pending.id) ? " disabled" : ""}>${saving.has(pending.id) ? "Saving…" : ["CREATE_TASK", "CREATE_REMINDER"].includes(pending.rule.act) ? "Approve & save to Personal" : "Approve"}</button><button type="button" class="btn small" data-automation-dismiss="${pending.id}"${saving.has(pending.id) ? " disabled" : ""}>Dismiss</button><button type="button" class="btn small" data-automation-recheck="${pending.id}"${session.paused || saving.has(pending.id) ? " disabled" : ""}>Dismiss & recheck</button></div></article>`).join("") || '<p class="small muted">No actions waiting. Turn on a template or create a rule to check the current space.</p>';
    node("rules").innerHTML = session.rules.map((rule) => `<article class="automation-entry"><div class="row wrap"><h4 class="grow">${esc(rule.name)}</h4><button type="button" class="btn small" data-automation-toggle="${esc(rule.id)}">${rule.enabled ? "Pause" : "Enable"}</button><button type="button" class="btn small" data-automation-edit="${esc(rule.id)}">Edit</button></div><p class="small muted">${esc(describe(rule))}</p><p class="small">${esc(AUTOMATION_ACTIONS[rule.act])}${rule.enabled ? "" : " · paused"}</p></article>`).join("") || '<p class="small muted">No rules yet. All rules you add here are kept only for this browser session.</p>';
    node("templates").innerHTML = AUTOMATION_TEMPLATES.filter((template) => !session.rules.some((rule) => rule.id === template.id)).map((template) => `<article class="automation-entry"><h4>${esc(template.name)}</h4><p class="small muted">${esc(describe(template))}</p><button type="button" class="btn small" data-automation-template="${template.id}"${!state.user?.uid ? " disabled" : ""}>Use template</button></article>`).join("") || '<p class="small muted">All seven templates are in your rules.</p>';
    node("history").innerHTML = history.map((entry) => `<article class="automation-entry"><small class="muted">${esc(new Date(entry.at).toLocaleTimeString())}</small>${entry.title ? `<h4>${esc(entry.title)}</h4>` : ""}<p class="small">${esc(entry.message)}</p></article>`).join("") || '<p class="small muted">Approved notices and recent actions appear here.</p>';
  }
  function render() {
    if (disposed) return;
    const key = automationContextKey(adapter.getState());
    if (contextKey && key !== contextKey) { reset(); return; } contextKey = key;
    if (ownerScope) { try { adapter.assertScope(ownerScope); } catch { reset(); status("The account or access changed. This tab’s automation session was cleared."); return; } }
    if (session.rules.length && adapter.getState().user?.uid) { try { check(); } catch (error) { status(error.message, true); } }
    paint();
  }
  function fields() {
    const trigger = node("trigger").value, daily = trigger === "DAILY";
    node("typeFields").hidden = daily; node("withinField").hidden = trigger !== "DUE_SOON"; node("hourField").hidden = !daily; node("amountField").hidden = trigger !== "RECORD_SAVED"; node("keywordField").hidden = daily;
    node("act").disabled = daily; if (daily) node("act").value = "ADD_TO_PLANNER";
    node("triggerHelp").textContent = daily ? "Daily rules build a focus from up to six items due around today, after the selected hour. They run only when this view is checked." : trigger === "RECORD_SAVED" ? "Like Android, record-added checks use tasks, transactions and orders added within the last two days. Dated documents and renewals are checked through due-soon rules." : "Due checks use native dates, recurrence, completed status and paid-aware finance dues. Automation-created records never trigger another automation.";
  }
  function edit(rule = null) {
    owned(); editId = rule?.id || null; node("editor").hidden = false; node("editorTitle").textContent = rule ? "Edit rule" : "New rule"; node("deleteRule").hidden = !rule;
    node("name").value = rule?.name || ""; node("trigger").value = rule?.trigger || "DUE_SOON"; node("within").value = String(rule?.withinDays ?? 7); node("hour").value = String(rule?.hour ?? 8); node("amount").value = rule?.minAmount == null ? "" : String(rule.minAmount); node("keyword").value = rule?.keyword || ""; node("act").value = rule?.act || "NOTIFY";
    typeNodes().forEach((el) => { el.checked = !!rule?.types.includes(el.value); }); fields(); node("name").focus?.();
  }
  function removePending(id) { session.pending = session.pending.filter((pending) => pending.id !== id); pendingScopes.delete(id); }
  function clearRulePending(id) {
    session.pending.filter((pending) => pending.rule.id === id).forEach((pending) => { session.done.delete(pending.runKey); removePending(pending.id); });
    delete session.lastDaily[id];
  }
  on("check", "click", () => { try { const count = check(); status(count ? `${count} action${count === 1 ? "" : "s"} ready for your review. Nothing has been saved.` : "Checked the current space. No new actions are waiting."); paint(); } catch (error) { status(error.message, true); } });
  on("pause", "click", () => { try { owned(); session.paused = !session.paused; status(session.paused ? "Checks and approvals are paused for this tab." : "Checks resumed. Review each proposed action before it is saved."); render(); } catch (error) { status(error.message, true); } });
  on("newRule", "click", () => { try { edit(); } catch (error) { status(error.message, true); } }); on("trigger", "change", fields);
  on("cancelEdit", "click", () => { node("editor").hidden = true; editId = null; });
  on("deleteRule", "click", () => { try { owned(); if (!editId) return; clearRulePending(editId); session.rules = session.rules.filter((rule) => rule.id !== editId); node("editor").hidden = true; editId = null; status("Rule removed from this tab. Existing saved records were kept."); paint(); } catch (error) { status(error.message, true); } });
  on("ruleForm", "submit", (event) => {
    event.preventDefault(); try {
      owned(); if (!editId && session.rules.length >= AUTOMATION_LIMITS.rules) throw new Error("Keep at most 50 rules in this tab.");
      const old = session.rules.find((rule) => rule.id === editId), daily = node("trigger").value === "DAILY";
      const rule = normalizeAutomationRule({ id: editId || crypto.randomUUID(), name: node("name").value, trigger: node("trigger").value, types: daily ? [] : typeNodes().filter((el) => el.checked).map((el) => el.value), withinDays: node("within").value, hour: node("hour").value, minAmount: daily ? null : node("amount").value, keyword: daily ? "" : node("keyword").value, act: node("act").value, enabled: old?.enabled ?? true, askFirst: true });
      clearRulePending(rule.id); session.rules = session.rules.filter((row) => row.id !== rule.id).concat(rule); node("editor").hidden = true; editId = null; status("Rule saved for this tab. Matching actions still need your approval."); render();
    } catch (error) { status(error.message, true); }
  });
  on("templates", "click", (event) => {
    const button = event.target?.closest?.("[data-automation-template]"), template = AUTOMATION_TEMPLATES.find((row) => row.id === button?.dataset?.automationTemplate); if (!template) return;
    try { owned(); if (session.rules.some((rule) => rule.id === template.id)) return; if (session.rules.length >= AUTOMATION_LIMITS.rules) throw new Error("Keep at most 50 rules in this tab."); session.rules.push(normalizeAutomationRule(template)); status("Template enabled for this tab. Review any matches below."); render(); } catch (error) { status(error.message, true); }
  });
  on("rules", "click", (event) => {
    const editing = event.target?.closest?.("[data-automation-edit]"), toggling = event.target?.closest?.("[data-automation-toggle]"), id = editing?.dataset?.automationEdit || toggling?.dataset?.automationToggle, rule = session.rules.find((row) => row.id === id); if (!rule) return;
    try { owned(); if (editing) edit(rule); else { rule.enabled = !rule.enabled; clearRulePending(rule.id); render(); } } catch (error) { status(error.message, true); }
  });
  on("pending", "click", async (event) => {
    const approve = event.target?.closest?.("[data-automation-approve]"), dismiss = event.target?.closest?.("[data-automation-dismiss]"), recheck = event.target?.closest?.("[data-automation-recheck]"), id = approve?.dataset?.automationApprove || dismiss?.dataset?.automationDismiss || recheck?.dataset?.automationRecheck;
    const pending = session.pending.find((entry) => entry.id === id); if (!pending || saving.has(id)) return;
    const current = epoch, scope = pendingScopes.get(id);
    try {
      const state = owned(); adapter.assertScope(scope);
      if (dismiss || recheck) { removePending(id); if (recheck) { session.done.delete(pending.runKey); if (pending.rule.trigger === "DAILY") delete session.lastDaily[pending.rule.id]; } record(recheck ? "Dismissed and requested a fresh source check." : "Dismissed without creating a record.", pending.item.title); render(); return; }
      if (session.paused) throw new Error("Resume checks before approving an action.");
      const rule = session.rules.find((entry) => entry.id === pending.rule.id);
      if (!rule?.enabled || JSON.stringify(rule) !== JSON.stringify(pending.rule)) throw new Error("This rule changed. Dismiss and recheck its action.");
      if (["CREATE_TASK", "CREATE_REMINDER"].includes(rule.act)) {
        saving.add(id); paint();
        const result = await adapter.commitIntent({ kind: "approve-automation", confirmed: true, private: true, pending }, scope);
        if (disposed || current !== epoch) return; owned(); adapter.assertScope(scope);
        record(result?.result || "Approved and saved to Personal.", pending.item.title); status(result?.result || "Automation saved to Personal.");
      } else {
        validateAutomationPending(pending, state);
        if (rule.act === "NOTIFY") { record("Notice shown in this tab.", pending.item.title); status("Notice added to this tab’s activity."); }
        else {
          if (rule.trigger === "DAILY") { if (!focus.trim()) focus = pending.item.title; }
          else focus = `${focus.trim()}${focus.trim() ? "\n" : ""}• ${pending.item.title}`.slice(0, 10000);
          node("focus").value = focus; record("Day focus reviewed and kept locally in this tab.", pending.item.title); status("Day focus updated locally. Nothing was uploaded.");
        }
      }
      removePending(id);
    } catch (error) { if (current === epoch && !disposed) status(error.message, true); }
    finally { if (current === epoch && !disposed) { saving.delete(id); paint(); } }
  });
  on("focus", "input", () => { try { owned(); focus = node("focus").value.slice(0, 10000); } catch (error) { node("focus").value = ""; status(error.message, true); } });
  on("clearFocus", "click", () => { focus = ""; node("focus").value = ""; });
  render();
  return { render, reset, checkNow() { const count = check(); paint(); return count; }, destroy() { disposed = true; epoch++; session = { rules: [], pending: [], done: new Set(), recentRuns: [], lastDaily: {}, paused: true }; pendingScopes.clear(); history = []; focus = ""; listeners.forEach(([el, event, fn]) => el.removeEventListener(event, fn)); container.replaceChildren(); } };
}
