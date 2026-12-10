// Appearance regression (owner, 4 Dec 2026): Follow phone (default), Light or Dark in Settings; page accents
// readable on the light background; the choice survives a reload. ?demo mode with inert Firebase adapters.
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
const contrast = (a, b) => {
  const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05);
};
const rgb = value => { const m = value.match(/[\d.]+/g).map(Number); return value.startsWith("color(srgb") ? m.slice(0, 3).map(v => Math.round(v * 255)) : m.slice(0, 3); };
const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
try {
  for (const scheme of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme, reducedMotion: "reduce", serviceWorkers: "block", isMobile: true });
    await context.route("**/*", async route => {
      const url = route.request().url();
      if (url.startsWith("https://www.gstatic.com/firebasejs/")) await route.fulfill({ status: 200, contentType: "text/javascript", body: stub });
      else if (url.startsWith(origin)) await route.continue();
      else await route.abort();
    });
    const page = await context.newPage();
    const errors = []; page.on("pageerror", e => errors.push(e.message));
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
    await page.goto(`${origin}/?demo&nowelcome#settings`);
    await page.waitForFunction(() => document.querySelector('[data-view="settings"]')?.getClientRects().length > 0);
    assert.equal(await theme(), scheme, `Follow phone: ${scheme} phone gives ${scheme} app`);
    assert.equal(await page.getAttribute('[data-appearance-choice="system"]', "aria-pressed"), "true");
    const other = scheme === "light" ? "dark" : "light";
    await page.click(`[data-appearance-choice="${other}"]`);
    assert.equal(await theme(), other, `choosing ${other} applies at once`);
    await page.reload();
    await page.waitForFunction(() => document.querySelector('[data-view="settings"]')?.getClientRects().length > 0);
    assert.equal(await theme(), other, `${other} survives a reload`);
    assert.equal(await page.getAttribute(`[data-appearance-choice="${other}"]`, "aria-pressed"), "true");
    await page.click('[data-appearance-choice="system"]');
    assert.equal(await theme(), scheme, "back to Follow phone");
    await page.click('[data-appearance-choice="light"]');
    for (const view of ["home", "money", "chat", "ai", "health", "settings"]) {
      await page.goto(`${origin}/?demo&nowelcome#${view}`);
      await page.waitForFunction(v => document.body.dataset.sarahPage && document.querySelector(`[data-view="${v}"]`)?.getClientRects().length > 0, view);
      const c = await page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, fg: getComputedStyle(document.body).color,
        accent: getComputedStyle(document.body).getPropertyValue("--page-accent").trim(), meta: document.querySelector('meta[name="theme-color"]').content }));
      assert.ok(contrast(rgb(c.fg), rgb(c.bg)) >= 7, `${view}: light text contrast`);
      const probe = await page.evaluate(a => { const s = document.createElement("span"); s.style.color = a; document.body.append(s); const v = getComputedStyle(s).color; s.remove(); return v; }, c.accent);
      assert.ok(contrast(rgb(probe), rgb(c.bg)) >= 4.5, `${view}: page accent ${c.accent} reads on the light background`);
      assert.deepEqual(rgb(c.bg), c.meta.slice(1).match(/.{2}/g).map(value => parseInt(value, 16)), `${view}: browser bar matches light`);
    }
    assert.equal(errors.length, 0, errors.join("; "));
    console.log(`PASS ${scheme} phone: follows the phone, Light and Dark apply and persist, accents readable in light`);
    await context.close();
  }
} finally { await browser.close(); server.close(); }
console.log("ALL PASSED: appearance choice");
