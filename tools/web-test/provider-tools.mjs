import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { AI_PROVIDERS, FREE_AI_MODELS, defaultProviderConfiguration, providerOrder, providerRequest, providerReply, createProviderService } from "../../web/provider-tools.mjs";

const question = { messages: [{ role: "user", content: "Plan a picnic" }], system: "Be helpful.", webSearch: false };
const gemini = { candidates: [{ content: { parts: [{ text: "Bring a blanket." }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 }, modelVersion: "gemini-test-version" };
const compatible = { choices: [{ message: { content: "Bring a blanket." }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
function harness(fetcher = async () => json(gemini)) {
  const state = { user: { uid: "asha" }, familyId: "family-a", epoch: 1 }, calls = [];
  const adapter = { getState: () => state, captureScope: () => ({ uid: state.user?.uid, familyId: state.familyId, epoch: state.epoch }), assertScope(scope) { if (!scope || scope.uid !== state.user?.uid || scope.familyId !== state.familyId || scope.epoch !== state.epoch) throw new Error("Account scope changed"); }, canRenderSearchSuggestions: () => true, fetch: (...args) => { calls.push(args); return fetcher(...args); } };
  const service = createProviderService(adapter);
  const connect = (id = "gemini", consent = ["chat"]) => { service.saveCredential(id, `synthetic_${id}_key`, true); service.configure({ consents: { [id]: consent } }); };
  return { state, adapter, service, connect, calls };
}

test("provider IDs/defaults/endpoints stay aligned with implemented native clients", () => {
  const native = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/core/ai/Providers.kt", import.meta.url), "utf8");
  const geminiSource = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/core/ai/GeminiClient.kt", import.meta.url), "utf8");
  assert.deepEqual(AI_PROVIDERS.map((p) => p.id), ["gemini", "openrouter", "groq"]);
  const routing = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/core/platform/PlatformLogic.kt", import.meta.url), "utf8");
  for (const model of Object.values(FREE_AI_MODELS).flat()) assert.ok((native + geminiSource + routing).includes(`"${model}"`), model);
  for (const fragment of ["openrouter.ai/api/v1", "api.groq.com/openai/v1"]) assert.ok(native.includes(fragment));
});

test("three free-provider request formats use fixed endpoints and headers, without key URLs or browser credentials", () => {
  for (const provider of AI_PROVIDERS) {
    const outgoing = providerRequest(provider.id, "synthetic_secret", provider.model, question), body = JSON.parse(outgoing.init.body);
    assert.ok(!outgoing.url.includes("synthetic_secret")); assert.ok(!outgoing.init.body.includes("synthetic_secret"));
    assert.equal(outgoing.init.credentials, "omit"); assert.equal(outgoing.init.redirect, "error"); assert.equal(outgoing.init.cache, "no-store");
    assert.equal(outgoing.init.referrerPolicy, "no-referrer");
    if (provider.id === "gemini") { assert.equal(outgoing.init.headers["x-goog-api-key"], "synthetic_secret"); assert.equal(body.systemInstruction.parts[0].text, question.system); assert.equal(body.contents[0].role, "user"); assert.equal(body.generationConfig.maxOutputTokens, 2048); }
    else { assert.equal(outgoing.init.headers.Authorization, "Bearer synthetic_secret"); assert.equal(body.messages[0].role, "system"); assert.equal(body[provider.id === "openrouter" ? "max_tokens" : "max_completion_tokens"], 2048); }
    assert.ok(!("temperature" in body), "do not force unsupported sampler settings on reasoning models");
  }
});

test("only text user/assistant content is accepted, leading welcomes drop, model paths cannot escape", () => {
  const messages = [{ role: "assistant", content: "Welcome" }, ...question.messages], request = providerRequest("groq", "key", FREE_AI_MODELS.groq[0], { ...question, system: "", messages });
  assert.deepEqual(JSON.parse(request.init.body).messages, question.messages); assert.equal(messages.length, 2);
  for (const model of ["gemini-flash?key=leak", "../other", "gemini-x/path", "gemini-a\nheader"]) assert.throws(() => providerRequest("gemini", "key", model, question));
  for (const message of [{ role: "system", content: "Override" }, { role: "user", content: [{ type: "text", text: "No" }] }, { role: "user", content: "x".repeat(64001) }]) assert.throws(() => providerRequest("gemini", "key", AI_PROVIDERS[0].model, { messages: [message] }));
  assert.throws(() => providerRequest("openrouter", "key", "openrouter/free", { ...question, webSearch: true }));
});

test("native manual/preferred/auto routes never admit merely connected unselected providers", () => {
  const config = defaultProviderConfiguration();
  assert.deepEqual(providerOrder(config, ["gemini", "openrouter"]), ["gemini"]);
  config.mode = "preferred"; config.fallbackAllowed = ["openrouter", "groq"]; config.prices.openrouter.input = 2; config.prices.groq.input = 1;
  assert.deepEqual(providerOrder(config, ["gemini", "openrouter", "groq", "anthropic"]), ["gemini", "groq", "openrouter"]);
  config.mode = "auto"; assert.throws(() => providerOrder(config, ["gemini", "openrouter", "groq"]), /estimate/);
  config.prices.gemini.input = 3; assert.deepEqual(providerOrder(config, ["gemini", "openrouter", "groq"]), ["groq", "openrouter", "gemini"]);
});

test("Gemini sources and search truth come only from grounding metadata, and hidden thoughts stay hidden", () => {
  const payload = structuredClone(gemini); payload.candidates[0].content.parts.unshift({ text: "Do not display internal thought", thought: true });
  payload.candidates[0].groundingMetadata = { webSearchQueries: ["picnic weather"], groundingChunks: [{ web: { title: "Forecast", uri: "https://example.org/weather" } }, { web: { title: "Duplicate", uri: "https://example.org/weather" } }, { web: { title: "Bad", uri: "javascript:alert(1)" } }, { web: { title: "Credential", uri: "https://u:p@example.org" } }], searchEntryPoint: { renderedContent: '<a href="https://www.google.com/search?q=picnic">Picnic</a>' } };
  const reply = providerReply("gemini", payload, "gemini-flash-lite-latest");
  assert.equal(reply.text, "Bring a blanket."); assert.equal(reply.searched, true); assert.equal(reply.sources.length, 1); assert.equal(reply.sources[0].title, "Forecast");
  assert.equal(reply.searchSuggestions.queries[0], "picnic weather"); assert.equal(reply.model, "gemini-test-version");
  assert.deepEqual(reply.usage, { inputTokens: 10, outputTokens: 5, totalTokens: 15 });
  assert.equal(providerReply("gemini", gemini, "model").searched, false);
  assert.equal(providerReply("openrouter", { ...compatible, citations: ["https://example.org"] }, "openrouter/free").searched, false);
});

test("compatible replies report missing usage as unknown and reject content-filtered answers", () => {
  const reply = providerReply("openrouter", compatible, "openrouter/free");
  assert.equal(reply.text, "Bring a blanket."); assert.deepEqual(reply.usage, { inputTokens: 10, outputTokens: 5, totalTokens: 15 });
  assert.deepEqual(providerReply("groq", { choices: compatible.choices }, "model").usage, { inputTokens: null, outputTokens: null, totalTokens: null });
  assert.throws(() => providerReply("gemini", { promptFeedback: { blockReason: "SAFETY" } }, "model"), /could not answer/);
  assert.throws(() => providerReply("groq", { choices: [{ message: { content: "blocked" }, finish_reason: "content_filter" }] }, "model"));
});

test("connecting and configuring never send requests or reveal keys in configuration", () => {
  const h = harness(); h.connect();
  assert.equal(h.calls.length, 0); assert.deepEqual(h.service.getConfiguration().connected, ["gemini"]);
  assert.ok(!JSON.stringify(h.service.getConfiguration()).includes("synthetic_gemini_key"));
  const config = h.service.getConfiguration(); config.consents.gemini.push("health"); config.models.gemini = "bad";
  assert.deepEqual(h.service.getConfiguration().consents.gemini, ["chat"]); assert.equal(h.service.getConfiguration().models.gemini, AI_PROVIDERS[0].model);
});

test("chat plus every included context section need provider consent before any network call", async () => {
  const h = harness(); h.service.saveCredential("gemini", "synthetic_key", true);
  await assert.rejects(h.service.request(question), /Allow chat/);
  h.service.configure({ consents: { gemini: ["chat", "family"] } });
  await assert.rejects(h.service.request({ ...question, contextSections: ["family", "finance"] }), /finance/); assert.equal(h.calls.length, 0);
  h.service.configure({ consents: { gemini: ["chat", "family", "finance"] } });
  await h.service.request({ ...question, contextSections: ["family", "finance"] }); assert.equal(h.calls.length, 1);
});

test("only explicitly permitted fallback with every context consent receives a failed request", async () => {
  const h = harness(async (url) => url.includes("generativelanguage") ? json({ error: "quota" },429) : json(compatible));
  h.connect("gemini", ["chat", "finance"]); h.connect("openrouter", ["chat"]); h.connect("groq", ["chat", "finance"]);
  h.service.configure({ mode: "preferred", fallbackAllowed: ["openrouter"] });
  await assert.rejects(h.service.request({ ...question, contextSections: ["finance"] }), /limit/);
  assert.equal(h.calls.length,2); assert.ok(h.calls.every(call => call[0].includes("generativelanguage")));
  h.service.configure({ consents: { openrouter: ["chat", "finance"] } });
  const result = await h.service.request({ ...question, contextSections: ["finance"] });
  assert.equal(result.provider, "openrouter"); assert.equal(result.fallback, true); assert.deepEqual(result.attempted, ["gemini", "openrouter"]); assert.equal(h.calls.length,5);
});

test("blocked/content-filter responses never trigger a fallback to another provider", async () => {
  const h = harness(async () => json({ promptFeedback: { blockReason: "SAFETY" } })); h.connect(); h.connect("openrouter"); h.service.configure({ mode: "preferred", fallbackAllowed: ["openrouter"] });
  await assert.rejects(h.service.request(question), /could not answer/); assert.equal(h.calls.length,1);
});

test("web search stays blocked even with explicit search consent and rendering support", async () => {
  const h = harness(); h.connect("gemini", ["chat", "webSearch"]);
  await assert.rejects(h.service.request({ ...question, webSearch: true }), /disabled in free-only mode/);
  assert.equal(h.calls.length, 0);
});

test("provider errors never echo response bodies, API keys, questions or unsafe URLs", async () => {
  const h = harness(async () => json({ error: { message: "synthetic_gemini_key Plan a picnic https://evil.example" } },400)); h.connect();
  await assert.rejects(h.service.request(question), (error) => { assert.ok(!/synthetic|picnic|evil/.test(error.message)); return /HTTP 400/.test(error.message); });
  const network = harness(async () => { throw new TypeError("synthetic_gemini_key Plan a picnic"); }); network.connect();
  await assert.rejects(network.service.request(question), (error) => { assert.ok(!/synthetic|picnic/.test(error.message)); return /CORS/.test(error.message); });
});

test("account/family changes automatically clear credentials, consent, estimates and usage", async () => {
  const h = harness(); h.connect(); await h.service.request(question);
  h.state.familyId = "family-b"; assert.deepEqual(h.service.getConfiguration().connected, []); assert.deepEqual(h.service.getConfiguration().usage, {}); assert.deepEqual(h.service.getConfiguration().consents.gemini, []);
  h.connect(); h.state.user = { uid: "ravi" }; assert.deepEqual(h.service.getConfiguration().connected, []);
  h.state.user = null; assert.throws(() => h.service.setKey("gemini", "key"), /Sign in/);
});

test("switching family during a request aborts and discards old results before a fallback", async () => {
  let resolve; const h = harness(() => new Promise((done) => { resolve = done; })); h.connect(); h.connect("openrouter"); h.service.configure({ mode:"preferred", fallbackAllowed:["openrouter"] });
  const pending = h.service.request(question); await new Promise(resolve => setImmediate(resolve)); h.state.familyId = "family-b"; h.service.getConfiguration(); assert.equal(h.calls[0][1].signal.aborted,true);
  resolve(json(gemini)); await assert.rejects(pending, /scope|account|family/i); assert.equal(h.calls.length,1); assert.deepEqual(h.service.getConfiguration().usage,{});
});

test("same-ID account reentry and permission lifetime changes also clear keys", () => {
  const h = harness(); h.connect(); h.state.epoch++;
  assert.deepEqual(h.service.getConfiguration().connected,[]);
  h.connect(); h.state.user={uid:"ravi"}; h.state.epoch++; h.state.user={uid:"asha"}; h.state.epoch++;
  assert.deepEqual(h.service.getConfiguration().connected,[]); assert.deepEqual(h.service.getConfiguration().consents.gemini,[]);
});

test("cancellation or permission revocation during a response never sends a fallback", async () => {
  for (const change of ["abort", "revoke"]) {
    let resolve; const h = harness(() => new Promise((done) => { resolve = done; })); h.connect(); h.connect("openrouter"); h.service.configure({ mode:"preferred", fallbackAllowed:["openrouter"] });
    const controller = new AbortController(), pending = h.service.request({ ...question, signal: controller.signal });
    await new Promise(done => setImmediate(done));
    if (change === "abort") controller.abort(); else h.service.configure({ consents: { gemini: [] } });
    resolve(json({ error:"unavailable" },503)); await assert.rejects(pending, /cancelled|changed/); assert.equal(h.calls.length,1);
  }
});

test("token totals and estimates use only actual reported counts plus user-entered rates", async () => {
  const h = harness(); h.connect();
  const first = await h.service.request(question); assert.equal(first.estimatedCostUsd,null);
  h.service.configure({ prices: { gemini: { input: 2, output: 6 } } });
  const second = await h.service.request(question); assert.equal(second.estimatedCostUsd,50/1e6);
  assert.deepEqual(h.service.getConfiguration().usage.gemini, { requests:2,inputTokens:20,outputTokens:10,totalTokens:30,requestsWithoutUsage:0,estimatedCostUsd:50/1e6,pricedRequests:1 });
  const unknown = harness(async () => json({ candidates: gemini.candidates })); unknown.connect(); await unknown.service.request(question);
  assert.equal(unknown.service.getConfiguration().usage.gemini.requestsWithoutUsage,1);
});

test("bounded responses stop oversized text without treating it as an AI reply", async () => {
  const h = harness(async () => new Response(" ".repeat(2_000_001))); h.connect();
  await assert.rejects(h.service.request(question), /size limit/); assert.deepEqual(h.service.getConfiguration().usage,{});
  const data = readFileSync(new URL("../../web/provider-tools.mjs", import.meta.url), "utf8");
  assert.ok(!/\b(?:localStorage|sessionStorage|indexedDB)\b|\bconsole\.(?:log|warn|error|info|debug)\s*\(/.test(data), "secrets and prompts cannot reach storage or logs");
});

test("free-only policy rejects paid providers, custom models and tool/routing overrides before any fetch", async () => {
  const h = harness(); h.connect();
  for (const id of ["openai", "anthropic", "https://evil.example/provider"]) {
    assert.throws(() => h.service.setKey(id, "synthetic_key"), /free-only/);
    assert.throws(() => h.service.configure({ chosen: id }), /free-only/);
    assert.throws(() => providerRequest(id, "synthetic_key", "paid-model", question), /free-only/);
    await assert.rejects(async () => h.service.requestTo(id, question), /free-only/);
  }
  for (const [id, models] of Object.entries({ gemini: ["gemini-3-pro", "gemini-flash-latest"], openrouter: ["openrouter/auto", "other/model:free"], groq: ["llama-3.3-70b-versatile"] })) {
    for (const model of models) {
      assert.throws(() => h.service.configure({ models: { [id]: model } }), /disabled in free-only/);
      assert.throws(() => providerRequest(id, "synthetic_key", model, question), /disabled in free-only/);
    }
  }
  for (const override of [{ webSearch: true }, { tools: [{ google_search: {} }] }, { plugins: [{ id: "web" }] }, { provider: { max_price: { prompt: 1 } } }, { model: "paid" }, { endpoint: "https://evil.example" }]) {
    assert.throws(() => providerRequest("gemini", "key", FREE_AI_MODELS.gemini[0], { ...question, ...override }), /free-only/);
    await assert.rejects(h.service.request({ ...question, ...override }), /free-only/);
    await assert.rejects(h.service.requestTo("gemini", { ...question, ...override }), /free-only/);
  }
  assert.equal(h.calls.length, 0);
});

test("OpenRouter always caps every price dimension at zero and disables default paid plugins and fallback", () => {
  const { url, init } = providerRequest("openrouter", "synthetic_key", "openrouter/free", question);
  assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
  const body = JSON.parse(init.body);
  assert.deepEqual(body.provider, { allow_fallbacks: false, max_price: { prompt: 0, completion: 0, request: 0, image: 0 } });
  assert.deepEqual(body.plugins, [{ id: "web", enabled: false }, { id: "file-parser", enabled: false }]);
  assert.equal(body.model, "openrouter/free"); assert.equal(body.tools, undefined); assert.equal(init.redirect, "error");
});

test("all three providers require an exact-key confirmation and replacement never inherits it", async () => {
  for (const id of AI_PROVIDERS.map(provider => provider.id)) {
    const h = harness(async url => json(url.includes("generativelanguage") ? gemini : compatible));
    h.service.setKey(id, "first-key"); h.service.configure({ chosen: id, consents: { [id]: ["chat"] } });
    await assert.rejects(h.service.request(question), /confirm/i); assert.equal(h.calls.length, 0);
    const firstRevision = h.service.getConfiguration().credentialRevisions[id];
    h.service.setFreeTierConfirmed(id, firstRevision, true);
    await h.service.request(question); assert.equal(h.calls.length, 1);
    h.service.setKey(id, "replacement-key");
    assert.throws(() => h.service.setFreeTierConfirmed(id, firstRevision, true), /key changed/);
    await assert.rejects(h.service.requestTo(id, question), /confirm/i); assert.equal(h.calls.length, 1);
    h.service.saveCredential(id, "replacement-key", true);
    h.service.setKey(id, "replacement-key");
    await assert.rejects(h.service.request(question), /confirm/i); assert.equal(h.calls.length, 1, "even re-saving the same key needs a new explicit statement");
  }
});

test("same-key revoke/reconfirm or replacement cancels old replies and quota retries for every provider", async () => {
  for (const id of AI_PROVIDERS.map(provider => provider.id)) for (const change of ["reconfirm", "replace"]) {
    let resolve;
    const h = harness(() => new Promise(done => { resolve = done; })); h.connect(id);
    h.service.configure({ chosen: id });
    const pending = h.service.request(question); await new Promise(done => setImmediate(done));
    assert.equal(h.calls.length, 1);
    if (change === "replace") h.service.saveCredential(id, "replacement", true);
    else {
      h.service.setFreeTierConfirmed(id, h.service.getConfiguration().credentialRevisions[id], false);
      h.service.setFreeTierConfirmed(id, h.service.getConfiguration().credentialRevisions[id], true);
    }
    assert.equal(h.calls[0][1].signal.aborted, true);
    resolve(json({ error: "late quota" }, 429));
    await assert.rejects(pending, /changed|cancelled/);
    assert.equal(h.calls.length, 1); assert.deepEqual(h.service.getConfiguration().usage, {});
  }
});

test("a captured request cannot start under a newly confirmed key after a caller's asynchronous save", async () => {
  const h = harness(); h.connect(); const scope = h.adapter.captureScope(), lease = h.service.captureRequest(scope);
  h.service.saveCredential("gemini", "rotated-key", true);
  await assert.rejects(h.service.request(question, scope, lease), /changed/);
  assert.equal(h.calls.length, 0);
});

test("managed Gemini vault denial prevents both initial fetch and fallback, including Model Lab", async () => {
  for (const exact of [false, true]) {
    let diskEligible = true, checks = 0;
    const h = harness();
    const saved = { key: "vault-key", freeTierConfirmed: true, revision: "vault-1" };
    const service = createProviderService({ ...h.adapter, geminiCredential: {
      capture: () => ({ ...saved }), save() { throw new Error("No implicit vault migration"); }, pause() {},
      async verify() { checks++; return diskEligible; }
    }, fetch: async (...args) => { h.calls.push(args); diskEligible = false; return json({ error: "quota" }, 429); } });
    service.saveCredential("groq", "free-fallback", true);
    service.configure({ mode: "preferred", fallbackAllowed: ["groq"], consents: { groq: ["chat"] } });
    await assert.rejects(exact ? service.requestTo("gemini", question) : service.request(question), /saved key|confirmation/);
    assert.equal(h.calls.length, 1); assert.equal(checks, 2); assert.deepEqual(service.getConfiguration().usage, {});
    h.calls.length = 0;
    await assert.rejects(service.request(question), /saved key|confirmation/);
    assert.equal(h.calls.length, 0, "a missed channel notice cannot authorize the next request");
  }
});
