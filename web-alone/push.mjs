// Tells the free push relay (tools/push-worker) that a new shared record exists, so family phones are woken
// even when SARAH is closed there. Sends only {family id, kind, record id}; never content. Off until the owner
// sets RELAY_URL (tools/push-worker/SETUP.md).
export const RELAY_URL = "https://sarah-push.jeetsisotia.workers.dev/";
const ID = /^[A-Za-z0-9_-]{1,128}$/;
export const pushBody = (f, k, id) => (["chat", "call", "expense", "approval"].includes(k) && ID.test(f || "") && ID.test(id || "") ? { f, k, id } : null);
export async function announce(user, f, k, id, url = RELAY_URL, doFetch = (...a) => fetch(...a)) {
  const body = pushBody(f, k, id);
  if (!url || !user || !body) return false;
  try {
    const token = await user.getIdToken();
    const r = await doFetch(url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body), keepalive: true });
    return r.ok;
  } catch { return false; }
}
