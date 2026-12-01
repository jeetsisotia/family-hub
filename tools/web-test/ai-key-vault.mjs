import assert from "node:assert/strict";
import test from "node:test";
import { webcrypto } from "node:crypto";
import { loadGeminiCredential, loadGeminiKey, saveGeminiKey } from "../../web/ai-key-vault.mjs";

// Exercise the real vault and native WebCrypto. Only IndexedDB transaction
// delivery is simulated; the hosted fixture separately exercises native IDB.
function vault(t) {
  const records = new Map(), original = globalThis.indexedDB;
  const transactions = [];
  let created = false, active = null;
  function start() {
    if (active || !transactions.length) return;
    active = transactions.shift();
    active.values = new Map([...records].map(([uid, value]) => [uid, structuredClone(value)]));
    queueMicrotask(step);
  }
  function step() {
    const tx = active;
    if (tx.aborted) { active = null; tx.onabort?.(); start(); return; }
    const next = tx.requests.shift();
    if (next) {
      try { next.request.result = next.operation(tx.values); next.request.onsuccess?.(); }
      catch (error) { tx.error = error; tx.aborted = true; }
      queueMicrotask(step); return;
    }
    if (tx.mode === "readwrite") { records.clear(); for (const [uid, value] of tx.values) records.set(uid, value); }
    active = null; tx.oncomplete?.(); start();
  }
  const db = { createObjectStore() {}, close() {}, transaction(_name, mode) {
    const request = (operation) => { const value = {}; tx.requests.push({ request: value, operation }); return value; };
    const tx = { mode, requests: [], aborted: false, abort() { this.aborted = true; }, objectStore() { return {
      get(uid) { return request(values => structuredClone(values.get(uid))); },
      put(value, uid) { return request(values => { values.set(uid, structuredClone(value)); return uid; }); },
      delete(uid) { return request(values => { values.delete(uid); }); }
    }; } };
    transactions.push(tx); queueMicrotask(start);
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

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

async function independentVault() {
  return import(`../../web/ai-key-vault.mjs?realm=${crypto.randomUUID()}`);
}

function holdNextEncryption(t) {
  const entered = deferred(), release = deferred(), original = crypto.subtle.encrypt;
  let held = false;
  crypto.subtle.encrypt = async function (...args) {
    if (!held) { held = true; entered.resolve(); await release.promise; }
    return original.apply(this, args);
  };
  t.after(() => { crypto.subtle.encrypt = original; release.resolve(); });
  return { entered: entered.promise, release: () => release.resolve(), fail: (error) => release.reject(error) };
}

async function legacy(uid, value) {
  const key = await webcrypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await webcrypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(uid) }, key, new TextEncoder().encode(value));
  return { key, iv, ciphertext };
}

test("a credential changed during decryption cannot return its old confirmed revision without channel notices", async (t) => {
  vault(t);
  const reader = await independentVault(), writer = await independentVault();
  const original = crypto.subtle.decrypt;
  t.after(() => { crypto.subtle.decrypt = original; });
  for (const change of ["revoke", "same-key-reconfirm", "replace", "remove"]) {
    await writer.saveGeminiKey("alice", "same-key", true);
    const entered = deferred(), release = deferred();
    let held = false;
    crypto.subtle.decrypt = async function (...args) {
      if (!held) { held = true; entered.resolve(); await release.promise; }
      return original.apply(this, args);
    };
    const loading = reader.loadGeminiCredential("alice");
    await entered.promise;
    if (change === "remove") await writer.saveGeminiKey("alice", "");
    else if (change === "replace") await writer.saveGeminiKey("alice", "replacement", true);
    else {
      await writer.saveGeminiKey("alice", "same-key", false);
      if (change === "same-key-reconfirm") await writer.saveGeminiKey("alice", "same-key", true);
    }
    release.resolve();
    const result = await loading;
    assert.equal(result.freeTierConfirmed, false, change);
    assert.equal(result.key, "", "a stale decrypt cannot restore a removed or superseded key");
    crypto.subtle.decrypt = original;
  }
});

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
  const completions = Promise.allSettled([confirming, revoking]);
  const loaded = await loadGeminiCredential("alice");
  assert.deepEqual(loaded, { key: "key", freeTierConfirmed: false, revision: (await revoking).revision });
  assert.equal((await completions)[1].status, "fulfilled");
});

