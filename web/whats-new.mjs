// First-run tour and "What's new" for the web app: the same content file and rules as Android onboarding/WhatsNew.kt.
// The web has no build numbers, so it shows releases marked "web": true that this account has not seen in this browser.

/** Web releases, newest first. */
export const webReleases = (content) => (content?.releases || []).filter((r) => r.web).slice().sort((a, b) => b.id - a.id);

/** "tour" for someone who has not seen it here; otherwise up to three unseen web releases; otherwise null. */
export function decide(content, tourSeen, lastSeen) {
  if (!tourSeen && (content?.tour || []).length) return { show: "tour" };
  const unseen = webReleases(content).filter((r) => r.id > (Number(lastSeen) || 0));
  return unseen.length ? { show: "news", releases: unseen.slice(0, 3) } : null;
}
export const seenUpTo = (content) => webReleases(content).reduce((m, r) => Math.max(m, r.id), 0);
