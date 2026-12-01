import { KNOWLEDGE_LIMITS, knowledgeContextKey, captureDraft, capturedTextFile, researchRequest, normalizeResearchReply } from "./knowledge-tools.mjs";
import { renderProviderSuggestions } from "./provider-suggestions.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const newId = () => crypto.randomUUID();

/** Private drafts live only in this mounted browser session until explicitly filed. */
export function mountKnowledgePanel(container, adapter) {
  if (!container || !["getState", "captureScope", "assertScope", "commitIntent", "research"].every((key) => typeof adapter?.[key] === "function")) throw new Error("Knowledge studio requires scoped save and research adapters.");
  container.dataset.knowledgePanel = "";
  container.innerHTML = `<style>
    [data-knowledge-panel] .knowledge-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;align-items:start}
    [data-knowledge-panel] .knowledge-form {display:grid;gap:12px}
    [data-knowledge-panel] label {display:grid;gap:5px;font-size:.85rem}
    [data-knowledge-panel] textarea {width:100%;min-height:160px;font:inherit;resize:vertical;background:var(--card);color:var(--fg);border:1px solid var(--line);border-radius:12px;padding:12px}
    [data-knowledge-panel] .knowledge-check {display:flex;gap:9px;align-items:flex-start;line-height:1.5}
    [data-knowledge-panel] .knowledge-check input {width:18px;height:18px;min-width:18px;margin-top:2px;accent-color:var(--accent)}
    [data-knowledge-panel] .knowledge-draft {padding:15px;border:1px solid var(--line);border-radius:15px;margin-top:12px}
    [data-knowledge-panel] .knowledge-draft input {width:100%;margin:8px 0}
    [data-knowledge-panel] .knowledge-text {white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.65}
    [data-knowledge-panel] .knowledge-answer {max-height:65vh;overflow:auto;margin:16px 0;padding:18px;border:1px solid var(--line);border-radius:15px;background:var(--bg)}
    [data-knowledge-panel] .knowledge-sources {display:grid;gap:8px;padding-left:20px;font-size:.85rem;overflow-wrap:anywhere}
    [data-knowledge-panel] .knowledge-error {color:var(--danger,#b84354)}
    [data-knowledge-panel] input[type="file"] {width:100%;font:inherit}
    @media(max-width:850px) {[data-knowledge-panel] .knowledge-grid {grid-template-columns:1fr}}
  </style><div class="card"><div class="eyebrow">Make useful things easier to find</div><div class="row wrap"><h3 class="grow">Capture & research studio</h3><button type="button" class="btn" data-k="vault">Open Knowledge vault</button></div>
    <p class="small muted">Capture drafts and unsaved research stay only in this tab. They clear when your account, family or space changes, or this page reloads. Save chosen notes to your personal Knowledge vault to sync them with Android.</p>
    <p class="small muted" data-k="status" role="status" aria-live="polite"></p></div>
    <div class="knowledge-grid"><section class="card"><h3>Capture now, file when ready</h3>
      <form class="knowledge-form" data-k="captureForm"><label>Title (optional)<input type="text" maxlength="200" data-k="captureTitle" placeholder="An idea worth keeping"></label><label>Text or link<textarea maxlength="100000" data-k="captureText" required placeholder="Paste a note, a link, or text you chose to share."></textarea></label>
        <label>Or read a text file locally<input type="file" data-k="captureFile" accept=".txt,.md,.markdown,.csv,.json,text/plain,text/markdown,text/csv,application/json"></label>
        <p class="small muted">UTF-8 text files up to 256 KB. Links are kept as links; pages are not downloaded. Phone-local pictures and PDFs are not transferred by this tool.</p>
        <button type="submit" class="btn primary" data-k="captureAdd">Add to local captures</button></form>
      <div class="row wrap"><h4 class="grow" data-k="captureCount">Your local captures</h4><button type="button" class="btn small" data-k="captureClear">Discard all drafts</button></div><div data-k="captures"></div>
    </section><section class="card"><h3>Research a question</h3><form class="knowledge-form" data-k="researchForm"><label>Question<textarea maxlength="4000" required data-k="topic" placeholder="What would you like to understand or compare?"></textarea></label>
        <label class="knowledge-check"><input type="checkbox" data-k="webSearch" disabled><span>Web search is disabled in free-only mode</span></label>
        <p class="small muted">Pressing Research sends this question to your chosen AI provider using your confirmed key in AI settings. Family records and capture drafts are not included. This is text research without provider web search or paid tools. Historical results show only source links returned by the provider.</p>
        <div class="row wrap"><button type="submit" class="btn primary" data-k="researchRun">Research</button><button type="button" class="btn" data-k="researchCancel" disabled>Cancel request</button><button type="button" class="btn" data-k="settings">AI key settings</button></div></form>
      <p class="small muted" data-k="researchStatus" role="status" aria-live="polite"></p>
      <div data-k="result" hidden><p class="small muted" data-k="researchMeta"></p><div class="knowledge-answer knowledge-text" data-k="answer"></div>
        <div data-k="suggestions"></div><h4 data-k="sourcesTitle">Provider sources</h4><ol class="knowledge-sources" data-k="sources"></ol>
        <label>Saved title<input type="text" maxlength="80" data-k="researchTitle"></label><div class="row wrap" style="margin-top:12px"><button type="button" class="btn primary" data-k="researchSave">Save research to Personal</button><button type="button" class="btn" data-k="researchDiscard">Discard answer</button></div>
      </div>
    </section></div>`;
  const node = (name) => container.querySelector(`[data-k="${name}"]`), listeners = [];
  const on = (name, event, callback) => { const el = node(name); el.addEventListener(event, callback); listeners.push([el, event, callback]); };
  let drafts = [], ownerScope = null, contextKey = "", version = 0, requestVersion = 0, disposed = false;
  let fileName = "", fileBusy = false, saving = new Set(), controller = null, research = null, researchId = null, researchTopic = "", researchSaving = false, suggestionView = null;
  const status = (message, error = false) => { node("status").textContent = message; node("status").className = `small ${error ? "knowledge-error" : "muted"}`; };
  const researchStatus = (message, error = false) => { node("researchStatus").textContent = message; node("researchStatus").className = `small ${error ? "knowledge-error" : "muted"}`; };
  function assertOwned() {
    const state = adapter.getState();
    if (!state.user?.uid) throw new Error("Sign in before using your Knowledge studio.");
    if (knowledgeContextKey(state) !== contextKey) throw new Error("The account or space changed. Start a new draft.");
    if (!ownerScope) ownerScope = adapter.captureScope(); adapter.assertScope(ownerScope); return state;
  }
  function cancelResearch(message = "") {
    requestVersion++; controller?.abort(); controller = null; node("researchCancel").disabled = true; node("researchRun").disabled = false; node("topic").disabled = false; node("webSearch").disabled = true;
    if (message) researchStatus(message);
  }
  function clearAnswer() { suggestionView?.destroy(); suggestionView = null; research = null; researchId = null; researchTopic = ""; node("result").hidden = true; node("answer").textContent = ""; node("sources").innerHTML = ""; node("researchTitle").value = ""; }
  function reset() {
    version++; cancelResearch(); drafts = []; saving.clear(); fileBusy = false; fileName = ""; ownerScope = null; researchSaving = false; clearAnswer();
    for (const name of ["captureTitle", "captureText", "captureFile", "topic"]) node(name).value = "";
    node("webSearch").checked = false; node("captureAdd").disabled = false; node("captureFile").disabled = false; node("captureText").disabled = false;
    node("researchSave").disabled = false; node("researchDiscard").disabled = false; node("researchTitle").disabled = false;
    node("captures").innerHTML = ""; status(""); researchStatus(""); contextKey = knowledgeContextKey(adapter.getState()); render();
  }
  function render() {
    if (disposed) return;
    const state = adapter.getState(), next = knowledgeContextKey(state);
    if (contextKey && contextKey !== next) { reset(); return; }
    contextKey = next;
    if (ownerScope) { try { adapter.assertScope(ownerScope); } catch { reset(); status("The account or access changed. Local drafts have been cleared."); return; } }
    node("captureAdd").disabled = fileBusy || !state.user?.uid || drafts.length >= KNOWLEDGE_LIMITS.captures;
    node("captureCount").textContent = `${drafts.length} local capture${drafts.length === 1 ? "" : "s"} · up to ${KNOWLEDGE_LIMITS.captures}`;
    node("captureClear").disabled = !drafts.length || saving.size > 0;
    node("captures").innerHTML = drafts.map((draft) => `<article class="knowledge-draft"><small class="muted">${esc(new Date(draft.at).toLocaleString())}${draft.fileName ? ` · ${esc(draft.fileName)}` : ""} · only in this tab</small><label>Title<input value="${esc(draft.title)}" maxlength="200" data-capture-title="${esc(draft.id)}"${saving.has(draft.id) ? " disabled" : ""}></label><p class="small knowledge-text">${esc(draft.content.slice(0, 400))}${draft.content.length > 400 ? "…" : ""}</p>${draft.url ? `<a class="small" href="${esc(draft.url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Open captured link</a>` : ""}<div class="row wrap" style="margin-top:10px"><button type="button" class="btn primary small" data-capture-save="${esc(draft.id)}"${saving.has(draft.id) ? " disabled" : ""}>${saving.has(draft.id) ? "Saving…" : "Save to Personal"}</button><button type="button" class="btn small" data-capture-discard="${esc(draft.id)}"${saving.has(draft.id) ? " disabled" : ""}>Discard</button></div></article>`).join("") || '<p class="small muted">No local captures yet. Paste something useful above.</p>';
    node("researchRun").disabled = !!controller || researchSaving || !state.user?.uid;
    node("researchSave").disabled = researchSaving || !research; node("researchDiscard").disabled = researchSaving; node("researchTitle").disabled = researchSaving;
  }
  on("captureForm", "submit", (event) => {
    event.preventDefault(); if (fileBusy) return;
    try {
      assertOwned(); if (drafts.length >= KNOWLEDGE_LIMITS.captures) throw new Error("File or discard an existing capture before adding another.");
      drafts.push(captureDraft({ id: newId(), title: node("captureTitle").value, content: node("captureText").value, fileName }));
      node("captureTitle").value = ""; node("captureText").value = ""; node("captureFile").value = ""; fileName = ""; status("Added to this tab’s local captures. Nothing has been uploaded."); render();
    } catch (error) { status(error.message, true); }
  });
  on("captureFile", "change", async () => {
    const file = node("captureFile").files?.[0]; if (!file || fileBusy) return;
    const epoch = version;
    try {
      assertOwned(); if (file.size > KNOWLEDGE_LIMITS.fileBytes) throw new Error("Choose a text file smaller than 256 KB.");
      fileBusy = true; node("captureFile").disabled = true; node("captureText").disabled = true; node("captureText").value = ""; fileName = ""; render();
      const bytes = await file.arrayBuffer(); if (epoch !== version || disposed) return; assertOwned();
      node("captureText").value = capturedTextFile(bytes, file.name); fileName = file.name;
      if (!node("captureTitle").value.trim()) node("captureTitle").value = file.name.slice(0, 200);
      status("Text read locally. Check it, then add it to your captures.");
    } catch (error) { if (epoch === version && !disposed) status(error.message, true); }
    finally { if (epoch === version && !disposed) { fileBusy = false; node("captureFile").disabled = false; node("captureText").disabled = false; render(); } }
  });
  on("captures", "input", (event) => { const id = event.target?.dataset?.captureTitle, draft = drafts.find((d) => d.id === id); if (draft && !saving.has(id)) draft.title = event.target.value.slice(0, 200); });
  on("captures", "click", async (event) => {
    const discard = event.target?.closest?.("[data-capture-discard]");
    if (discard) { const id = discard.dataset.captureDiscard; if (!saving.has(id)) { drafts = drafts.filter((d) => d.id !== id); render(); } return; }
    const button = event.target?.closest?.("[data-capture-save]"), id = button?.dataset?.captureSave, draft = drafts.find((d) => d.id === id); if (!draft || saving.has(id)) return;
    const epoch = version;
    try {
      const state = assertOwned(); saving.add(id); render();
      const result = await adapter.commitIntent({ kind: "save-capture", ownerUid: state.user.uid, contextKey, operationId: id, private: true, confirmed: true, draft: { ...draft } }, ownerScope);
      if (epoch !== version || disposed) return; assertOwned();
      if (!state.demo && !/^Demo:/i.test(result?.result || "")) drafts = drafts.filter((d) => d.id !== id);
      status(result?.result || "Saved to your personal Knowledge vault.");
    } catch (error) { if (epoch === version && !disposed) status(error.message, true); }
    finally { if (epoch === version && !disposed) { saving.delete(id); render(); } }
  });
  on("captureClear", "click", () => { if (!saving.size) { drafts = []; render(); status("Local capture drafts discarded."); } });
  on("researchForm", "submit", async (event) => {
    event.preventDefault(); if (controller || researchSaving) return;
    const epoch = version; let attempt = null;
    try {
      assertOwned(); const request = researchRequest(node("topic").value, !!node("webSearch").checked); clearAnswer();
      const current = ++requestVersion, active = new AbortController(); attempt = current; controller = active;
      node("topic").disabled = true; node("webSearch").disabled = true; node("researchCancel").disabled = false; render();
      researchStatus(request.webSearch ? "Request sent to your AI provider with web search allowed…" : "Request sent to your AI provider without web search…");
      const reply = await adapter.research({ ...request, signal: active.signal }, ownerScope);
      if (disposed || epoch !== version || current !== requestVersion || active.signal.aborted) return; assertOwned();
      reply?.assertCurrent?.();
      suggestionView = renderProviderSuggestions(node("suggestions"), reply?.searchSuggestions);
      if (suggestionView.required && !suggestionView.rendered) throw new Error(suggestionView.reason || "The provider's required search suggestions could not be displayed safely. Ask again with web search off.");
      research = normalizeResearchReply(reply); researchTopic = request.topic; researchId = newId(); controller = null;
      node("topic").disabled = false; node("webSearch").disabled = true; node("researchCancel").disabled = true;
      node("answer").textContent = research.text;
      node("researchMeta").textContent = `${research.model} · ${research.searched ? "web search reported by provider" : "no web search reported"}${research.searched && !research.sources.length ? " · no usable source links returned" : ""}`;
      node("sourcesTitle").textContent = research.sources.length ? "Provider sources" : "No provider source links returned";
      node("sources").innerHTML = research.sources.map((source) => `<li><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${esc(source.title)}</a><br><span class="muted">${esc(new URL(source.url).hostname)}</span></li>`).join("");
      node("researchTitle").value = researchTopic.slice(0, 80); node("result").hidden = false;
      researchStatus(`Answer received. Review the answer and its sources before saving.${research.omittedSources ? ` ${research.omittedSources} unsafe, repeated or excess source links were omitted.` : ""}`); render();
    } catch (error) {
      if (epoch === version && !disposed && (attempt === null || attempt === requestVersion)) { clearAnswer(); cancelResearch(); researchStatus(error.name === "AbortError" ? "Research request cancelled." : error.message, error.name !== "AbortError"); render(); }
    }
  });
  on("researchCancel", "click", () => { cancelResearch("Research request cancelled. No answer was saved."); render(); });
  on("topic", "input", () => { if (!controller && !researchSaving) { clearAnswer(); researchStatus(""); render(); } });
  on("researchDiscard", "click", () => { if (!researchSaving) { clearAnswer(); researchStatus("Unsaved research answer discarded."); render(); } });
  on("researchSave", "click", async () => {
    if (!research || researchSaving) return; const epoch = version;
    try {
      const state = assertOwned(); researchSaving = true; render();
      const result = await adapter.commitIntent({ kind: "save-research", ownerUid: state.user.uid, contextKey, private: true, confirmed: true, operationId: researchId, topic: researchTopic, title: node("researchTitle").value, reply: research }, ownerScope);
      if (epoch !== version || disposed) return; assertOwned(); researchStatus(result?.result || "Research saved to your personal Knowledge vault.");
    } catch (error) { if (epoch === version && !disposed) researchStatus(error.message, true); }
    finally { if (epoch === version && !disposed) { researchSaving = false; render(); } }
  });
  on("vault", "click", () => adapter.openVault?.()); on("settings", "click", () => adapter.openSettings?.());
  render();
  return { render, reset, destroy() { disposed = true; version++; cancelResearch(); drafts = []; clearAnswer(); saving.clear(); listeners.forEach(([el, event, callback]) => el.removeEventListener(event, callback)); container.replaceChildren(); } };
}