test("an older cross-tab confirmation stalled in encryption cannot overwrite a completed revocation", async (t) => {
  vault(t);
  const first = await independentVault(), second = await independentVault();
  await first.saveGeminiKey("alice", "same-key", true);
  const held = holdNextEncryption(t);
  const older = first.saveGeminiKey("alice", "same-key", true);
  const settled = Promise.allSettled([older]);
  await held.entered;
  const revoked = await second.saveGeminiKey("alice", "same-key", false);
  assert.equal((await second.loadGeminiCredential("alice")).freeTierConfirmed, false);
  held.release();
  assert.equal((await settled)[0].status, "rejected", "the stale write must fail its atomic reservation check");
  assert.deepEqual(await second.loadGeminiCredential("alice"), revoked,
    "an older in-flight confirmation must not replace the completed revocation");
});

test("older local saves reserve immediately instead of queuing behind encryption past a cross-tab revocation", async (t) => {
  vault(t);
  const first = await independentVault(), second = await independentVault();
  await first.saveGeminiKey("alice", "same-key", true);
  const held = holdNextEncryption(t);
  const older = first.saveGeminiKey("alice", "same-key", true);
  const oldResult = Promise.allSettled([older]);
  await held.entered;
  const formerlyQueued = first.saveGeminiKey("alice", "same-key", true);
  const queuedResult = Promise.allSettled([formerlyQueued]);
  const revoked = await second.saveGeminiKey("alice", "same-key", false);
  held.release(); await Promise.all([oldResult, queuedResult]);
  assert.deepEqual(await second.loadGeminiCredential("alice"), revoked);
});

for (const recreate of [false, true]) test(`an older confirmation cannot resurrect a removed key${recreate ? " or replace its newly created successor" : ""}`, async (t) => {
  vault(t);
  const first = await independentVault(), second = await independentVault();
  await first.saveGeminiKey("alice", "old-key", true);
  const held = holdNextEncryption(t);
  const older = first.saveGeminiKey("alice", "old-key", true);
  const result = Promise.allSettled([older]);
  await held.entered;
  await second.saveGeminiKey("alice", "");
  const expected = recreate ? await second.saveGeminiKey("alice", "new-key", true) : { key: "", freeTierConfirmed: false, revision: "" };
  held.release();
  assert.equal((await result)[0].status, "rejected");
  assert.deepEqual(await second.loadGeminiCredential("alice"), expected);
});

test("a pending or failed encryption leaves the previous saved key unconfirmed for a fresh vault instance", async (t) => {
  vault(t);
  const first = await independentVault(), second = await independentVault();
  await first.saveGeminiKey("alice", "saved-key", true);
  const held = holdNextEncryption(t);
  const saving = first.saveGeminiKey("alice", "saved-key", false);
  const result = Promise.allSettled([saving]);
  await held.entered;
  const pending = await second.loadGeminiCredential("alice");
  assert.equal(pending.key, "saved-key");
  assert.equal(pending.freeTierConfirmed, false, "pending plaintext metadata may only suppress the encrypted confirmation");
  held.fail(new Error("Fixture encryption failure"));
  assert.equal((await result)[0].status, "rejected");
  assert.equal((await second.loadGeminiCredential("alice")).freeTierConfirmed, false);
  const confirmed = await second.saveGeminiKey("alice", "saved-key", true);
  assert.deepEqual(await second.loadGeminiCredential("alice"), confirmed, "a later explicit successful save replaces the failed intent");
});
