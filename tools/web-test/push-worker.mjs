// The push relay (tools/push-worker/worker.js): only signed-in active members can trigger it, recipients come
// from Firestore (never from the caller), and the push carries no content.
import assert from "node:assert/strict";
import test from "node:test";
import { handle, verifyIdToken } from "../../tools/push-worker/worker.js";

const P = "family-hub-1465f";
const b64u = (b) => Buffer.from(b).toString("base64url");
const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", publicKey)), kid: "k1", alg: "RS256" };
const pkcs8 = Buffer.from(await crypto.subtle.exportKey("pkcs8", privateKey)).toString("base64");
// A key generated just for this test, wrapped in PEM markers at runtime.
const pem = (body, tag = ["PRIVATE", "KEY"].join(" ")) => `-----BEGIN ${tag}-----\n${body}\n-----END ${tag}-----\n`;
const sa = JSON.stringify({ client_email: "relay@x.iam.gserviceaccount.com", private_key: pem(pkcs8) });
const now = Math.floor(Date.now() / 1000);
async function idToken(sub, over = {}) {
  const h = b64u(JSON.stringify({ alg: "RS256", kid: "k1" }));
  const p = b64u(JSON.stringify({ aud: P, iss: `https://securetoken.google.com/${P}`, sub, iat: now, auth_time: now, exp: now + 3600, ...over }));
  const s = b64u(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(`${h}.${p}`))));
  return `${h}.${p}.${s}`;
}
const S = (v) => ({ stringValue: v });
const docs = {
  "families/fam1/members/asha": { fields: { status: S("ACTIVE") } },
  "families/fam1/members/ravi": { fields: { status: S("ACTIVE") } },
  "families/fam1/members/kid": { fields: { status: S("ACTIVE") } },
  "families/fam1/members/left": { fields: { status: S("REMOVED") } },
  "families/fam1/chats/family": { fields: { lastSenderUid: S("asha") } },
  "families/fam1/chats/dm1": { fields: { lastSenderUid: S("asha"), memberUids: { arrayValue: { values: [S("asha"), S("ravi")] } } } },
  "families/fam1/calls/c1": { fields: { callerUid: S("asha"), calleeUid: S("ravi"), state: S("ringing") } },
  "families/fam1/expenses/e1": { fields: { createdByUid: S("asha") } },
  "families/fam1/approvals/a1": { fields: { requesterUid: S("kid") } },
};
const devices = { ravi: ["tok-ravi"], kid: ["tok-kid", "tok-dead"], left: ["tok-left"], asha: ["tok-asha"] };
function makeDeps() {
  const sent = [], deleted = [];
  const fetch = async (url, init = {}) => {
    const u = String(url);
    if (new URL(u).hostname === "oauth2.googleapis.com") return new Response(JSON.stringify({ access_token: "AT" }));
    if (new URL(u).hostname === "fcm.googleapis.com") {
      const m = JSON.parse(init.body).message; sent.push(m);
      return new Response("{}", { status: m.token === "tok-dead" ? 404 : 200 });
    }
    const path = decodeURIComponent(u.split("/documents/")[1].split("?")[0]);
    if (init.method === "DELETE") { deleted.push(path); return new Response("{}"); }
    if (path === "families/fam1/members") return new Response(JSON.stringify({ documents: Object.keys(docs).filter((k) => k.startsWith("families/fam1/members/")).map((k) => ({ name: `x/documents/${k}`, ...docs[k] })) }));
    const dm = path.match(/^users\/([^/]+)\/devices$/);
    if (dm) return new Response(JSON.stringify({ documents: (devices[dm[1]] || []).map((t, i) => ({ name: `x/documents/users/${dm[1]}/devices/d${i}`, fields: { token: S(t) } })) }));
    return docs[path] ? new Response(JSON.stringify(docs[path])) : new Response("{}", { status: 404 });
  };
  return { sent, deleted, deps: { fetch, jwks: async () => ({ keys: [jwk] }) } };
}
const env = { PROJECT_ID: P, SERVICE_ACCOUNT: sa };
const call = async (uid, body, d, tok) => handle(new Request("https://relay.example/", { method: "POST", headers: { Authorization: `Bearer ${tok ?? await idToken(uid)}` }, body: JSON.stringify(body) }), env, d.deps);

test("ID tokens: only valid Firebase tokens for this project", async () => {
  const d = makeDeps().deps;
  assert.equal(await verifyIdToken(await idToken("asha"), P, d), "asha");
  assert.equal(await verifyIdToken(await idToken("asha", { aud: "other" }), P, d), null);
  assert.equal(await verifyIdToken(await idToken("asha", { exp: now - 10 }), P, d), null);
  const t = await idToken("asha"); assert.equal(await verifyIdToken(t.slice(0, -4) + "AAAA", P, d), null);
  assert.equal(await verifyIdToken("garbage", P, d), null);
});
test("family chat goes to every other active member, with no content", async () => {
  const d = makeDeps(); const r = await call("asha", { f: "fam1", k: "chat", id: "family" }, d);
  assert.equal(r.status, 200);
  assert.deepEqual(d.sent.map((m) => m.token).sort(), ["tok-dead", "tok-kid", "tok-ravi"]);
  for (const m of d.sent) assert.deepEqual(Object.keys(m.data).sort(), ["f", "id", "t"]);
  assert.deepEqual(d.deleted, ["users/kid/devices/d1"], "a removed app's token is cleaned up");
});
test("a direct chat reaches only its two people", async () => {
  const d = makeDeps(); await call("asha", { f: "fam1", k: "chat", id: "dm1" }, d);
  assert.deepEqual(d.sent.map((m) => m.token), ["tok-ravi"]);
});
test("a call rings only the callee, briefly", async () => {
  const d = makeDeps(); await call("asha", { f: "fam1", k: "call", id: "c1" }, d);
  assert.deepEqual(d.sent.map((m) => m.token), ["tok-ravi"]); assert.equal(d.sent[0].android.ttl, "60s");
});
test("only the record's own author can announce it", async () => {
  let d = makeDeps(); assert.equal((await call("ravi", { f: "fam1", k: "expense", id: "e1" }, d)).status, 403); assert.equal(d.sent.length, 0);
  d = makeDeps(); assert.equal((await call("ravi", { f: "fam1", k: "call", id: "c1" }, d)).status, 404);
  d = makeDeps(); assert.equal((await call("kid", { f: "fam1", k: "approval", id: "a1" }, d)).status, 200);
  assert.ok(!d.sent.some((m) => m.token === "tok-kid") && !d.sent.some((m) => m.token === "tok-left"), "not to the sender or removed members");
});
test("strangers, removed members, bad input and no sign-in are refused", async () => {
  let d = makeDeps(); assert.equal((await call("stranger", { f: "fam1", k: "chat", id: "family" }, d)).status, 403);
  d = makeDeps(); assert.equal((await call("left", { f: "fam1", k: "chat", id: "family" }, d)).status, 403);
  d = makeDeps(); assert.equal((await call("asha", { f: "fam1/../x", k: "chat", id: "family" }, d)).status, 400);
  d = makeDeps(); assert.equal((await call("asha", { f: "fam1", k: "payment", id: "x" }, d)).status, 400);
  d = makeDeps(); assert.equal((await call("asha", { f: "fam1", k: "chat", id: "family" }, d, "nope")).status, 401);
  assert.equal(d.sent.length, 0);
});
