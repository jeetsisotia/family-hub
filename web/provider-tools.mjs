/** Native contracts: core/ai/Providers.kt, GeminiClient.kt and AiRouting in
 * core/platform/PlatformLogic.kt. Session credentials/configuration/usage belong
 * to one account/family lifetime; the host may supply its account-encrypted
 * Gemini vault. No SDK, proxy, auto key test, paid models or paid tools. */
export const FREE_AI_MODELS = Object.freeze({
  gemini: Object.freeze(["gemini-3.5-flash-lite", "gemini-3.6-flash"]),
  openrouter: Object.freeze(["openrouter/free"]),
  groq: Object.freeze(["qwen/qwen3.8-27b"])
});
export const FREE_TIER_STATEMENTS = Object.freeze({
  gemini: "I confirm this key's Gemini project uses the Free tier and has billing disabled.",
  groq: "I confirm this key belongs to a Groq Free tier organization with no paid usage enabled.",
  openrouter: "I confirm this key uses a free, unbilled OpenRouter account with no paid default plugins or provider BYOK credentials."
});
export const AI_PROVIDERS = Object.freeze([
  Object.freeze({ id: "gemini", label: "Gemini", model: "gemini-3.5-flash-lite", endpoint: "https://generativelanguage.googleapis.com/v1beta/models/", website: "https://aistudio.google.com/apikey", search: false }),
  Object.freeze({ id: "openrouter", label: "OpenRouter", model: "openrouter/free", endpoint: "https://openrouter.ai/api/v1/chat/completions", website: "https://openrouter.ai/keys", search: false }),
  Object.freeze({ id: "groq", label: "Groq", model: "qwen/qwen3.8-27b", endpoint: "https://api.groq.com/openai/v1/chat/completions", website: "https://console.groq.com/keys", search: false }),
]);
const IDS = AI_PROVIDERS.map(({ id }) => id), CONSENTS = ["chat", "family", "finance", "health", "webSearch"];
const MAX_RESPONSE = 2_000_000, MAX_TEXT = 200_000, TIMEOUT_MS = 60_000;
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const providerFor = (id) => { const provider = AI_PROVIDERS.find((p) => p.id === id); if (!provider) throw new ProviderError("This provider is disabled in free-only mode."); return provider; };
const plain = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const clone = (value) => JSON.parse(JSON.stringify(value));
const ownerFor = (state) => JSON.stringify([state.user?.uid || "", state.familyId || ""]);

export class ProviderError extends Error {
  constructor(message, { code = "invalid", provider = "", retryable = false } = {}) { super(message); this.name = "ProviderError"; this.code = code; this.provider = provider; this.retryable = retryable; }
}

export function defaultProviderConfiguration() {
  return { mode: "manual", chosen: "gemini", fallbackAllowed: [], models: Object.fromEntries(AI_PROVIDERS.map((p) => [p.id, p.model])), consents: Object.fromEntries(IDS.map((id) => [id, []])), prices: Object.fromEntries(IDS.map((id) => [id, { input: null, output: null }])) };
}

function validModel(id, value) {
  const model = String(value ?? "").trim();
  providerFor(id);
  if (!FREE_AI_MODELS[id].includes(model)) throw new ProviderError(`This model is disabled in free-only mode. Choose ${FREE_AI_MODELS[id].join(" or ")} for ${providerFor(id).label}.`);
  return model;
}

