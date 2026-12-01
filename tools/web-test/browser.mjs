import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Runs only against this checkout and inert Firebase adapters. Never signs in,
// reads a real family, or writes to the production project.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const root = path.resolve("web"), artifacts = path.resolve(process.env.WEB_UI_ARTIFACTS || ".artifacts/web-ui");
await mkdir(artifacts, { recursive: true });
const mime = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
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
  const forbidden = () => { globalThis.__firebaseTestWrites = (globalThis.__firebaseTestWrites || 0) + 1; throw new Error("Production writes are disabled in the UI fixture"); };
  export const initializeApp=()=>({}),getAuth=()=>({}),initializeFirestore=()=>({}),persistentLocalCache=()=>({}),persistentMultipleTabManager=()=>({});
  export class GoogleAuthProvider { setCustomParameters() {} }
  export const signInWithPopup=forbidden,signInWithRedirect=forbidden,signOut=forbidden,onAuthStateChanged=()=>()=>{};
  export const doc=(...p)=>({path:p}),collection=(...p)=>({path:p}),query=(...p)=>({path:p}),where=()=>({}),orderBy=()=>({}),limit=()=>({}),onSnapshot=()=>()=>{};
  export const getDoc=forbidden,getDocFromServer=forbidden,getDocsFromServer=forbidden,setDoc=forbidden,updateDoc=forbidden,deleteDoc=forbidden,writeBatch=forbidden,runTransaction=forbidden;
  export const serverTimestamp=()=>0,arrayUnion=(...v)=>v,arrayRemove=(...v)=>v,deleteField=()=>null,Timestamp={fromMillis:value=>({toMillis:()=>value})};
