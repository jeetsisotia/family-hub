import {
  IMPORT_LIMITS, IMPORT_COLUMNS, IMPORT_CATEGORIES, readStatementCsv, guessImportColumns, parseStatementRows,
  parsePastedSms, parseStatementDate, parseImportAmount, buildImportPreview, importAccuracy, importOrigin
} from "./import-tools.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value || 0);
const dateInput = (at) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const dateLabel = (at) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const typeLabel = (data) => data?.type === "CARD_PAYMENT" ? "Card payment" : data?.type === "TRANSFER" ? "Own transfer" : data?.isRefund ? "Refund" : data?.notExpense ? "Card credit" : data?.type === "INCOME" ? "Money in" : "Money out";

/** All parsing, mappings and previews stay in memory until the explicit Save. */
export function mountImportPanel(container, adapter) {
  if (!container || !adapter?.getState || !adapter.captureScope || !adapter.assertScope || !adapter.canWrite || !adapter.commitIntent) throw new Error("Import requires scoped state, permissions and transaction adapters.");
  container.dataset.importPanel = "";
  container.innerHTML = `<style>
    [data-import-panel] .import-layout {display:grid;gap:16px}
    [data-import-panel] .import-controls,[data-import-panel] .import-map {display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
    [data-import-panel] label:not(.import-check) {display:grid;gap:5px;font-size:.85rem}
    [data-import-panel] .import-check {display:flex;gap:9px;align-items:flex-start;font-size:.85rem;line-height:1.5}
    [data-import-panel] input[type="checkbox"] {width:18px;height:18px;min-width:18px;margin-top:2px;accent-color:var(--accent)}
    [data-import-panel] textarea {width:100%;min-height:130px;resize:vertical;background:var(--card);color:var(--fg);border:1px solid var(--line);border-radius:12px;padding:12px;font:inherit}
    [data-import-panel] .import-source {padding:16px;border:1px dashed var(--line);border-radius:16px;background:var(--accent-soft,rgba(115,104,245,.05))}
    [data-import-panel] .import-source input[type="file"] {max-width:100%;font:inherit}
    [data-import-panel] .import-table-wrap {overflow:auto;border:1px solid var(--line);border-radius:14px}
    [data-import-panel] table {width:100%;border-collapse:collapse;min-width:650px;text-align:left;font-size:.82rem}
    [data-import-panel] th,[data-import-panel] td {padding:12px;border-bottom:1px solid var(--line);vertical-align:top}
    [data-import-panel] th {background:var(--bg);font-weight:600}
    [data-import-panel] td small {display:block;line-height:1.5;margin-top:4px;max-width:300px;overflow-wrap:anywhere}
    [data-import-panel] .import-warning {color:var(--danger,#b84354)}
    [data-import-panel] .import-name {font-weight:600;overflow-wrap:anywhere}
    [data-import-panel] .import-review {display:grid;gap:12px;padding:16px;border:1px solid var(--line);border-radius:14px}
    [data-import-panel] .import-edit {display:grid;gap:12px}
    [data-import-panel] dialog {width:min(540px,calc(100vw - 28px));max-height:calc(100dvh - 28px);overflow:auto}
    [data-import-panel] [aria-pressed="true"] {border-color:var(--accent);color:var(--accent)}
    [data-import-panel] details {padding:10px 0}[data-import-panel] summary {cursor:pointer}
  </style><div class="card import-layout">
    <div><div class="eyebrow">Bring your money history together</div><h3>Import & review</h3>
    <p class="small muted">Choose a CSV statement or paste transaction SMS. Parsing and preview stay in this browser. Only the entries you confirm are saved to SARAH AI and synced with Android.</p></div>
    <nav class="row wrap" aria-label="Import source"><button type="button" class="btn" data-i="csvMode" aria-pressed="true">CSV statement</button><button type="button" class="btn" data-i="smsMode" aria-pressed="false">Paste bank SMS</button><button type="button" class="btn" data-i="clear">Clear local preview</button></nav>
    <div class="import-source" data-i="csvSource"><label>CSV file (UTF-8, up to 2 MB)<input type="file" data-i="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"></label><p class="small muted">CSV only in the browser. Export PDF or Excel statements as CSV first. Up to 2,000 rows, with 100 selected entries per save.</p></div>
    <div class="import-source" data-i="smsSource" hidden><label>Transaction messages<textarea data-i="sms" maxlength="200000" placeholder="Paste the messages you want to review, with a blank line between each message."></textarea></label>
      <div class="row wrap"><label>Received date<input type="date" data-i="received"></label><button type="button" class="btn primary" data-i="parseSms">Read pasted messages</button></div>
      <p class="small muted">Dates start from the received date you choose; check each date in the preview. OTPs, failed payments, promotions and bill/renewal reminders are skipped. Your inbox is not accessed.</p></div>
    <p data-i="status" class="small muted" role="status" aria-live="polite"></p>
    <div data-i="mapping" hidden><h4>1. Check the columns</h4><div class="import-controls"><label>Separator<select data-i="delimiter"><option value="auto">Auto detect</option><option value=",">Comma</option><option value=";">Semicolon</option><option value="tab">Tab</option><option value="|">Pipe</option></select></label><label>Header row<select data-i="header"></select></label><label>Date order<select data-i="dayFirst"><option value="day">Day / month / year</option><option value="month">Month / day / year</option></select></label></div><div class="import-map" data-i="columns"></div></div>
    <div class="import-controls"><label>2. Save into<select data-i="privacy"><option value="">Choose a space</option><option value="private">Personal · only me</option><option value="family">Family · shared finance</option></select></label><label>Statement account or card<select data-i="account"><option value="">Choose a space first</option></select></label></div>
    <div data-i="preview" hidden><div class="row wrap"><h4 class="grow">3. Review your entries</h4><button type="button" class="btn" data-i="select">Select ready rows (up to 100)</button><button type="button" class="btn" data-i="deselect">Clear selection</button></div>
      <p class="small muted" data-i="summary"></p><details data-i="errors" hidden><summary data-i="errorSummary"></summary><ul data-i="errorList" class="small"></ul></details>
      <div class="import-table-wrap"><table><thead><tr><th><span class="sr-only">Select</span></th><th>Date</th><th>Transaction</th><th>Amount · INR</th><th>Review</th></tr></thead><tbody data-i="rows"></tbody></table></div>
      <div class="row wrap"><button type="button" class="btn" data-i="prev">Previous</button><span class="small muted grow" data-i="page"></span><button type="button" class="btn" data-i="next">Next</button></div>
      <div class="import-review"><p data-i="selection" class="small"></p><label class="import-check"><input type="checkbox" data-i="balance">Also save the newest reported account balance / available card limit from my selected rows, if newer than the saved value.</label><label class="import-check"><input type="checkbox" data-i="confirm">I have checked the account, dates, amounts, directions and any possible duplicates in my selection.</label><button type="button" class="btn primary" data-i="save">Save selected entries</button></div>
    </div>
    <dialog data-i="dialog"><form data-i="editForm" class="import-edit"><div class="row"><h3 class="grow">Check transaction</h3><button type="button" class="btn" data-i="editClose">Close</button></div>
      <label>Date<input type="date" required data-i="editDate"></label><label>Amount (₹)<input type="text" inputmode="decimal" required data-i="editAmount"></label><label>Direction<select data-i="editDirection"><option value="debit">Money out</option><option value="credit">Money in</option></select></label>
      <label>Description / merchant<input type="text" maxlength="4096" required data-i="editDescription"></label><label>Category<input type="text" maxlength="80" list="importCategories" data-i="editCategory"></label><datalist id="importCategories">${IMPORT_CATEGORIES.map((c) => `<option value="${esc(c)}"></option>`).join("")}</datalist>
      <p class="small muted">Card payments, transfers and refunds keep their native finance behavior. Changes here only affect this local preview.</p><p class="small import-warning" data-i="editError" role="status"></p><button type="submit" class="btn primary">Update preview</button></form></dialog>
    <details data-i="accuracy"><summary><strong>Review existing finance accuracy</strong><span class="small muted"> · missing links, balances and possible duplicates</span></summary>
      <p class="small muted">These checks use the records currently synced in the selected space. Review the bank statement before changing an entry. Opening this view does not change or delete any records.</p>
      <div class="row wrap"><button type="button" class="btn" data-i="accuracyRefresh">Refresh checks</button><p class="small muted grow" data-i="accuracySummary" role="status"></p></div>
      <div data-i="accuracyResults"></div>
    </details>
  </div>`;
  const node = (name) => container.querySelector(`[data-i="${name}"]`), handlers = [];
  const on = (name, event, handler) => { const el = node(name); el.addEventListener(event, handler); handlers.push([el, event, handler]); };
  let mode = "csv", rawCsv = "", fileName = "", parsedCsv = null, parsed = { rows: [], errors: [], skipped: 0 }, preview = null;
  let scope = null, selected = new Map(), page = 0, busy = false, version = 0, editIndex = null, destroyed = false, ownAccountOptions = "";
  let accuracyRows = new Map(), accuracyLimits = new Map(), duplicateLimit = 20, accuracyScope = null;
  const PAGE_SIZE = 25;
  node("received").value = dateInput(Date.now());
  const status = (message, error = false) => { node("status").textContent = message || ""; node("status").className = `small ${error ? "import-warning" : "muted"}`; };
  const invalidate = () => { selected.clear(); node("confirm").checked = false; node("balance").checked = false; page = 0; };
  const hasRows = () => parsed.rows.length || parsed.errors.length;
  function setBusy(value) {
    busy = value;
    for (const name of ["file", "sms", "received", "parseSms", "csvMode", "smsMode", "privacy", "account", "delimiter", "header", "dayFirst", "select", "deselect", "confirm", "balance"]) node(name).disabled = value;
    for (const field of container.querySelectorAll("[data-import-column]")) field.disabled = value;
  }
  function scopeChoice() { const value = node("privacy").value; return value === "private" ? true : value === "family" ? false : null; }
  function input(rows = parsed.rows) {
    const account = node("account").value;
    return { rows, private: scopeChoice(), targetId: account.startsWith("item:") ? account.slice(5) : "", unlinked: account === "unlinked" };
  }
  function ensureScope() { if (!scope) scope = adapter.captureScope(); adapter.assertScope(scope); }
  function accountOptions() {
    const state = adapter.getState(), privacy = scopeChoice(), chosen = node("account").value;
    const options = `<option value="">${privacy === null ? "Choose a space first" : "Choose the statement account/card"}</option>` + (privacy === null ? "" : (state.items || []).filter((r) => r.isDeleted !== true && !!r._private === privacy && ["account", "card"].includes(r.type)).map((r) => `<option value="item:${esc(r.id)}">${esc(r.title || (r.type === "card" ? "Card" : "Account"))}${r.last4 ? ` · ${esc(r.last4)}` : ""}</option>`).join("") + `<option value="unlinked">Unlinked · do not attach an account/card</option>`);
    if (options !== ownAccountOptions) { node("account").innerHTML = options; ownAccountOptions = options; node("account").value = chosen; }
    const familyOption = node("privacy").querySelector('option[value="family"]'); if (familyOption) familyOption.disabled = !state.familyId || !adapter.canWrite(false, "finance");
  }
  function mappingControls() {
    if (!parsedCsv) return;
    node("header").innerHTML = parsedCsv.table.slice(0, Math.min(40, parsedCsv.table.length - 1)).map((row, i) => `<option value="${i}">Row ${i + 1}: ${esc(row.join(" · ").slice(0, 95))}</option>`).join(""); node("header").value = String(parsedCsv.header); node("dayFirst").value = parsedCsv.dayFirst ? "day" : "month";
    const header = parsedCsv.table[parsedCsv.header], width = Math.max(...parsedCsv.table.map((r) => r.length));
    node("columns").innerHTML = IMPORT_COLUMNS.map(([key, label]) => `<label>${esc(label)}<select data-import-column="${key}"><option value="-1">Not used</option>${Array.from({ length: width }, (_, i) => `<option value="${i}"${parsedCsv.map[key] === i ? " selected" : ""}>${i + 1}. ${esc(header[i] || "Untitled column")}</option>`).join("")}</select></label>`).join("");
  }
  function parseMapped() {
    if (!parsedCsv) return;
    try { parsed = parseStatementRows(parsedCsv.table, parsedCsv); invalidate(); status(`${fileName} is loaded locally. Check the mapping, then choose its space and account.`); }
    catch (error) { parsed = { rows: [], errors: [], skipped: 0 }; invalidate(); status(error.message, true); }
    render();
  }
  function currentPreview() {
    if (!parsed.rows.length || scopeChoice() === null || !node("account").value) return null;
    ensureScope(); return buildImportPreview(input(), adapter.getState());
  }
  function selectionState() {
    const chosen = (preview?.rows || []).filter((r) => !r.error && !r.exact && !r.repeated && selected.get(r.index));
    const spent = chosen.filter((r) => r.data.type === "EXPENSE").reduce((sum, r) => sum + r.data.amountInr, 0), income = chosen.filter((r) => r.data.type === "INCOME" && !r.data.notExpense && !r.data.isRefund).reduce((sum, r) => sum + r.data.amountInr, 0);
    const duplicates = chosen.filter((r) => r.duplicates.length).length, uncertain = chosen.filter((r) => r.confidence === "LOW").length;
    const space = scopeChoice() === true ? "Personal" : "Family", account = preview?.target?.title || "unlinked";
    node("selection").textContent = `${chosen.length} selected · ${money(spent)} money out · ${money(income)} income. Save to ${space} / ${account}.${duplicates ? ` ${duplicates} possible duplicate${duplicates === 1 ? "" : "s"} selected.` : ""}${uncertain ? ` ${uncertain} uncertain reading${uncertain === 1 ? "" : "s"} selected.` : ""}`;
    node("save").textContent = busy ? "Saving selected entries…" : `Save ${chosen.length} entr${chosen.length === 1 ? "y" : "ies"} to ${space}`;
    node("save").disabled = busy || !chosen.length || chosen.length > IMPORT_LIMITS.batch || !node("confirm").checked || scopeChoice() === null || !adapter.canWrite(scopeChoice(), "finance");
    return chosen;
  }
  function renderRows() {
    const rows = preview?.rows || [], count = rows.length; page = Math.max(0, Math.min(page, Math.ceil(count / PAGE_SIZE) - 1));
    let defaultCount = [...selected.values()].filter(Boolean).length;
    for (const row of rows) if (!selected.has(row.index)) { const value = row.selectedDefault && defaultCount < IMPORT_LIMITS.batch; selected.set(row.index, value); if (value) defaultCount++; }
    node("rows").innerHTML = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((r) => {
      const blocked = r.error || r.exact || r.repeated, reason = r.error || (r.exact ? r.exact.deleted ? "Previously imported and deleted · skipped" : "Already imported · skipped" : r.repeated ? "Repeated source row · skipped" : r.duplicates.length ? `Possible duplicate: ${r.duplicates.map((d) => d.title).join(", ")}` : "");
      const links = [r.data?.account && `Account: ${r.data.account}`, r.data?.card && r.data.card !== "None" && `Card: ${r.data.card}`, r.data?.toAccount && `To: ${r.data.toAccount}`].filter(Boolean);
      return `<tr><td><input type="checkbox" data-import-select="${r.index}" aria-label="Select row ${r.index + 1}"${selected.get(r.index) && !blocked ? " checked" : ""}${blocked || busy ? " disabled" : ""}></td><td>${esc(dateLabel(r.row.dateMillis))}<small class="muted">Row ${r.index + 1}</small></td><td><div class="import-name">${esc(r.data?.title || r.row.description || r.row.merchant || "Needs a description")}</div><small>${esc(typeLabel(r.data))} · ${esc(r.data?.category || "Other")}</small><small class="muted">${esc(links.join(" · ") || "Unlinked")}</small>${reason ? `<small class="import-warning">${esc(reason)}</small>` : ""}${(r.warnings || []).map((w) => `<small class="muted">${esc(w)}</small>`).join("")}</td><td>${money(r.row.amount)}</td><td><small class="${r.confidence === "LOW" ? "import-warning" : "muted"}">${r.confidence === "HIGH" ? "Clear reading" : r.confidence === "MEDIUM" ? "Check details" : "Needs review"}</small><button type="button" class="btn small" data-import-edit="${r.index}"${busy || r.exact || r.repeated ? " disabled" : ""}>Edit</button></td></tr>`;
    }).join("") || '<tr><td colspan="5">No transaction rows are ready. Check the columns or source text above.</td></tr>';
    node("page").textContent = count ? `${page * PAGE_SIZE + 1}–${Math.min(count, (page + 1) * PAGE_SIZE)} of ${count} rows` : "No rows";
    node("prev").disabled = page === 0 || busy; node("next").disabled = (page + 1) * PAGE_SIZE >= count || busy; selectionState();
  }
  function render() {
    if (destroyed) return;
    if (scope) { try { adapter.assertScope(scope); } catch { reset(); status("The account, family or access changed. Start a new import in the current space.", true); return; } }
    accountOptions(); node("csvSource").hidden = mode !== "csv"; node("smsSource").hidden = mode !== "sms"; node("mapping").hidden = mode !== "csv" || !parsedCsv;
    node("csvMode").setAttribute("aria-pressed", String(mode === "csv")); node("smsMode").setAttribute("aria-pressed", String(mode === "sms"));
    try { preview = currentPreview(); } catch (error) { preview = null; status(error.message, true); }
    node("preview").hidden = !hasRows(); node("summary").textContent = `${parsed.rows.length} readable transaction${parsed.rows.length === 1 ? "" : "s"}${parsed.errors.length ? ` · ${parsed.errors.length} skipped error${parsed.errors.length === 1 ? "" : "s"}` : ""}${parsed.skipped ? ` · ${parsed.skipped} summary row${parsed.skipped === 1 ? "" : "s"} ignored` : ""}. ${preview ? "Repeated imports stay excluded. Possible duplicates start unchecked." : "Choose a space and account to build the preview."}`;
    node("errors").hidden = !parsed.errors.length; node("errorSummary").textContent = `${parsed.errors.length} row${parsed.errors.length === 1 ? "" : "s"} could not be imported`;
    node("errorList").innerHTML = parsed.errors.slice(0, 30).map((e) => `<li>Row ${e.index + 1}: ${esc(e.message)}${e.description ? ` — ${esc(e.description)}` : ""}</li>`).join("") + (parsed.errors.length > 30 ? `<li>${parsed.errors.length - 30} more errors. Fix the source or mapping and reload it.</li>` : "");
    renderRows();
    if (node("accuracy").open) renderAccuracy();
  }
  function renderAccuracy() {
    accuracyRows.clear();
    try {
      accuracyScope = adapter.captureScope(); adapter.assertScope(accuracyScope);
      const state = adapter.getState(), audit = importAccuracy(state);
      const recordButton = (row, collection) => {
        const key = `${collection}:${row._private ? "personal" : "family"}:${row.id}`; accuracyRows.set(key, { row, collection });
        const available = collection === "expenses" ? adapter.openTransaction : adapter.openInstrument || adapter.openRecords;
        const account = [row.account && `Account: ${row.account}`, row.card && row.card !== "None" && `Card: ${row.card}`, row.toAccount && `To: ${row.toAccount}`].filter(Boolean).join(" · ") || "Unlinked";
        return `<li><div class="row wrap"><span class="grow"><strong>${esc(row.title || row.merchant || "Untitled")}</strong> <small class="muted">${row._private ? "Personal" : "Family"}${collection === "expenses" ? ` · ${money(row.amountInr)} · ${Number.isFinite(row.dateMillis) ? esc(dateLabel(row.dateMillis)) : "No date"} · ${esc(account)} · ${importOrigin(row)}` : ` · ${esc(row.type)}`}</small></span><button type="button" class="btn small" data-accuracy-record="${esc(key)}"${available ? "" : " disabled"}>Review</button></div></li>`;
      };
      node("accuracySummary").textContent = `${audit.scanned} live entries checked · ${audit.issues.length} accuracy check${audit.issues.length === 1 ? "" : "s"} · ${audit.duplicates.length} possible duplicate group${audit.duplicates.length === 1 ? "" : "s"}.${audit.partial ? " Duplicate scan reached its comparison limit; very dense history may contain further matches." : ""}`;
      const issues = audit.issues.map((issue, index) => {
        const count = accuracyLimits.get(index) || 20;
        return `<details><summary>${esc(issue.title)}</summary><p class="small muted">${esc(issue.detail)}</p><ul class="list">${issue.records.slice(0, count).map((r) => recordButton(r, issue.collection)).join("")}</ul>${issue.records.length > count ? `<button type="button" class="btn small" data-accuracy-more="${index}">Show 20 more affected entries</button>` : ""}</details>`;
      }).join("");
      const duplicates = audit.duplicates.slice(0, duplicateLimit).map((group) => `<details><summary>${esc(group.keep.title || group.keep.merchant || "Transaction")} · ${group.records.length} possible copies · ${group.confidence === "HIGH" ? "strong match" : "needs review"}</summary><p class="small muted">${group.private ? "Personal" : "Family"} · ${esc(group.reasons.join(" · "))}</p>${group.cautions.map((c) => `<p class="small import-warning">${esc(c)}</p>`).join("")}<p class="small">Most detailed entry: ${esc(group.keep.title || group.keep.merchant || "Untitled")} (${importOrigin(group.keep)}). Check each record before deciding whether any are duplicates.</p><ul class="list">${group.records.map((r) => recordButton(r, "expenses")).join("")}</ul></details>`).join("");
      node("accuracyResults").innerHTML = `${issues || '<p class="small muted">No accuracy issues found by these checks.</p>'}<h4>Possible duplicates</h4>${duplicates || '<p class="small muted">No likely duplicate groups found in the synced records.</p>'}${audit.duplicates.length > duplicateLimit ? '<button type="button" class="btn" data-accuracy-more="duplicates">Show 20 more groups</button>' : ""}`;
    } catch (error) { node("accuracySummary").textContent = error.message; node("accuracyResults").innerHTML = ""; }
  }
  function reset() {
    version++; scope = null; rawCsv = ""; fileName = ""; parsedCsv = null; parsed = { rows: [], errors: [], skipped: 0 }; preview = null; editIndex = null; invalidate(); setBusy(false);
    node("file").value = ""; node("sms").value = ""; node("privacy").value = ""; node("account").value = ""; node("delimiter").value = "auto"; node("received").value = dateInput(Date.now());
    accuracyRows.clear(); accuracyLimits.clear(); accuracyScope = null; duplicateLimit = 20; node("accuracy").open = false; node("accuracyResults").innerHTML = ""; node("accuracySummary").textContent = "";
    if (node("dialog").open) node("dialog").close(); status(""); render();
  }
  function loadCsv(text, name = "statement.csv") {
    ensureScope(); const value = node("delimiter").value, delimiter = value === "tab" ? "\t" : value;
    parsed = { rows: [], errors: [], skipped: 0 }; preview = null; invalidate();
    let csv; try { csv = readStatementCsv(text, { fileName: name, delimiter }); } catch (error) { render(); throw error; }
    rawCsv = text; fileName = name; parsedCsv = csv; mode = "csv"; mappingControls(); parseMapped();
  }
  on("file", "change", async () => {
    const file = node("file").files?.[0]; if (!file || busy) return;
    const epoch = ++version;
    try {
      ensureScope(); parsed = { rows: [], errors: [], skipped: 0 }; preview = null; parsedCsv = null; rawCsv = ""; invalidate(); setBusy(true); status("Reading the CSV locally…"); render();
      if (file.size > IMPORT_LIMITS.bytes) throw new Error("Choose a CSV file smaller than 2 MB.");
      if (/\.(?:pdf|xlsx?|xlsm|ods)$/i.test(file.name)) throw new Error("This browser importer supports CSV only. Export the statement as CSV first.");
      const bytes = await file.arrayBuffer(); if (epoch !== version || destroyed) return; adapter.assertScope(scope);
      let text; try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { throw new Error("Save the statement as UTF-8 CSV first."); }
      loadCsv(text, file.name);
    } catch (error) { if (epoch === version) status(error.message, true); }
    finally { if (epoch === version && !destroyed) { setBusy(false); render(); } }
  });
  on("delimiter", "change", () => { if (busy || !rawCsv) return; try { loadCsv(rawCsv, fileName); } catch (error) { status(error.message, true); } });
  on("header", "change", () => { if (busy || !parsedCsv) return; parsedCsv.header = Number(node("header").value); parsedCsv.map = guessImportColumns(parsedCsv.table[parsedCsv.header]); mappingControls(); parseMapped(); });
  on("dayFirst", "change", () => { if (busy || !parsedCsv) return; parsedCsv.dayFirst = node("dayFirst").value === "day"; parseMapped(); });
  on("columns", "change", (event) => { if (busy || !parsedCsv) return; const field = event.target?.dataset?.importColumn; if (!IMPORT_COLUMNS.some(([key]) => key === field)) return; parsedCsv.map[field] = Number(event.target.value); parseMapped(); });
  on("parseSms", "click", () => {
    if (busy) return; parsed = { rows: [], errors: [], skipped: 0 }; preview = null; invalidate();
    try { ensureScope(); const receivedAt = parseStatementDate(node("received").value); if (receivedAt === null) throw new Error("Choose a valid received date."); parsed = parsePastedSms(node("sms").value, receivedAt); status("Messages were read locally. Check each transaction date, then choose the account and space."); } catch (error) { status(error.message, true); } render();
  });
  for (const [name, event] of [["sms", "input"], ["received", "change"]]) on(name, event, () => { if (busy || mode !== "sms" || !hasRows()) return; parsed = { rows: [], errors: [], skipped: 0 }; preview = null; invalidate(); status("The pasted text or received date changed. Read the messages again to update the preview."); render(); });
  for (const source of ["csv", "sms"]) on(`${source}Mode`, "click", () => { if (busy || source === mode) return; reset(); mode = source; render(); });
  on("clear", "click", () => { if (!busy) reset(); });
  for (const name of ["privacy", "account"]) on(name, "change", () => { if (busy) return; if (name === "privacy") node("account").value = ""; invalidate(); render(); });
  on("select", "click", () => { if (busy) return; selected.clear(); let count = 0; for (const r of preview?.rows || []) { const value = r.selectedDefault && count < IMPORT_LIMITS.batch; selected.set(r.index, value); if (value) count++; } node("confirm").checked = false; renderRows(); });
  on("deselect", "click", () => { if (busy) return; for (const r of preview?.rows || []) selected.set(r.index, false); node("confirm").checked = false; renderRows(); });
  on("rows", "change", (event) => { if (busy) return; const index = Number(event.target?.dataset?.importSelect); if (!Number.isInteger(index)) return; selected.set(index, !!event.target.checked); node("confirm").checked = false; selectionState(); });
  for (const name of ["confirm", "balance"]) on(name, "change", () => selectionState());
  on("prev", "click", () => { if (!busy) { page--; renderRows(); } }); on("next", "click", () => { if (!busy) { page++; renderRows(); } });
  on("rows", "click", (event) => {
    if (busy) return; const button = event.target?.closest?.("[data-import-edit]"); if (!button) return; const row = parsed.rows.find((r) => r.index === Number(button.dataset.importEdit)); if (!row) return;
    editIndex = row.index; node("editDate").value = dateInput(row.dateMillis); node("editAmount").value = String(row.amount); node("editDirection").value = row.isCredit ? "credit" : "debit"; node("editDescription").value = row.kind === "statement" ? row.description : row.merchant;
    node("editCategory").value = row.categoryOverride || preview?.rows.find((r) => r.index === row.index)?.data?.category || row.category || "Other"; node("editError").textContent = ""; node("dialog").showModal();
  });
  on("editClose", "click", () => { if (!busy) node("dialog").close(); });
  on("editForm", "submit", (event) => {
    event.preventDefault(); if (busy || editIndex === null) return;
    try {
      ensureScope(); const row = parsed.rows.find((r) => r.index === editIndex); if (!row) throw new Error("Reopen this transaction.");
      const dateMillis = parseStatementDate(node("editDate").value), amount = parseImportAmount(node("editAmount").value), description = node("editDescription").value.trim(), isCredit = node("editDirection").value === "credit", categoryOverride = node("editCategory").value.trim();
      if (dateMillis === null || !(amount > 0) || !description || description.length > IMPORT_LIMITS.cell || categoryOverride.length > 80) throw new Error("Enter a valid date, positive amount, description and category.");
      Object.assign(row, { dateMillis, amount, isCredit, categoryOverride, ...(row.kind === "statement" ? { description } : { merchant: description, isRefund: row.isRefund && isCredit }) });
      selected.set(row.index, false); node("confirm").checked = false; node("dialog").close(); render(); status("Preview updated. Select this row again after checking its classification.");
    } catch (error) { node("editError").textContent = error.message; }
  });
  on("save", "click", async () => {
    if (busy || !node("confirm").checked) return;
    const epoch = version;
    try {
      ensureScope(); preview = currentPreview(); if (!preview) throw new Error("Choose an account and space first.");
      const chosen = selectionState(); if (!chosen.length || chosen.length > IMPORT_LIMITS.batch) throw new Error(`Select between 1 and ${IMPORT_LIMITS.batch} entries.`);
      const state = adapter.getState(); if (!adapter.canWrite(preview.private, "finance")) throw new Error("You cannot add finance records in this space.");
      const intent = { kind: "import", ...input(chosen.map((r) => ({ ...r.row, categoryOverride: r.data.category, warnings: [...(r.row.warnings || [])] }))), ownerUid: state.user.uid, familyId: state.familyId || "", targetSignature: preview.targetSignature,
        confirmed: true, reviewedUncertain: true, reviewedDuplicates: Object.fromEntries(chosen.map((r) => [r.id, r.duplicates.map((d) => d.key)])), updateBalance: !!node("balance").checked };
      setBusy(true); selectionState(); status("Saving the reviewed entries…");
      const result = await adapter.commitIntent(intent, scope); if (epoch !== version || destroyed) return; adapter.assertScope(scope);
      for (const r of chosen) selected.set(r.index, false); node("confirm").checked = false; node("balance").checked = false; status(result?.result || "Selected transactions were imported.");
    } catch (error) { if (epoch === version && !destroyed) status(error.message, true); }
    finally { if (epoch === version && !destroyed) { setBusy(false); render(); } }
  });
  on("accuracy", "toggle", () => { if (node("accuracy").open) renderAccuracy(); });
  on("accuracyRefresh", "click", () => renderAccuracy());
  on("accuracyResults", "click", (event) => {
    const more = event.target?.closest?.("[data-accuracy-more]");
    if (more) { const value = more.dataset.accuracyMore; if (value === "duplicates") duplicateLimit += 20; else accuracyLimits.set(Number(value), (accuracyLimits.get(Number(value)) || 20) + 20); renderAccuracy(); return; }
    const button = event.target?.closest?.("[data-accuracy-record]"); if (!button) return;
    try {
      const picked = accuracyRows.get(button.dataset.accuracyRecord); if (!picked) throw new Error("Refresh these checks before opening a record.");
      if (!accuracyScope) throw new Error("Refresh these checks before opening a record."); adapter.assertScope(accuracyScope);
      const state = adapter.getState(), row = (state[picked.collection] || []).find((r) => r.id === picked.row.id && !!r._private === !!picked.row._private && r.isDeleted !== true);
      if (!row || state.space && state.space !== "all" && (state.space === "personal") !== !!row._private) throw new Error("This record is no longer available in the current space.");
      if (picked.collection === "expenses") adapter.openTransaction?.(row); else if (adapter.openInstrument) adapter.openInstrument(row); else adapter.openRecords?.(row.type);
    } catch (error) { node("accuracySummary").textContent = error.message; }
  });
  render();
  return { render, reset, loadCsv, openAccuracy() { node("accuracy").open = true; renderAccuracy(); node("accuracy").scrollIntoView?.({ behavior: "smooth", block: "start" }); }, destroy() { destroyed = true; version++; rawCsv = ""; parsed = { rows: [], errors: [], skipped: 0 }; preview = null; selected.clear(); accuracyRows.clear(); handlers.forEach(([el, event, handler]) => el.removeEventListener(event, handler)); if (node("dialog").open) node("dialog").close(); container.replaceChildren(); } };
}
