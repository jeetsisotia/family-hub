import { AI_PROVIDERS, FREE_AI_MODELS, FREE_TIER_STATEMENTS, providerOrder } from "./provider-tools.mjs";

const esc = (text) => String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const keyFor = (state) => JSON.stringify([state.user?.uid || "", state.familyId || ""]);
const CONSENTS = [["chat", "Send messages I type to this provider"], ["family", "Allow family context when I explicitly include it"], ["finance", "Allow money context when I explicitly include it"], ["health", "Allow health context when I explicitly include it"], ["webSearch", "Web search is disabled in free-only mode"]];

/** mountProviderPanel(container,{getState,captureScope,assertScope,service,onChange?})
 * -> {render,reset,show,destroy}. This panel never tests keys or sends AI requests.
 * Pass the same account-bound service used by chat. Reset on account/family exit.
 */
export function mountProviderPanel(container, adapter) {
  if (!container || !["getState", "captureScope", "assertScope"].every((key) => typeof adapter?.[key] === "function") || !adapter.service) throw new Error("AI providers require an account-bound provider service.");
  const service = adapter.service;
  container.dataset.providerPanel = "";
  container.innerHTML = `
    <style>
      [data-provider-panel] .provider-form { display:grid; gap:12px; }
      [data-provider-panel] .provider-form label { display:grid; gap:5px; }
      [data-provider-panel] .provider-form :is(input,select) { width:100%; min-width:0; }
      [data-provider-panel] .provider-check { display:flex!important; align-items:start; gap:8px!important; }
      [data-provider-panel] .provider-check input { flex:0 0 auto; width:auto; margin-top:3px; }
      [data-provider-panel] .provider-choices { display:grid; gap:9px; padding:12px; border:1px solid var(--line); border-radius:12px; }
      [data-provider-panel] .provider-actions { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
      [data-provider-panel] .provider-summary { display:grid; gap:10px; }
      [data-provider-panel] .provider-summary li { display:grid; gap:3px; overflow-wrap:anywhere; }
      [data-provider-panel] .provider-prices { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
      [data-provider-panel] .provider-table { width:100%; border-collapse:collapse; font-size:.85rem; }
      [data-provider-panel] .provider-table th,[data-provider-panel] .provider-table td { padding:8px; text-align:left; border-bottom:1px solid var(--line); }
      [data-provider-panel] .provider-table-wrap { overflow:auto; }
    </style>
    <article class="card"><div class="eyebrow">Your assistant, your choice</div><h3>AI providers</h3>
      <p class="small muted">Gemini uses your signed-in account’s encrypted browser vault. Saving Gemini here persists its key and confirmation in this browser. Groq and OpenRouter keys stay in memory for this account and family, and clear on refresh, sign-out or family changes. Keys never sync to Firebase or enter backups.</p>
      <p class="small muted">Only the pinned free models are available. Confirm the free, unbilled configuration of each exact key before using it. The app cannot verify provider billing or guarantee a zero bill; turn confirmation off before changing account billing. Paid models, search and plugins are blocked.</p>
      <p class="small" data-p="status" role="status" aria-live="polite"></p>
    </article>
    <div class="grid two"><article class="card"><h3>Connect a provider</h3>
      <form class="provider-form" data-p="keyForm"><label class="small">Provider<select data-p="editor">${AI_PROVIDERS.map((provider) => `<option value="${provider.id}">${provider.label}</option>`).join("")}</select></label>
        <p class="small muted" data-p="connection"></p>
        <label class="small">API key<input data-p="key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="4096" placeholder="Paste your own key for this session"></label>
        <label class="provider-check small"><input type="checkbox" data-p="freeTierConfirmed"><span data-p="statement"></span></label>
        <p class="small muted" data-p="storage"></p>
        <div class="provider-actions"><button class="btn primary" type="submit" data-p="saveKey">Connect for this session</button><button class="btn" type="button" data-p="forget">Disconnect provider</button><a class="btn" data-p="keyLink" target="_blank" rel="noopener noreferrer">Get a key</a></div>
        <p class="small muted">Saving does not test the key or contact a provider. A new or edited key needs a new confirmation. For a saved key, changing its checkbox immediately saves or revokes that key’s confirmation. Select the sharing permissions below before including records.</p>
      </form>
      <h3>Model and permission</h3><form class="provider-form" data-p="settingsForm">
        <label class="small">Text model ID<input data-p="model" maxlength="150" autocomplete="off" spellcheck="false"></label>
        <div class="provider-choices">${CONSENTS.map(([id, label]) => `<label class="provider-check small"><input type="checkbox" data-p="consent-${id}">${label}</label>`).join("")}</div>
        <p class="small muted">These permissions do not automatically attach records. The chat's context control also has to be enabled. Each fallback needs permission for all context included in that request.</p>
        <details><summary class="small">Your optional price estimates</summary><p class="small muted">USD per million tokens, entered by you. Auto compares input estimates; no prices are fetched or assumed. Estimates can change and do not include every provider charge.</p><div class="provider-prices"><label class="small">Input estimate<input data-p="inputPrice" type="number" min="0" max="100000" step="any" placeholder="Not set"></label><label class="small">Output estimate<input data-p="outputPrice" type="number" min="0" max="100000" step="any" placeholder="Not set"></label></div></details>
        <h3>Routing</h3><label class="small">First choice<select data-p="chosen">${AI_PROVIDERS.map((provider) => `<option value="${provider.id}">${provider.label}</option>`).join("")}</select></label>
        <label class="small">Routing mode<select data-p="mode"><option value="manual">Manual · only my first choice</option><option value="preferred">Preferred · try only fallbacks I allow</option><option value="auto">Auto · lowest input estimate I entered</option></select></label>
        <fieldset class="provider-choices"><legend class="small">Providers I explicitly allow as fallbacks</legend>${AI_PROVIDERS.map((provider) => `<label class="provider-check small"><input type="checkbox" data-p="fallback-${provider.id}">${provider.label}</label>`).join("")}</fieldset>
        <button class="btn primary" type="submit" data-p="saveSettings">Save model, permissions and routing</button>
      </form></article>
      <article class="card"><h3>This session</h3><p class="small muted" data-p="account"></p><p class="small" data-p="route"></p><ul class="provider-summary" data-p="summary"></ul>
        <p class="small muted" data-p="searchSupport"></p><p class="small muted">Text chat works through supported direct browser requests. If a provider blocks browser requests with CORS, you will see that limitation; the app does not forward your key through a third-party proxy.</p>
        <div class="provider-table-wrap" data-p="usage"></div><p class="small muted">Token counts come from successful provider replies in this session. Missing usage, failed requests, search fees and other provider charges are not a billing total.</p>
        <button class="btn" type="button" data-p="disconnectAll">Disconnect all for this session</button>
      </article></div>`;
  const $ = (name) => container.querySelector(`[data-p="${name}"]`), handlers = [];
  let context = "", viewScope = null, selected = "gemini", disposed = false, formVersion = "", confirmationKey = "", credentialOperation = 0, credentialBusy = false, shownCredentialRevision = "";
  function listen(node, event, handler) { node.addEventListener(event, handler); handlers.push([node, event, handler]); }
  function say(message) { $("status").textContent = message || ""; }
  function assertView() { if (disposed || !viewScope || context !== keyFor(adapter.getState())) throw new Error("The account or family changed. Reopen AI providers before changing settings."); adapter.assertScope(viewScope); }
  function clearView() { credentialOperation++; credentialBusy = false; confirmationKey = ""; shownCredentialRevision = ""; $("freeTierConfirmed").checked = false; context = ""; viewScope = null; formVersion = ""; selected = "gemini"; $("key").value = ""; $("model").value = ""; $("inputPrice").value = ""; $("outputPrice").value = ""; $("editor").value = "gemini"; $("chosen").value = "gemini"; $("mode").value = "manual"; for (const [id] of CONSENTS) $("consent-" + id).checked = false; for (const provider of AI_PROVIDERS) $("fallback-" + provider.id).checked = false; $("summary").replaceChildren(); $("usage").replaceChildren(); for (const field of ["account", "connection", "route", "searchSupport"]) $(field).textContent = ""; say(""); }
  function reset() { service.reset(); clearView(); }
  function loadForm(config) {
    $("editor").value = selected; $("model").value = config.models[selected];
    $("inputPrice").value = config.prices[selected].input ?? ""; $("outputPrice").value = config.prices[selected].output ?? "";
    for (const [id] of CONSENTS) { $("consent-" + id).checked = config.consents[selected].includes(id); $("consent-" + id).disabled = id === "webSearch"; }
    $("chosen").value = config.chosen; $("mode").value = config.mode;
    for (const provider of AI_PROVIDERS) $("fallback-" + provider.id).checked = config.fallbackAllowed.includes(provider.id);
  }
  function render() {
    if (disposed) return;
    const state = adapter.getState(), next = keyFor(state);
    if (context && next !== context) { service.reset(); clearView(); }
    context = next; viewScope = adapter.captureScope();
    const config = service.getConfiguration(), version = JSON.stringify([selected, config.mode, config.chosen, config.fallbackAllowed, config.models, config.consents, config.prices]);
    shownCredentialRevision = config.credentialRevisions[selected];
    if (version !== formVersion) { loadForm(config); formVersion = version; }
    const provider = AI_PROVIDERS.find((p) => p.id === selected);
    const stored = config.stored.includes(selected);
    $("connection").textContent = config.connected.includes(selected) ? `${provider.label} key is ${config.confirmed[selected] ? "confirmed for free-tier use" : "saved but paused until confirmed"}. It has not been automatically tested.` : `No ${provider.label} key is connected.`;
    $("statement").textContent = FREE_TIER_STATEMENTS[selected];
    $("storage").textContent = stored ? "Save writes Gemini’s key and confirmation to your account-encrypted browser vault. Disconnect removes that saved key." : "Save keeps this key and its confirmation in this account/family session only.";
    $("saveKey").textContent = stored ? "Save encrypted key and confirmation" : "Connect for this session";
    $("key").placeholder = stored ? "Paste your Gemini key to save in this browser" : "Paste your own key for this session";
    $("model").title = `Free-only: ${FREE_AI_MODELS[selected].join(" or ")}`;
    $("freeTierConfirmed").checked = $("key").value.trim() ? confirmationKey === $("key").value.trim() : config.confirmed[selected];
    $("forget").disabled = credentialBusy || !config.connected.includes(selected); $("saveKey").disabled = credentialBusy || !state.user?.uid; $("saveSettings").disabled = !state.user?.uid;
    $("freeTierConfirmed").disabled = credentialBusy || !state.user?.uid; $("key").disabled = credentialBusy || !state.user?.uid;
    $("keyLink").href = provider.website; $("keyLink").textContent = `Get a ${provider.label} key`;
    $("account").textContent = state.user?.uid ? `For ${state.user.displayName || state.user.name || "your signed-in account"}${state.family?.name ? " · " + state.family.name : ""}. Settings and permissions reset when this account or family changes.` : "Sign in to connect your own provider.";
    try { const order = providerOrder(config, config.ready); $("route").textContent = order.length ? `Allowed route: ${order.map((id) => AI_PROVIDERS.find((p) => p.id === id).label).join(" → ")}. Only providers permitted for the request's context can be used.` : "No connected provider is allowed by the current route."; } catch (error) { $("route").textContent = error.message; }
    $("summary").innerHTML = AI_PROVIDERS.map((p) => `<li><strong>${p.label} · ${config.ready.includes(p.id) ? "Confirmed" : config.connected.includes(p.id) ? "Paused" : "Not connected"}</strong><span class="small muted">${esc(config.models[p.id])}</span><span class="small">${config.consents[p.id].length ? "Permission: " + esc(config.consents[p.id].join(", ")) : "No sending permission"}</span></li>`).join("");
    $("searchSupport").textContent = "Web search and paid provider tools/plugins are disabled in free-only mode. Ordinary text research remains available with a confirmed key.";
    const usage = Object.entries(config.usage);
    $("usage").innerHTML = usage.length ? `<h4>Reported token usage</h4><table class="provider-table"><thead><tr><th>Provider</th><th>Replies</th><th>Input</th><th>Output</th></tr></thead><tbody>${usage.map(([id, totals]) => `<tr><td>${esc(AI_PROVIDERS.find((p) => p.id === id)?.label || id)}</td><td>${totals.requests}</td><td>${totals.inputTokens.toLocaleString()}</td><td>${totals.outputTokens.toLocaleString()}${totals.requestsWithoutUsage ? "*" : ""}</td></tr>`).join("")}</tbody></table>${usage.some(([, totals]) => totals.requestsWithoutUsage) ? '<p class="small muted">* Some replies did not report complete token counts.</p>' : ""}` : '<p class="small muted">No provider requests have completed in this session.</p>';
  }
  function changed(message) { render(); say(message); adapter.onChange?.(service.getConfiguration()); }
  function credentialCurrent(scope, operation, id) {
    try { adapter.assertScope(scope); return !disposed && operation === credentialOperation && selected === id && context === keyFor(adapter.getState()); } catch { return false; }
  }
  async function changeCredential(work, message) {
    let scope, operation, id;
    try {
      assertView(); if (credentialBusy) return;
      scope = viewScope; id = selected; operation = ++credentialOperation; credentialBusy = true; render();
      await work(id, scope);
      if (!credentialCurrent(scope, operation, id)) return;
      $("key").value = ""; confirmationKey = ""; changed(message);
    } catch (error) { if (scope && credentialCurrent(scope, operation, id)) say(error.message); else if (!scope) say(error.message); }
    finally { if (scope && credentialCurrent(scope, operation, id)) { credentialBusy = false; render(); } }
  }
  listen($("keyForm"), "submit", async (event) => {
    event.preventDefault(); const key = $("key").value.trim();
    if (!key) { say("Paste your own API key first, or use the saved key’s confirmation checkbox."); return; }
    const confirmed = $("freeTierConfirmed").checked && confirmationKey === key;
    $("key").value = ""; confirmationKey = "";
    await changeCredential((id, scope) => service.saveCredential(id, key, confirmed, scope), "Key and confirmation saved. Nothing was sent to a provider.");
  });
  listen($("key"), "input", () => {
    try { assertView(); confirmationKey = ""; $("freeTierConfirmed").checked = false; service.pauseCredential(selected, viewScope); render(); adapter.onChange?.(); }
    catch (error) { say(error.message); }
  });
  listen($("freeTierConfirmed"), "change", async () => {
    const key = $("key").value.trim(), confirmed = $("freeTierConfirmed").checked, expected = shownCredentialRevision;
    try { assertView(); } catch (error) { say(error.message); return; }
    if (key) { confirmationKey = confirmed ? key : ""; if (!confirmed) service.pauseCredential(selected, viewScope); return; }
    await changeCredential((id, scope) => service.setFreeTierConfirmed(id, expected, confirmed, scope), confirmed ? "This exact key’s free-tier configuration is confirmed." : "Cloud use of this key is paused.");
  });
  listen($("settingsForm"), "submit", (event) => { event.preventDefault(); try { assertView(); service.configure({ chosen: $("chosen").value, mode: $("mode").value, fallbackAllowed: AI_PROVIDERS.filter((p) => $("fallback-" + p.id).checked).map((p) => p.id), models: { [selected]: $("model").value }, consents: { [selected]: CONSENTS.filter(([id]) => id !== "webSearch" && $("consent-" + id).checked).map(([id]) => id) }, prices: { [selected]: { input: $("inputPrice").value, output: $("outputPrice").value } } }, viewScope); changed("Model, permissions and routing saved for this session. Nothing was sent."); } catch (error) { say(error.message); } });
  listen($("editor"), "change", () => { try { assertView(); if (!AI_PROVIDERS.some((p) => p.id === $("editor").value)) return; credentialOperation++; credentialBusy = false; selected = $("editor").value; confirmationKey = ""; $("key").value = ""; formVersion = ""; render(); say(""); } catch (error) { $("key").value = ""; say(error.message); } });
  listen($("forget"), "click", () => changeCredential((id, scope) => service.setKey(id, "", scope), "This provider is disconnected and its key has been removed."));
  listen($("disconnectAll"), "click", () => changeCredential(async (_, scope) => {
    if (service.getConfiguration().stored.includes("gemini")) await service.setKey("gemini", "", scope);
    adapter.assertScope(scope); service.reset();
  }, "All provider keys, confirmations, permissions and usage totals have been cleared."));
  function show(id = selected) { if (AI_PROVIDERS.some((provider) => provider.id === id)) { if (id !== selected) { credentialOperation++; credentialBusy = false; confirmationKey = ""; $("key").value = ""; } selected = id; formVersion = ""; } render(); }
  function destroy() { if (disposed) return; reset(); disposed = true; for (const [node,event,handler] of handlers) node.removeEventListener(event,handler); container.replaceChildren(); }
  render();
  return { render, reset, show, destroy };
}
