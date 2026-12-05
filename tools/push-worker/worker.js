// SARAH AI push relay: a free Cloudflare Worker that tells family members' phones "something new happened".
//
// What it sends: only { t: kind, f: familyId, id: record id }. No message text, amounts or names ever pass
// through this Worker or Google's push service: each phone wakes up, reads the record itself with its own
// sign-in and Firestore rules, and builds the notification. A member without access to a record sees nothing.
//
// Secrets (Cloudflare dashboard → Worker → Settings → Variables): SERVICE_ACCOUNT (secret, the Firebase
// service-account JSON) and PROJECT_ID (plain text, family-hub-1465f). Nothing secret is in this file.

const KINDS = new Set(["chat", "call", "expense", "approval"]);
const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const enc = new TextEncoder();
const b64urlToBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const bytesToB64url = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

/** Checks a Firebase ID token (RS256, Google's keys) and returns the signed-in uid, or null. */
export async function verifyIdToken(token, projectId, deps, now = Date.now() / 1000) {
  try {
    const [h, p, s] = String(token || "").split(".");
    if (!h || !p || !s) return null;
    const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(h)));
    const claims = JSON.parse(new TextDecoder().decode(b64urlToBytes(p)));
    if (header.alg !== "RS256" || !header.kid) return null;
    if (claims.aud !== projectId || claims.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (!(claims.exp > now) || !(claims.iat <= now + 300) || !(claims.auth_time <= now + 300)) return null;
    if (typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 128) return null;
    const jwks = await deps.jwks();
    const jwk = (jwks.keys || []).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(s), enc.encode(`${h}.${p}`));
    return ok ? claims.sub : null;
  } catch { return null; }
}

/** An OAuth access token for the service account (Firestore read + FCM send). */
export async function accessToken(sa, deps, now = Math.floor(Date.now() / 1000)) {
  const header = bytesToB64url(enc.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claim = bytesToB64url(enc.encode(JSON.stringify({
    iss: sa.client_email, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
    scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging",
  })));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = bytesToB64url(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(`${header}.${claim}`)));
  const r = await deps.fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${header}.${claim}.${sig}`,
  });
  const j = await r.json();
  if (!j.access_token) throw new Error("Could not get an access token");
  return j.access_token;
}

const val = (f) => f == null ? undefined : (f.stringValue ?? f.booleanValue ?? f.integerValue ?? f.doubleValue ??
  (f.arrayValue ? (f.arrayValue.values || []).map(val) : undefined));

/** Who should hear about this event: active family members other than the sender, narrowed by the record. */
export async function recipients(db, f, kind, id, sender) {
  const me = await db.get(`families/${f}/members/${sender}`);
  if (!me || val(me.fields?.status) !== "ACTIVE") return { error: "not an active member", status: 403 };
  const members = (await db.list(`families/${f}/members`)).filter((d) => val(d.fields?.status) === "ACTIVE")
    .map((d) => d.name.split("/").pop()).filter((u) => u !== sender);
  if (kind === "call") {
    const c = await db.get(`families/${f}/calls/${id}`);
    if (!c || val(c.fields?.callerUid) !== sender || val(c.fields?.state) !== "ringing") return { error: "no such call", status: 404 };
    const callee = val(c.fields?.calleeUid);
    return { uids: members.filter((u) => u === callee), ttl: "60s" };
  }
  if (kind === "chat") {
    const c = await db.get(`families/${f}/chats/${id}`);
    if (!c || val(c.fields?.lastSenderUid) !== sender) return { error: "no such message", status: 404 };
    const only = val(c.fields?.memberUids);
    return { uids: Array.isArray(only) && only.length ? members.filter((u) => only.includes(u)) : members, ttl: "3600s" };
  }
  const path = kind === "expense" ? `families/${f}/expenses/${id}` : `families/${f}/approvals/${id}`;
  const d = await db.get(path);
  if (!d) return { error: "no such record", status: 404 };
  const by = kind === "expense" ? (val(d.fields?.createdByUid) ?? val(d.fields?.memberUid)) : val(d.fields?.requesterUid);
  if (by !== sender) return { error: "not your record", status: 403 };
  return { uids: members, ttl: "3600s" };
}

function firestore(projectId, token, deps) {
  const base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/`;
  const h = { Authorization: `Bearer ${token}` };
  return {
    async get(path) { const r = await deps.fetch(base + path, { headers: h }); return r.ok ? r.json() : null; },
    async list(path) { const r = await deps.fetch(base + path + "?pageSize=200", { headers: h }); return r.ok ? ((await r.json()).documents || []) : []; },
    async del(path) { await deps.fetch(base + path, { method: "DELETE", headers: h }); },
  };
}

