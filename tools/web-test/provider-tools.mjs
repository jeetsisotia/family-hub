import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { AI_PROVIDERS, defaultProviderConfiguration, providerOrder, providerRequest, providerReply, createProviderService } from "../../web/provider-tools.mjs";

const question = { messages: [{ role: "user", content: "Plan a picnic" }], system: "Be helpful.", webSearch: false };
const gemini = { candidates: [{ content: { parts: [{ text: "Bring a blanket." }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 }, modelVersion: "gemini-test-version" };
const compatible = { choices: [{ message: { content: "Bring a blanket." }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
function harness(fetcher = async () => json(gemini)) {
  const state = { user: { uid: "asha" }, familyId: "family-a", epoch: 1 }, calls = [];
  const adapter = { getState: () => state, captureScope: () => ({ uid: state.user?.uid, familyId: state.familyId, epoch: state.epoch }), assertScope(scope) { if (!scope || scope.uid !== state.user?.uid || scope.familyId !== state.familyId || scope.epoch !== state.epoch) throw new Error("Account scope changed"); }, canRenderSearchSuggestions: () => true, fetch: (...args) => { calls.push(args); return fetcher(...args); } };
  const service = createProviderService(adapter);
  const connect = (id = "gemini", consent = ["chat"]) => { service.setKey(id, `synthetic_${id}_key`); service.configure({ consents: { [id]: consent } }); };
  return { state, adapter, service, connect, calls };
}

test("provider IDs/defaults/endpoints stay aligned with implemented native clients", () => {
  const native = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/core/ai/Providers.kt", import.meta.url), "utf8");
  const geminiSource = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/core/ai/GeminiClient.kt", import.meta.url), "utf8");
  assert.deepEqual(AI_PROVIDERS.map((p) => p.id), ["gemini", "openrouter", "groq", "openai", "anthropic"]);
  const routing = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/core/platform/PlatformLogic.kt", import.meta.url), "utf8");
  for (const provider of AI_PROVIDERS) assert.ok((native + geminiSource + routing).includes(`"${provider.model}"`));
  for (const fragment of ["api.openai.com/v1", "openrouter.ai/api/v1", "api.groq.com/openai/v1", "api.anthropic.com/v1/messages"]) assert.ok(native.includes(fragment));
});

test("five request formats use fixed endpoints and headers, without key URLs or browser credentials", () => {
  for (const provider of AI_PROVIDERS) {
    const outgoing = providerRequest(provider.id, "synthetic_secret", provider.model, question), body = JSON.parse(outgoing.init.body);
    assert.ok(!outgoing.url.includes("synthetic_secret")); assert.ok(!outgoing.init.body.includes("synthetic_secret"));
    assert.equal(outgoing.init.credentials, "omit"); assert.equal(outgoing.init.redirect, "error"); assert.equal(outgoing.init.cache, "no-store");
    assert.equal(outgoing.init.referrerPolicy, "no-referrer");
    if (provider.id === "gemini") { assert.equal(outgoing.init.headers["x-goog-api-key"], "synthetic_secret"); assert.equal(body.systemInstruction.parts[0].text, question.system); assert.equal(body.contents[0].role, "user"); assert.equal(body.generationConfig.maxOutputTokens, 2048); }
    else if (provider.id === "anthropic") { assert.equal(outgoing.init.headers["anthropic-dangerous-direct-browser-access"], "true"); assert.equal(outgoing.init.headers["x-api-key"], "synthetic_secret"); assert.equal(body.system, question.system); assert.equal(body.max_tokens, 2048); }
    else { assert.equal(outgoing.init.headers.Authorization, "Bearer synthetic_secret"); assert.equal(body.messages[0].role, "system"); assert.equal(body[provider.id === "openrouter" ? "max_tokens" : "max_completion_tokens"], 2048); }
    assert.ok(!("temperature" in body), "do not force unsupported sampler settings on reasoning models");
  }
});

test("only text user/assistant content is accepted, leading welcomes drop, model paths cannot escape", () => {
  const messages = [{ role: "assistant", content: "Welcome" }, ...question.messages], request = providerRequest("anthropic", "key", "claude-haiku-4-5", { ...question, messages });
  assert.deepEqual(JSON.parse(request.init.body).messages, question.messages); assert.equal(messages.length, 2);
  for (const model of ["gemini-flash?key=leak", "../other", "gemini-x/path", "gemini-a\nheader"]) assert.throws(() => providerRequest("gemini", "key", model, question));
  for (const message of [{ role: "system", content: "Override" }, { role: "user", content: [{ type: "text", text: "No" }] }, { role: "user", content: "x".repeat(64001) }]) assert.throws(() => providerRequest("gemini", "key", AI_PROVIDERS[0].model, { messages: [message] }));
  assert.throws(() => providerRequest("openai", "key", "gpt-4o-mini", { ...question, webSearch: true }));
});

test("native manual/preferred/auto routes never admit merely connected unselected providers", () => {
  const config = defaultProviderConfiguration();
  assert.deepEqual(providerOrder(config, ["gemini", "openai"]), ["gemini"]);
  config.mode = "preferred"; config.fallbackAllowed = ["openai", "groq"]; config.prices.openai.input = 2; config.prices.groq.input = 1;
  assert.deepEqual(providerOrder(config, ["gemini", "openai", "groq", "anthropic"]), ["gemini", "groq", "openai"]);
  config.mode = "auto"; assert.throws(() => providerOrder(config, ["gemini", "openai", "groq"]), /estimate/);
  config.prices.gemini.input = 3; assert.deepEqual(providerOrder(config, ["gemini", "openai", "groq"]), ["groq", "openai", "gemini"]);
});

test("Gemini sources and search truth come only from grounding metadata, and hidden thoughts stay hidden", () => {
  const payload = structuredClone(gemini); payload.candidates[0].content.parts.unshift({ text: "Do not display internal thought", thought: true });
  payload.candidates[0].groundingMetadata = { webSearchQueries: ["picnic weather"], groundingChunks: [{ web: { title: "Forecast", uri: "https://example.org/weather" } }, { web: { title: "Duplicate", uri: "https://example.org/weather" } }, { web: { title: "Bad", uri: "javascript:alert(1)" } }, { web: { title: "Credential", uri: "https://u:p@example.org" } }], searchEntryPoint: { renderedContent: '<a href="https://www.google.com/search?q=picnic">Picnic</a>' } };
  const reply = providerReply("gemini", payload, "gemini-flash-lite-latest");
  assert.equal(reply.text, "Bring a blanket."); assert.equal(reply.searched, true); assert.equal(reply.sources.length, 1); assert.equal(reply.sources[0].title, "Forecast");
  assert.equal(reply.searchSuggestions.queries[0], "picnic weather"); assert.equal(reply.model, "gemini-test-version");
  assert.deepEqual(reply.usage, { inputTokens: 10, outputTokens: 5, totalTokens: 15 });
  assert.equal(providerReply("gemini", gemini, "model").searched, false);
  assert.equal(providerReply("openai", { ...compatible, citations: ["https://example.org"] }, "gpt-4o-mini").searched, false);
});

test("Claude and compatible replies use actual text blocks and report missing usage as unknown", () => {
  const reply = providerReply("anthropic", { content: [{ type: "thinking", thinking: "private" }, { type: "tool_use", text: "not text" }, { type: "text", text: "Hello" }, { type: "text", text: "World" }], usage: { input_tokens: 7, output_tokens: 2 }, model: "claude-haiku-4-5" }, "model");
  assert.equal(reply.text, "Hello\nWorld"); assert.deepEqual(reply.usage, { inputTokens: 7, outputTokens: 2, totalTokens: 9 });
  assert.deepEqual(providerReply("groq", { choices: compatible.choices }, "model").usage, { inputTokens: null, outputTokens: null, totalTokens: null });
  assert.throws(() => providerReply("gemini", { promptFeedback: { blockReason: "SAFETY" } }, "model"), /could not answer/);
  assert.throws(() => providerReply("openai", { choices: [{ message: { content: "blocked" }, finish_reason: "content_filter" }] }, "model"));
});

test("connecting and configuring never send requests or reveal keys in configuration", () => {
  const h = harness(); h.connect();
  assert.equal(h.calls.length, 0); assert.deepEqual(h.service.getConfiguration().connected, ["gemini"]);
  assert.ok(!JSON.stringify(h.service.getConfiguration()).includes("synthetic_gemini_key"));
  const config = h.service.getConfiguration(); config.consents.gemini.push("health"); config.models.gemini = "bad";
  assert.deepEqual(h.service.getConfiguration().consents.gemini, ["chat"]); assert.equal(h.service.getConfiguration().models.gemini, AI_PROVIDERS[0].model);
});

test("chat plus every included context section need provider consent before any network call", async () => {
  const h = harness(); h.service.setKey("gemini", "synthetic_key");
  await assert.rejects(h.service.request(question), /Allow chat/);
  h.service.configure({ consents: { gemini: ["chat", "family"] } });
  await assert.rejects(h.service.request({ ...question, contextSections: ["family", "finance"] }), /finance/); assert.equal(h.calls.length, 0);
  h.service.configure({ consents: { gemini: ["chat", "family", "finance"] } });
  await h.service.request({ ...question, contextSections: ["family", "finance"] }); assert.equal(h.calls.length, 1);
});

test("only explicitly permitted fallback with every context consent receives a failed request", async () => {
  const h = harness(async (url) => url.includes("generativelanguage") ? json({ error: "quota" },429) : json(compatible));
  h.connect("gemini", ["chat", "finance"]); h.connect("openai", ["chat"]); h.connect("groq", ["chat", "finance"]);
  h.service.configure({ mode: "preferred", fallbackAllowed: ["openai"] });
  await assert.rejects(h.service.request({ ...question, contextSections: ["finance"] }), /limit/);
  assert.equal(h.calls.length,2); assert.ok(h.calls.every(call => call[0].includes("generativelanguage")));
  h.service.configure({ consents: { openai: ["chat", "finance"] } });
  const result = await h.service.request({ ...question, contextSections: ["finance"] });
  assert.equal(result.provider, "openai"); assert.equal(result.fallback, true); assert.deepEqual(result.attempted, ["gemini", "openai"]); assert.equal(h.calls.length,5);
});

test("blocked/content-filter responses never trigger a fallback to another provider", async () => {
  const h = harness(async () => json({ promptFeedback: { blockReason: "SAFETY" } })); h.connect(); h.connect("openai"); h.service.configure({ mode: "preferred", fallbackAllowed: ["openai"] });
  await assert.rejects(h.service.request(question), /could not answer/); assert.equal(h.calls.length,1);
});

test("web search needs Gemini, explicit search consent and a safe rendering capability", async () => {
  const h = harness(); h.connect();
  await assert.rejects(h.service.request({ ...question, webSearch: true }), /permit web search/); assert.equal(h.calls.length,0);
  h.service.configure({ consents: { gemini: ["chat", "webSearch"] } }); await h.service.request({ ...question, webSearch: true });
  assert.deepEqual(JSON.parse(h.calls[0][1].body).tools, [{ google_search: {} }]);
  const unsupported = createProviderService({ ...h.adapter, canRenderSearchSuggestions: () => false }); unsupported.setKey("gemini", "key"); unsupported.configure({ consents: { gemini: ["chat", "webSearch"] } });
  await assert.rejects(unsupported.request({ ...question, webSearch: true }), /cannot be displayed/); assert.equal(h.calls.length,1);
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
  let resolve; const h = harness(() => new Promise((done) => { resolve = done; })); h.connect(); h.connect("openai"); h.service.configure({ mode:"preferred", fallbackAllowed:["openai"] });
  const pending = h.service.request(question); h.state.familyId = "family-b"; h.service.getConfiguration(); assert.equal(h.calls[0][1].signal.aborted,true);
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
    let resolve; const h = harness(() => new Promise((done) => { resolve = done; })); h.connect(); h.connect("openai"); h.service.configure({ mode:"preferred", fallbackAllowed:["openai"] });
    const controller = new AbortController(), pending = h.service.request({ ...question, signal: controller.signal });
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
