// Encrypted task summary for the web task centre (opt-in). The phone keeps tasks on the device; if the owner turns
// this on, it uploads ONE ciphertext blob. The key comes from a passphrase only the owner knows (PBKDF2 → AES-GCM),
// so Firebase and the family cannot read task text. The web decrypts it in the browser and only shows it.
export const ITERATIONS = 310000;
export const VERSION = 1;
export const MAX_PLAIN_BYTES = 200 * 1024;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(String(s)), (c) => c.charCodeAt(0));

async function deriveKey(passphrase, salt, iterations) {
  const base = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export const passphraseProblem = (p) => String(p || "").length < 10 ? "Use at least 10 characters." : null;
const aad = (uid) => enc.encode(JSON.stringify(["sarah-task-summary", VERSION, uid]));

/** tasks: [{id,t,s,u,b?}] (title, status, updated, blocked reason). Returns a JSON-safe envelope bound to the uid. */
export async function sealTasks(uid, passphrase, tasks, iterations = ITERATIONS) {
  const problem = passphraseProblem(passphrase); if (problem) throw new Error(problem);
  const clean = tasks.slice(0, 200).map((x) => ({ id: String(x.id), t: String(x.t).slice(0, 200), s: String(x.s), u: Number(x.u) || 0, ...(x.b ? { b: String(x.b).slice(0, 200) } : {}) }));
  const plain = enc.encode(JSON.stringify(clean));
  if (plain.length > MAX_PLAIN_BYTES) throw new Error("Too many tasks to sync.");
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(uid) }, key, plain));
  return { v: VERSION, i: iterations, s: b64(salt), n: b64(iv), c: b64(ct) };
}

/** Returns the task list, or throws "wrong" for a wrong passphrase/uid/tampering (AES-GCM cannot tell them apart). */
export async function openTasks(uid, passphrase, envelope) {
  if (!envelope || envelope.v !== VERSION || !Number.isInteger(envelope.i) || envelope.i < 100000 || envelope.i > 2000000) throw new Error("unsupported");
  try {
    const key = await deriveKey(passphrase, unb64(envelope.s), envelope.i);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(envelope.n), additionalData: aad(uid) }, key, unb64(envelope.c));
    const list = JSON.parse(dec.decode(plain));
    return Array.isArray(list) ? list.map((x) => ({ id: String(x.id), t: String(x.t), s: String(x.s), u: Number(x.u) || 0, b: x.b ? String(x.b) : "" })) : [];
  } catch { throw new Error("wrong"); }
}