const recent = new Map(); // best-effort per-instance rate limit: 30 events a minute per person
function limited(uid, now = Date.now()) {
  const list = (recent.get(uid) || []).filter((t) => now - t < 60_000);
  list.push(now); recent.set(uid, list);
  return list.length > 30;
}

// Cached across requests in one Worker instance: Google's signing keys and the service account's access token.
let jwksCache = null, tokenCache = null;
const defaultDeps = {
  fetch: (...a) => fetch(...a),
  jwks: async () => {
    if (jwksCache && jwksCache.until > Date.now()) return jwksCache.keys;
    const keys = await (await fetch(JWKS_URL)).json();
    jwksCache = { keys, until: Date.now() + 3_600_000 };
    return keys;
  },
};

// The free plan allows 50 outgoing requests per call; stay well under it.
const SUBREQUEST_BUDGET = 45;

export async function handle(request, env, baseDeps = defaultDeps) {
  let used = 0;
  const deps = { ...baseDeps, fetch: (...a) => { if (++used > SUBREQUEST_BUDGET) throw new Error("budget"); return baseDeps.fetch(...a); } };
  if (request.method === "OPTIONS") return new Response(null, { headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Authorization, Content-Type" } });
  if (request.method !== "POST") return json({ ok: true, service: "SARAH AI push relay" });
  const uid = await verifyIdToken((request.headers.get("Authorization") || "").replace(/^Bearer /, ""), env.PROJECT_ID, deps);
  if (!uid) return json({ error: "sign in first" }, 401);
  let body; try { body = await request.json(); } catch { return json({ error: "bad request" }, 400); }
  const { f, k, id } = body || {};
  if (!KINDS.has(k) || !ID_RE.test(f || "") || !ID_RE.test(id || "")) return json({ error: "bad request" }, 400);
  if (limited(uid)) return json({ error: "too many" }, 429);
  let token;
  if (baseDeps === defaultDeps && tokenCache && tokenCache.until > Date.now()) token = tokenCache.token;
  else {
    token = await accessToken(JSON.parse(env.SERVICE_ACCOUNT), deps);
    if (baseDeps === defaultDeps) tokenCache = { token, until: Date.now() + 50 * 60_000 };
  }
  const db = firestore(env.PROJECT_ID, token, deps);
  const who = await recipients(db, f, k, id, uid);
  if (who.error) return json({ error: who.error }, who.status);
  let sent = 0;
  for (const r of who.uids.slice(0, 12)) {
    if (used > SUBREQUEST_BUDGET - 4) break;
    for (const dev of (await db.list(`users/${r}/devices`)).slice(0, 3)) {
      if (used > SUBREQUEST_BUDGET - 2) break;
      const t = val(dev.fields?.token); if (!t) continue;
      const res = await deps.fetch(`https://fcm.googleapis.com/v1/projects/${env.PROJECT_ID}/messages:send`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ message: { token: t, data: { t: k, f, id }, android: { priority: "HIGH", ttl: who.ttl } } }),
      });
      if (res.ok) sent++;
      else if (res.status === 404) await db.del(dev.name.split("/documents/")[1]); // the app was removed from that phone
    }
  }
  return json({ ok: true, sent });
}

export default { fetch: (request, env) => handle(request, env).catch(() => json({ error: "try again" }, 500)) };
