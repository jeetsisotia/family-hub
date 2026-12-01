import { AI_PROVIDERS, providerOrder } from "./provider-tools.mjs";
import { providerSuggestionsSupported } from "./provider-suggestions.mjs";

const esc = (text) => String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const keyFor = (state) => JSON.stringify([state.user?.uid || "", state.familyId || ""]);
const CONSENTS = [["chat", "Send messages I type to this provider"], ["family", "Allow family context when I explicitly include it"], ["finance", "Allow money context when I explicitly include it"], ["health", "Allow health context when I explicitly include it"], ["webSearch", "Allow Gemini Google Search when I request web search"]];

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
      <p class="small muted">Connect your own key for this browser session. Keys stay in memory for the signed-in account and selected family; refresh, sign-out, family changes and Disconnect clear them. Keys are never saved, synced or included in backups.</p>
      <p class="small muted">Requests go directly from this browser to the provider you allow. The provider may charge for usage; free quotas and model availability are controlled by that provider. Use a key you trust this browser session with.</p>
      <p class="small" data-p="status" role="status" aria-live="polite"></p>
    </article>
    <div class="grid two"><article class="card"><h3>Connect a provider</h3>
      <form class="provider-form" data-p="keyForm"><label class="small">Provider<select data-p="editor">${AI_PROVIDERS.map((provider) => `<option value="${provider.id}">${provider.label}</option>`).join("")}</select></label>
        <p class="small muted" data-p="connection"></p>
        <label class="small">API key<input data-p="key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="4096" placeholder="Paste your own key for this session"></label>
        <div class="provider-actions"><button class="btn primary" type="submit" data-p="saveKey">Connect for this session</button><button class="btn" type="button" data-p="forget">Disconnect provider</button><a class="btn" data-p="keyLink" target="_blank" rel="noopener noreferrer">Get a key</a></div>
        <p class="small muted">Connecting does not test the key or send anything. Select your model and sharing permissions below, then ask the assistant when you are ready.</p>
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
  let context = "", viewScope = null, selected = "gemini", disposed = false, formVersion = "";
  function listen(node, event, handler) { node.addEventListener(event, handler); handlers.push([node, event, handler]); }
  function say(message) { $("status").textContent = message || ""; }
  function assertView() { if (disposed || !viewScope || context !== keyFor(adapter.getState())) throw new Error("The account or family changed. Reopen AI providers before changing settings."); adapter.assertScope(viewScope); }
  function clearView() { context = ""; viewScope = null; formVersion = ""; selected = "gemini"; $("key").value = ""; $("model").value = ""; $("inputPrice").value = ""; $("outputPrice").value = ""; $("editor").value = "gemini"; $("chosen").value = "gemini"; $("mode").value = "manual"; for (const [id] of CONSENTS) $("consent-" + id).checked = false; for (const provider of AI_PROVIDERS) $("fallback-" + provider.id).checked = false; $("summary").replaceChildren(); $("usage").replaceChildren(); for (const field of ["account", "connection", "route", "searchSupport"]) $(field).textContent = ""; say(""); }
  function reset() { service.reset(); clearView(); }
  function loadForm(config) {
    $("editor").value = selected; $("model").value = config.models[selected];
    $("inputPrice").value = config.prices[selected].input ?? ""; $("outputPrice").value = config.prices[selected].output ?? "";
    for (const [id] of CONSENTS) { $("consent-" + id).checked = config.consents[selected].includes(id); $("consent-" + id).disabled = id === "webSearch" && selected !== "gemini"; }
    $("chosen").value = config.chosen; $("mode").value = config.mode;
    for (const provider of AI_PROVIDERS) $("fallback-" + provider.id).checked = config.fallbackAllowed.includes(provider.id);
  }
  function render() {
    if (disposed) return;
    const state = adapter.getState(), next = keyFor(state);
    if (context && next !== context) { service.reset(); clearView(); }
    context = next; viewScope = adapter.captureScope();
    const config = service.getConfiguration(), version = JSON.stringify([selected, config.mode, config.chosen, config.fallbackAllowed, config.models, config.consents, config.prices]);
    if (version !== formVersion) { loadForm(config); formVersion = version; }
    const provider = AI_PROVIDERS.find((p) => p.id === selected);
    $("connection").textContent = config.connected.includes(selected) ? `${provider.label} key is connected for this session. It has not been automatically tested.` : `No ${provider.label} key is connected.`;
    $("forget").disabled = !config.connected.includes(selected); $("saveKey").disabled = !state.user?.uid; $("saveSettings").disabled = !state.user?.uid;
    $("keyLink").href = provider.website; $("keyLink").textContent = `Get a ${provider.label} key`;
    $("account").textContent = state.user?.uid ? `For ${state.user.displayName || state.user.name || "your signed-in account"}${state.family?.name ? " · " + state.family.name : ""}. Settings and permissions reset when this account or family changes.` : "Sign in to connect your own provider.";
    try { const order = providerOrder(config, config.connected); $("route").textContent = order.length ? `Allowed route: ${order.map((id) => AI_PROVIDERS.find((p) => p.id === id).label).join(" → ")}. Only providers permitted for the request's context can be used.` : "No connected provider is allowed by the current route."; } catch (error) { $("route").textContent = error.message; }
    $("summary").innerHTML = AI_PROVIDERS.map((p) => `<li><strong>${p.label} · ${config.connected.includes(p.id) ? "Connected" : "Not connected"}</strong><span class="small muted">${esc(config.models[p.id])}</span><span class="small">${config.consents[p.id].length ? "Permission: " + esc(config.consents[p.id].join(", ")) : "No sending permission"}</span></li>`).join("");
    $("searchSupport").textContent = providerSuggestionsSupported() ? "Google Search is available through Gemini when you explicitly request it and permit it. Actual grounding metadata supplies sources and suggestions." : "Safe Google Search suggestions cannot be displayed in this browser, so web search is unavailable. Ordinary text chat is still available.";
    const usage = Object.entries(config.usage);
    $("usage").innerHTML = usage.length ? `<h4>Reported token usage</h4><table class="provider-table"><thead><tr><th>Provider</th><th>Replies</th><th>Input</th><th>Output</th></tr></thead><tbody>${usage.map(([id, totals]) => `<tr><td>${esc(AI_PROVIDERS.find((p) => p.id === id)?.label || id)}</td><td>${totals.requests}</td><td>${totals.inputTokens.toLocaleString()}</td><td>${totals.outputTokens.toLocaleString()}${totals.requestsWithoutUsage ? "*" : ""}</td></tr>`).join("")}</tbody></table>${usage.some(([, totals]) => totals.requestsWithoutUsage) ? '<p class="small muted">* Some replies did not report complete token counts.</p>' : ""}` : '<p class="small muted">No provider requests have completed in this session.</p>';
  }
  function changed(message) { render(); say(message); adapter.onChange?.(service.getConfiguration()); }
  listen($("keyForm"), "submit", (event) => { event.preventDefault(); try { assertView(); if (!$("key").value.trim()) throw new Error("Paste your own API key first."); service.setKey(selected, $("key").value, viewScope); $("key").value = ""; changed("Key connected in memory. Nothing was sent. Save the permissions you want to allow before asking the assistant."); } catch (error) { $("key").value = ""; say(error.message); } });
  listen($("settingsForm"), "submit", (event) => { event.preventDefault(); try { assertView(); service.configure({ chosen: $("chosen").value, mode: $("mode").value, fallbackAllowed: AI_PROVIDERS.filter((p) => $("fallback-" + p.id).checked).map((p) => p.id), models: { [selected]: $("model").value }, consents: { [selected]: CONSENTS.filter(([id]) => $("consent-" + id).checked && (id !== "webSearch" || selected === "gemini")).map(([id]) => id) }, prices: { [selected]: { input: $("inputPrice").value, output: $("outputPrice").value } } }, viewScope); changed("Model, permissions and routing saved for this session. Nothing was sent."); } catch (error) { say(error.message); } });
  listen($("editor"), "change", () => { try { assertView(); if (!AI_PROVIDERS.some((p) => p.id === $("editor").value)) return; selected = $("editor").value; $("key").value = ""; formVersion = ""; render(); say(""); } catch (error) { $("key").value = ""; say(error.message); } });
  listen($("forget"), "click", () => { try { assertView(); service.setKey(selected, "", viewScope); $("key").value = ""; changed("This provider is disconnected and its key has been cleared."); } catch (error) { say(error.message); } });
  listen($("disconnectAll"), "click", () => { try { assertView(); reset(); changed("All provider keys, permissions and usage totals have been cleared from this session."); } catch (error) { say(error.message); } });
  function show(id = selected) { if (AI_PROVIDERS.some((provider) => provider.id === id)) { if (id !== selected) $("key").value = ""; selected = id; formVersion = ""; } render(); }
  function destroy() { if (disposed) return; reset(); disposed = true; for (const [node,event,handler] of handlers) node.removeEventListener(event,handler); container.replaceChildren(); }
  render();
  return { render, reset, show, destroy };
}