function configurationPatch(previous, patch) {
  if (!plain(patch) || Object.keys(patch).some((key) => !["mode", "chosen", "fallbackAllowed", "models", "consents", "prices"].includes(key))) throw new ProviderError("Invalid AI provider settings.");
  const next = clone(previous);
  if (own(patch, "mode")) { const mode = String(patch.mode).toLowerCase(); if (!["manual", "preferred", "auto"].includes(mode)) throw new ProviderError("Choose Manual, Preferred or Auto routing."); next.mode = mode; }
  if (own(patch, "chosen")) { providerFor(patch.chosen); next.chosen = patch.chosen; }
  if (own(patch, "fallbackAllowed")) { if (!Array.isArray(patch.fallbackAllowed) || patch.fallbackAllowed.length > IDS.length) throw new ProviderError("Choose supported fallback providers."); next.fallbackAllowed = [...new Set(patch.fallbackAllowed.map((id) => providerFor(id).id))]; }
  for (const name of ["models", "consents", "prices"]) if (own(patch, name)) {
    if (!plain(patch[name])) throw new ProviderError("Invalid AI provider settings.");
    for (const [id, value] of Object.entries(patch[name])) {
      providerFor(id);
      if (name === "models") next.models[id] = validModel(id, value);
      if (name === "consents") {
        if (!Array.isArray(value) || value.some((entry) => !CONSENTS.includes(entry))) throw new ProviderError("Choose the data you allow this provider to receive.");
        next.consents[id] = [...new Set(value)];
      }
      if (name === "prices") {
        if (!plain(value) || Object.keys(value).some((key) => !["input", "output"].includes(key))) throw new ProviderError("Enter input and output price estimates per million tokens.");
        for (const key of ["input", "output"]) if (own(value, key)) {
          if (value[key] !== null && !["number", "string"].includes(typeof value[key])) throw new ProviderError("Enter numeric price estimates or leave them blank.");
          const price = value[key] === null || (typeof value[key] === "string" && !value[key].trim()) ? null : Number(value[key]);
          if (price !== null && (!Number.isFinite(price) || price < 0 || price > 100_000)) throw new ProviderError("Price estimates must be between 0 and 100,000 USD per million tokens.");
          next.prices[id][key] = price;
        }
      }
    }
  }
  return next;
}

/** Same Manual/Preferred/Auto ordering as native AiRouting. Auto requires the
 * person's estimates; shipped prices are not claimed to be current prices. */
export function providerOrder(configuration, connected) {
  const set = new Set(connected.filter(id => IDS.includes(id))), price = (id) => configuration.prices[id]?.input ?? Infinity;
  const fallback = configuration.fallbackAllowed.filter(id => IDS.includes(id)).sort((a, b) => price(a) - price(b) || IDS.indexOf(a) - IDS.indexOf(b));
  let order = configuration.mode === "manual" ? [configuration.chosen] : [...new Set([configuration.chosen, ...fallback])];
  order = order.filter((id) => set.has(id));
  if (configuration.mode === "auto") {
    if (order.some((id) => !Number.isFinite(price(id)))) throw new ProviderError("Auto routing needs your input-price estimate for every connected provider you allow. Use Manual or Preferred until those estimates are set.");
    order.sort((a, b) => price(a) - price(b) || (a === configuration.chosen ? -1 : b === configuration.chosen ? 1 : IDS.indexOf(a) - IDS.indexOf(b)));
  }
  return order;
}

function normalizeRequest(request) {
  if (!plain(request) || !Array.isArray(request.messages) || !request.messages.length || request.messages.length > 100) throw new ProviderError("Send between 1 and 100 text messages.");
  if (request.webSearch === true || ["tools", "plugins", "provider", "search", "model", "endpoint"].some(key => own(request, key))) throw new ProviderError("Web search, paid tools, plugins and routing overrides are disabled in free-only mode.", { code: "free-only" });
  const system = request.system ?? "";
  if (typeof system !== "string" || system.length > 64_000) throw new ProviderError("The assistant instructions are too long.");
  let size = system.length;
  const messages = request.messages.map((message) => {
    if (!plain(message) || !["user", "assistant"].includes(message.role) || typeof message.content !== "string" || !message.content.trim() || message.content.length > 64_000) throw new ProviderError("AI requests support user and assistant text messages only.");
    size += message.content.length;
    return { role: message.role, content: message.content };
  });
  if (size > 256_000) throw new ProviderError("This conversation is too long. Start a new chat or send less context.");
  while (messages[0]?.role === "assistant") messages.shift();
  if (!messages.length || messages.at(-1).role !== "user") throw new ProviderError("End the conversation with your question.");
  const sections = request.contextSections ?? [];
  if (!Array.isArray(sections) || sections.some((section) => !["family", "finance", "health"].includes(section))) throw new ProviderError("Invalid shared context selection.");
  return { messages, system, webSearch: request.webSearch === true, contextSections: [...new Set(sections)] };
}

