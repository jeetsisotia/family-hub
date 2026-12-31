// Food by barcode on the web: the real form with a stand-in for Open Food Facts. Nothing is asked before the tap, only the
// number is sent, the form is filled in without overwriting what the person typed, and a wrong amount cannot be saved.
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
  await Promise.all([1280, 390].map(async width => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: "reduce", serviceWorkers: "block" });
    const asked = []; let answer = "ok";
    await context.route("**/*", async route => {
      const request = route.request(), url = request.url();
      if (url.startsWith("https://www.gstatic.com/firebasejs/")) return route.fulfill({ status: 200, contentType: "text/javascript", body: stub });
      if (url.startsWith(origin)) return route.continue();
      if (!url.startsWith("https://world.openfoodfacts.org/")) return route.abort();
      asked.push({ url, headers: request.headers() });
      if (answer === "down") return route.abort();
      const headers = { "Access-Control-Allow-Origin": "*" };
      if (answer === "unknown") return route.fulfill({ status: 404, headers, contentType: "application/json", body: '{"status":0}' });
      return route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify({ product: { product_name: "Nutella <b>x</b>", brands: "Ferrero, Other", serving_size: "15 g", nutriments: { "energy-kcal_100g": 539 } } }) });
    });
    const page = await context.newPage(), errors = []; page.on("pageerror", e => errors.push(e.message));
    await page.goto(`${origin}/?demo&nowelcome#health`);
    const at = key => page.locator(`#recFields [data-k="${key}"]`), says = page.locator("#foodSays");
    await page.locator('[data-health-tab="food"]').click();
    await page.locator('[data-health-view="food"]').getByRole("button", { name: "Add food" }).click();
    await page.locator("#recDialog").waitFor({ state: "visible" });
    await page.locator("#recFields summary").click();
    await page.fill("#foodCode", "3017620422004"); await page.click("#foodLook");
    assert.match(await says.innerText(), /not a complete barcode/); assert.equal(asked.length, 0, "a wrong number asks for nothing");
    await page.fill("#foodCode", "B08VTCXVQY"); await page.click("#foodLook");
    assert.match(await says.innerText(), /B08VTCXVQY is the shop's own label/); assert.equal(asked.length, 0, "a shop label is not sent");
    answer = "down"; await page.fill("#foodCode", "3017620422003"); await page.press("#foodCode", "Enter");
    await page.waitForFunction(() => /Could not reach/.test(document.querySelector("#foodSays").textContent));
    assert.equal(await page.locator("#recDialog").isVisible(), true, "Enter looks up, it does not save");
    answer = "unknown"; await page.click("#foodLook"); await page.waitForFunction(() => /does not know/.test(document.querySelector("#foodSays").textContent));
    assert.equal(await at("title").inputValue(), "");
    answer = "ok"; await page.click("#foodLook"); await page.locator("#foodAmount").waitFor({ state: "visible" });
    assert.equal(await page.locator("#foodSays b").count(), 0, "text from the database is shown as text");
    assert.equal(await at("title").inputValue(), "Nutella <b>x</b> (Ferrero)"); assert.equal(await at("kcal").inputValue(), "");
    await page.fill("#foodAmount", "200");
    assert.equal(await at("kcal").inputValue(), "1078"); assert.equal(await at("notes").inputValue(), "200 g or ml. Barcode 3017620422003, data from Open Food Facts.");
    // A wrong amount stops Save and is shown, also from a closed box.
    await page.fill("#foodAmount", "9999"); assert.equal(await at("kcal").inputValue(), "");
    await page.locator("#recFields summary").click(); await page.click("#recSave");
    assert.equal(await page.locator("#recDialog").isVisible(), true); assert.equal(await page.locator("#recFields details").evaluate(e => e.open), true);
    // What the person typed is kept.
    await at("kcal").fill("300"); await at("notes").fill("mine"); await page.fill("#foodAmount", "50");
    assert.equal(await at("kcal").inputValue(), "300"); assert.equal(await at("notes").inputValue(), "mine");
    assert.equal(asked.length, 3);
    for (const a of asked) {
      assert.equal(a.url, "https://world.openfoodfacts.org/api/v2/product/3017620422003.json?fields=product_name,brands,serving_size,nutriments");
      assert.ok(!a.headers.cookie && !a.headers.referer && !a.headers.authorization, "no cookie, address of this page or sign-in");
    }
    const size = await page.locator("#recDialog").evaluate(e => ({ width: e.clientWidth, content: e.scrollWidth })); assert.ok(size.content <= size.width + 1, `${width}px: no sideways scroll`);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/food-${width}.png` });
    await page.click("#recSave"); await page.locator("#recDialog").waitFor({ state: "hidden" });
    assert.deepEqual(errors, []); await context.close();
  }));
  console.log("browser-food-barcode: passed at 1280 and 390 px");
} finally { await browser.close(); server.close(); }
