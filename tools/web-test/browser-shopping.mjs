// Shopping (web parity, Dec 2026): items grouped by list with what is left and its estimated cost; quantity,
// price, category, buyer and Unavailable shown; the item editor opens read-only in demo.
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
    await page.goto(`${origin}/?demo&nowelcome#tasks`);
    await page.waitForFunction(() => document.querySelectorAll("#shopList [data-shop-edit]").length >= 2);
    const text = await page.locator("#shopList").innerText();
    assert.match(text, /Groceries · 1 to buy · about ₹132/i, `${width}px: Groceries summary with estimate`);
    assert.match(text, /Household · 0 to buy · 1 unavailable/i, `${width}px: unavailable counted separately`);
    assert.match(text, /Milk[\s\S]*2 L[\s\S]*Ravi/, `${width}px: quantity and buyer shown`);
    assert.match(await page.locator("#shopSummary").innerText(), /1 to buy · about ₹132/);
    await page.click('[data-shop-edit="t4"]');
    await page.waitForFunction(() => document.getElementById("shopDialog").open);
    assert.equal(await page.inputValue("#shopStatus"), "Unavailable");
    assert.equal(await page.inputValue("#shopQty"), "4");
    assert.equal(await page.isDisabled("#shopSave"), true, "demo cannot save");
    await page.keyboard.press("Escape");
    assert.equal(errors.length, 0, errors.join("; "));
    console.log(`PASS ${width}px: shopping lists, estimates and the item editor`);
    await context.close();
  }
} finally { await browser.close(); server.close(); }
console.log("ALL PASSED: shopping");
