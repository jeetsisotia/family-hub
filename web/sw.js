// Keeps the app shell available offline. Data comes from Firestore's own offline cache.
const CACHE = "sara-web-v190";
const SHELL = ["./", "ai-art/home.svg", "ai-art/today.svg", "ai-art/inbox.svg", "ai-art/apps.svg", "ai-art/plan.svg", "ai-art/tasks.svg", "ai-art/trips.svg", "ai-art/products.svg", "ai-art/money.svg", "ai-art/insights.svg", "ai-art/records.svg", "ai-art/docs.svg", "ai-art/family.svg", "ai-art/chat.svg", "ai-art/decisions.svg", "ai-art/memories.svg", "ai-art/health.svg", "ai-art/learning.svg", "ai-art/notes.svg", "ai-art/tools.svg", "ai-art/ai.svg", "ai-art/search.svg", "ai-art/settings.svg", "index.html", "styles.css?v=190", "luxury.css?v=1", "luxury-ui.mjs?v=8", "signature-suite.css?v=1", "signature-suite.mjs?v=4", "signature-landscape.svg", "sarah-next.css?v=1", "app-directory.css?v=3", "app-sections.mjs", "sarah-next.mjs?v=2", "product-experience.css?v=1", "product-experience.mjs?v=3", "scroll-experience.css?v=1", "sarah-experience-v2.css?v=10", "appearance.css?v=5", "sarah-experience-v2.mjs?v=8", "welcome-voice.mjs?v=1", "chat-rich.css?v=8", "chat-rich.mjs?v=9", "chat-gifs.mjs", "gif-maker.mjs", "gifs/birthday.gif", "gifs/morning.gif", "gifs/night.gif", "gifs/coffee.gif", "gifs/well-done.gif", "gifs/hugs.gif", "gifs/yes.gif", "gifs/wow.gif", "gifs/hello.gif", "gifs/thanks.gif", "gifs/cheers.gif", "gifs/love.gif", "chat-camera.css?v=3", "chat-camera.mjs?v=3", "premium-navigation.css?v=4", "premium-navigation.mjs?v=1", "app.js?v=259", "sync-health.mjs", "sync-health.css?v=1", "sync-state.mjs", "fitness-coach.mjs", "session-security.mjs", "ai-key-vault.mjs", "statement-csv.mjs", "record-catalog.mjs", "records-panel.mjs", "finance-tools.mjs", "transaction-receipt.mjs", "finance-panel.mjs", "health-tools.mjs", "health-panel.mjs", "steps-activity.mjs", "data-portability.mjs", "data-panel.mjs", "life-tools.mjs", "life-panel.mjs", "family-tools.mjs", "family-panel.mjs", "manifest.webmanifest", "favicon-48.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "local-studio.css?v=1", "local-studio.mjs", "local-tools.mjs", "video-studio.html", "video-studio.css", "video-editor-core.mjs", "video-draft.mjs", "video-draft-fingerprint.mjs", "video-grade-advanced.mjs", "video-grade-preview.mjs", "video-grade-worker.mjs", "video-auto-edit.mjs", "video-auto-edit-apply.mjs", "video-auto-edit-sampler.mjs", "video-studio.mjs", "video-offline-export.mjs", "video-export-storage.mjs", "video-export-verify.mjs", "chat-share-scope.mjs", "chat-media.mjs", "chat-conversations.mjs", "interval-timer.mjs", "gst-tools.mjs", "gst-calculator.mjs", "cab-links.mjs", "career-profile.mjs", "crash-log.mjs", "gmail-web.mjs", "split-settlement.mjs", "calendar-events.mjs", "meeting-docx.mjs", "shopping-tools.mjs", "family-timeline.mjs", "agent-hub.mjs", "ai-stream.mjs", "ai-providers.mjs", "task-summary.mjs", "task-centre.mjs", "free-data.mjs", "whats-new.mjs", "whats-new.json", "push.mjs"];
const shellUrls = new Set(SHELL.map((path) => new URL(path, self.registration.scope).href));
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("sara-web-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // Cache only known static shell assets, never arbitrary same-origin documents or future APIs.
  const studioUrl = new URL("video-studio.html", self.registration.scope);
  const studioNavigation = e.request.mode === "navigate" && url.pathname === studioUrl.pathname;
  const navigation = e.request.mode === "navigate" && [new URL("./", self.registration.scope).pathname, new URL("index.html", self.registration.scope).pathname].includes(url.pathname);
  if (!navigation && !studioNavigation && !shellUrls.has(url.href)) return;
  const cacheKey = studioNavigation ? studioUrl.href : navigation ? new URL("index.html", self.registration.scope).href : e.request;
  // Network first so updates arrive at once; failed assets must not receive HTML as a fallback.
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(async (r) => {
    if (r.ok && !r.redirected && r.type !== "opaque") {
      try { await (await caches.open(CACHE)).put(cacheKey, r.clone()); } catch (_) { /* cache quota/private browsing */ }
    }
    return r;
  }).catch(() => caches.match(cacheKey).then((m) => m || Response.error())));
});

self.addEventListener("notificationclick", (event) => {
  if (event.notification.tag !== "sarah-morning-brief") return;
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window" });
    const client = windows.find((window) => window.url.startsWith(self.registration.scope));
    if (client) return client.focus();
    return self.clients.openWindow(new URL("./#home", self.registration.scope).href);
  })());
});