`;
const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
const context = await browser.newContext({ viewport: { width: 1440, height: 850 }, reducedMotion: "reduce", colorScheme: "light", serviceWorkers: "block" });
await context.route("**/*", async route => {
  const url = route.request().url();
  if (url.startsWith("https://www.gstatic.com/firebasejs/")) await route.fulfill({ status: 200, contentType: "text/javascript", body: stub });
  else if (url.startsWith(origin)) await route.continue();
  else await route.abort();
});
const page = await context.newPage(), errors = [], findings = [];
page.on("pageerror", error => errors.push(error.message));
async function waitForRoute(route, title = null) {
  await page.waitForFunction(({ route, title }) => {
    const recordType = route.startsWith("records/") ? route.slice(8) : null;
    const view = document.querySelector(`[data-view="${recordType ? "records" : route}"]`);
    return location.hash === `#${route}` && view?.getClientRects().length > 0 &&
      (title === null || document.querySelector("#title")?.textContent === title) &&
      (!recordType || document.querySelector("#recordsWorkspace")?.dataset.recordType === recordType);
  }, { route, title });
}
async function open(route) {
  await page.goto(`${origin}/?demo&nowelcome#${route}`);
  await page.locator("#app").waitFor({ state: "visible" });
  await page.locator("#loading").waitFor({ state: "hidden" });
  await waitForRoute(route);
}
async function noOverflow(label) {
  const dimensions = await page.evaluate(() => ({ viewport: innerWidth, page: document.documentElement.scrollWidth }));
  assert.ok(dimensions.page <= dimensions.viewport + 1, `${label}: horizontal page overflow ${JSON.stringify(dimensions)}`);
}
async function screenshot(name) { await page.screenshot({ path: path.join(artifacts, name + ".png"), fullPage: true }); }
async function expectAppearance(finish, theme, preference) {
  await page.waitForFunction(({ finish, theme, preference }) =>
    document.documentElement.dataset.luxury === finish &&
    document.documentElement.dataset.theme === theme &&
    document.querySelector('input[name="theme"]:checked')?.value === preference,
  { finish, theme, preference });
}
async function systemAppearance(colorScheme) {
  await page.emulateMedia({ colorScheme });
  // Flush the media-change listeners and paint before checking an unchanged manual finish.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
try {
  // A fresh browser defaults to Automatic, including a cold load on a dark OS.
  await page.emulateMedia({ colorScheme: "dark" });
  await open("settings");
  await expectAppearance("obsidian", "dark", "auto");
  await systemAppearance("light"); await expectAppearance("pearl", "light", "auto");
  await systemAppearance("dark"); await expectAppearance("obsidian", "dark", "auto");
  for (const [finish, theme, opposite, fallback] of [
    ["sapphire", "dark", "light", "pearl"],
    ["champagne", "light", "dark", "obsidian"]
  ]) {
    await page.locator(`.luxury-setting-choices [data-luxury-choice="${finish}"]`).click();
    await expectAppearance(finish, theme, theme);
    await systemAppearance(theme); await expectAppearance(finish, theme, theme);
    await systemAppearance(opposite); await expectAppearance(finish, theme, theme);
    await open("settings"); await expectAppearance(finish, theme, theme);
    await page.locator('input[name="theme"][value="auto"]').check();
    await expectAppearance(fallback, opposite, "auto");
    await systemAppearance(theme); await expectAppearance(finish, theme, "auto");
    await systemAppearance(opposite); await expectAppearance(fallback, opposite, "auto");
    // Automatic must retain the explicit finish across both OS changes and reloads.
    await open("settings"); await expectAppearance(fallback, opposite, "auto");
    await systemAppearance(theme); await expectAppearance(finish, theme, "auto");
  }
  // The original Light/Dark radios remain manual choices too.
  await page.locator('input[name="theme"][value="dark"]').check();
  await expectAppearance("obsidian", "dark", "dark");
  await systemAppearance("dark"); await systemAppearance("light");
  await expectAppearance("obsidian", "dark", "dark");
  await page.locator('input[name="theme"][value="light"]').check();
  await expectAppearance("pearl", "light", "light");
  await systemAppearance("dark"); await expectAppearance("pearl", "light", "light");
  await systemAppearance("light");
  await page.locator('input[name="theme"][value="auto"]').check();
  await expectAppearance("pearl", "light", "auto");
  findings.push({ check: "Automatic follows OS on cold load and live changes; explicit finishes survive OS roundtrips and reloads; manual choices stay fixed", passed: true });
  await open("home");
  // Signature Suite: every existing feature view receives the same design language.
  assert.equal(
    await page.locator('.view:not([data-view="home"]) .suite-masthead').count(),
    (await page.locator('.view:not([data-view="home"])').count()),
    "One premium masthead must exist for every app category"
  );
  assert.equal(await page.locator('.view[data-view="home"] .sarah-hero').count(), 1);
  await page.locator(".luxury-menu summary").click();
  await page.locator('.luxury-menu [data-luxury-choice="champagne"]').click();
  assert.equal(await page.locator("html").getAttribute("data-luxury"), "champagne");
  await page.locator(".luxury-menu summary").click();
  await page.locator('.luxury-menu [data-luxury-choice="sapphire"]').click();
  assert.equal(await page.locator("html").getAttribute("data-luxury"), "sapphire");
  await noOverflow("Sapphire signature shell");
  await page.keyboard.press("Control+k");
  await page.locator("#suiteCommandInput").waitFor({ state: "visible" });
  await page.locator("#suiteCommandInput").fill("health");
  await page.locator("#suiteCommandInput").press("Enter");
  await waitForRoute("health", "Health");
  assert.equal(await page.locator('.view[data-view="health"] .suite-masthead').isVisible(), true);
  await open("home");
  findings.push({ check: "All categories styled; theme switching and Ctrl+K navigation work", passed: true });
  assert.equal(await page.locator("#side .brand img").getAttribute("src"), "icon-192.png");
  assert.equal(await page.locator("#family").isVisible(), true);
  await noOverflow("Desktop Home"); await screenshot("desktop-home");
  await page.setViewportSize({ width: 1440, height: 620 });
  const brandBefore = await page.locator("#side .brand").boundingBox();
  const navBox = await page.locator("#sideNav").boundingBox();
  await page.mouse.move(navBox.x + navBox.width / 2, navBox.y + navBox.height / 2);
  await page.mouse.wheel(0, 1600);
  await page.waitForFunction(() => document.querySelector("#sideNav").scrollTop > 40);
  const brandAfter = await page.locator("#side .brand").boundingBox();
  assert.ok(Math.abs(brandBefore.y - brandAfter.y) < 1, "Logo/brand moved with the category list");
  findings.push({ check: "Mouse wheel scrolls categories while branding stays fixed", passed: true });
  await page.locator('#sideNav [data-tab="money"]').click();
  await waitForRoute("money", "Money");
  const headerBefore = await page.locator("header.top").boundingBox();
  await page.mouse.move(1050, 400); await page.mouse.wheel(0, 1700);
  await page.waitForFunction(() => scrollY > 100);
  const headerAfter = await page.locator("header.top").boundingBox();
  assert.ok(Math.abs(headerBefore.y - headerAfter.y) < 1, "Greeting/title/selectors moved on page scroll");
  for (const id of ["greet", "title", "space", "family"]) assert.equal(await page.locator("#" + id).isVisible(), true);
  findings.push({ check: "Greeting, Money title and both selectors remain fixed on scroll", passed: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("money"); await noOverflow("Desktop Money"); await screenshot("desktop-money");
  await open("apps");
  assert.equal(await page.locator("#recordDirectory .module-link").count(), 37);
  await page.locator("#appSearch").fill("loans");
  await page.locator('#recordDirectory a[href="#records/loan"]').click();
  await waitForRoute("records/loan", "Loans & EMIs");
  assert.equal(await page.locator("#title").textContent(), "Loans & EMIs");
  await page.locator('[data-record-action="add"]').first().click();
  await page.locator("#recDialog").waitFor({ state: "visible" });
  assert.equal(await page.locator('#recFields [data-k="principal"]').count(), 1);
  assert.equal(await page.locator('#recFields [data-k="tenureMonths"]').count(), 1);
  const dialog = await page.locator("#recDialog").evaluate(element => ({ width: element.clientWidth, content: element.scrollWidth }));
  assert.ok(dialog.content <= dialog.width + 1, "Loan form overflows its dialog");
  await screenshot("desktop-loan-editor");
  await page.locator('#recDialog button[value="cancel"]').click();
  await page.locator("#recDialog").waitFor({ state: "hidden" });
  await open("apps"); await screenshot("desktop-app-hub");
  await open("health"); await noOverflow("Desktop Health");
  const interval = page.locator("[data-interval-timer]");
  assert.equal(await interval.isVisible(), true, "HIIT timer must render on Health");
  await page.locator("[data-interval-preset]").selectOption("1");
  assert.equal(await page.locator("[data-interval-work]").inputValue(), "20");
  assert.equal(await page.locator("[data-interval-rest]").inputValue(), "10");
  assert.equal(await page.locator("[data-interval-rounds]").inputValue(), "8");
  await page.locator("[data-interval-form] button[type=submit]").click();
  await page.waitForFunction(() => document.querySelector("[data-interval-status]")?.textContent?.includes("Work · round 1 of 8"));
  await page.locator("#sideNav [data-tab=money]").click();
  await waitForRoute("money");
  assert.match(await page.locator("[data-interval-status]").textContent(), /paused/, "Leaving Health must pause its timer");
  await page.locator("#sideNav [data-tab=health]").click();
  await waitForRoute("health");
  assert.equal(await page.locator("[data-interval-resume]").isEnabled(), true);
  await page.locator("[data-interval-reset]").click();
  assert.equal(await page.locator("[data-interval-status]").textContent(), "Ready to train");
  await noOverflow("Desktop Health");
  findings.push({ check: "Offline HIIT presets, timer transitions, route pause and reset without Firebase writes", passed: true });
  await screenshot("desktop-health");
  await open("settings"); await noOverflow("Desktop Settings"); await screenshot("desktop-settings");
  await page.setViewportSize({ width: 390, height: 844 });
  await open("home"); await noOverflow("Mobile Home"); await screenshot("mobile-home");
  const mobileHeaderBefore = await page.locator("header.top").boundingBox();
  await page.mouse.move(200, 500); await page.mouse.wheel(0, 900);
  await page.waitForFunction(() => scrollY > 30);
  const mobileHeaderAfter = await page.locator("header.top").boundingBox();
  assert.ok(Math.abs(mobileHeaderBefore.y - mobileHeaderAfter.y) < 1, "Mobile page controls moved on scroll");
  assert.equal(await page.locator(".mobile-brand").isVisible(), true);
  assert.equal(await page.locator("#space").isVisible(), true);
  assert.equal(await page.locator("#family").isVisible(), true);
  await open("money"); await noOverflow("Mobile Money"); await screenshot("mobile-money");
  await open("records/card"); await page.locator('[data-record-action="add"]').first().click();
  await page.locator("#recDialog").waitFor({ state: "visible" });
  await noOverflow("Mobile card form"); await screenshot("mobile-card-editor");
  const mobileDialog = await page.locator("#recDialog").evaluate(element => ({ width: element.clientWidth, content: element.scrollWidth }));
  assert.ok(mobileDialog.content <= mobileDialog.width + 1, "Mobile editor overflows");
  await page.locator('#recDialog button[value="cancel"]').click();
  await page.locator("#recDialog").waitFor({ state: "hidden" });
  await open("apps"); await noOverflow("Mobile App Hub"); await screenshot("mobile-app-hub");
  await page.setViewportSize({ width: 320, height: 640 });
  await open("home"); await noOverflow("Narrow 320px Home");
  await open("health"); await noOverflow("Narrow 320px Health");
  const writes = await page.evaluate(() => globalThis.__firebaseTestWrites || 0);
  assert.equal(writes, 0, "Demo attempted a real Firebase operation");
  assert.deepEqual(errors, [], "Browser runtime errors");
  findings.push({ check: "37 discoverable modules, responsive dialogs and no horizontal overflow at 320px/390px/1440px", passed: true });
  await writeFile(path.join(artifacts, "results.json"), JSON.stringify({ findings, errors, productionWrites: writes }, null, 2));
  console.log("ALL PASSED: fixed brand, sticky controls, record routes, responsive forms and demo isolation.");
} finally {
  await writeFile(path.join(artifacts, "browser-errors.json"), JSON.stringify(errors, null, 2));
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
