// Both the ciphertext and its non-exportable AES key are local to this browser origin.
async function storeOperation(mode, operation) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open("sarah-ai-credentials", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("accounts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("accounts", mode);
      const request = operation(tx.objectStore("accounts"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error || new Error("Credential transaction cancelled"));
    });
  } finally {
    db.close();
  }
}

const writes = new Map();
const sender = crypto.randomUUID();
const channelName = "sarah-ai-credential-changes";
const credentialData = (uid) => new TextEncoder().encode(JSON.stringify(["sarah-ai-credentials", 2, uid]));
const emptyCredential = () => ({ key: "", freeTierConfirmed: false, revision: "" });

export function observeGeminiCredentialChanges(listener) {
  if (typeof BroadcastChannel !== "function") return () => {};
  try {
    const channel = new BroadcastChannel(channelName);
    channel.onmessage = ({ data }) => {
      if (data?.sender !== sender && typeof data?.uid === "string" && data.uid) listener(data.uid);
    };
    return () => channel.close();
  } catch { return () => {}; }
}

function notifyCredentialChange(uid) {
  if (typeof BroadcastChannel !== "function") return;
  try {
    const channel = new BroadcastChannel(channelName);
    // Invalidate peers immediately, before encryption or disk writes. Never
    // broadcast a key or a confirmation that could enable another tab.
    channel.postMessage({ uid, sender }); channel.close();
  } catch { /* Each HTTP attempt/result also checks the authoritative vault. */ }
}

export async function loadGeminiCredential(uid) {
  if (!uid) return emptyCredential();
  await writes.get(uid)?.catch(() => {});
  const record = await storeOperation("readonly", store => store.get(uid));
  if (!record) return emptyCredential();
  const legacy = record.version === undefined || record.version === 1;
  if (!legacy && record.version !== 2) throw new Error("Unsupported AI credential version");
  const bytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: record.iv, additionalData: legacy ? new TextEncoder().encode(uid) : credentialData(uid) },
    record.key, record.ciphertext);
  const value = new TextDecoder().decode(bytes);
  // Legacy ciphertext contains only a key. No unauthenticated metadata may promote it.
  if (legacy) return { key: value.trim(), freeTierConfirmed: false, revision: "" };
  const payload = JSON.parse(value);
  if (!payload || typeof payload.key !== "string" || typeof payload.freeTierConfirmed !== "boolean" ||
      typeof payload.revision !== "string" || !payload.revision) throw new Error("Invalid AI credential payload");
  const key = payload.key.trim();
  return { key, freeTierConfirmed: !!key && payload.freeTierConfirmed === true, revision: payload.revision };
}

export async function loadGeminiKey(uid) { return (await loadGeminiCredential(uid)).key; }

export async function saveGeminiKey(uid, value, freeTierConfirmed = false) {
  if (!uid) throw new Error("Sign in to save an AI key");
  const raw = String(value || "").trim(), confirmed = !!raw && freeTierConfirmed === true;
  const credential = raw ? { key: raw, freeTierConfirmed: confirmed, revision: crypto.randomUUID() } : emptyCredential();
  notifyCredentialChange(uid);
  // Keep writes for one owner ordered even across rapid account round trips.
  const pending = (writes.get(uid) || Promise.resolve()).catch(() => {}).then(async () => {
    if (!raw) { await storeOperation("readwrite", store => store.delete(uid)); return credential; }
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: credentialData(uid) }, key,
      new TextEncoder().encode(JSON.stringify(credential)));
    await storeOperation("readwrite", store => store.put({ version: 2, key, iv, ciphertext }, uid));
    return credential;
  });
  writes.set(uid, pending);
  try { return await pending; } finally { if (writes.get(uid) === pending) writes.delete(uid); }
}
