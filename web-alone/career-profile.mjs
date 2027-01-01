// Career profile for the web (parity with the Android Career profile agent).
// Stored only in this browser, encrypted with a non-exportable AES-GCM key and bound to the account id.
// Never uploaded, never shared with the family; it leaves only if the person copies it into the assistant.
export const PROFILE_FIELDS = Object.freeze([
  ["name", "Full name"], ["email", "Email"], ["phone", "Phone"], ["location", "City"],
  ["headline", "Headline (for example Android developer, 4 years)"], ["experience", "Work experience (your own words)"],
  ["skills", "Skills"], ["education", "Education"], ["links", "Portfolio or LinkedIn link"],
  ["roles", "Roles you want"], ["locations", "Preferred job locations"], ["notice", "Notice period"],
].map((f) => Object.freeze(f)));
const KEYS = new Set(PROFILE_FIELDS.map(([k]) => k));
const MAX = 4000;

export function cleanProfile(values) {
  const out = {};
  for (const [k, v] of Object.entries(values && typeof values === "object" ? values : {})) {
    if (!KEYS.has(k)) continue;
    const text = String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, MAX);
    if (text) out[k] = text;
  }
  return out;
}

const aad = (uid) => new TextEncoder().encode(JSON.stringify(["sarah-career-profile", 1, uid]));

/** store: { get(uid), put(uid, record), delete(uid) } (async). */
export function indexedDbStore(idb = globalThis.indexedDB) {
  const open = () => new Promise((resolve, reject) => {
    const r = idb.open("sarah-career-profile", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("accounts");
    r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
  });
  const run = async (mode, fn) => {
    const db = await open();
    try { return await new Promise((resolve, reject) => { const tx = db.transaction("accounts", mode); const req = fn(tx.objectStore("accounts")); tx.oncomplete = () => resolve(req.result); tx.onabort = tx.onerror = () => reject(tx.error); }); }
    finally { db.close(); }
  };
  return { get: (uid) => run("readonly", (s) => s.get(uid)), put: (uid, rec) => run("readwrite", (s) => s.put(rec, uid)), delete: (uid) => run("readwrite", (s) => s.delete(uid)) };
}

export async function saveProfile(store, uid, values, subtle = globalThis.crypto.subtle) {
  if (!uid) throw new Error("Sign in to save a career profile");
  const clean = cleanProfile(values);
  if (!Object.keys(clean).length) { await store.delete(uid); return {}; }
  const key = await subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(uid) }, key, new TextEncoder().encode(JSON.stringify(clean)));
  await store.put(uid, { version: 1, key, iv, ciphertext });
  return clean;
}

export async function loadProfile(store, uid, subtle = globalThis.crypto.subtle) {
  if (!uid) return {};
  const rec = await store.get(uid);
  if (!rec || rec.version !== 1) return {};
  try {
    const plain = await subtle.decrypt({ name: "AES-GCM", iv: rec.iv, additionalData: aad(uid) }, rec.key, rec.ciphertext);
    return cleanProfile(JSON.parse(new TextDecoder().decode(plain)));
  } catch { return {}; }
}

export const deleteProfile = (store, uid) => (uid ? store.delete(uid) : Promise.resolve());

/** Plain text the person can paste into the assistant. Empty fields are left out. */
export function profileText(values) {
  const clean = cleanProfile(values);
  return PROFILE_FIELDS.filter(([k]) => clean[k]).map(([k, label]) => `${label.replace(/ \(.*\)$/, "")}: ${clean[k]}`).join("\n");
}
