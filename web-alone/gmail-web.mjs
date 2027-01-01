// Read-only Gmail search for the web assistant (parity with the Android Gmail connector).
// The access token comes from a Google sign-in popup with the gmail.readonly scope, lives only in memory
// for this page, and is never stored or sent anywhere except gmail.googleapis.com. Results stay in this
// browser; they reach the AI only if the person puts one in the assistant box.
export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
const API = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
const clip = (v, n) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

export function listUrl(query, max = 10) {
  const q = clip(query, 300);
  if (!q) return null;
  const n = Math.max(1, Math.min(20, Math.trunc(Number(max)) || 10));
  return `${API}?${new URLSearchParams({ q, maxResults: String(n) })}`;
}

export function metadataUrl(id) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(id))) return null;
  return `${API}/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`;
}

export function parseMessage(json) {
  const headers = Array.isArray(json?.payload?.headers) ? json.payload.headers : [];
  const h = (name) => clip(headers.find((x) => String(x?.name).toLowerCase() === name)?.value, 200);
  const ms = Number(json?.internalDate);
  return { id: clip(json?.id, 64), from: h("from"), subject: h("subject") || "(no subject)",
    date: Number.isFinite(ms) && ms > 0 ? ms : null, snippet: clip(json?.snippet, 300) };
}

export class GmailAuthError extends Error {}

async function getJson(url, token, fetchImpl, signal) {
  const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` }, credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", signal });
  if (res.status === 401 || res.status === 403) throw new GmailAuthError("Gmail access expired or was not granted");
  if (!res.ok) throw new Error(`Gmail returned ${res.status}`);
  return res.json();
}

/** Search mail; returns up to `max` parsed messages, newest first as Gmail returns them. */
export async function searchMail(token, query, { fetchImpl = globalThis.fetch, max = 10, signal } = {}) {
  if (!token) throw new GmailAuthError("Connect Gmail first");
  const url = listUrl(query, max);
  if (!url) return [];
  const list = await getJson(url, token, fetchImpl, signal);
  const ids = (Array.isArray(list?.messages) ? list.messages : []).map((m) => m?.id).filter((id) => metadataUrl(id));
  const out = [];
  for (const id of ids) out.push(parseMessage(await getJson(metadataUrl(id), token, fetchImpl, signal)));
  return out;
}

export function messageText(m) {
  return [`From: ${m.from}`, `Subject: ${m.subject}`, m.date ? `Date: ${new Date(m.date).toISOString().slice(0, 10)}` : "", m.snippet ? `Preview: ${m.snippet}` : ""].filter(Boolean).join("\n");
}
