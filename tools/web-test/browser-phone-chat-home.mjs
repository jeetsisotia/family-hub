// Phone-width regression for the persistent Home control in chat threads (handover Phase 1, item 2).
// Runs only against this checkout in ?demo mode with inert Firebase adapters. Never signs in or writes data.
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
const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
const failures = [];
try {
  for (const width of [320, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 740 }, reducedMotion: "reduce", colorScheme: "light", serviceWorkers: "block", isMobile: true, hasTouch: true });
    await context.route("**/*", async route => {
      const url = route.request().url();
      if (url.startsWith("https://www.gstatic.com/firebasejs/")) await route.fulfill({ status: 200, contentType: "text/javascript", body: stub });
      else if (url.startsWith(origin)) await route.continue();
      else await route.abort();
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    try {
      await page.goto(`${origin}/?demo&nowelcome#chat`);
      await page.locator("#app").waitFor({ state: "visible" });
      await page.waitForFunction(() => location.hash === "#chat" && document.querySelector('[data-view="chat"]')?.getClientRects().length > 0);
      const home = page.locator("#chatHomeBtn");
      await home.waitFor({ state: "visible" });
      const box = await home.boundingBox();
      assert.ok(box, `${width}px: Home control has a box`);
      assert.ok(box.width >= 48 && box.height >= 48, `${width}px: Home control is ${box.width}x${box.height}, needs at least 48x48`);
      assert.ok(box.x >= 0 && box.x + box.width <= width, `${width}px: Home control fits horizontally (${box.x}..${box.x + box.width})`);
      assert.equal(await home.getAttribute("aria-label"), "Back to Home");
      await home.click();
      await page.waitForFunction(() => location.hash === "#home" && document.querySelector('[data-view="home"]')?.getClientRects().length > 0, null, { timeout: 5000 });
      assert.equal(errors.length, 0, `${width}px: no page errors (${errors.join("; ")})`);
      console.log(`PASS ${width}px: Home control ${Math.round(box.width)}x${Math.round(box.height)}, click returns to #home`);
    } catch (error) {
      failures.push(`${width}px: ${error.message}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}
if (failures.length) { console.error(failures.join("\n")); process.exit(1); }
console.log("ALL PASSED: phone chat Home control at 320px and 390px");
