// Web free providers follow Android's free-only rules.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PROVIDERS, providerIds, isProvider, compatBody, compatChunkText, acceptsAttachment } from "../../web/ai-providers.mjs";

const kt = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/core/platform/PlatformLogic.kt", import.meta.url), "utf8");
test("only the three free providers; no paid routes", () => {
  assert.deepEqual(providerIds, ["gemini", "groq", "openrouter"]);
  assert.ok(!isProvider("openai") && !isProvider("anthropic") && !isProvider("__proto__"));
});
test("pinned models match the phone", () => {
  assert.ok(kt.includes(`GROQ_FREE_MODEL = "${PROVIDERS.groq.model}"`));
  assert.ok(kt.includes(`OPENROUTER_FREE_MODEL = "${PROVIDERS.openrouter.model}"`));
});
test("OpenRouter body forbids paid fallbacks, prices and plugins", () => {
  const b = compatBody("openrouter", "sys", [{ role: "user", text: "hi" }]);
  assert.equal(b.model, "openrouter/free"); assert.equal(b.provider.allow_fallbacks, false);
  assert.deepEqual(b.provider.max_price, { prompt: 0, completion: 0, request: 0, image: 0 });
  assert.ok(b.plugins.every((p) => p.enabled === false));
  assert.equal(b.messages[0].role, "system"); assert.equal(b.stream, true);
});
test("Groq body uses the pinned model and attaches images only to the last question", () => {
  const b = compatBody("groq", "sys", [{ role: "user", text: "a" }, { role: "assistant", text: "b" }, { role: "user", text: "c" }], { mime: "image/png", b64: "AAAA" });
  assert.equal(b.model, "qwen/qwen3.8-27b"); assert.equal(b.provider, undefined);
  assert.equal(typeof b.messages[1].content, "string");
  assert.equal(b.messages[3].content[1].image_url.url, "data:image/png;base64,AAAA");
  assert.throws(() => compatBody("gemini", "s", []));
});
test("stream chunks and attachment support", () => {
  assert.equal(compatChunkText({ choices: [{ delta: { content: "Hel" } }] }), "Hel");
  assert.equal(compatChunkText({ choices: [{ delta: {} }] }), "");
  assert.ok(acceptsAttachment("gemini", "application/pdf") && acceptsAttachment("groq", "image/jpeg"));
  assert.ok(!acceptsAttachment("openrouter", "application/pdf"));
});
