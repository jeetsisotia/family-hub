// Keeps the app shell available offline. Data comes from Firestore's own offline cache.
const CACHE = "sara-web-v79";
const SHELL = ["./", "index.html", "styles.css?v=182", "luxury.css?v=1", "luxury-ui.mjs?v=4", "signature-suite.css?v=1", "signature-suite.mjs?v=3", "signature-landscape.svg", "sarah-next.css?v=1", "app-directory.css?v=1", "app-sections.mjs", "sarah-next.mjs?v=1", "product-experience.css?v=1", "product-experience.mjs?v=2", "scroll-experience.css?v=1", "sarah-experience-v2.css?v=6", "sarah-experience-v2.mjs?v=5", "welcome-voice.mjs?v=1", "chat-rich.css?v=5", "chat-rich.mjs?v=7", "chat-gifs.mjs", "gifs/hello.gif", "gifs/thanks.gif", "gifs/cheers.gif", "gifs/love.gif", "chat-camera.css?v=3", "chat-camera.mjs?v=2", "premium-navigation.css?v=1", "premium-navigation.mjs?v=1", "app.js?v=203", "sync-health.mjs", "sync-health.css?v=1", "sync-state.mjs", "fitness-coach.mjs", "session-security.mjs", "ai-key-vault.mjs", "statement-csv.mjs", "record-catalog.mjs", "records-panel.mjs", "finance-tools.mjs", "finance-panel.mjs", "health-tools.mjs", "health-panel.mjs", "steps-activity.mjs", "data-portability.mjs", "data-panel.mjs", "life-tools.mjs", "life-panel.mjs", "family-tools.mjs", "family-panel.mjs", "manifest.webmanifest", "favicon-48.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "local-studio.css?v=1", "local-studio.mjs", "local-tools.mjs", "chat-share-scope.mjs", "interval-timer.mjs", "gst-tools.mjs", "gst-calculator.mjs", "gif-maker.mjs", "gifs/birthday.gif", "gifs/morning.gif", "gifs/night.gif", "gifs/coffee.gif", "gifs/well-done.gif", "gifs/hugs.gif", "gifs/yes.gif", "gifs/wow.gif", "ai-art/home.webp", "ai-art/today.webp", "ai-art/inbox.webp", "ai-art/apps.webp", "ai-art/plan.webp", "ai-art/tasks.webp", "ai-art/trips.webp", "ai-art/products.webp", "ai-art/money.webp", "ai-art/insights.webp", "ai-art/records.webp", "ai-art/docs.webp", "ai-art/family.webp", "ai-art/chat.webp", "ai-art/decisions.webp", "ai-art/memories.webp", "ai-art/health.webp", "ai-art/learning.webp", "ai-art/notes.webp", "ai-art/tools.webp", "ai-art/ai.webp", "ai-art/search.webp", "ai-art/settings.webp", "meeting-docx.mjs", "legal/contact.html", "legal/deletion.html", "legal/disclaimer.html", "legal/index.html", "legal/permissions.html", "legal/privacy.html", "legal/safety.html", "legal/style.css", "legal/terms.html"];
const shellUrls = new Set(SHELL.map((path) => new URL(path, self.registration.scope).href));
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("sara-web-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // Cache only known static shell assets, never arbitrary same-origin documents or future APIs.
  const navigation = e.request.mode === "navigate" && [new URL("./", self.registration.scope).pathname, new URL("index.html", self.registration.scope).pathname].includes(url.pathname);
  if (!navigation && !shellUrls.has(url.href)) return;
  const cacheKey = navigation ? new URL("index.html", self.registration.scope).href : e.request;
  // Network first so updates arrive at once; failed assets must not receive HTML as a fallback.
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(async (r) => {
    if (r.ok && !r.redirected && r.type !== "opaque") {
      try { await (await caches.open(CACHE)).put(cacheKey, r.clone()); } catch (_) { /* cache quota/private browsing */ }
    }
    return r;
  }).catch(() => caches.match(cacheKey).then((m) => m || Response.error())));
});
