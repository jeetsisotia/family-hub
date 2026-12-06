// The web side of instant push sends only ids, and nothing until the relay is configured.
import assert from "node:assert/strict";
import test from "node:test";
import { announce, pushBody, RELAY_URL } from "../../web/push.mjs";

const user = { getIdToken: async () => "ID" };
test("the relay is the owner's Cloudflare Worker over https; a blank address sends nothing", async () => {
  assert.equal(RELAY_URL, "https://sarah-push.jeetsisotia.workers.dev/");
  let called = false; assert.equal(await announce(user, "fam1", "chat", "family", "", () => { called = true; }), false); assert.ok(!called);
});
test("only kinds and plain ids; no content", async () => {
  assert.equal(pushBody("fam1", "chat", "dm_a_b").k, "chat");
  assert.equal(pushBody("fam/1", "chat", "x"), null);
  assert.equal(pushBody("fam1", "payment", "x"), null);
  let sent; await announce(user, "fam1", "expense", "e1", "https://relay.example", async (u, init) => { sent = init; return { ok: true }; });
  assert.deepEqual(JSON.parse(sent.body), { f: "fam1", k: "expense", id: "e1" });
  assert.equal(sent.headers.Authorization, "Bearer ID");
});
test("a failing relay never throws", async () => assert.equal(await announce(user, "fam1", "chat", "family", "https://x", async () => { throw new Error("down"); }), false));