/** Produces only fixed official endpoints. Keys are headers, never URLs. */
export function providerRequest(id, key, model, request) {
  const provider = providerFor(id), clean = normalizeRequest(request);
  model = validModel(id, model);
  const headers = { "Content-Type": "application/json" };
  let url = provider.endpoint, body;
  if (id === "gemini") {
    url += `${model}:generateContent`; headers["x-goog-api-key"] = key;
    body = { contents: clean.messages.map((message) => ({ role: message.role === "user" ? "user" : "model", parts: [{ text: message.content }] })), generationConfig: { maxOutputTokens: 2048 } };
    if (clean.system) body.systemInstruction = { parts: [{ text: clean.system }] };
  } else {
    headers.Authorization = `Bearer ${key}`;
    body = { model, messages: [...(clean.system ? [{ role: "system", content: clean.system }] : []), ...clean.messages], stream: false };
    body[id === "openrouter" ? "max_tokens" : "max_completion_tokens"] = 2048;
    if (id === "openrouter") {
      body.provider = { allow_fallbacks: false, max_price: { prompt: 0, completion: 0, request: 0, image: 0 } };
      body.plugins = [{ id: "web", enabled: false }, { id: "file-parser", enabled: false }];
    }
  }
  return { url, init: { method: "POST", headers, body: JSON.stringify(body), credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer" } };
}

function token(value) { return Number.isSafeInteger(value) && value >= 0 ? value : null; }
function usageFor(id, payload) {
  const usage = id === "gemini" ? payload.usageMetadata || {} : payload.usage || {};
  const inputTokens = token(id === "gemini" ? usage.promptTokenCount : id === "anthropic" ? usage.input_tokens : usage.prompt_tokens);
  const outputTokens = token(id === "gemini" ? usage.candidatesTokenCount : id === "anthropic" ? usage.output_tokens : usage.completion_tokens);
  const reportedTotal = token(id === "gemini" ? usage.totalTokenCount : usage.total_tokens);
  return { inputTokens, outputTokens, totalTokens: reportedTotal ?? (inputTokens !== null && outputTokens !== null ? inputTokens + outputTokens : null) };
}
function sourceUrl(value) {
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password && url.href.length <= 4096 ? url.href : ""; } catch { return ""; }
}

export function providerReply(id, payload, requestedModel) {
  providerFor(id);
  if (!plain(payload)) throw new ProviderError("The provider returned an unreadable response.", { provider: id });
  let text = "", sources = [], searched = false, searchSuggestions = null, model = payload.model || requestedModel;
  if (id === "gemini") {
    const candidate = payload.candidates?.[0];
    if (payload.promptFeedback?.blockReason || ["SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "RECITATION", "SPII"].includes(candidate?.finishReason)) throw new ProviderError("Gemini could not answer this request. Revise your question.", { code: "blocked", provider: id });
    text = (Array.isArray(candidate?.content?.parts) ? candidate.content.parts : []).filter((part) => part?.thought !== true && typeof part?.text === "string").map((part) => part.text).join("");
    const grounding = candidate?.groundingMetadata, seen = new Set();
    for (const chunk of (Array.isArray(grounding?.groundingChunks) ? grounding.groundingChunks.slice(0,100) : [])) {
      const url = sourceUrl(chunk?.web?.uri);
      if (!url || seen.has(url)) continue; seen.add(url);
      sources.push({ title: typeof chunk.web.title === "string" ? chunk.web.title.slice(0,500) || url : url, url });
    }
    const queries = (Array.isArray(grounding?.webSearchQueries) ? grounding.webSearchQueries : []).filter((query) => typeof query === "string" && query.trim()).slice(0,20).map((query) => query.slice(0,1000));
    searched = sources.length > 0 || queries.length > 0;
    const html = grounding?.searchEntryPoint?.renderedContent;
    if (typeof html === "string" && html.trim()) {
      if (html.length > 64_000) throw new ProviderError("Gemini's search suggestions are too large to display safely. Ask again with web search off.", { code: "suggestions", provider: id });
      searchSuggestions = { html, queries }; searched = true;
    }
    model = payload.modelVersion || model;
  } else if (id === "anthropic") {
    if (payload.stop_reason === "refusal") throw new ProviderError("Claude could not answer this request. Revise your question.", { code: "blocked", provider: id });
    text = (Array.isArray(payload.content) ? payload.content : []).filter((part) => part?.type === "text" && typeof part.text === "string").map((part) => part.text).join("\n");
  } else {
    const choice = payload.choices?.[0];
    if (choice?.finish_reason === "content_filter" || choice?.message?.refusal) throw new ProviderError(`${providerFor(id).label} could not answer this request. Revise your question.`, { code: "blocked", provider: id });
    text = typeof choice?.message?.content === "string" ? choice.message.content : "";
  }
  if (!text.trim() || text.length > MAX_TEXT) throw new ProviderError(`The provider returned ${text.length > MAX_TEXT ? "an answer that is too large" : "no text answer"}. Please try a shorter question.`, { code: "response", provider: id });
  return { text: text.trim(), provider: id, model: typeof model === "string" ? model.slice(0,150) : requestedModel, searched, sources, usage: usageFor(id, payload), searchSuggestions };
}

function httpError(id, status) {
  const name = providerFor(id).label;
  if ([401,403].includes(status)) return new ProviderError(`${name} rejected the key or access to this model. Check the key and provider account.`, { code: "authentication", provider: id, retryable: true });
  if (status === 404) return new ProviderError(`${name} could not find the selected model. Choose an available model ID in AI providers.`, { code: "model", provider: id, retryable: true });
  if (status === 429) return new ProviderError(`${name} reached a rate, quota or credit limit. Check that provider's account before trying again.`, { code: "quota", provider: id, retryable: true });
  if (status >= 500 || status === 408) return new ProviderError(`${name} is temporarily unavailable. Please try again later.`, { code: "unavailable", provider: id, retryable: true });
  return new ProviderError(`${name} rejected this request (HTTP ${Number.isInteger(status) ? status : "unknown"}). Check the selected text model or shorten the conversation.`, { code: "request", provider: id });
}

async function responseJson(response) {
  let body = "";
  if (typeof response.body?.getReader === "function") {
    const reader = response.body.getReader(), decoder = new TextDecoder(); let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_RESPONSE) { await reader.cancel(); throw new ProviderError("The provider response exceeded the browser's safe size limit.", { code: "response" }); }
        body += decoder.decode(value, { stream: true });
      }
      body += decoder.decode();
    } finally { reader.releaseLock(); }
  } else body = await response.text();
  if (body.length > MAX_RESPONSE) throw new ProviderError("The provider response exceeded the browser's safe size limit.", { code: "response" });
  try { return JSON.parse(body); } catch { throw new ProviderError("The provider returned an unreadable response.", { code: "response" }); }
}

