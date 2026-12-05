// Web assistant streaming and grounded sources (D.16) behave like Android GeminiClient.
import assert from "node:assert/strict";
import test from "node:test";
import { parseSse, chunkText, groundingSources, searched, safeSourceUrl } from "../../web/ai-stream.mjs";

const ev = (o) => `data: ${JSON.stringify(o)}\n\n`;
test("SSE: complete events parsed, the unfinished tail kept", () => {
  const a = { candidates: [{ content: { parts: [{ text: "Hel" }] } }] };
  const b = { candidates: [{ content: { parts: [{ text: "lo" }] } }] };
  const buf = ev(a) + ev(b).slice(0, 10);
  const r = parseSse(buf);
  assert.equal(r.events.length, 1); assert.equal(chunkText(r.events[0]), "Hel");
  const r2 = parseSse(r.rest + ev(b).slice(10));
  assert.equal(chunkText(r2.events[0]), "lo"); assert.equal(r2.rest, "");
});
test("SSE: CRLF, bad JSON and [DONE] are handled", () => {
  const r = parseSse("data: {bad\r\n\r\ndata: [DONE]\n\n" + ev({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }));
  assert.equal(r.events.length, 1); assert.equal(chunkText(r.events[0]), "ok");
});
test("thought parts are not shown", () => assert.equal(chunkText({ candidates: [{ content: { parts: [{ text: "x", thought: true }, { text: "y" }] } }] }), "y"));
test("sources only from grounding, https only, no repeats", () => {
  const j = { candidates: [{ groundingMetadata: { webSearchQueries: ["q"], groundingChunks: [
    { web: { uri: "https://a.example/1", title: "A" } }, { web: { uri: "https://a.example/1", title: "A again" } },
    { web: { uri: "javascript:alert(1)", title: "bad" } }, { web: { uri: "http://plain.example", title: "http" } }, { web: { uri: "https://b.example", title: "" } }] } }] };
  assert.deepEqual(groundingSources(j), [{ t: "A", u: "https://a.example/1" }, { t: "https://b.example", u: "https://b.example" }]);
  assert.ok(searched(j));
  assert.ok(!searched({ candidates: [{ content: { parts: [{ text: "[1] https://made.up" }] } }] }), "model text is never a source");
});
test("only https URLs become links", () => {
  assert.equal(safeSourceUrl("https://ok.example/x"), "https://ok.example/x");
  assert.equal(safeSourceUrl("javascript:alert(1)"), null);
  assert.equal(safeSourceUrl("https://x\" onmouseover=1"), null);
});

import { attachmentProblem, attachmentName, inlinePart, MAX_ATTACHMENT_BYTES } from "../../web/ai-stream.mjs";
test("attachments: image, PDF or text up to 7 MB, like the phone", () => {
  assert.equal(attachmentProblem("image/jpeg", 1000), "");
  assert.equal(attachmentProblem("application/pdf", MAX_ATTACHMENT_BYTES), "");
  assert.equal(attachmentProblem("text/plain", 10), "");
  assert.match(attachmentProblem("application/zip", 10), /image, a PDF or a text/);
  assert.match(attachmentProblem("image/png", MAX_ATTACHMENT_BYTES + 1), /too large/);
  assert.match(attachmentProblem("image/png", 0), /empty/);
  assert.equal(attachmentName("C:\\fakepath\\bill.pdf"), "bill.pdf");
  assert.deepEqual(inlinePart({ mime: "image/png", b64: "AAAA" }), { inline_data: { mime_type: "image/png", data: "AAAA" } });
});
