// Keeps the app shell available offline. Data comes from Firestore's own offline cache.
const CACHE = "sara-web-v197-843b182e66cf4b3d6044";
const SHELL = ["./", "ai-art/home.svg", "ai-art/today.svg", "ai-art/inbox.svg", "ai-art/apps.svg", "ai-art/plan.svg", "ai-art/tasks.svg", "ai-art/trips.svg", "ai-art/products.svg", "ai-art/money.svg", "ai-art/insights.svg", "ai-art/records.svg", "ai-art/docs.svg", "ai-art/family.svg", "ai-art/chat.svg", "ai-art/decisions.svg", "ai-art/memories.svg", "ai-art/health.svg", "ai-art/learning.svg", "ai-art/notes.svg", "ai-art/tools.svg", "ai-art/ai.svg", "ai-art/search.svg", "ai-art/settings.svg", "index.html", "styles.css?v=190", "luxury.css?v=1", "luxury-ui.mjs?v=8", "signature-suite.css?v=1", "signature-suite.mjs?v=4", "signature-landscape.svg", "sarah-next.css?v=1", "app-directory.css?v=3", "app-sections.mjs", "sarah-next.mjs?v=2", "product-experience.css?v=1", "product-experience.mjs?v=3", "scroll-experience.css?v=1", "sarah-experience-v2.css?v=10", "appearance.css?v=5", "sarah-experience-v2.mjs?v=8", "welcome-voice.mjs?v=1", "chat-rich.css?v=8", "chat-rich.mjs?v=9", "chat-gifs.mjs", "gif-maker.mjs", "gifs/birthday.gif", "gifs/morning.gif", "gifs/night.gif", "gifs/coffee.gif", "gifs/well-done.gif", "gifs/hugs.gif", "gifs/yes.gif", "gifs/wow.gif", "gifs/hello.gif", "gifs/thanks.gif", "gifs/cheers.gif", "gifs/love.gif", "chat-camera.css?v=3", "chat-camera.mjs?v=3", "premium-navigation.css?v=4", "premium-navigation.mjs?v=1", "app.js?v=265", "sync-health.mjs", "sync-health.css?v=1", "sync-state.mjs", "fitness-coach.mjs", "session-security.mjs", "ai-key-vault.mjs", "statement-csv.mjs", "record-catalog.mjs", "records-panel.mjs", "finance-tools.mjs", "transaction-receipt.mjs", "finance-panel.mjs", "health-tools.mjs", "health-panel.mjs", "steps-activity.mjs", "data-portability.mjs", "data-panel.mjs", "life-tools.mjs", "life-panel.mjs", "family-tools.mjs", "family-panel.mjs", "manifest.webmanifest", "favicon-48.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "video-studio.webmanifest", "video-studio-icon-192.png", "video-studio-touch-icon.png", "local-studio.css?v=1", "local-studio.mjs", "local-tools.mjs", "video-studio.html", "video-studio.css", "video-workspace.css", "video-whole.mjs", "video-presets.mjs", "video-workspace.mjs", "video-editor-core.mjs", "video-effects.mjs", "video-text-styles.mjs", "video-cover.mjs", "video-templates.mjs", "video-overlay.mjs", "video-media.mjs", "video-home.html", "video-home.css", "video-home.mjs", "video-backup.mjs", "video-turn-reverse.mjs", "video-draft.mjs", "video-draft-fingerprint.mjs", "video-project-recovery.mjs", "video-autosave.mjs", "video-grade-advanced.mjs", "video-grade-preview.mjs", "video-grade-worker.mjs", "video-auto-edit.mjs", "video-aac.mjs", "video-auto-edit-apply.mjs", "video-auto-edit-sampler.mjs", "video-studio.mjs", "video-offline-export.mjs", "video-still.mjs", "video-stickers.mjs", "video-export-storage.mjs", "video-export-verify.mjs", "chat-share-scope.mjs", "chat-media.mjs", "chat-conversations.mjs", "interval-timer.mjs", "gst-tools.mjs", "gst-calculator.mjs", "cab-links.mjs", "career-profile.mjs", "crash-log.mjs", "gmail-web.mjs", "split-settlement.mjs", "calendar-events.mjs", "meeting-docx.mjs", "shopping-tools.mjs", "family-timeline.mjs", "agent-hub.mjs", "ai-stream.mjs", "ai-providers.mjs", "task-summary.mjs", "task-centre.mjs", "free-data.mjs", "food-barcode.mjs", "whats-new.mjs", "whats-new.json", "push.mjs", "video-voice.mjs", "video-sounds.mjs"];
// Generated from the exact shipping editor bytes by update-video-shell-w69.mjs.
const STUDIO_SHA256 = {"video-aac.mjs":"4f0f95f35418c63f5ce5a42b65c5fa308f736b22216a80da6cd72786b463f971","video-auto-edit-apply.mjs":"a648b5e7962d0995c2041be23c53f4d7f0320aed9cbe3721cc32b365b9059ddf","video-auto-edit-sampler.mjs":"0a0b162b378973e36164f932fe7bb8c3e587702c94ba12a7c5d0a8dd02e5b7d9","video-auto-edit.mjs":"4096e9ba3bf4338658f0ea72c8f264c70a38b8472c536d835cdca4b90bb6c2b8","video-autosave.mjs":"b83f9b96a53889dc7d1f913a2e68645f2bd2c70d43b7d4aa23eba68c6e68ff39","video-backup.mjs":"c86e8ab85c29a93e3b4da0698be201203f43c1c9680da7fbddfa037ec9143b59","video-cover.mjs":"dd4e655f45ddb3c76815029480fd4946e9fc3adffb5225bc74d3000f4834f15f","video-draft-fingerprint.mjs":"70d542f41ad571afa6915b5a3fd7eb3ac337d2368329462fd46fba93cd5001d2","video-draft.mjs":"d5a6bf2111bb17e7a80c8ae102da90a13c775e9cba8d6b25b04e159f3355ebc5","video-editor-core.mjs":"6de79ac866a58a06e162a05e78301c4cdefa72b40d87f62bc4f4ba33cc12a84a","video-effects.mjs":"92dc5205d3d5e30b916554a828eadb2d7967a5fd62b3e85037102f46414eb60e","video-export-storage.mjs":"f383ada1a927ec5afed823891bf7f0cd1bd46def67698bf2bc7ac88bff415d75","video-export-verify.mjs":"2696dbe0e1aae0444bfd75663f23bbe6baa668031bccb796b17322569d51e019","video-grade-advanced.mjs":"ae63b9f71a5d572cb5563aadaabe5c43bcb7d8506f629c7b4df96d040bec0278","video-grade-preview.mjs":"9d08329efa8b67aa096941393305a8eb31a487aad5680e9f2179ae5ddbcc44b8","video-grade-worker.mjs":"9403474f1fc9f90ebdb37c44397ed35b04cccfd32377eb454abaed3df3b00669","video-home.css":"5513ec4ca680231b94a4fa3c2d166e08945aa571445a2ad87d0c9a702b0d97c9","video-home.html":"6821a096abec9b8ec729bbc672c15c9b3f8ffc25034aaf3b824967be9c4501cf","video-home.mjs":"ecb8a7da1f981344c072470ed393d7fcf17bd02f6a461ce69203c6e70f33a2ab","video-media.mjs":"e40e98fc74e8a94c090d138cb3c6201e551f51237bbda7fd61db4a0c67f5d3c8","video-offline-export.mjs":"9e27437a2a91094341be85a173272fbdb2b1c9c652e9809dc71b83bed897ce08","video-overlay.mjs":"e6c8a06705c265d9850b2d7b19be81cc3c15b97be507fdd65da9b218ec49518f","video-presets.mjs":"e28879908a6f91761f6568edf806836cb15258d02eb25c6af49b02968901cf0e","video-project-recovery.mjs":"e4be6d3f7b555385ec81b30deefc868ad9fdc0e18a398d9c8f2b3e850169f582","video-sounds.mjs":"d86a8a0d405099a2bacc30f4877fdc5ace620361295804fccd5e7fd2bd9e0259","video-stickers.mjs":"749f6809490ef492fe647338a37a589fd2cb9aeb93d2c429d0da4dfba4481998","video-still.mjs":"dce6bfe95e1cc7a53d5da3c560f35653e5db3677caa5fd29807dfa8665643ab2","video-studio.css":"9e0b0f546cd50437f4b7fee9482d4b64443752bb6ea4be099f631c3e6cec5f6c","video-studio.html":"8ec17f4bd0c84ff09056b9906ff0aeeb3354a51d805ba6d106642c337676f8ec","video-studio.mjs":"c29a682c236c80ef1b386ce67c3c89df5c5e0f5d4bc214e416509dc5c2464f64","video-studio.webmanifest":"78c40ebaf67115979387eb500842919f4593de09fa9055e2365009e63164b887","video-templates.mjs":"84bfbebc624f31c007f84c76e1c3fa3fc66d998c171f464f3404271deac128e9","video-text-styles.mjs":"d31fa74d3d9ecf05c11aec7fec685bb1cb771e437b4ccf3fbea9e81f00534bcb","video-turn-reverse.mjs":"d2bd0022f7ae02328336ebc5214cbee4523575f43afb8ea71100674530050189","video-voice.mjs":"90ae1f8b7057b36be36f74f891b5488f12f9490fc59055649f4cc194841c498c","video-whole.mjs":"3e5b45b856961db634874c18235b644ba67c3accac15c7bc65360ce4d545936f","video-workspace.css":"cebb7fc0af9d40cda788a80ce143c7a2d95485e19195ab10d1938acecb0017cf","video-workspace.mjs":"e115391a0f3aa973c96c2022e3da2aad0e8de1753e3195928d11200298ae3736"};
const scope = self.registration.scope;
const scopeTag = ":" + encodeURIComponent(scope);
const activeCache = CACHE + scopeTag;
const shellUrls = new Set(SHELL.map(path => new URL(path, scope).href));
const studioUrls = new Map(Object.entries(STUDIO_SHA256).map(([name,hash]) => [new URL(name,scope).href,{name,hash}]));
const studioUrl = new URL("video-studio.html",scope);
const studioMime = (name,response) => {
  const type=(response.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
  return name.endsWith(".html")?type==="text/html":name.endsWith(".css")?type==="text/css":name.endsWith(".webmanifest")?["application/manifest+json","application/json"].includes(type):["text/javascript","application/javascript","text/ecmascript","application/ecmascript"].includes(type);
};
async function validStudioResponse(response,asset){
  if(!response||response.status!==200||response.redirected||response.type==="opaque"||!studioMime(asset.name,response))return false;
  // Bound unexpected host responses before hashing. Shipping modules are
  // much smaller than this 2 MiB per-file safety limit.
  const limit=2*1024*1024,declared=Number(response.headers.get("content-length"));
  if(declared>limit)return false;
  const body=response.clone().body;if(!body)return false;
  const reader=body.getReader(),chunks=[];let length=0;
  try{
    for(let part;!(part=await reader.read()).done;){
      length+=part.value.byteLength;
      if(length>limit){void reader.cancel().catch(()=>{});void response.body?.cancel().catch(()=>{});return false;}
      chunks.push(part.value);
    }
  }finally{reader.releaseLock();}
  const bytes=new Uint8Array(length);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("")===asset.hash;
}
async function installShell(){
  const cache=await caches.open(activeCache);
  try{
    // addAll is atomic; reload avoids a stale HTTP-cache mix during deployment.
    await cache.addAll(SHELL.map(path=>new Request(new URL(path,scope),{cache:"reload",credentials:"same-origin"})));
    for(const [url,asset] of studioUrls){
      if(!await validStudioResponse(await cache.match(url),asset))throw new Error("Invalid Video Studio release asset: "+asset.name);
    }
    for(const url of shellUrls){
      const path=new URL(url).pathname;
      if(!studioUrls.has(url)&&/\.(m?js|css)$/.test(path)){
        const response=await cache.match(url);
        if(!response||response.status!==200||response.redirected||!studioMime(path,response))throw new Error("Invalid application shell asset: "+path);
      }
    }
  }catch(error){await caches.delete(activeCache).catch(()=>{});throw error;}
}
// Do not skipWaiting or claim existing pages: a running editor may still
// lazily load modules from the old release. The browser activates the new
// worker after all old controlled tabs close. No automatic page reload.
// The one exception: no Video Studio page is open at all. Then nothing can be mixed, and
// waiting only meant that a phone which never closes its tabs kept the old editor for days.
const studioWindows=async()=>(await self.clients.matchAll({type:"window",includeUncontrolled:true})).filter(c=>{try{return new URL(c.url).pathname===studioUrl.pathname;}catch{return true;}});
self.addEventListener("install", e=>e.waitUntil((async()=>{
  await installShell();
  let open;try{open=await studioWindows();}catch{return;}
  if(!open.length)await self.skipWaiting();
})()));
// Asked for by an open Video Studio (its "Update" button, or an empty editor), which then
// loads itself again. Refused while a second editor is open: that one may hold work.
self.addEventListener("message",e=>{
  if(e.data?.kind!=="VIDEO_UPDATE_144"||!e.ports?.[0]||!e.source?.url||e.origin!==new URL(scope).origin||!e.source.url.startsWith(scope))return;
  const port=e.ports[0];
  e.waitUntil((async()=>{
    let others=1;try{others=(await studioWindows()).filter(c=>c.id!==e.source.id).length;}catch{}
    port.postMessage({kind:"VIDEO_UPDATE_144",ok:!others});if(!others)await self.skipWaiting();
  })());
});
self.addEventListener("activate", e=>{
  e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("sara-web-")&&k.endsWith(scopeTag)&&k!==activeCache).map(k=>caches.delete(k)))));
});
const offlineStudioPage=()=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Video Studio unavailable offline</title><h1>Video Studio is not available offline</h1><p>Reconnect, close all SARAH tabs, and reopen Video Studio to prepare the editor files. Your original videos and downloaded drafts remain on your device.</p></html>',{status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
async function studioAsset(key,asset,navigation){
  let cache;
  try{
    cache=await caches.open(activeCache);
    const cached=await cache.match(key);
    if(await validStudioResponse(cached,asset))return cached;
  }catch{}
  // Repair a missing entry only with the exact bytes of this release.
  // A rolling deployment may have different code: fail closed rather than
  // combine it with older lazy modules or return HTML for a script.
  try{
    const response=await fetch(key,{cache:"no-cache",credentials:"same-origin",redirect:"error"});
    if(await validStudioResponse(response,asset)){
      if(cache)try{await cache.put(key,response.clone());}catch{}
      return response;
    }
  }catch{}
  return navigation?offlineStudioPage():Response.error();
}
async function shellNetwork(request,cacheKey){
  let cache;try{cache=await caches.open(activeCache);}catch{}
  const fallback=async()=>{if(cache)try{return await cache.match(cacheKey)||Response.error();}catch{}return Response.error();};
  try{
    const response=await fetch(request,{cache:"no-cache"});
    if(response.status>=500&&cache){const previous=await cache.match(cacheKey).catch(()=>null);if(previous)return previous;}
    // Keep the parent app network-first; never cache a redirected/error page,
    // or an HTML host fallback in place of JavaScript or CSS.
    const path=new URL(typeof cacheKey==="string"?cacheKey:cacheKey.url).pathname,type=(response.headers.get("content-type")||"").toLowerCase();
    const valid=path.endsWith(".mjs")||path.endsWith(".js")?/^(text|application)\/(javascript|ecmascript)(;|$)/.test(type):path.endsWith(".css")?type.startsWith("text/css"):true;
    if(cache&&response.ok&&!response.redirected&&response.type!=="opaque"&&valid)try{await cache.put(cacheKey,response.clone());}catch{}
    return response;
  }catch{return fallback();}
}
self.addEventListener("fetch", e=>{
  const url = new URL(e.request.url); url.hash = "";
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const studioNavigation = e.request.mode === "navigate" && url.pathname === studioUrl.pathname;
  const navigation = e.request.mode === "navigate" && [new URL("./",scope).pathname,new URL("index.html",scope).pathname].includes(url.pathname);
  if (!navigation && !studioNavigation && !shellUrls.has(url.href)) return;
  const cacheKey = studioNavigation ? studioUrl.href : navigation ? new URL("index.html",scope).href : e.request;
  const key=studioNavigation?studioUrl.href:url.href,asset=studioUrls.get(key);
  e.respondWith(asset?studioAsset(key,asset,studioNavigation):shellNetwork(e.request,cacheKey));
});
self.addEventListener("message",e=>{
  const prepare=e.data?.kind==="VIDEO_OFFLINE_PREPARE_69";
  if((!prepare&&e.data?.kind!=="VIDEO_OFFLINE_STATUS_69")||!e.ports?.[0]||!e.source?.url)return;
  // Accept only a window of this exact origin and scope; a prefix test alone is not an origin check.
  // MessageEvent.origin is set by the browser to the sender's origin; require it to be this worker's own origin.
  if(e.origin!==new URL(scope).origin)return;
  let sourceUrl;try{sourceUrl=new URL(e.source.url);}catch{return;}
  if(sourceUrl.origin!==new URL(scope).origin||!sourceUrl.href.startsWith(scope))return;
  const port=e.ports[0];
  e.waitUntil((async()=>{
    let ready=false;
    try{
      const cache=await caches.open(activeCache);
      // Only an explicit Prepare message repairs missing files. It uses
      // this active release's hashes, not the latest server bundle.
      if(prepare)for(const [url,asset] of studioUrls){
        if(!await validStudioResponse(await cache.match(url),asset))await studioAsset(url,asset,false);
      }
      ready=(await Promise.all([...studioUrls].map(async([url,asset])=>{const response=await cache.match(url);return validStudioResponse(response,asset);}))).every(Boolean);
    }catch{}
    try{port.postMessage({kind:"VIDEO_OFFLINE_STATUS_69",version:CACHE,ready});}catch{}
  })());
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

