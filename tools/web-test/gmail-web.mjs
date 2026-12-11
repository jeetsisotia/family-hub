import test from "node:test";
import assert from "node:assert/strict";
import { listUrl, metadataUrl, parseMessage, searchMail, messageText, GmailAuthError } from "../../web/gmail-web.mjs";

test("urls go only to the Gmail API with bounded, encoded input", () => {
  const u = new URL(listUrl("from:bank invoice & x#y", 99));
  assert.equal(u.origin + u.pathname, "https://gmail.googleapis.com/gmail/v1/users/me/messages");
  assert.equal(u.searchParams.get("q"), "from:bank invoice & x#y"); assert.equal(u.searchParams.get("maxResults"), "20");
  assert.equal(listUrl("   "), null);
  assert.equal(metadataUrl("../evil"), null); assert.equal(metadataUrl("abc/def"), null);
  assert.match(metadataUrl("18c2Ab_-9"), /\/messages\/18c2Ab_-9\?format=metadata/);
});
test("messages are parsed with clipped text and no body", () => {
  const m = parseMessage({ id: "a1", internalDate: "1700000000000", snippet: "hello\nworld", payload: { headers: [{ name: "From", value: "Bank <b@x>" }, { name: "Subject", value: "" }], body: { data: "SECRET" } } });
  assert.deepEqual(m, { id: "a1", from: "Bank <b@x>", subject: "(no subject)", date: 1700000000000, snippet: "hello world" });
  assert.ok(!JSON.stringify(m).includes("SECRET"));
  assert.match(messageText(m), /^From: Bank <b@x>\nSubject: \(no subject\)\nDate: 2023-11-14\nPreview: hello world$/);
});
test("search sends the token only to Gmail, never cookies, and maps auth failures", async () => {
  const calls = [];
  const fetchImpl = async (url, opt) => { calls.push([url, opt]); const u = new URL(url);
    if (u.pathname.endsWith("/messages")) return { ok: true, status: 200, json: async () => ({ messages: [{ id: "m1" }, { id: "../x" }] }) };
    return { ok: true, status: 200, json: async () => ({ id: "m1", snippet: "s", payload: { headers: [] } }) }; };
  const r = await searchMail("tok", "rent", { fetchImpl });
  assert.equal(r.length, 1); assert.equal(calls.length, 2);
  for (const [url, opt] of calls) { assert.equal(new URL(url).host, "gmail.googleapis.com"); assert.equal(opt.credentials, "omit"); assert.equal(opt.headers.Authorization, "Bearer tok"); }
  await assert.rejects(() => searchMail("", "x", { fetchImpl }), GmailAuthError);
  await assert.rejects(() => searchMail("t", "x", { fetchImpl: async () => ({ ok: false, status: 401 }) }), GmailAuthError);
  await assert.rejects(() => searchMail("t", "x", { fetchImpl: async () => ({ ok: false, status: 500 }) }), /500/);
});