/** Every request captures account/family, configuration and credential revisions.
 * An optional geminiCredential adapter keeps all Gemini paths on the same vault.
 * Its capture/save/verify methods must remain bound to the initiating scope. */
export function createProviderService(adapter) {
  if (!["getState", "captureScope", "assertScope"].every((key) => typeof adapter?.[key] === "function")) throw new Error("AI providers require account scope adapters.");
  const fetcher = adapter.fetch || globalThis.fetch, managed = adapter.geminiCredential;
  if (managed && !["capture", "save", "verify", "pause"].every(name => typeof managed[name] === "function")) throw new Error("The Gemini vault adapter is incomplete.");
  function initialConfiguration() {
    const config = defaultProviderConfiguration();
    // Saving a confirmed Gemini key supports main's ordinary text-chat flow.
    // Family/finance/health context still requires separate explicit permissions.
    if (managed) config.consents.gemini = ["chat"];
    return config;
  }
  let configuration = initialConfiguration(), owner = "", ownerScope = null, revision = 0, credentialRevision = 0, keys = new Map(), usage = {};
  const pending = new Set();
  function invalidate() { revision++; for (const controller of pending) controller.abort(); pending.clear(); }
  function reset() { invalidate(); keys.clear(); configuration = initialConfiguration(); usage = {}; owner = ""; ownerScope = null; }
  function syncOwner(required = true) {
    const state = adapter.getState(), next = ownerFor(state);
    let lifetimeChanged = false;
    if (ownerScope) { try { adapter.assertScope(ownerScope); } catch { lifetimeChanged = true; } }
    if (owner !== next || lifetimeChanged) { reset(); owner = next; if (state.user?.uid) ownerScope = adapter.captureScope(); }
    if (required && !state.user?.uid) throw new ProviderError("Sign in before connecting an AI provider.", { code: "session" });
    return next;
  }
  function assert(scope) { syncOwner(); adapter.assertScope(scope); }
  function credential(id) {
    return id === "gemini" && managed ? managed.capture() : keys.get(id) || { key: "", freeTierConfirmed: false, revision: "" };
  }
  function sameCredential(a, b) { return a.key === b.key && a.freeTierConfirmed === b.freeTierConfirmed && a.revision === b.revision; }
  function getConfiguration() {
    syncOwner(false);
    const snapshots = Object.fromEntries(IDS.map(id => [id, credential(id)]));
    return { ...clone(configuration), connected: IDS.filter(id => !!snapshots[id].key),
      ready: IDS.filter(id => !!snapshots[id].key && snapshots[id].freeTierConfirmed === true),
      confirmed: Object.fromEntries(IDS.map(id => [id, !!snapshots[id].key && snapshots[id].freeTierConfirmed === true])),
      credentialRevisions: Object.fromEntries(IDS.map(id => [id, snapshots[id].revision])),
      stored: managed ? ["gemini"] : [], usage: clone(usage) };
  }
  function validateKey(id, key) {
    providerFor(id);
    if (typeof key !== "string" || key.trim().length > 4096 || (key.trim() && !/^[\x21-\x7e]+$/.test(key.trim()))) throw new ProviderError("Enter the provider API key without spaces or line breaks.");
    return key.trim();
  }
  function saveCredential(id, value, confirmed = false, scope = adapter.captureScope()) {
    assert(scope); const key = validateKey(id, value); invalidate();
    if (id === "gemini" && managed) return Promise.resolve(managed.save(key, !!key && confirmed === true, scope)).then(() => { assert(scope); return getConfiguration(); });
    if (key) keys.set(id, Object.freeze({ key, freeTierConfirmed: confirmed === true, revision: String(++credentialRevision) }));
    else { credentialRevision++; keys.delete(id); }
    return getConfiguration();
  }
  // Even re-saving the same key removes its old statement unless this exact
  // submission contains a new explicit confirmation.
  const setKey = (id, key, scope = adapter.captureScope()) => saveCredential(id, key, false, scope);
  function setFreeTierConfirmed(id, expectedRevision, confirmed, scope = adapter.captureScope()) {
    assert(scope); providerFor(id); const saved = credential(id);
    if (!saved.key || saved.revision !== expectedRevision) throw new ProviderError("The key changed. Review its free-tier configuration again.", { code: "credential" });
    return saveCredential(id, saved.key, confirmed === true, scope);
  }
  function pauseCredential(id, scope = adapter.captureScope()) {
    assert(scope); providerFor(id); invalidate();
    if (id === "gemini" && managed) managed.pause(scope);
    else if (keys.has(id)) keys.set(id, Object.freeze({ ...keys.get(id), freeTierConfirmed: false, revision: String(++credentialRevision) }));
  }
  function configure(patch, scope = adapter.captureScope()) { assert(scope); const next = configurationPatch(configuration, patch); invalidate(); configuration = next; return getConfiguration(); }
  function captureRequest(scope = adapter.captureScope()) {
    assert(scope);
    return Object.freeze({ owner, revision, credentials: Object.freeze(Object.fromEntries(IDS.map(id => [id, Object.freeze({ ...credential(id) })]))) });
  }
  function assertRequest(lease, scope = adapter.captureScope()) {
    assert(scope);
    if (!lease || lease.owner !== owner || lease.revision !== revision || IDS.some(id => !sameCredential(lease.credentials[id], credential(id)))) throw new ProviderError("The account, family or AI key settings changed. Please send the request again.", { code: "session" });
  }
  function isRequestCurrent(lease, scope) { try { assertRequest(lease, scope); return true; } catch { return false; } }
  async function request(input, scope = adapter.captureScope(), target = "", lease = captureRequest(scope)) {
    assertRequest(lease, scope); const clean = normalizeRequest(input);
    if (typeof fetcher !== "function") throw new ProviderError("Direct AI requests are unavailable in this browser.");
    const connected = IDS.filter(id => !!lease.credentials[id].key);
    const eligible = target ? (providerFor(target), connected.includes(target) ? [target] : []) : providerOrder(configuration, connected);
    if (!eligible.length) throw new ProviderError("Connect your chosen provider in AI providers, or explicitly allow a connected free fallback.", { code: "connection" });
    const confirmed = eligible.filter(id => lease.credentials[id].freeTierConfirmed === true);
    if (!confirmed.length) throw new ProviderError("Cloud AI is paused. Confirm the free, unbilled account configuration for this exact key in Settings.", { code: "credential" });
    const required = ["chat", ...clean.contextSections];
    const order = confirmed.filter(id => required.every(consent => configuration.consents[id].includes(consent)));
    if (!order.length) throw new ProviderError(`Allow ${required.join(", ")} for a selected provider in AI providers before sending this request.`, { code: "consent" });
    const controller = new AbortController(), attempted = []; let timedOut = false, lastError;
    const onAbort = () => controller.abort();
    if (input.signal?.aborted) controller.abort();
    input.signal?.addEventListener("abort", onAbort, { once: true }); pending.add(controller);
    const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, TIMEOUT_MS); timeout.unref?.();
    function current() {
      assertRequest(lease, scope);
      if (controller.signal.aborted) throw new ProviderError(timedOut ? "The AI request timed out. Please try again." : "The AI request was cancelled.", { code: timedOut ? "timeout" : "cancelled" });
    }
    async function verify(id) {
      current();
      if (id === "gemini" && managed) {
        const valid = await managed.verify(lease.credentials[id], scope);
        current();
        if (!valid) throw new ProviderError("Cloud AI is paused. The saved key or its free-tier confirmation changed.", { code: "credential" });
      }
      current();
    }
    try {
      const attempts = order.flatMap(id => {
        const model = validModel(id, configuration.models[id]);
        const models = !target && id === "gemini" && model === FREE_AI_MODELS.gemini[0] ? FREE_AI_MODELS.gemini : [model];
        return models.map(model => ({ id, model }));
      });
      for (const { id, model } of attempts) {
        await verify(id); if (!attempted.includes(id)) attempted.push(id);
        const outgoing = providerRequest(id, lease.credentials[id].key, model, clean);
        try {
          const response = await fetcher(outgoing.url, { ...outgoing.init, signal: controller.signal });
          await verify(id);
          if (!response.ok) { void Promise.resolve(response.body?.cancel?.()).catch(() => {}); throw httpError(id, response.status); }
          const payload = await responseJson(response); await verify(id);
          const reply = providerReply(id, payload, model);
          const price = configuration.prices[id], u = reply.usage;
          const estimate = u.inputTokens !== null && u.outputTokens !== null && price.input !== null && price.output !== null ? (u.inputTokens * price.input + u.outputTokens * price.output) / 1e6 : null;
          const totals = usage[id] ||= { requests: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, requestsWithoutUsage: 0, estimatedCostUsd: 0, pricedRequests: 0 };
          totals.requests++; totals.inputTokens += u.inputTokens ?? 0; totals.outputTokens += u.outputTokens ?? 0; totals.totalTokens += u.totalTokens ?? 0;
          if (u.inputTokens === null || u.outputTokens === null) totals.requestsWithoutUsage++;
          if (estimate !== null) { totals.estimatedCostUsd += estimate; totals.pricedRequests++; }
          return { ...reply, estimatedCostUsd: estimate, fallback: id !== eligible[0], attempted };
        } catch (error) {
          current();
          lastError = error instanceof ProviderError ? error : new ProviderError(`${providerFor(id).label} could not be reached directly. Check your connection; this provider may block browser requests through CORS. No proxy is used.`, { code: "network", provider: id, retryable: true });
          if (!lastError.retryable) throw lastError;
        }
      }
      throw lastError || new ProviderError("No selected provider answered.");
    } finally { clearTimeout(timeout); pending.delete(controller); input.signal?.removeEventListener("abort", onAbort); }
  }
  return Object.freeze({ setKey, saveCredential, setFreeTierConfirmed, pauseCredential, configure, getConfiguration, reset,
    invalidateCredentials: invalidate, captureRequest, assertRequest, isRequestCurrent,
    request: (input, scope, lease) => request(input, scope, "", lease),
    requestTo: (id, input, scope, lease) => request(input, scope, providerFor(id).id, lease) });
}
