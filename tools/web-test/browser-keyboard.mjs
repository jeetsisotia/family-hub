// Keyboard navigation regression (4 Dec 2026): Tab reaches the skip link first, every focused control is
// visible with a focus ring, the phone bottom bar is reachable, and the app library opens from the keyboard,
// filters by typing, closes with Escape and returns focus. ?demo mode with inert Firebase adapters.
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
  export const signInWithPopup=forbidden,signInWithRedirect=forbidden,signOut=forbidden,onAuthStateChanged=()=>()=>{};
  export const doc=(...p)=>({path:p}),collection=(...p)=>({path:p}),query=(...p)=>({path:p}),where=()=>({}),orderBy=()=>({}),limit=()=>({}),onSnapshot=()=>()=>{};
  export const getDoc=forbidden,getDocFromServer=forbidden,getDocsFromServer=forbidden,setDoc=forbidden,updateDoc=forbidden,deleteDoc=forbidden,writeBatch=forbidden,runTransaction=forbidden;
  export const serverTimestamp=()=>0,arrayUnion=(...v)=>v,arrayRemove=(...v)=>v,deleteField=()=>null,Timestamp={fromMillis:value=>({toMillis:()=>value})};
`;
const focused = page => page.evaluate(() => {
  const e = document.activeElement;
  if (!e || e === document.body) return null;
  const s = getComputedStyle(e), r = e.getBoundingClientRect();
  return {
    label: (e.getAttribute("aria-label") || e.textContent || e.tagName).trim().slice(0, 40), cls: String(e.className || ""),
    ring: (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== "none"),
    visible: r.width > 0 && r.height > 0 && s.visibility !== "hidden" && !e.closest("[hidden],.hidden,[aria-hidden='true']"),
  };
});
const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] } : {}) });
try {
  for (const width of [1280, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce", serviceWorkers: "block" });
    await context.route("**/*", async route => {
      const url = route.request().url();
      if (url.startsWith("https://www.gstatic.com/firebasejs/")) await route.fulfill({ status: 200, contentType: "text/javascript", body: stub });
      else if (url.startsWith(origin)) await route.continue();
      else await route.abort();
    });
    const page = await context.newPage();
    const errors = []; page.on("pageerror", e => errors.push(e.message));
    await page.goto(`${origin}/?demo&nowelcome#home`);
    await page.waitForFunction(() => document.body.dataset.sarahPage && document.querySelector(".s2-global-more"));
    const stops = [];
    for (let i = 0; i < 70; i++) { await page.keyboard.press("Tab"); stops.push(await focused(page)); }
    assert.match(stops[0]?.cls || "", /sarah-skip-link/, `${width}px: the first Tab stop is the skip link`);
    for (const s of stops.filter(Boolean)) {
      assert.ok(s.visible, `${width}px: focus never lands on a hidden control (${s.label})`);
      assert.ok(s.ring, `${width}px: "${s.label}" shows a focus ring`);
    }
    if (width === 390) for (const tab of ["Home", "Money", "Chat", "More"])
      assert.ok(stops.some(s => s && /\bnav\b/.test(s.cls) && s.label === tab), `phone: bottom bar "${tab}" is reachable by Tab`);
    // App library: keyboard open, type to filter, Escape closes, focus returns to the opener.
    await page.focus(".s2-global-more");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.getElementById("s2Launcher")?.open);
    assert.ok(await page.evaluate(() => document.activeElement?.classList.contains("s2-launcher-search")), `${width}px: library focuses its search`);
    await page.keyboard.type("money");
    assert.ok(await page.evaluate(() => document.querySelectorAll(".s2-launcher-item:not(.hidden)").length >= 1), `${width}px: typing filters the library`);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.getElementById("s2Launcher").open);
    assert.ok(await page.evaluate(() => document.activeElement?.classList.contains("s2-global-more")), `${width}px: Escape returns focus to All apps`);
    assert.equal(errors.length, 0, errors.join("; "));
    console.log(`PASS ${width}px: ${stops.filter(Boolean).length} Tab stops visible with focus rings; app library works from the keyboard`);
    await context.close();
  }
} finally { await browser.close(); server.close(); }
console.log("ALL PASSED: keyboard navigation");
