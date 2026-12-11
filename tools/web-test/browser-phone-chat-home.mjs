// Phone-width regression for chat threads (handover Phase 1, item 2): the persistent Home control and the
// composer, with the on-screen keyboard closed, open and dismissed, at 320px and 390px.
// Runs only against this checkout in ?demo mode with inert Firebase adapters. Never signs in or writes data.
//
// The keyboard is emulated two ways, because browsers differ:
//  - "visual": Chrome on Android keeps the layout viewport and shrinks window.visualViewport (optionally
//    scrolled by offsetTop). A stand-in visualViewport reproduces that.
//  - "resize": other browsers shrink the layout viewport itself. The page viewport is resized.
// Neither replaces a physical-phone check; see docs/PHONE_TEST_CHECKLIST.md.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const playwright = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const chromium = playwright.chromium ?? playwright.default.chromium;
const root = path.resolve("web");
const mime = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/manifest+json", ".gif": "image/gif" };
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    const file = path.resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
    if (!file.startsWith(root + path.sep)) { response.writeHead(403).end(); return; }
    response.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" });
    response.end(await readFile(file));
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const stub = `
  const forbidden = () => { throw new Error("Production writes are disabled in the UI fixture"); };
  export const initializeApp=()=>({}),getAuth=()=>({}),initializeFirestore=()=>({}),persistentLocalCache=()=>({}),persistentMultipleTabManager=()=>({});
  export class GoogleAuthProvider { setCustomParameters() {} }
  export const signInWithPopup=forbidden,signInWithRedirect=forbidden,reauthenticateWithPopup=forbidden,signOut=forbidden,onAuthStateChanged=()=>()=>{};
  export const doc=(...p)=>({path:p}),collection=(...p)=>({path:p}),query=(...p)=>({path:p}),where=()=>({}),orderBy=()=>({}),limit=()=>({}),onSnapshot=()=>()=>{};
  export const getDoc=forbidden,getDocFromServer=forbidden,getDocsFromServer=forbidden,setDoc=forbidden,updateDoc=forbidden,deleteDoc=forbidden,writeBatch=forbidden,runTransaction=forbidden;
  export const serverTimestamp=()=>0,arrayUnion=(...v)=>v,arrayRemove=(...v)=>v,deleteField=()=>null,Timestamp={fromMillis:value=>({toMillis:()=>value})};
`;
// Stand-in visualViewport: identical to the real one until window.__keyboard(true) shrinks it.
const keyboardEmulation = () => {
  const target = new EventTarget();
  let open = false, offset = 0;
  const viewport = {
    get width() { return innerWidth; }, get height() { return open ? innerHeight - 320 : innerHeight; },
    get offsetTop() { return offset; }, get offsetLeft() { return 0; }, get pageTop() { return scrollY + offset; },
    get pageLeft() { return scrollX; }, get scale() { return 1; },
    addEventListener: (...a) => target.addEventListener(...a), removeEventListener: (...a) => target.removeEventListener(...a),
    dispatchEvent: event => target.dispatchEvent(event)
  };
  Object.defineProperty(window, "visualViewport", { configurable: true, get: () => viewport });
  window.__keyboard = (state, top = 0) => { open = state; offset = state ? top : 0; target.dispatchEvent(new Event("resize")); target.dispatchEvent(new Event("scroll")); };
};
// Geometry of the chat controls, relative to the area the user can actually see.
const measure = () => {
  const vv = window.visualViewport;
  const visibleTop = vv.offsetTop, visibleBottom = vv.offsetTop + vv.height;
  const result = { compact: document.body.classList.contains("sarah-chat-compact"), visibleTop, visibleBottom };
  const selectors = { home: "#chatHomeBtn", msgs: "#msgs", input: "#chatText", send: '#chatForm button[type="submit"]', more: "#chatForm .sarah-more-button", mic: "#btnMic", camera: "#btnChatCamera", emoji: "#btnStickers", attach: "#btnAttach" };
  for (const [name, selector] of Object.entries(selectors)) {
    const el = document.querySelector(selector);
    if (!el) { result[name] = null; continue; }
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const shown = style.display !== "none" && style.visibility !== "hidden" && box.width > 0 && box.height > 0;
    const hit = shown ? document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2) : null;
    result[name] = { shown, x: box.left, top: box.top, bottom: box.bottom, width: box.width, height: box.height,
      inside: box.top >= visibleTop - 1 && box.bottom <= visibleBottom + 1 && box.left >= -1 && box.right <= innerWidth + 1,
      reachable: Boolean(hit && (hit === el || el.contains(hit))) };
  }
  return result;
};
const check = (label, m, { compact, minMessages }) => {
  assert.equal(m.compact, compact, `${label}: compact thread header is ${m.compact ? "on" : "off"}`);
  for (const name of ["home", "input", "send", "more", "mic"]) {
    assert.ok(m[name]?.shown, `${label}: ${name} is shown`);
    assert.ok(m[name].inside, `${label}: ${name} (${Math.round(m[name].top)}..${Math.round(m[name].bottom)}) is inside the visible area ${m.visibleTop}..${m.visibleBottom}`);
    assert.ok(m[name].reachable, `${label}: nothing covers ${name}`);
  }
  assert.ok(m.home.width >= 48 && m.home.height >= 48, `${label}: Home is ${m.home.width}x${m.home.height}, needs 48x48`);
  assert.ok(m.send.width >= 48 && m.send.height >= 48, `${label}: Send is ${m.send.width}x${m.send.height}, needs 48x48`);
  for (const name of ["more", "mic", "camera", "emoji"]) {
    if (m[name]?.shown) assert.ok(m[name].width >= 44 && m[name].height >= 44, `${label}: ${name} is ${m[name].width}x${m[name].height}, needs 44x44`);
  }
  assert.ok(m.input.width >= 90, `${label}: message field is ${m.input.width}px wide, needs 90`);
  assert.ok(m.msgs.height >= minMessages, `${label}: message list is ${m.msgs.height}px tall, needs ${minMessages}`);
};
const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
const failures = [];
try {
  for (const width of [320, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 740 }, reducedMotion: "reduce", colorScheme: "light", serviceWorkers: "block", isMobile: true, hasTouch: true });
    await context.addInitScript(keyboardEmulation);
    await context.route("**/*", async route => {
      const url = route.request().url();
      if (url.startsWith("https://www.gstatic.com/firebasejs/")) await route.fulfill({ status: 200, contentType: "text/javascript", body: stub });
      else if (url.startsWith(origin)) await route.continue();
      else await route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const settle = () => page.waitForTimeout(150);
    try {
      await page.goto(`${origin}/?demo&nowelcome#chat`);
      await page.locator("#app").waitFor({ state: "visible" });
      await page.waitForFunction(() => location.hash === "#chat" && document.querySelector('[data-view="chat"]')?.getClientRects().length > 0);
      await page.waitForFunction(() => document.getElementById("loading")?.classList.contains("hidden"), null, { timeout: 8000 });
      const home = page.locator("#chatHomeBtn");
      await home.waitFor({ state: "visible" });
      assert.equal(await home.getAttribute("aria-label"), "Back to Home");

      const closed = await page.evaluate(measure);
      check(`${width}px keyboard closed`, closed, { compact: false, minMessages: 250 });
      assert.equal(closed.attach.shown, false, `${width}px: the paperclip is folded into ＋ on phones`);
      assert.equal(closed.camera.shown, true, `${width}px: the quick camera stays in the composer`);
      assert.equal(closed.emoji.shown, width > 370, `${width}px: the smiley is ${width > 370 ? "shown" : "folded into ＋"}`);

      await page.locator("#chatText").focus();
      await page.evaluate(() => window.__keyboard(true, 0));
      await settle();
      check(`${width}px keyboard open`, await page.evaluate(measure), { compact: true, minMessages: 150 });

      await page.evaluate(() => window.__keyboard(true, 120));
      await settle();
      check(`${width}px keyboard open, page scrolled`, await page.evaluate(measure), { compact: true, minMessages: 150 });

      await page.locator("#chatText").fill("Hello from the phone check");
      await page.locator('#chatForm button[type="submit"]').tap();
      await page.waitForFunction(() => document.getElementById("toast")?.classList.contains("show") && /nothing is saved/i.test(document.getElementById("toast").textContent), null, { timeout: 3000 });

      await page.evaluate(() => window.__keyboard(false));
      await settle();
      check(`${width}px keyboard dismissed`, await page.evaluate(measure), { compact: false, minMessages: 250 });

      await page.locator("#chatText").focus();
      await page.setViewportSize({ width, height: 420 });
      await settle();
      check(`${width}px keyboard open (layout resize)`, await page.evaluate(measure), { compact: true, minMessages: 150 });
      await page.setViewportSize({ width, height: 740 });
      await settle();
      check(`${width}px keyboard dismissed (layout resize)`, await page.evaluate(measure), { compact: false, minMessages: 250 });

      await home.click();
      await page.waitForFunction(() => location.hash === "#home" && document.querySelector('[data-view="home"]')?.getClientRects().length > 0, null, { timeout: 5000 });
      assert.equal(errors.length, 0, `${width}px: no page errors (${errors.join("; ")})`);
      console.log(`PASS ${width}px: Home ${Math.round(closed.home.width)}x${Math.round(closed.home.height)}, Send ${Math.round(closed.send.width)}x${Math.round(closed.send.height)}; composer visible with the keyboard closed, open, scrolled and dismissed; Home returns to #home`);
    } catch (error) {
      failures.push(`${width}px: ${error.message}`);
      await page.screenshot({ path: path.resolve(`.artifacts/web-ui/phone-chat-${width}-failure.png`) }).catch(() => {});
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
if (failures.length) { console.error(failures.join("\n")); process.exit(1); }
console.log("ALL PASSED: phone chat Home control and composer at 320px and 390px");
