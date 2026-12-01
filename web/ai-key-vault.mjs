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

export async function loadGeminiKey(uid) {
  if (!uid) return "";
  const record = await storeOperation("readonly", store => store.get(uid));
  if (!record) return "";
  const bytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: record.iv, additionalData: new TextEncoder().encode(uid) },
    record.key, record.ciphertext);
  return new TextDecoder().decode(bytes);
}

export async function saveGeminiKey(uid, value) {
  if (!uid) throw new Error("Sign in to save an AI key");
  if (!value) return storeOperation("readwrite", store => store.delete(uid));
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(uid) }, key, new TextEncoder().encode(value));
  await storeOperation("readwrite", store => store.put({ key, iv, ciphertext }, uid));
}
