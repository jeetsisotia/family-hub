import assert from "node:assert/strict";
import test from "node:test";
import { webcrypto } from "node:crypto";
import { loadGeminiCredential, loadGeminiKey, saveGeminiKey } from "../../web/ai-key-vault.mjs";

// Exercise the real vault and native WebCrypto. Only IndexedDB transaction
// delivery is simulated; the hosted fixture separately exercises native IDB.
function vault(t) {
  const records = new Map(), original = globalThis.indexedDB;
  let created = false;
  const db = { createObjectStore() {}, close() {}, transaction() {
    const tx = { objectStore() { return {
      get(uid) { const request = { result: structuredClone(records.get(uid)) }; queueMicrotask(() => tx.oncomplete?.()); return request; },
      put(value, uid) { const request = { result: uid }; queueMicrotask(() => { records.set(uid, structuredClone(value)); tx.oncomplete?.(); }); return request; },
      delete(uid) { const request = {}; queueMicrotask(() => { records.delete(uid); tx.oncomplete?.(); }); return request; }
    }; } };
    return tx;
  } };
  globalThis.indexedDB = { open() {
    const request = {};
    queueMicrotask(() => { request.result = db; if (!created) { created = true; request.onupgradeneeded?.(); } request.onsuccess?.(); });
    return request;
  } };
  t.after(() => { if (original === undefined) delete globalThis.indexedDB; else globalThis.indexedDB = original; });
  return records;
}

async function legacy(uid, value) {
  const key = await webcrypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await webcrypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(uid) }, key, new TextEncoder().encode(value));
  return { key, iv, ciphertext };
}

test("new vault keys default to unconfirmed and explicit confirmation is encrypted with the exact owner key", async (t) => {
  const records = vault(t);
  const unconfirmed = await saveGeminiKey("alice", "alice-key");
  assert.deepEqual(await loadGeminiCredential("alice"), { key: "alice-key", freeTierConfirmed: false, revision: unconfirmed.revision });
  const confirmed = await saveGeminiKey("alice", "alice-key", true);
  assert.deepEqual(await loadGeminiCredential("alice"), { key: "alice-key", freeTierConfirmed: true, revision: confirmed.revision });
  assert.notEqual(confirmed.revision, unconfirmed.revision, "every saved configuration has a new opaque revision");
  assert.match(confirmed.revision, /^[a-f0-9-]{36}$/);
  assert.equal(await loadGeminiKey("alice"), "alice-key");
  assert.deepEqual(await loadGeminiCredential("bob"), { key: "", freeTierConfirmed: false, revision: "" });
  const stored = records.get("alice");
  assert.equal(stored.version, 2);
  assert.equal(stored.key.extractable, false);
  assert.equal(stored.freeTierConfirmed, undefined, "confirmation is inside authenticated ciphertext");
  assert.equal(stored.revision, undefined, "the revision is inside authenticated ciphertext");
  records.set("bob", structuredClone(stored));
  await assert.rejects(loadGeminiCredential("bob"), /operation failed|decrypt/i);
});

test("legacy ciphertext always loads unconfirmed and metadata cannot promote or downgrade it", async (t) => {
  const records = vault(t), old = await legacy("alice", "legacy-key");
  records.set("alice", { ...old, freeTierConfirmed: true });
  assert.deepEqual(await loadGeminiCredential("alice"), { key: "legacy-key", freeTierConfirmed: false, revision: "" });
  records.set("alice", { ...old, version: 2, freeTierConfirmed: true });
  await assert.rejects(loadGeminiCredential("alice"), /operation failed|decrypt/i);
  await saveGeminiKey("alice", "confirmed-key", true);
  const confirmed = records.get("alice");
  records.set("alice", { ...confirmed, version: 1 });
  await assert.rejects(loadGeminiCredential("alice"), /operation failed|decrypt/i);
});

test("replacement, revocation and removal never inherit another credential's confirmation", async (t) => {
  vault(t);
  await saveGeminiKey("alice", "first", true);
  const bob = await saveGeminiKey("bob", "bob-key", true);
  const replacement = await saveGeminiKey("alice", "replacement");
  assert.deepEqual(await loadGeminiCredential("alice"), { key: "replacement", freeTierConfirmed: false, revision: replacement.revision });
  const confirmed = await saveGeminiKey("alice", "replacement", true);
  const revoked = await saveGeminiKey("alice", "replacement", false);
  assert.deepEqual(await loadGeminiCredential("alice"), { key: "replacement", freeTierConfirmed: false, revision: revoked.revision });
  const reconfirmed = await saveGeminiKey("alice", "replacement", true);
  assert.notEqual(reconfirmed.revision, confirmed.revision, "same-key revoke/reconfirm never revives a stored revision");
  await saveGeminiKey("alice", "");
  assert.deepEqual(await loadGeminiCredential("alice"), { key: "", freeTierConfirmed: false, revision: "" });
  assert.deepEqual(await loadGeminiCredential("bob"), { key: "bob-key", freeTierConfirmed: true, revision: bob.revision });
});

test("concurrent same-owner saves preserve revocation order before a subsequent load", async (t) => {
  vault(t);
  const confirming = saveGeminiKey("alice", "key", true);
  const revoking = saveGeminiKey("alice", "key", false);
  const loaded = await loadGeminiCredential("alice");
  assert.deepEqual(loaded, { key: "key", freeTierConfirmed: false, revision: (await revoking).revision });
  await Promise.all([confirming, revoking]);
});
