/**
 * SARAH AI cross-platform synchronization visibility.
 *
 * Derives display-only statuses from the existing Firestore snapshot metadata.
 * No new storage, writes, polling, user identity, tokens or account data.
 * "Up to date" means active listeners on THIS browser, never a claim that
 * another device's offline queue has been uploaded or that all records exist.
 */
const STATUS = Object.freeze({
  preview: ["Preview only", "This is sample data. Nothing is saved or synchronized."],
  offline: ["Offline", "Reconnect to verify server changes. Previously loaded personal records may remain visible."],
  "offline-pending": ["Offline · changes pending", "This browser reports pending local writes. Keep the app open and reconnect so they can be sent."],
  error: ["Sync needs attention", "One or more active data streams reported an error. Confirm access and connection before editing."],
  saving: ["Saving…", "This browser has changes that Firestore has not confirmed on the server yet."],
  connecting: ["Connecting…", "Establishing account and family data listeners."],
  cached: ["Checking server…", "One or more active views are reading cached data. A fresh server confirmation is pending."],
  live: ["Up to date", "All active data listeners in this browser have been confirmed by Firestore."],
});
export function describeSyncSources(sources, { online = true, demo = false } = {}) {
  if (demo) return Object.freeze({
    code:"preview",label:STATUS.preview[0],description:STATUS.preview[1],
    sourceCount:0,verified:0,pending:0,cached:0,errors:0,latestConfirmedAt:null,rows:[],
  });
  const entries = Array.from(sources || []).map(source => ({
    tag: typeof source.tag === "string" ? source.tag : "Data source",
    ready: source.ready === true,
    pending: source.pending === true,
    fromCache: source.fromCache !== false,
    error: source.error ? String(source.error) : "",
    lastVerifiedAt: Number.isFinite(source.lastVerifiedAt) && source.lastVerifiedAt > 0 ? source.lastVerifiedAt : null,
  }));
  const counts = {
    sourceCount: entries.length,
    verified: entries.filter(source => source.ready && !source.pending && !source.fromCache && !source.error).length,
    pending: entries.filter(source => source.pending).length,
    cached: entries.filter(source => source.fromCache && source.ready && !source.pending && !source.error).length,
    errors: entries.filter(source => !!source.error).length,
  };
  const rows = entries.map(source => ({
    tag: source.tag,
    code: source.error ? "error" :
      source.pending ? "saving" :
      !online ? "offline" :
      !source.ready ? "connecting" :
      source.fromCache ? "cached" : "live",
    label: source.error ? "Error: "+source.error :
      source.pending ? "Pending write" :
      !online ? "Offline" :
      !source.ready ? "Connecting" :
      source.fromCache ? "Cached" : "Server confirmed",
  }));
  const code = !online ? (counts.pending ? "offline-pending" : "offline") :
    counts.errors ? "error" :
    counts.pending ? "saving" :
    entries.some(source => !source.ready) || !entries.length ? "connecting" :
    counts.cached || entries.some(source => source.fromCache) ? "cached" : "live";
  const timestamps = entries.map(source => source.lastVerifiedAt).filter(Boolean);
  return Object.freeze({
    code,label:STATUS[code][0],description:STATUS[code][1],
    ...counts,rows,
    latestConfirmedAt: timestamps.length ? Math.max(...timestamps) : null,
  });
}
