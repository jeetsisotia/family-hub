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
let refusedServiceWorkerScripts = 0;
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    // The application catches registration failure. A fresh test origin never
    // receives its worker script, so it cannot install a worker or bypass the
    // inert network routes. Do not use Playwright's serviceWorkers:"block": its
    // injected per-frame script reads navigator.serviceWorker inside opaque
    // suggestion iframes and raises a SecurityError unrelated to the app.
    if (pathname === "/sw.js") {
      refusedServiceWorkerScripts++;
      response.writeHead(404, { "Content-Type": "text/javascript", "Cache-Control": "no-store" }).end("Service workers are unavailable in this UI fixture.");
      return;
    }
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
const context = await browser.newContext({ viewport: { width: 1440, height: 850 }, reducedMotion: "reduce", colorScheme: "light" });
const blockedNetwork = [], suggestionProbeRequests = [];
await context.route("**/*", async route => {
  const url = route.request().url(), parsed = new URL(url);
  if (parsed.hostname === "suggestion-probe.invalid" || parsed.pathname.startsWith("/__provider_probe__/")) {
    suggestionProbeRequests.push(url); await route.abort();
  } else if (parsed.origin === "https://www.gstatic.com" && /^\/firebasejs\/[^/]+\/firebase-(app|auth|firestore)\.js$/.test(parsed.pathname)) {
    await route.fulfill({ status: 200, contentType: "text/javascript", body: stub });
  } else if (parsed.origin === origin) await route.continue();
  else { blockedNetwork.push(url); await route.abort(); }
});
const page = await context.newPage(), errors = [], findings = [], layoutFailures = [];
let productionCalls = 0, navigationId = 0;
page.on("pageerror", error => errors.push(error.stack || error.message));
async function routeReady(route, title = null) {
  const view = route.startsWith("records/") ? "records" : route;
  await page.locator("#app").waitFor({ state: "visible" });
  assert.deepEqual(errors, [], "Application startup must finish before a route can be reviewed");
  await page.locator("#loading").waitFor({ state: "hidden" });
  await page.waitForFunction(({ route, view, title }) => {
    const section = document.querySelector(`section.view[data-view="${view}"]`);
    return location.hash === "#" + route && section && !section.classList.contains("hidden") &&
      (!route.startsWith("records/") || document.querySelector("#recordsWorkspace")?.dataset.recordType === route.slice(8)) &&
      (!title || document.querySelector("#title")?.textContent === title);
  }, { route, view, title });
  await page.locator(`section.view[data-view="${view}"]`).waitFor({ state: "visible" });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function topOfPage() {
  await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: "instant" }));
  await page.waitForFunction(() => scrollY === 0);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
}
async function open(route) {
  productionCalls += await page.evaluate(() => globalThis.__firebaseTestWrites || 0).catch(() => 0);
  // A changed hash alone is same-document navigation. Give each independent
  // scenario a fresh demo document so a previous modal or local draft cannot
  // conceal the target page. In-page route clicks are tested separately below.
  await page.goto(`${origin}/?demo&nowelcome&ui-case=${++navigationId}#${route}`);
  await routeReady(route);
  await topOfPage();
}
async function noOverflow(label) {
  const dimensions = await page.evaluate(() => {
    const viewport = innerWidth, width = document.documentElement.scrollWidth;
    const offenders = width > viewport + 1 ? [...document.querySelectorAll("#main *")].flatMap(element => {
      const rect = element.getBoundingClientRect();
      return rect.width && rect.right > viewport + 1 ? [{ element: element.tagName.toLowerCase() + (element.id ? "#" + element.id : ""),
        className: String(element.className || "").slice(0, 100), width: Math.round(rect.width), right: Math.round(rect.right),
        text: (element.textContent || "").trim().slice(0, 100) }] : [];
    }).sort((a, b) => b.right - a.right).slice(0, 25) : [];
    return { viewport, page: width, offenders };
  });
  if (dimensions.page > dimensions.viewport + 1) {
    layoutFailures.push({ label, ...dimensions });
    await screenshot("overflow-" + label.toLowerCase().replace(/[^a-z0-9]+/g, "-"));
  }
}
async function screenshot(name, { fullPage = true, fromTop = true } = {}) {
  if (fromTop) await topOfPage();
  await page.screenshot({ path: path.join(artifacts, name + ".png"), fullPage });
}
try {
  await open("home");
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
  await routeReady("money", "Money"); await topOfPage();
  const headerBefore = await page.locator("header.top").boundingBox();
  await page.mouse.move(1050, 400); await page.mouse.wheel(0, 1700);
  await page.waitForFunction(() => scrollY > 100);
  const headerAfter = await page.locator("header.top").boundingBox();
  assert.ok(Math.abs(headerBefore.y - headerAfter.y) < 1, "Greeting/title/selectors moved on page scroll");
  for (const id of ["greet", "title", "space", "family"]) assert.equal(await page.locator("#" + id).isVisible(), true);
  await screenshot("desktop-money-sticky-scrolled", { fullPage: false, fromTop: false });
  findings.push({ check: "Greeting, Money title and both selectors remain fixed on scroll", passed: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("money"); await noOverflow("Desktop Money"); await screenshot("desktop-money");
  await open("apps");
  assert.equal(await page.locator("#recordDirectory .module-link").count(), 37);
  await page.locator("#appSearch").fill("loans");
  await page.locator('#recordDirectory a[href="#records/loan"]').click();
  await routeReady("records/loan", "Loans & EMIs");
  assert.equal(await page.locator("#title").textContent(), "Loans & EMIs");
  await page.locator('[data-record-action="add"]').first().click();
  await page.locator("#recDialog").waitFor({ state: "visible" });
  assert.equal(await page.locator('#recFields [data-k="principal"]').count(), 1);
  assert.equal(await page.locator('#recFields [data-k="tenureMonths"]').count(), 1);
  const dialog = await page.locator("#recDialog").evaluate(element => ({ width: element.clientWidth, content: element.scrollWidth }));
  assert.ok(dialog.content <= dialog.width + 1, "Loan form overflows its dialog");
  await screenshot("desktop-loan-editor");
  await open("apps"); await screenshot("desktop-app-hub");
  await open("health"); await noOverflow("Desktop Health"); await screenshot("desktop-health");
  await open("settings"); await noOverflow("Desktop Settings"); await screenshot("desktop-settings");
  for (const route of ["plan", "tasks", "family", "together", "memories", "imports", "decisions", "learning", "insights", "tools", "studio", "services", "automations"]) {
    await open(route); await noOverflow(`Desktop ${route}`); await screenshot(`desktop-${route}`);
  }
  await open("plan");
  await page.locator('#plannerWorkspace [data-view="Week"]').click();
  assert.equal(await page.locator('#plannerWorkspace [data-view="Week"]').getAttribute("aria-pressed"), "true");
  await page.locator('#plannerWorkspace [data-p="add"]').click();
  await page.locator('#plannerWorkspace [data-p="dialog"]').waitFor({ state: "visible" });
  await noOverflow("Calendar editor"); await screenshot("desktop-calendar-editor");
  await open("tasks");
  assert.equal(await page.locator('#taskWorkspace [data-p="listLabel"]').isVisible(), false, "The shopping-list filter must be visually hidden in TASK mode");
  await page.locator('#taskWorkspace [data-kind="SHOPPING"]').click();
  assert.equal(await page.locator('#taskWorkspace [data-p="listLabel"]').isVisible(), true, "The shopping-list filter must be visible in SHOPPING mode");
  await page.locator('#taskWorkspace [data-p="add"]').click();
  assert.ok((await page.locator('#taskWorkspace [data-p="fields"]').textContent()).includes("Estimated price"));
  await noOverflow("Shopping editor"); await screenshot("desktop-shopping-editor");
  await open("learning");
  await page.locator("[data-life-reveal]").click();
  assert.equal(await page.locator('[data-life-grade="known"]').isVisible(), true);
  await open("memories");
  await page.locator('[data-memory="new"]').click();
  await page.locator('[data-memory="editor"]').waitFor({ state: "visible" });
  await noOverflow("Memory editor"); await screenshot("desktop-memory-editor");
  await open("tools");
  await page.locator('[data-u="expression"]').fill("(12+8)*3");
  assert.equal(await page.locator('[data-u="calcResult"]').textContent(), "60");
  await page.locator('[data-utility-tab="qr"]').click();
  await page.locator('[data-u="qrText"]').fill("SARAH AI preview · नमस्ते");
  await page.locator('[data-u="qrForm"] button[type="submit"]').click();
  assert.equal(await page.locator('[data-u="qrImage"] svg').count(), 1);
  await screenshot("desktop-qr-tool");
  await open("imports");
  const csv = "Date,Description,Debit,Credit\n01/12/2026,Sample groceries,250,\n";
  await page.locator('[data-i="file"]').setInputFiles({ name: "sample-statement.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.locator('[data-i="privacy"]').selectOption("family");
  await page.locator('[data-i="account"]').selectOption("item:a1");
  await page.locator('[data-i="rows"] tr').first().waitFor({ state: "visible" });
  assert.equal(await page.locator('[data-i="save"]').isDisabled(), true, "Import saved without explicit confirmation");
  await screenshot("desktop-import-review");

  // Exercise the mounted specialist panels with the application's own sample
  // records and real DOM events. No fixtures are inserted into application state.
  await open("health");
  const vital = page.locator("#vitalTrendsWorkspace");
  await page.waitForFunction(() => document.querySelectorAll('#vitalTrendsWorkspace [data-vital="series"] option').length === 2);
  await vital.locator('[data-vital="series"]').selectOption({ label: "Demo User · Blood pressure · mmHg · Only me" });
  assert.equal(await vital.locator("svg circle").count(), 6, "Three pressure readings must plot both measurements");
  assert.equal(await vital.locator("tbody tr").count(), 3);
  assert.match(await vital.locator('[data-vital="table"]').textContent(), /120\/80/);
  await vital.screenshot({ path: path.join(artifacts, "desktop-vital-trends.png") });
  await page.locator("#space").selectOption("family"); await routeReady("health");
  assert.equal(await vital.locator('[data-vital="series"] option').count(), 1);
  assert.match(await vital.locator('[data-vital="series"]').textContent(), /Priya.*Temperature/);
  assert.equal(await vital.locator("svg circle").count(), 1);
  assert.doesNotMatch(await vital.locator('[data-vital="table"]').textContent(), /120\/80/);
  await page.locator("#space").selectOption("all"); await routeReady("health");
  findings.push({ check: "Real vital history plots both pressure values and separates Family/Personal readings", passed: true });

  await open("money");
  await page.locator('details:has(> #balanceWorkspace) > summary').click();
  const balance = page.locator("#balanceWorkspace");
  await balance.locator('[data-b="account"]').selectOption("family:a1");
  await balance.locator('[data-b="actual"]').fill("250000");
  await balance.locator('[data-b="preview"]').click();
  await balance.locator('[data-b="review"]').waitFor({ state: "visible" });
  assert.match(await balance.locator('[data-b="details"]').textContent(), /\+₹520\.00 adjustment/, "Adjustment must use the native account balance, including income and card payments");
  assert.equal(await balance.locator('[data-b="save"]').isDisabled(), true, "Balance changes require explicit reviewed confirmation");
  await screenshot("desktop-balance-review");
  await balance.locator('[data-b="actual"]').fill("250001");
  assert.equal(await balance.locator('[data-b="review"]').isVisible(), false, "Editing the entered balance must invalidate its preview");
  await balance.locator('[data-b="preview"]').click(); await balance.locator('[data-b="confirm"]').check();
  assert.equal(await balance.locator('[data-b="save"]').isEnabled(), true);
  await balance.locator('[data-b="save"]').click();
  await page.waitForFunction(() => document.querySelector('#balanceWorkspace [data-b="status"]').textContent.includes("Demo: nothing is saved"));
  await balance.locator('[data-b="history"] > summary').click();
  await balance.locator('[data-balance-history]').filter({ hasText: "Salary" }).click();
  await page.locator("#txDialog").waitFor({ state: "visible" });
  assert.equal(await page.locator("#txTitle").inputValue(), "Salary"); await page.keyboard.press("Escape");
  findings.push({ check: "Bank-balance review computes the signed adjustment, invalidates stale previews and opens actual transaction history", passed: true });

  await open("settings");
  const providers = page.locator("#providerWorkspace"), dummyKey = "browser-fixture-not-a-real-api-key";
  assert.equal(await providers.locator('[data-p="editor"] option').count(), 3);
  assert.equal(await providers.locator('[data-p="key"]').getAttribute("type"), "password");
  assert.match(await providers.locator('[data-p="storage"]').textContent(), /encrypted browser vault/);
  // This inert demo tests only a memory credential. The separate account fixture
  // exercises explicit Gemini saving/restoration in native encrypted storage.
  await providers.locator('[data-p="editor"]').selectOption("groq");
  assert.equal(await providers.locator('[data-p="consent-chat"]').isChecked(), false);
  await providers.locator('[data-p="key"]').fill(dummyKey);
  await providers.locator('[data-p="freeTierConfirmed"]').check();
  await providers.locator('[data-p="saveKey"]').click();
  await page.waitForFunction(() => document.querySelector('#providerWorkspace [data-p="connection"]').textContent.includes("Groq key is confirmed"));
  assert.equal(await providers.locator('[data-p="key"]').inputValue(), "");
  await providers.locator('[data-p="consent-chat"]').check();
  assert.equal(await providers.locator('[data-p="consent-webSearch"]').isDisabled(), true);
  await providers.locator('[data-p="saveSettings"]').click();
  assert.match(await providers.locator('[data-p="summary"]').textContent(), /Permission: chat/);
  assert.equal(await page.evaluate(secret => [localStorage, sessionStorage].some(storage => Object.keys(storage).some(key => `${key} ${storage.getItem(key)}`.includes(secret))), dummyKey), false, "Session provider key leaked into persistent browser storage");
  assert.doesNotMatch(await providers.textContent(), /browser-fixture-not-a-real-api-key/);
  await providers.locator('[data-p="model"]').fill("paid-custom-model");
  await providers.locator('[data-p="saveSettings"]').click();
  assert.match(await providers.locator('[data-p="status"]').textContent(), /disabled in free-only mode/);
  await providers.locator('[data-p="editor"]').selectOption("gemini");
  assert.equal(await providers.locator('[data-p="consent-webSearch"]').isDisabled(), true);
  await screenshot("desktop-provider-settings");
  productionCalls += await page.evaluate(() => globalThis.__firebaseTestWrites || 0);
  await page.reload(); await routeReady("settings"); await topOfPage();
  await providers.locator('[data-p="editor"]').selectOption("groq");
  assert.match(await providers.locator('[data-p="connection"]').textContent(), /No Groq key/);
  assert.equal(await providers.locator('[data-p="consent-chat"]').isChecked(), false);
  assert.equal(await providers.locator('[data-p="freeTierConfirmed"]').isChecked(), false);
  findings.push({ check: "Three free-provider settings enforce explicit confirmation and model/search restrictions; session keys and consent clear on reload without network requests", passed: true });

  await open("studio");
  const studio = page.locator("#knowledgeWorkspace");
  await studio.locator('[data-k="captureTitle"]').fill("A useful preview note");
  await studio.locator('[data-k="captureText"]').fill('https://example.com/article\nKeep this note <img src="https://suggestion-probe.invalid/capture">');
  await studio.locator('[data-k="captureAdd"]').click();
  assert.equal(await studio.locator("[data-capture-save]").count(), 1);
  assert.equal(await studio.locator('[data-k="captures"] img').count(), 0);
  assert.equal(await studio.locator('[data-k="captures"] a').getAttribute("href"), "https://example.com/article");
  await studio.locator("[data-capture-save]").click();
  await page.waitForFunction(() => document.querySelector('#knowledgeWorkspace [data-k="status"]').textContent.includes("Demo: nothing is saved"));
  await page.locator("#space").selectOption("personal"); await routeReady("studio");
  assert.equal(await studio.locator("[data-capture-save]").count(), 0, "A new space must not retain the old capture draft");
  await page.locator("#space").selectOption("all"); await routeReady("studio");
  await studio.locator('[data-k="topic"]').fill("How can I organize useful research notes?");
  assert.equal(await studio.locator('[data-k="webSearch"]').isDisabled(), true); await studio.locator('[data-k="researchRun"]').click();
  await studio.locator('[data-k="result"]').waitFor({ state: "visible" });
  assert.match(await studio.locator('[data-k="researchMeta"]').textContent(), /Preview · no provider contacted.*no web search reported/);
  assert.equal(await studio.locator('[data-k="sources"] a').count(), 0);
  await studio.locator('[data-k="researchSave"]').click();
  await page.waitForFunction(() => document.querySelector('#knowledgeWorkspace [data-k="researchStatus"]').textContent.includes("Demo: nothing is saved"));
  await screenshot("desktop-studio-research");
  findings.push({ check: "Capture/research uses the real studio flow, escapes pasted markup, clears scope-bound drafts and makes no provider/Firebase request in preview", passed: true });

  // Real-browser boundary test: feed hostile provider metadata to the actual
  // shipped helper in the studio's real suggestion container. The template,
  // DOM sanitizer, sandboxed iframe and CSP run unchanged in Chromium.
  const sanitized = await page.evaluate(async probeOrigin => {
    const helper = await import("./provider-suggestions.mjs"), target = document.querySelector('#knowledgeWorkspace [data-k="suggestions"]');
    globalThis.__suggestionScriptRan = false;
    const html = `<style>.google-chip{padding:10px;border:1px solid #666;border-radius:8px}body{--suggestion-fixture:isolated}</style>
      <style>@import url("https://suggestion-probe.invalid/import.css");</style>
      <div class="google-chip" onclick="globalThis.__suggestionScriptRan=true"><strong>Google Search</strong>
      <a href="https://www.google.com/search?q=research+notes" onclick="globalThis.__suggestionScriptRan=true">Research notes</a>
      <a href="javascript:globalThis.__suggestionScriptRan=true">Unsafe action</a><a href="https://google.com.evil.example/search?q=leak">Impostor</a></div>
      <script>globalThis.__suggestionScriptRan=true;fetch("${probeOrigin}/__provider_probe__/script")</script>
      <img src="${probeOrigin}/__provider_probe__/image" onerror="globalThis.__suggestionScriptRan=true">
      <iframe src="https://suggestion-probe.invalid/frame"></iframe><link rel="stylesheet" href="${probeOrigin}/__provider_probe__/style">
      <meta http-equiv="refresh" content="0;url=https://suggestion-probe.invalid/refresh"><base href="https://suggestion-probe.invalid/">
      <form action="https://suggestion-probe.invalid/post"><input autofocus onfocus="globalThis.__suggestionScriptRan=true"><button>Submit</button></form>
      <div style="background-image:url(https://suggestion-probe.invalid/css)">No resource CSS</div>
      <svg viewBox="0 0 24 24"><path d="M2 2 L20 20" stroke="#333"></path><image href="https://suggestion-probe.invalid/svg"></image><animate attributeName="href" values="javascript:bad()"></animate></svg>`;
    const safe = helper.sanitizeProviderSuggestions(html);
    const result = helper.renderProviderSuggestions(target, { html, queries: ["research notes"] });
    globalThis.__suggestionFixture = result;
    return { supported: helper.providerSuggestionsSupported(), required: result.required, rendered: result.rendered, safe };
  }, origin);
  assert.equal(sanitized.supported, true); assert.equal(sanitized.required, true); assert.equal(sanitized.rendered, true);
  assert.doesNotMatch(sanitized.safe, /<script|<img|<iframe|<link|<meta|<base|<form|<input|<button|<image|<animate|onclick=|onerror=|onfocus=|javascript:|suggestion-probe|google\.com\.evil|@import/i);
  const suggestionFrame = studio.locator('[data-k="suggestions"] iframe');
  await suggestionFrame.scrollIntoViewIfNeeded();
  const suggestionContent = page.frameLocator('#knowledgeWorkspace [data-k="suggestions"] iframe');
  await suggestionContent.locator("a").waitFor({ state: "visible" });
  assert.equal(await suggestionContent.locator("a").count(), 1);
  assert.equal(await suggestionContent.locator("a").getAttribute("href"), "https://www.google.com/search?q=research+notes");
  assert.equal(await suggestionContent.locator("a").getAttribute("target"), "_blank");
  assert.equal(await suggestionContent.locator("a").getAttribute("rel"), "noopener noreferrer");
  assert.equal(await suggestionContent.locator("script,img,iframe,form,input,button,link,base,svg image,svg animate,[onclick],[onerror],[onfocus]").count(), 0);
  const sandbox = (await suggestionFrame.getAttribute("sandbox")).split(/\s+/);
  assert.ok(!sandbox.includes("allow-scripts") && !sandbox.includes("allow-same-origin"));
  assert.equal(await suggestionFrame.evaluate(frame => frame.contentDocument), null, "Suggestion frame must have an opaque origin");
  const csp = await suggestionContent.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
  for (const directive of ["default-src 'none'", "img-src 'none'", "font-src 'none'", "base-uri 'none'", "form-action 'none'"]) assert.ok(csp.includes(directive), `Suggestion CSP lacks ${directive}`);
  assert.equal(await page.evaluate(() => globalThis.__suggestionScriptRan), false);
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue("--suggestion-fixture")), "", "Suggestion CSS escaped its sandbox");
  await suggestionFrame.screenshot({ path: path.join(artifacts, "provider-suggestion-security-fixture.png") });
  const withheld = await page.evaluate(async () => {
    globalThis.__suggestionFixture.destroy(); delete globalThis.__suggestionFixture;
    const { renderProviderSuggestions } = await import("./provider-suggestions.mjs");
    const result = renderProviderSuggestions(document.querySelector('#knowledgeWorkspace [data-k="suggestions"]'), { html: '<img src="https://suggestion-probe.invalid/rejected"><a href="javascript:alert(1)">Unsafe</a>' });
    return { required: result.required, rendered: result.rendered };
  });
  assert.deepEqual(withheld, { required: true, rendered: false }); assert.equal(await suggestionFrame.count(), 0);
  assert.deepEqual(suggestionProbeRequests, [], "Inert parsing or sanitized rendering attempted a hostile resource request");
  findings.push({ check: "Real Chromium suggestion parsing makes no resource requests, strips hostile HTML, isolates safe Google links with sandbox/CSP, and fails closed without safe suggestions", passed: true });

  await open("services");
  const services = page.locator("#servicesWorkspace");
  assert.equal(await services.locator("[data-service-link]").count(), 56);
  await services.locator('[data-service="search"]').fill("Uber");
  assert.equal(await services.locator("[data-service-link]").count(), 1);
  assert.equal(await services.locator("[data-service-link]").getAttribute("href"), "https://m.uber.com");
  await services.locator('[data-service="clear"]').click();
  await services.locator('[data-service="maps-destination"]').fill("India Gate, New Delhi");
  await services.locator('[data-service="mapsForm"] button').click();
  const maps = services.locator('[data-service-handoff="maps"]'), mapsUrl = new URL(await maps.getAttribute("href"));
  assert.equal(mapsUrl.origin, "https://www.google.com"); assert.equal(mapsUrl.searchParams.get("destination"), "India Gate, New Delhi"); assert.equal(mapsUrl.searchParams.size, 2);
  assert.equal(await maps.getAttribute("rel"), "noopener noreferrer");
  await services.locator('[data-service="jobs-keywords"]').fill("Data analyst"); await services.locator('[data-service="jobs-location"]').fill("Jaipur");
  await services.locator('[data-service="jobsForm"] button').click();
  const jobsUrl = new URL(await services.locator('[data-service-handoff="jobs"]').getAttribute("href"));
  assert.equal(jobsUrl.origin, "https://www.linkedin.com"); assert.equal(jobsUrl.searchParams.get("keywords"), "Data analyst"); assert.equal(jobsUrl.searchParams.get("location"), "Jaipur");
  await screenshot("desktop-service-handoffs");
  await page.locator("#space").selectOption("personal"); await routeReady("services");
  assert.equal(await services.locator("[data-service-handoff]").count(), 0); assert.equal(await services.locator('[data-service="maps-destination"]').inputValue(), "");
  await page.locator("#space").selectOption("all"); await routeReady("services");
  findings.push({ check: "All 56 website shortcuts are discoverable; reviewed handoffs contain only entered fields and clear on a space change without contacting external services", passed: true });

  await open("automations");
  const automations = page.locator("#automationWorkspace");
  assert.equal(await automations.locator("[data-automation-template]").count(), 7);
  await automations.locator('[data-automation-template="tpl_overdue"]').click();
  assert.equal(await automations.locator("[data-automation-approve]").count(), 1);
  assert.match(await automations.locator('[data-a="pending"]').textContent(), /Renew passport/);
  await automations.locator("[data-automation-approve]").click();
  assert.match(await automations.locator('[data-a="history"]').textContent(), /Notice shown in this tab/);
  await automations.locator('[data-a="newRule"]').click();
  await automations.locator('[data-a="name"]').fill("Follow up overdue tasks"); await automations.locator('[data-a="trigger"]').selectOption("OVERDUE");
  await automations.locator('[data-automation-type][value="TASK"]').check(); await automations.locator('[data-a="act"]').selectOption("CREATE_REMINDER");
  await automations.locator('[data-a="ruleForm"] button[type="submit"]').click();
  assert.equal(await automations.locator("[data-automation-approve]").count(), 1);
  assert.match(await automations.locator('[data-a="pending"]').textContent(), /destination: Personal/);
  await automations.locator('[data-a="pause"]').click(); assert.equal(await automations.locator("[data-automation-approve]").isDisabled(), true);
  await automations.locator('[data-a="pause"]').click();
  await screenshot("desktop-automation-approval");
  await automations.locator("[data-automation-approve]").click();
  await page.waitForFunction(() => document.querySelector('#automationWorkspace [data-a="status"]').textContent.includes("Demo: nothing is saved"));
  await automations.locator('[data-automation-template="tpl_docs"]').click(); assert.equal(await automations.locator("[data-automation-approve]").count(), 1);
  await page.locator("#space").selectOption("personal"); await routeReady("automations");
  assert.equal(await automations.locator("[data-automation-approve]").count(), 0); assert.equal(await automations.locator("[data-automation-edit]").count(), 0);
  await page.locator("#space").selectOption("all"); await routeReady("automations");
  findings.push({ check: "Native automation templates and custom rules queue explicit approvals, pause safely, keep notices local, guard preview writes and clear across spaces", passed: true });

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
  await screenshot("mobile-sticky-controls-scrolled", { fullPage: false, fromTop: false });
  await open("money"); await noOverflow("Mobile Money"); await screenshot("mobile-money");
  await open("records/card"); await page.locator('[data-record-action="add"]').first().click();
  await noOverflow("Mobile card form"); await screenshot("mobile-card-editor");
  const mobileDialog = await page.locator("#recDialog").evaluate(element => ({ width: element.clientWidth, content: element.scrollWidth }));
  assert.ok(mobileDialog.content <= mobileDialog.width + 1, "Mobile editor overflows");
  await open("apps"); await noOverflow("Mobile App Hub"); await screenshot("mobile-app-hub");
  for (const route of ["studio", "services", "automations"]) { await open(route); await noOverflow(`Mobile ${route}`); await screenshot(`mobile-${route}`); }
  await page.setViewportSize({ width: 320, height: 640 });
  for (const route of ["home", "money", "insights", "health", "plan", "tasks", "family", "together", "imports", "memories", "decisions", "learning", "tools", "studio", "services", "automations", "chat", "ai", "docs", "notes", "products", "trips", "settings"]) {
    await open(route); await noOverflow(`Narrow 320px ${route}`);
  }
  await page.setViewportSize({ width: 1440, height: 850 });
  await open("home"); await page.evaluate(() => { localStorage.setItem("fh_theme", "dark"); });
  await open("home"); await screenshot("dark-home");
  await open("plan"); await screenshot("dark-calendar");
  const writes = productionCalls + await page.evaluate(() => globalThis.__firebaseTestWrites || 0);
  assert.equal(writes, 0, "Demo attempted a real Firebase operation");
  const serviceWorkerRegistrations = await page.evaluate(async () => "serviceWorker" in navigator ? (await navigator.serviceWorker.getRegistrations()).map(registration => registration.scope) : []);
  assert.deepEqual(serviceWorkerRegistrations, [], "A service worker must not control the inert browser fixture");
  assert.ok(refusedServiceWorkerScripts > 0, "The fixture must reject the application's real service-worker registration attempt");
  assert.deepEqual(suggestionProbeRequests, [], "A hostile provider suggestion attempted a resource request");
  assert.deepEqual(blockedNetwork, [], "Preview unexpectedly attempted an external network request");
  assert.deepEqual(errors, [], "Browser runtime errors");
  assert.deepEqual(layoutFailures, [], "Every reviewed viewport must fit without horizontal page overflow");
  findings.push({ check: "37 discoverable modules, responsive dialogs and no horizontal overflow at 320px/390px/1440px", passed: true });
  await writeFile(path.join(artifacts, "results.json"), JSON.stringify({ findings, errors, productionWrites: writes, blockedNetwork, suggestionProbeRequests, serviceWorkerRegistrations, refusedServiceWorkerScripts }, null, 2));
  console.log("ALL PASSED: fixed branding, sticky controls, native workflows, safe provider suggestions, responsive routes and demo isolation.");
} catch (error) {
  await screenshot("failure", { fullPage: false, fromTop: false });
  await writeFile(path.join(artifacts, "failure.json"), JSON.stringify({ message: error.message, route: page.url(), viewport: page.viewportSize(), blockedNetwork, suggestionProbeRequests, layoutFailures }, null, 2));
  throw error;
} finally {
  await writeFile(path.join(artifacts, "browser-errors.json"), JSON.stringify(errors, null, 2));
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
