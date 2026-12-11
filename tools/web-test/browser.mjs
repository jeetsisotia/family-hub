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
const mime = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".gif": "image/gif", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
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
  export const signInWithPopup=forbidden,signInWithRedirect=forbidden,reauthenticateWithPopup=forbidden,signOut=forbidden,onAuthStateChanged=()=>()=>{};
  export const doc=(...p)=>({path:p}),collection=(...p)=>({path:p}),query=(...p)=>({path:p}),where=()=>({}),orderBy=()=>({}),limit=()=>({}),onSnapshot=()=>()=>{};
  export const getDoc=forbidden,getDocFromServer=forbidden,getDocsFromServer=forbidden,setDoc=forbidden,updateDoc=forbidden,deleteDoc=forbidden,writeBatch=forbidden,runTransaction=forbidden;
  export const serverTimestamp=()=>0,arrayUnion=(...v)=>v,arrayRemove=(...v)=>v,deleteField=()=>null,Timestamp={fromMillis:value=>({toMillis:()=>value})};
`;
const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
const context = await browser.newContext({ viewport: { width: 1440, height: 850 }, reducedMotion: "reduce", colorScheme: "light", serviceWorkers: "block" });
const gifFixtureUrl = "https://media.tenor.com/example/reaction.gif";
let gifPreviewRequests = 0;
await context.route("**/*", async route => {
  const url = route.request().url();
  if (url.startsWith("https://www.gstatic.com/firebasejs/")) await route.fulfill({ status: 200, contentType: "text/javascript", body: stub });
  else if (url === gifFixtureUrl) {
    gifPreviewRequests++;
    await route.fulfill({ path: path.join(root, "gifs/hello.gif"), contentType: "image/gif" });
  }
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
  const dimensions = await page.evaluate(() => {
    const viewport=innerWidth, width=document.documentElement.scrollWidth;
    const overflowing=width>viewport+1 ? [...document.querySelectorAll("body *")].filter(node=>{
      const rect=node.getBoundingClientRect();
      const style=getComputedStyle(node);
      return rect.width>0&&rect.right>viewport+1&&style.display!=="none"&&!node.closest("[hidden]");
    }).slice(0,12).map(node=>{
      const rect=node.getBoundingClientRect();
      return {tag:node.tagName,id:node.id,css:String(node.className?.baseVal||node.className||"").slice(0,95),
        right:Math.round(rect.right),width:Math.round(rect.width)};
    }) : [];
    return {viewport,page:width,overflowing};
  });
  assert.ok(dimensions.page<=dimensions.viewport+1,
    `${label}: horizontal page overflow ${JSON.stringify(dimensions)}`);
}
async function screenshot(name) { await page.screenshot({ path: path.join(artifacts, name + ".png"), fullPage: true }); }
async function viewportScreenshot(name) { await page.screenshot({ path: path.join(artifacts, name + ".png"), fullPage: false }); }
// Appearance follows the phone or browser unless Settings → Appearance fixes Light or Dark (4 Dec 2026).
// The old palette picker (luxury finishes) must not come back.
let expectedScheme = "dark";
async function expectFixedAppearance(pageName) {
  await page.waitForFunction(([pageName, scheme]) =>
    document.documentElement.dataset.luxury === (scheme === "dark" ? "black-gold" : "champagne") &&
    document.documentElement.dataset.theme === scheme &&
    document.body.dataset.sarahPage === pageName &&
    !document.querySelector("[data-luxury-choice], input[name=theme], .luxury-menu"),
  [pageName, expectedScheme]);
}
async function systemAppearance(colorScheme) {
  expectedScheme = colorScheme;
  await page.emulateMedia({ colorScheme });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
try {
  // New installations follow the system appearance.
  await page.emulateMedia({ colorScheme: "dark" });
  await open("settings");
  assert.equal(await page.locator("#syncHealthState").textContent(),"Preview only",
    "Demo must never claim a live connection");
  assert.ok((await page.locator("#syncHealthSummary").textContent()).includes("Nothing is saved"));
  assert.equal(await page.locator("#syncHealthSources li").count(),1);
  await noOverflow("Desktop Sync Center");
  await screenshot("desktop-sync-center");
  await open("home");
  const dock = page.locator("#smartDock");
  await dock.getByRole("button", { name: "Collapse" }).click();
  await page.reload();
  await waitForRoute("home");
  await dock.getByRole("button", { name: "Expand" }).waitFor({ state: "visible", timeout: 10000 }); // isVisible() does not wait; the dock renders after sign-in state settles
  await dock.getByRole("button", { name: "Expand" }).click();
  const firstDockCard = dock.locator(".smart-dock-card").first();
  const dockTitle = await firstDockCard.getByRole("link").textContent();
  await firstDockCard.getByRole("button", { name: "Pin", exact: true }).click();
  await firstDockCard.getByRole("button", { name: "Unpin" }).waitFor();
  await firstDockCard.getByRole("button", { name: "Dismiss" }).click();
  await dock.getByRole("link", { name: dockTitle }).waitFor({ state: "detached" });
  await dock.getByRole("button", { name: "Restore dismissed" }).click();
  await firstDockCard.getByRole("link", { name: dockTitle }).waitFor();
  findings.push({ check: "Smart Dock persists collapse and restores scoped pinned suggestions", passed: true });
  await page.locator("#sync").click();
  await waitForRoute("settings","Settings");
  assert.equal(await page.locator("#syncCenter").isVisible(),true,
    "Clicking header sync status must open its details");
  await expectFixedAppearance("settings");
  await systemAppearance("light");
  await expectFixedAppearance("settings");
  await systemAppearance("dark");
  await expectFixedAppearance("settings");
  await page.reload();
  await waitForRoute("settings", "Settings");
  await expectFixedAppearance("settings");
  await page.getByRole("searchbox", { name: "Search settings" }).fill("dark");
  assert.equal(await page.locator("#appearanceCard").isVisible(), true);
  assert.equal(await page.locator("#syncCenter").isVisible(), false);
  await page.locator("#settingsSearch").fill("accessibility");
  await page.locator("#openAppearance").click();
  await page.locator('[data-appearance-choice="light"]').click();
  expectedScheme = "light";
  await expectFixedAppearance("settings");
  await open("money");
  await expectFixedAppearance("money");
  const statement = page.locator(".finance-statement").first();
  const firstCycle = statement.locator("button[data-statement-date]").first();
  await firstCycle.waitFor();
  await firstCycle.focus();
  await page.keyboard.press("Enter");
  assert.equal(await firstCycle.getAttribute("aria-pressed"), "true");
  assert.equal(await statement.locator("ul.finance-list").isVisible(), true);
  assert.equal(await firstCycle.evaluate(button => button === document.activeElement), true);
  findings.push({ check: "Statement history chart opens its cycle's transactions with keyboard focus intact", passed: true });
  await page.locator('[data-match-account="family:a1"]').click();
  const match = page.getByRole("dialog", { name: "Review Finance entry" });
  assert.match(await match.locator('[data-f="dialogDescription"]').innerText(), /Issuer reported ₹1,20,000.*Save an adjustment/);
  await match.getByRole("button", { name: "Save adjustment" }).click();
  assert.match(await page.locator('#financeWorkspace [data-f="status"]').innerText(), /Demo: nothing is saved/);
  findings.push({ check: "Reported balances preview a scoped adjustment and the demo performs no writes", passed: true });
  await page.locator("#txReview > summary").click();
  await page.getByText("Transfers to reconcile (1)", { exact: true }).click();
  await page.getByRole("button", { name: /Move to savings/ }).click();
  const transactionReview = page.getByRole("dialog", { name: "Edit transaction" });
  assert.equal(await transactionReview.locator("#txTransferFrom").inputValue(), "a1");
  await transactionReview.getByLabel("To account").selectOption("a2");
  await transactionReview.getByRole("button", { name: "Save transfer accounts" }).click();
  assert.match(await transactionReview.locator("#txTransferStatus").innerText(), /Demo: nothing is saved/);
  await transactionReview.getByRole("button", { name: "Cancel" }).click();
  await page.getByText("Possible duplicates (2)", { exact: true }).click();
  await page.getByRole("button", { name: /Cinema tickets ·/ }).click();
  await transactionReview.getByLabel("Possible duplicate to remove").selectOption({ index: 1 });
  await transactionReview.getByRole("button", { name: "Review duplicate removal" }).click();
  await transactionReview.getByRole("button", { name: "Confirm removal" }).click();
  assert.match(await transactionReview.locator("#txDuplicateStatus").innerText(), /Demo: nothing is saved/);
  await transactionReview.getByRole("button", { name: "Cancel" }).click();
  const savedFinanceSpace = await page.locator("#space").inputValue();
  await page.locator("#space").selectOption("personal");
  await page.locator("#txReviewGroups").getByText("No transactions to review in this space.").waitFor();
  assert.equal(await page.evaluate(() => globalThis.__firebaseTestWrites || 0), 0);
  await page.locator("#space").selectOption(savedFinanceSpace);
  findings.push({ check: "Finance review confirms transfers and duplicates within the selected space", passed: true });
  const receipt = await page.evaluate(async () => {
    const { loadReceipt, receiptKey, removeReceipt, saveReceipt } = await import("./transaction-receipt.mjs");
    const old = receiptKey("alice", "family", false, "same-id"), other = receiptKey("bob", "family", false, "same-id");
    const personal = receiptKey("alice", "family", true, "same-id");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 3;
    canvas.getContext("2d").fillRect(0, 0, 3, 3);
    const png = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    const file = new File([png], "receipt.png", { type: "image/png" });
    await saveReceipt(old, file, () => true);
    const loaded = await loadReceipt(old);
    let blocked = false;
    try { await saveReceipt(personal, file, () => false); } catch { blocked = true; }
    const isolated = !await loadReceipt(other) && !await loadReceipt(personal);
    await removeReceipt(old, () => true);
    return { type: loaded.type, isolated, blocked, removed: !await loadReceipt(old) };
  });
  assert.deepEqual(receipt, { type: "image/jpeg", isolated: true, blocked: true, removed: true });
  findings.push({ check: "Local receipts stay in their transaction and account and can be removed", passed: true });
  await page.reload();
  await waitForRoute("money", "Money");
  await expectFixedAppearance("money");
  await open("settings");
  await page.locator('[data-appearance-choice="dark"]').click();
  await systemAppearance("light");
  expectedScheme = "dark";
  await expectFixedAppearance("settings");
  await page.locator("#briefTime").fill("08:45");
  await page.locator("#briefTime").dispatchEvent("change");
  await page.reload();
  await waitForRoute("settings", "Settings");
  assert.equal(await page.locator("#briefTime").inputValue(), "08:45");
  await expectFixedAppearance("settings");
  await page.locator('[data-appearance-choice="system"]').click();
  expectedScheme = "light";
  await expectFixedAppearance("settings");
  await systemAppearance("dark");
  await expectFixedAppearance("settings");
  findings.push({ check: "Searchable Appearance, immediate Light/Dark/System and persistent brief time", passed: true });
  await open("today");
  assert.equal(await page.locator("#todayCards .today-item").count(), 4);
  await expectFixedAppearance("today");
  await noOverflow("Today desktop");
  await screenshot("desktop-today");
  await open("inbox");
  assert.equal(await page.locator("#inboxCards .today-item").count(), 4);
  assert.ok(await page.locator("#inboxItems li").count() >= 1);
  await noOverflow("Family Inbox desktop");
  await screenshot("desktop-family-inbox");
  await open("home");
  assert.equal(await page.locator("#homeTodayCards .today-item").count(), 4);
  assert.equal(await page.locator("#sideNav .nav[data-tab='money'] svg.sarah-glyph").count(), 1);
  // Every data view uses one unified product interface. No old competing hero is visible.
  assert.equal(await page.locator("body.sarah-v2 #s2GlobalNav").count(), 1);
  assert.deepEqual(await page.locator(".s2-global-links button").allTextContents(), ["Home", "Explore", "SARAH", "You"]);
  assert.equal(await page.locator(".s2-global-chat").isVisible(), true);
  assert.equal(await page.locator(".s2-category-hero").count(), 23,
    "Every workspace has a compact section header");
  assert.equal(await page.locator('.view[data-view="home"] .sarah-hero').isVisible(), false);
  assert.equal(await page.locator(".sarah-cinema").count(), 0, "Old stock-photo banners must be removed");
  await expectFixedAppearance("home");
  await noOverflow("Fixed signature shell");
  await page.keyboard.press("Control+k");
  await page.locator("#suiteCommandInput").waitFor({ state: "visible" });
  await page.locator("#suiteCommandInput").fill("health");
  await page.locator("#suiteCommandInput").press("Enter");
  await waitForRoute("health", "Health");
  assert.equal(await page.locator('.view[data-view="health"] .s2-category-hero').isVisible(), true);
  await open("home");
  assert.equal(await page.locator(".product-launchpad .product-app").count(), 8, "Home should offer eight clickable app icons");
  assert.equal(await page.locator(".product-actionbar .product-action").count(), 5, "Quick dock should expose five functional actions");
  const heroHeight = (await page.locator("#s2HomeHero").boundingBox()).height;
  assert.ok(heroHeight <= 180,
    "Desktop home should leave room for app shortcuts");
  await page.locator('.product-app[aria-label="Open Money"]').click();
  await waitForRoute("money", "Money");
  assert.ok((await page.locator('.view[data-view="money"] .s2-category-hero').boundingBox()).height < 200,
    "Money controls should follow a compact header");
  await open("home");
  findings.push({ check: "All categories styled; fixed page identity, launcher, quick dock and Ctrl+K navigation work", passed: true });
  assert.equal(await page.locator("#side .brand img").getAttribute("src"), "icon-192.png");
  assert.equal(await page.locator("#family").isVisible(), true);
  await expectFixedAppearance("home");
  const homeLogo = await page.locator(".s2-brand-icon").evaluate(n => getComputedStyle(n).filter);
  await open("health");
  await expectFixedAppearance("health");
  const healthLogo = await page.locator(".s2-brand-icon").evaluate(n => getComputedStyle(n).filter);
  assert.notEqual(homeLogo, healthLogo, "Original circuit-S should adopt each page accent");
  await open("home");
  assert.equal(await page.locator(".product-app[data-app]").count(),8);
  assert.equal(await page.locator("#s2Story").count(),0);
  assert.equal(await page.locator("#sarahUniverse").count(),0,"Retired orbit scene must not load");
  assert.equal(await page.locator("#sarahScrollStory").count(),0,"Retired iPhone mockup must not load");
  assert.equal(await page.locator("#sarahVoiceWelcome").count(),1,"A voice welcome toggle should be accessible");
  assert.equal(await page.locator("#sarahVoiceWelcome").getAttribute("aria-pressed"),"false");
  assert.equal(await page.locator("#main").count(),1,"Original main ID must remain available to app layout");
  assert.equal(await page.locator(".sarah-reading-progress").count(),1,"Page progress should be present");
  assert.equal(await page.locator(".sarah-skip-link").count(),1,"Keyboard skip link should be available");
  await page.locator(".sarah-skip-link").focus();
  await page.keyboard.press("Enter");
  assert.notEqual(new URL(page.url()).hash,"#main","Skip navigation must preserve existing app route");
  await page.getByRole("button", { name: "Arrange Home" }).click();
  const homeEditor = page.getByRole("dialog", { name: "Arrange Home" });
  await homeEditor.getByRole("button", { name: "Move Money up" }).click();
  await homeEditor.getByRole("checkbox", { name: "Today" }).uncheck();
  await homeEditor.getByRole("checkbox", { name: "Smart Dock" }).uncheck();
  await homeEditor.getByRole("button", { name: "Save", exact: true }).click();
  assert.equal(await page.locator("#homeToday").isVisible(), false);
  assert.equal(await page.locator("#smartDock").isVisible(), false);
  await page.locator("#home-shortcuts .product-launchpad").waitFor({ state: "visible" });
  assert.deepEqual(await page.locator("#homeWidgets > [data-home-widget]").evaluateAll(nodes => nodes.map(node => node.dataset.homeWidget)),
    ["calendar", "home_hub", "finance", "smart_dock", "assistant"]);
  await page.getByRole("button", { name: "Arrange Home" }).click();
  await homeEditor.getByRole("button", { name: "Reset layout" }).click();
  await homeEditor.getByRole("button", { name: "Save", exact: true }).click();
  assert.equal(await page.locator("#homeToday").isVisible(), true);
  await page.locator("#smartDock").waitFor({ state: "visible" });
  const spendMark = page.locator("#hCats [data-spend-category]").first();
  const spendCategory = await spendMark.getAttribute("data-spend-category");
  await spendMark.click();
  await waitForRoute("money");
  await page.waitForFunction(category => document.getElementById("txCategoryFilter").value === category, spendCategory);
  assert.ok(await page.locator("#txList li[data-id]").count() > 0);
  await page.goBack();
  await waitForRoute("home");
  await page.getByRole("link", { name: "Emergency contacts" }).click();
  await waitForRoute("records/emergency");
  assert.equal(new URL(page.url()).hash, "#records/emergency");
  await page.goBack();
  await waitForRoute("home");
  await noOverflow("Desktop Home");
  await viewportScreenshot("desktop-home-viewport");
  await screenshot("desktop-home");
  await page.setViewportSize({ width: 1440, height: 620 });
  // Global navigation replaces the old independently scrolling sidebar.
  const navBefore = await page.locator("#s2GlobalNav").boundingBox();
  await page.mouse.move(950,480); await page.mouse.wheel(0,1200);
  await page.waitForFunction(() => scrollY>100);
  const navAfter = await page.locator("#s2GlobalNav").boundingBox();
  assert.ok(Math.abs(navBefore.y-navAfter.y)<1,"Global navigation must remain fixed");
  await page.locator('.s2-global-link[data-sarah-route="apps"]').click();
  await waitForRoute("apps");
  await page.locator('#appDirectory a[href="#money"]').click();
  await waitForRoute("money", "Money");
  await page.goBack();
  await waitForRoute("apps");
  await open("money");
  const headerBefore = await page.locator("header.top").boundingBox();
  await page.mouse.move(1050, 400); await page.mouse.wheel(0, 1700);
  await page.waitForFunction(() => scrollY > 100);
  const headerAfter = await page.locator("header.top").boundingBox();
  assert.ok(Math.abs(headerBefore.y - headerAfter.y) < 1, "Greeting/title/selectors moved on page scroll");
  for (const id of ["greet", "title", "space", "family"]) assert.equal(await page.locator("#" + id).isVisible(), true);
  findings.push({ check: "Greeting, Money title and both selectors remain fixed on scroll", passed: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await open("money"); await noOverflow("Desktop Money");
  assert.equal(await page.locator("[data-gst-calculator]").isVisible(), true, "offline GST must appear on Money");
  await page.locator("[data-gst-amount]").fill("1000.00");
  await page.locator("[data-gst-rate]").fill("18");
  await page.locator("[data-gst-form] button[type=submit]").click();
  assert.ok((await page.locator("[data-gst-result]").textContent()).includes("1,180.00"), "GST total should be INR 1,180.00");
  await page.locator("[data-gst-amount]").fill("1180");
  await page.locator("[data-gst-mode]").selectOption("inclusive");
  await page.locator("[data-gst-form] button[type=submit]").click();
  assert.ok((await page.locator("[data-gst-result]").textContent()).includes("180.00"), "GST-inclusive should extract tax");
  await page.locator("#space").selectOption("all");
  await page.locator("#txMonth").selectOption("all");
  await page.locator("#txCategoryFilter").selectOption("");
  const refundedPurchase = page.locator("#txList li").filter({ has: page.getByText("Swiggy", { exact: true }) });
  assert.match(await refundedPurchase.locator(".amt").innerText(), /₹500/);
  assert.match(await refundedPurchase.locator(".amt").innerText(), /Original ₹640/);
  await refundedPurchase.getByText("Swiggy", { exact: true }).click();
  assert.match(await page.locator("#txRefundSummary").innerText(), /Net spending ₹500 after ₹140/);
  assert.equal(await page.locator("#txAmount").inputValue(), "640");
  const reconcile = page.locator("#txReconcile");
  await reconcile.locator("summary").click();
  await reconcile.getByRole("combobox", { name: "Purchase or refund credit" }).waitFor({ state: "visible" });
  assert.ok(await reconcile.getByRole("option").count() > 0);
  const renewal = reconcile.getByRole("combobox", { name: "Subscription and renewal date" });
  await renewal.selectOption("0");
  assert.match(await reconcile.locator("#txRenewalPreview").innerText(), /Scheduled ₹299.*existing ₹640.*category and refunds/);
  await reconcile.getByRole("button", { name: "Link existing payment" }).click();
  assert.match(await reconcile.locator("#txRenewalStatus").innerText(), /Demo: nothing is saved/);
  await page.locator("#txDialog").getByRole("button", { name: "Cancel", exact: true }).click();
  await screenshot("desktop-money");
  await open("apps");
  const recordLinks = page.locator('#appDirectory a[href^="#records/"]');
  assert.equal(await recordLinks.count(), 37);
  assert.equal(await page.locator('#appDirectory a[href="#records/vehicle"]').count(), 1);
  assert.equal(await page.locator("#appDirectory .app-category-card").count(), 8,
    "all eight workspaces should be navigable");
  assert.equal(await page.locator('#appDirectory a[href="#ai"]').count(), 1);
  assert.equal(await page.locator('#appDirectory a[href="#chat"]').count(), 1);
  assert.equal(await page.locator('#appDirectory a[href="#money"]').count(), 1);
  await open("ai");
  assert.equal(await page.locator("#agentHub").evaluate(node => node.open), false);
  await page.locator("#agentHub summary").click();
  await page.getByRole("searchbox", { name: "Search agents" }).waitFor();
  await page.locator("#taskCentre summary").click();
  await page.locator("#taskCentre").getByRole("link", { name: "Goals and projects", exact: true }).click();
  await waitForRoute("records/project", "Goals and projects");
  await page.locator('[data-record-action="add"]').first().click();
  const goalEditor = page.locator("#recDialog");
  await goalEditor.waitFor({ state: "visible" });
  assert.equal(await goalEditor.locator('[data-k="planKind"]').inputValue(), "Project");
  await goalEditor.locator('[data-k="planKind"]').selectOption("Goal");
  await goalEditor.getByRole("button", { name: "Cancel", exact: true }).click();
  await open("apps");
  const moreTools = page.locator(".app-category-card").filter({ has: page.getByRole("heading", { name: "Studio & Tools", exact: true }) }).locator("details");
  assert.equal(await moreTools.locator('a[href="#memories"]').isVisible(), false, "extra tools start collapsed");
  await moreTools.locator("summary").click();
  assert.equal(await moreTools.locator('a[href="#memories"]').isVisible(), true, "extra tools remain reachable");
  await moreTools.locator("summary").click();
  await page.locator("#appSearch").fill("tasks");
  assert.equal(await page.locator('#appDirectory a[href="#tasks"]').isVisible(), true, "search reveals collapsed tools");
  await page.locator("#appSearch").fill("");
  await noOverflow("Categorized desktop App Hub");
  await screenshot("desktop-organized-app-hub");

  for(const [query,route] of [["calendar","plan"],["messages","chat"],["wishlist","products"]]){
    await page.locator("#appSearch").fill(query);
    assert.equal(await page.locator('#appDirectory a[href="#'+route+'"]').isVisible(),true);
  }
  await page.locator("#appSearch").fill("");
  const sectionNav=page.locator('.view[data-view="apps"] .section-jump');
  await sectionNav.locator("summary").click();
  await sectionNav.getByRole("button",{name:"Health",exact:true}).click();
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),"Health");
  const recordRoutes = await recordLinks.evaluateAll(links => links.map(link=>link.hash.slice(1)));
  let checkedOptions=0;
  for(const route of recordRoutes){
    const link = recordLinks.and(page.locator(`[href="#${route}"]`));
    const disclosure = link.locator("xpath=ancestor::details");
    if (await disclosure.count() && await disclosure.getAttribute("open") === null) {
      await disclosure.locator("summary").click();
    }
    await link.click();
    await waitForRoute(route);
    const sort=page.getByRole("combobox",{name:"Sort records"});
    for(const value of ["name","date","updated"])await sort.selectOption(value);
    await page.locator("[data-record-search]").fill("fixture record");
    await page.locator('[data-record-action="add"]').first().click();
    const editor=page.locator("#recDialog");
    await editor.waitFor({state:"visible"});
    assert.ok(await editor.getAttribute("aria-labelledby"));
    assert.ok(await editor.locator("[data-k]").count()>0,route+" editor missing fields");
    for(const select of await editor.locator("select[data-k]").all()){
      if(!await select.isVisible())continue;
      const values=await select.locator("option").evaluateAll(options=>options.map(option=>option.value));
      for(const value of values){await select.selectOption(value);checkedOptions++;}
    }
    await editor.getByRole("button",{name:"Cancel",exact:true}).click();
    await page.locator('.s2-global-link[data-sarah-route="apps"]').click();
    await waitForRoute("apps");
  }
  findings.push({check:"Record editors, sorting, search and selectable values",editors:recordRoutes.length,checkedOptions,passed:true});
  await page.locator("#appSearch").fill("loans");
  await page.locator('#appDirectory a[href="#records/loan"]').click();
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
  await page.evaluate(() => { location.hash = "#money"; });
  await waitForRoute("money");
  assert.match(await page.locator("[data-interval-status]").textContent(), /paused/, "Leaving Health must pause its timer");
  await page.evaluate(() => { location.hash = "#health"; });
  await waitForRoute("health");
  assert.equal(await page.locator("[data-interval-resume]").isEnabled(), true);
  await page.locator("[data-interval-reset]").click();
  assert.equal(await page.locator("[data-interval-status]").textContent(), "Ready to train");
  await noOverflow("Desktop Health");
  await screenshot("desktop-health");
  await open("studio"); await noOverflow("Desktop Photo Studio");
  assert.equal(await page.locator("#studioFile").isVisible(), true);
  const photoInput = page.locator("#studioFile");
  const photoExport = page.locator("#studioExport");
  assert.equal(await photoExport.isDisabled(), true);
  await page.evaluate(() => {
    window.pendingPhotoExports = [];
    HTMLCanvasElement.prototype.toBlob = function (complete) {
      window.pendingPhotoExports.push(() => complete(new Blob(["fixture PNG"], { type: "image/png" })));
    };
  });
  await photoInput.setInputFiles(path.join(root, "favicon-48.png"));
  await photoExport.click();
  await page.locator("#studioClear").click();
  await photoInput.setInputFiles(path.join(root, "favicon-48.png"));
  await photoExport.click();
  await page.evaluate(() => window.pendingPhotoExports[0]());
  assert.equal(await photoExport.isDisabled(), true, "An obsolete PNG callback must not unlock the new export");
  const photoDownload = page.waitForEvent("download");
  await page.evaluate(() => window.pendingPhotoExports[1]());
  assert.equal((await photoDownload).suggestedFilename(), "sarah-photo-edited.png");
  assert.equal(await photoExport.isEnabled(), true);
  await open("outdoor"); await noOverflow("Desktop Outdoor Activity");
  assert.equal(await page.locator("#trackStart").isVisible(), true);
  assert.equal(await page.locator("#trackExport").isDisabled(), true);
  await open("settings"); await noOverflow("Desktop Settings"); await screenshot("desktop-settings");
  await page.setViewportSize({ width: 390, height: 844 });
  await open("settings");
  await noOverflow("Mobile Sync Center");
  assert.equal(await page.locator("#syncHealthState").textContent(),"Preview only");
  await screenshot("mobile-sync-center");
  await open("home");
  assert.equal(await page.locator(".product-launchpad .product-app").count(),8);
  assert.ok((await page.locator("#s2HomeHero").boundingBox()).height <= 400,
    "Mobile home should show app shortcuts in the first viewport");
  await noOverflow("Mobile Home");
  await viewportScreenshot("mobile-home-viewport");
  await screenshot("mobile-home");
  await page.evaluate(() => scrollTo(0,0));
  const mobileHeaderBefore = await page.locator("header.top").boundingBox();
  await page.mouse.move(200, 500); await page.mouse.wheel(0, 900);
  await page.waitForFunction(() => scrollY > 30);
  const mobileHeaderAfter = await page.locator("header.top").boundingBox();
  assert.ok(Math.abs(mobileHeaderBefore.y - mobileHeaderAfter.y) < 1, "Mobile page controls moved on scroll");
  assert.equal(await page.locator(".s2-brand").isVisible(), true);
  assert.equal(await page.locator("#space").isVisible(), true);
  assert.equal(await page.locator("#family").isVisible(), true);
  await open("today"); await noOverflow("Mobile Today"); await screenshot("mobile-today");
  await open("chat"); await noOverflow("Mobile family chat");
  const chatChooser=page.locator("#chatConversation");
  assert.equal(await chatChooser.locator("option").count(),3,"Demo chat selector has family group and two private members");
  assert.ok((await page.locator("#chatConversationPrivacy").textContent()).includes("approved family members"));
  await chatChooser.selectOption("dm_demo_priya");
  assert.ok((await page.locator("#chatConversationPrivacy").textContent()).includes("Only you and"),"Private recipient is clearly labeled");
  assert.ok((await page.locator("#chatText").getAttribute("placeholder")).includes("privately"),"Composer targets the selected private member");
  assert.ok((await page.locator("#msgs").textContent()).includes("private chat"),"Private view does not reuse group messages");
  await chatChooser.selectOption("family");
  assert.ok((await page.locator("#msgs").textContent()).includes("Groceries done"),"Family group messages return after private chat switch");
  // Owner recording (4 Dec 2026): pasted Tenor embed code must show as a GIF, never as raw HTML.
  const msgsText=await page.locator("#msgs").textContent();
  assert.ok(!msgsText.includes("tenor-gif-embed")&&!msgsText.includes("<div"),"raw GIF embed HTML is never shown");
  assert.ok(msgsText.includes("🎞️ Happy Dance"),"the embed shows as a named GIF");
  assert.equal(await page.locator('[data-mid="m4"]').getByRole("button",{name:"Preview GIF"}).count(),1,"the embed offers a GIF preview");
  assert.ok(!(await page.locator("#chatConversationPrivacy").textContent()).includes("Only you and"),"Group privacy label returns");
  assert.equal(await page.locator("#callHistoryPanel").isVisible(),true,"Recent calls panel must be available");
  await page.locator("#callHistoryPanel summary").click();
  assert.equal(await page.locator("#callHistoryList").isVisible(),true);
  assert.ok((await page.locator("#callHistoryList").textContent()).includes("No recent calls"),
    "Demo history must display an honest empty state");
  await page.locator("#callHistoryPanel summary").click();
  for(const id of ["btnCallVoice","btnCallVideo","btnGroupCall","btnChatCamera"]){
    assert.equal(await page.locator("#"+id).isVisible(),true,id+" must be visible on a 390px phone");
    const rect=await page.locator("#"+id).boundingBox();
    assert.ok(rect.x>=0&&rect.x+rect.width<=390,id+" outside 390px viewport");
  }
  await page.locator("#btnChatCamera").click();
  await page.locator("#sarahCameraDialog").waitFor({state:"visible"});
  assert.equal(await page.locator("#sarahCameraDialog video").count(),1);
  await viewportScreenshot("mobile-camera-preview");
  await page.locator("#sarahCameraDialog .sarah-camera-close").click();
  await page.locator("#sarahCameraDialog").waitFor({state:"hidden"});
  for (const id of ["btnCallVoice","btnCallVideo","btnGroupCall"]){
    await page.locator("#"+id).click();
    await page.waitForFunction(()=>document.querySelector("#toast")?.textContent?.includes("calls need sign-in"));
  }
  findings.push({check:"Visible voice/video/group calling, permission-gated camera UI and safe demo call handling",passed:true});
  assert.equal(await page.locator("#sarahChatMore [data-share]").count(),8,
    "Chat share menu includes photo camera, video capture, gallery, document, location, contact, GIF and emoji");
  assert.equal(await page.locator('#sarahChatMore [data-share="video"]').count(),1,
    "Mobile chat must expose an explicit video capture option");
  await page.locator(".sarah-more-button").click();
  assert.equal(await page.locator("#sarahChatMore").isVisible(),true);
  await page.locator('[data-share="camera"]').click();
  await page.locator("#sarahCameraDialog").waitFor({state:"visible"});
  await page.locator("#sarahCameraDialog .sarah-camera-close").click();
  await page.locator("#sarahCameraDialog").waitFor({state:"hidden"});
  await page.locator(".sarah-more-button").click();
  assert.equal(await page.locator("#sarahChatMore").isVisible(),true);
  await page.locator('[data-share="emoji"]').click();
  assert.equal(await page.locator("#sarahEmojiPanel").isVisible(),true);
  await page.locator(".sarah-emoji-search").fill("diwali light");
  assert.ok(await page.locator(".sarah-emoji-choice").count()>0,"Emoji search supports multiple terms and Indian festivals");
  await page.locator(".sarah-emoji-search").fill("love");
  assert.ok(await page.locator(".sarah-emoji-choice").count()>0,"Emoji search should find entries");
  await page.locator(".sarah-emoji-choice").first().click();
  assert.ok((await page.locator("#chatText").inputValue()).length>0,"Emoji should insert into message without sending");
  await page.locator("#chatText").fill("");
  await page.locator(".sarah-more-button").click();
  await page.locator('[data-share="contact"]').click();
  assert.equal(await page.locator("#sarahChatShareDialog").isVisible(),true);
  await page.locator('#sarahChatShareDialog input[aria-label="Contact name"]').fill("Asha");
  await page.locator('#sarahChatShareDialog input[aria-label="Phone number"]').fill("+919876543210");
  await page.locator("#sarahChatShareDialog button[type=submit]").click();
  assert.ok((await page.locator("#chatText").inputValue()).includes("Contact: Asha"),
    "Contacts should be previewed in composer before explicit send");
  await page.locator("#chatText").fill("");
  // The previous user's device permission response must not fill a new chat session.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition(ok) { window.__pendingShareLocation = ok; } }
    });
  });
  await page.locator(".sarah-more-button").click();
  page.once("dialog", dialog => dialog.accept());
  await page.locator('[data-share="location"]').click();
  await page.waitForFunction(() => typeof window.__pendingShareLocation === "function");
  await page.evaluate(() => {
    document.dispatchEvent(new Event("sarah:chat-scope-reset"));
    window.__pendingShareLocation({ coords: { latitude: 28.61, longitude: 77.21 } });
  });
  assert.equal(await page.locator("#chatText").inputValue(), "",
    "Stale account/family location must not be shared");
  await page.locator(".sarah-more-button").click();
  page.once("dialog", dialog => dialog.accept());
  await page.locator('[data-share="location"]').click();
  await page.locator(".s2-brand").click();
  await waitForRoute("home");
  await page.locator(".s2-global-chat").click();
  await waitForRoute("chat");
  await page.evaluate(() => window.__pendingShareLocation({ coords: { latitude: 28.61, longitude: 77.21 } }));
  assert.equal(await page.locator("#chatText").inputValue(), "",
    "A location request from before ordinary route navigation must not fill the composer");
  await page.locator(".sarah-more-button").click();
  await page.locator('[data-share="gif"]').click();
  const gifDialog = page.locator("#sarahChatShareDialog");
  assert.equal(await gifDialog.locator("[data-gif]").count(),12);
  await gifDialog.getByRole("button",{name:"Create a GIF",exact:true}).click();
  const maker=page.getByRole("dialog",{name:"Create a GIF",exact:true});
  await maker.getByRole("textbox").fill("Happy birthday!");
  await maker.getByRole("button",{name:"Create caption GIF"}).click();
  await page.waitForFunction(()=>document.querySelector(".gif-maker-preview")?.naturalWidth === 200);
  assert.equal(await maker.getByRole("button",{name:"Send GIF"}).isEnabled(),true);
  await maker.getByRole("textbox").fill("Changed");
  assert.equal(await maker.getByRole("button",{name:"Send GIF"}).isEnabled(),false);
  await maker.getByRole("button",{name:"Cancel"}).click();
  await page.locator(".sarah-more-button").click();
  await page.locator('[data-share="gif"]').click();
  await gifDialog.locator('input[type="search"]').fill("grateful");
  await gifDialog.getByRole("button", {name:"Thank you",exact:true}).click();
  await gifDialog.getByRole("button", {name:"Send GIF",exact:true}).click();
  await gifDialog.waitFor({state:"hidden"});
  await page.locator("#msgs").evaluate((node, url) => {
    const bubble = document.createElement("div");
    bubble.className = "msg"; bubble.dataset.mid = "gif-fixture";
    const body = document.createElement("div");
    body.className = "chat-message-body";
    body.textContent = url;
    bubble.append(body);
    node.append(bubble);
  }, gifFixtureUrl);
  const gifPreview = page.locator('[data-mid="gif-fixture"]').getByRole("button", { name: "Preview GIF" });
  await gifPreview.waitFor({ state: "visible" });
  assert.equal(gifPreviewRequests, 0, "A family message must not load its external GIF before preview consent");
  const previewResponse = page.waitForResponse(gifFixtureUrl);
  await gifPreview.click();
  assert.equal((await previewResponse).ok(), true);
  assert.equal(await page.locator('[data-mid="gif-fixture"] .sarah-gif-image').getAttribute("src"), gifFixtureUrl);
  await noOverflow("Mobile chat enhancements");


  assert.equal(await page.locator("body.sarah-chat-view").count(), 1);
  assert.equal(await page.locator("#bottom").isVisible(), false);
  assert.equal(await page.locator("#chatText").isVisible(), true);
  const chatGeometry = await page.evaluate(() => {
    const messages=document.getElementById("msgs"), input=document.getElementById("chatText");
    for(let i=0;i<24;i++) {
      const item=document.createElement("div");
      item.className="msg"; item.textContent="Sample fixture message "+i;
      messages.append(item);
    }
    const box=input.getBoundingClientRect();
    return { scrollable: messages.scrollHeight > messages.clientHeight + 10,
      inputBottom:box.bottom, height:visualViewport?.height||innerHeight,
      keyboardSafe:box.bottom <= (visualViewport?.height||innerHeight)+1 };
  });
  assert.ok(chatGeometry.scrollable,"Mobile messages should scroll independently");
  assert.ok(chatGeometry.keyboardSafe, "Mobile message composer should remain inside visual viewport");
  await screenshot("mobile-chat");
  findings.push({ check:"Today, Inbox, premium icons and mobile keyboard-safe chat layout",passed:true });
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
  await open("studio"); await noOverflow("Narrow 320px Photo Studio");
  await open("outdoor"); await noOverflow("Narrow 320px Outdoor Activity");
  await open("home"); await noOverflow("Narrow 320px Home and preview");
  assert.equal(await page.locator("#s2HomeHero").count(),1,"Compact Home remains reachable at 320px");
  await open("chat"); await noOverflow("Narrow 320px Chat");
  assert.equal(await page.locator("#chatText").isVisible(),true);
  for(const id of ["btnChatCamera","btnCallVoice","btnCallVideo","btnGroupCall"]){
    assert.equal(await page.locator("#"+id).isVisible(),true,id+" must remain visible at 320px");
    const rect=await page.locator("#"+id).boundingBox();
    assert.ok(rect.x>=0&&rect.x+rect.width<=320,id+" overflows 320px");
  }
  const composerRect=await page.locator("#chatText").boundingBox();
  assert.ok(composerRect.width>=40&&composerRect.x+composerRect.width<=320,"320px chat composer clipped");
  // Audit every existing and newly integrated route at desktop and mobile widths.
  const routes=await page.locator("#main .view[data-view]").evaluateAll(nodes=>nodes.map(n=>n.dataset.view));
  assert.deepEqual([...routes].sort(), [
    "ai", "apps", "chat", "decisions", "docs", "family", "health", "home", "inbox",
    "insights", "learning", "memories", "money", "notes", "outdoor", "plan", "products",
    "records", "search", "settings", "studio", "tasks", "today", "tools", "trips"
  ], "All existing and newly integrated web routes must remain present");
  const pageAudit=[],pageErrors=[];
  for(const viewport of [{width:1440,height:900},{width:390,height:844},{width:320,height:640}]){
    await page.setViewportSize(viewport);
    for(const route of routes){
      try{
      await open(route);
      await noOverflow(viewport.width+"px "+route);
      for(const id of ["title","family","space"]) {
        assert.equal(await page.locator("#"+id).isVisible(),true,route+" missing global context "+id);
      }
      assert.equal(await page.locator('.view[data-view="'+route+'"]').isVisible(),true,route+" hidden");
      if(route==="insights"){
        const space = page.locator("#space"), previousSpace = await space.inputValue();
        try {
          await space.selectOption("family");
          const search = page.locator("#insMerchantSearch");
          await search.fill("swiggy");
          await page.locator("#insMerchantChoice").selectOption("swiggy");
          assert.match(await page.locator("#insMerchantSummary").textContent(), /1 posted purchase.*500/);
          await page.locator("#insMerchantRows button").click();
          assert.equal(await page.locator("#txDialog").isVisible(), true);
          assert.equal(await page.locator("#txTitle").inputValue(), "Swiggy");
          await page.locator('#txDialog button[value="cancel"]').click();
          await search.fill("");
          await noOverflow(viewport.width+"px merchant history");
        } finally {
          await space.selectOption(previousSpace);
        }
      }
      if(route==="health"){
        assert.equal(await page.locator('[data-health-tab="steps"]').isVisible(),true);
        await page.locator('[data-health-tab="steps"]').click();
        assert.equal(await page.locator('[data-health-view="steps"]').isVisible(),true,
          "Steps & activity tab is unavailable");
        const reading=await page.locator('[data-h="stepTodayDetail"]').textContent();
        assert.ok(reading.includes("—")||reading.includes("steps"),"Step status inaccurate");
        const period = page.locator('[data-h="stepPeriod"]');
        const space = page.locator("#space");
        const previousSpace = await space.inputValue();
        const devices = page.locator('[data-h="connectedDevices"]');
        try {
          await devices.waitFor({ state: "visible" });
          assert.match(await devices.textContent(), /Manage Health Connect and wearable sources in Android/);
          for (const [range, length] of [["day", 1], ["month", 30], ["year", 12]]) {
            await period.selectOption(range);
            assert.equal(await page.locator("[data-step-day]").count(), length);
          }
          await period.selectOption("day");
          const trendDate = page.locator('[data-h="stepDate"]');
          const today = await trendDate.getAttribute("max");
          const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
          await trendDate.fill(yesterday);
          await page.locator(`[data-step-day="${yesterday}"]`).waitFor();
          await page.locator("[data-step-day]").first().click();
          assert.equal(await page.locator("[data-step-day]").first().getAttribute("aria-pressed"), "true");
          assert.ok((await page.locator('[data-h="stepSelection"]').textContent()).includes(" · "));
          await space.selectOption("family");
          await page.locator('[data-h="stepDays"]').getByText("Step records are private to your account.").waitFor();
          await devices.waitFor({ state: "hidden" });
          assert.equal(await page.locator("[data-step-day]").count(), 0);
        } finally {
          await space.selectOption(previousSpace);
          await page.locator("[data-step-day]").first().waitFor();
        }
      }
      if(route==="chat"){
        for(const id of ["btnCallVoice","btnCallVideo","btnGroupCall","btnChatCamera"]){
          assert.equal(await page.locator("#"+id).isVisible(),true,route+" missing "+id);
        }
        assert.equal(await page.locator("#chatText").isVisible(),true);
      }
      if(viewport.width!==320)await viewportScreenshot("audit-"+viewport.width+"-"+route);
      pageAudit.push({route,width:viewport.width,passed:true});
      }catch(error){
        const problem={route,width:viewport.width,passed:false,error:String(error.message||error).slice(0,850)};
        pageAudit.push(problem);pageErrors.push(problem);
        console.error("PAGE_AUDIT_FAIL",JSON.stringify(problem));
      }
    }
  }
  await writeFile(path.join(artifacts,"all-pages-audit.json"),JSON.stringify(pageAudit,null,2));
  assert.deepEqual(pageErrors,[],JSON.stringify(pageErrors,null,2));
  findings.push({check:`All ${routes.length} real application pages audited in Chromium at 1440px, 390px and 320px, with ${2 * routes.length} screenshots`,passed:true});
  // Seed synthetic ledger rows through a browser-only hook in the local module response.
  await page.route(url => url.origin === origin && url.pathname === "/app.js", async route => {
    const source = (await readFile(path.join(root, "app.js"), "utf8"))
      .replace('DEMO ? "demo" : auth.currentUser?.uid', 'DEMO ? (window.recurringFixtureUid ?? "demo") : auth.currentUser?.uid');
    await route.fulfill({ contentType: "text/javascript", body: source + `
      window.recurringFixture = (uid, familyId) => {
        closeFamilyUi();
        window.recurringFixtureUid = uid;
        accountSession.begin(uid);
        S.user = uid ? { uid, displayName: "Fixture user" } : null;
        S.familyId = familyId;
        function series(title, count, gap) {
          return Array.from({ length: count }, (_, index) => ({
            id: title + index, title, amountInr: 299.50, refundAmount: 99,
            dateMillis: new Date(2026, 0, 1 + index * gap, 12).getTime(), type: "EXPENSE"
          }));
        }
        S.mine.expenses = uid ? series("Private Music <img src=x>", 3, 30) : [];
        S.shared.expenses = uid ? series("Weekly Service", 4, 7) : [];
        render();
      };
      window.settlementFixture = () => {
        S.members = [
          { uid: "asha-a", name: "Asha", status: "ACTIVE" },
          { uid: "asha-b", name: "Asha", status: "ACTIVE" }
        ];
        S.shared.items = [...S.shared.items, { id: "family-split", type: "settle", title: "Dinner", amountInr: 100.01,
          paidBy: "Asha (member 1)", paidByUid: "asha-a", splitSharesPaise: { "asha-a": 5001, "asha-b": 5000 } }];
        S.mine.items = [...S.mine.items, { id: "private-split", type: "settle", title: "Private dinner", amountInr: 200,
          paidByUid: "asha-b", splitSharesPaise: { "asha-b": 15000, "asha-a": 5000 } }];
        render();
      };
    ` });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await open("records/subscription");
  await page.reload();
  await waitForRoute("records/subscription");
  await page.evaluate(() => window.recurringFixture("fixture-alice", "fixture-family"));
  const suggestions = page.locator("[data-record-recurring]");
  const privatePayment = suggestions.getByRole("listitem").filter({ hasText: "Private Music" });
  const familyPayment = suggestions.getByRole("listitem").filter({ hasText: "Weekly Service" });
  await privatePayment.waitFor({ state: "visible" });
  assert.match(await privatePayment.textContent(), /Only me.*₹200\.50.*Monthly.*3 payments.*Estimated next/);
  assert.match(await familyPayment.textContent(), /Family.*Weekly.*4 payments/);
  assert.equal(await privatePayment.locator("img").count(), 0, "Merchant titles are rendered as text");
  assert.equal(await page.locator("#recDialog").isVisible(), false);
  await privatePayment.getByRole("button", { name: "Review subscription" }).click();
  assert.equal(await page.locator('#recFields [data-k="amountInr"]').inputValue(), "200.5");
  assert.equal(await page.locator('#recFields [data-k="cycle"]').inputValue(), "Monthly");
  assert.equal(await page.locator("#recPrivate").isChecked(), true);
  assert.equal(await page.locator("#recPrivate").isDisabled(), true);
  await page.locator('#recDialog button[value="cancel"]').click();
  await familyPayment.getByRole("button", { name: "Review weekly reminder" }).click();
  assert.equal(await page.locator('#recFields [data-k="repeat"]').inputValue(), "Weekly");
  assert.equal(await page.locator("#recPrivate").isChecked(), false);
  await page.locator('#recDialog button[value="cancel"]').click();
  await page.setViewportSize({ width: 320, height: 844 });
  await noOverflow("Recurring payments on mobile");
  assert.ok((await privatePayment.locator(".recurring-description").boundingBox()).width > 200,
    "Mobile suggestion text has room to wrap as words");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo({ top: 0, behavior: "instant" }); });
  await screenshot("mobile-recurring-payments");
  assert.equal(await page.evaluate(() => window.__firebaseTestWrites || 0), 0);
  await privatePayment.getByRole("button", { name: "Dismiss" }).click();
  await privatePayment.waitFor({ state: "hidden" });
  await open("records/subscription");
  await page.reload();
  await waitForRoute("records/subscription");
  await page.evaluate(() => window.recurringFixture("fixture-alice", "fixture-family"));
  await familyPayment.waitFor({ state: "visible" });
  assert.equal(await privatePayment.count(), 0, "Dismissal survives reload for the same account");
  await page.evaluate(() => window.recurringFixture("fixture-bob", "fixture-family"));
  await privatePayment.waitFor({ state: "visible" });
  await familyPayment.getByRole("button", { name: "Dismiss" }).click();
  await familyPayment.waitFor({ state: "hidden" });
  await page.evaluate(() => window.recurringFixture("fixture-bob", "other-family"));
  await familyPayment.waitFor({ state: "visible" });
  await page.evaluate(() => window.recurringFixture(null, ""));
  await privatePayment.waitFor({ state: "hidden" });
  await familyPayment.waitFor({ state: "hidden" });
  findings.push({ check: "Scoped recurring suggestions, review, dismissal, reload and sign-out", passed: true });

  await open("records/settle");
  await page.reload();
  await waitForRoute("records/settle");
  await page.locator("#space").selectOption("all");
  await page.evaluate(() => window.settlementFixture());
  const settle = page.locator("[data-record-settlement]");
  await settle.getByText(/Asha \(member 2\) pays Asha \(member 1\)/).waitFor({ state: "visible" });
  assert.match(await settle.textContent(), /Asha \(member 2\) pays Asha \(member 1\).*50/);
  assert.match(await settle.textContent(), /Asha \(member 1\) pays Asha \(member 2\).*50/);
  await page.locator("#space").selectOption("personal");
  await settle.getByRole("heading", { name: "Family", exact: true }).waitFor({ state: "hidden" });
  assert.doesNotMatch(await settle.textContent(), /100\.01/);
  await page.locator('[data-record-action="add"]').first().click();
  const payers = await page.locator('#recFields select[data-k="paidBy"] option').allTextContents();
  assert.ok(payers.includes("Asha (member 1)") && payers.includes("Asha (member 2)"));
  await page.locator('#recDialog button[value="cancel"]').click();
  await noOverflow("Personal settlement summary");

  const writes = await page.evaluate(() => globalThis.__firebaseTestWrites || 0);
  assert.equal(writes, 0, "Demo attempted a real Firebase operation");
  assert.deepEqual(errors, [], "Browser runtime errors");
  findings.push({ check: "37 discoverable modules, responsive dialogs and no horizontal overflow at 320px/390px/1440px", passed: true });
  await writeFile(path.join(artifacts, "results.json"), JSON.stringify({ findings, errors, productionWrites: writes }, null, 2));
  console.log(`ALL PASSED: cinematic product UI, ${routes.length} routes, sticky controls, editors, mobile chat and demo isolation.`);
} finally {
  await writeFile(path.join(artifacts, "browser-errors.json"), JSON.stringify(errors, null, 2));
  // Cab booking (Android parity): Uber opens prefilled, Ola cannot be prefilled and says so.
  await open("trips");
  await page.evaluate(() => { window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; });
  await page.fill("#cabDrop", "Cyber Hub, Gurugram");
  await page.click('[data-cab="uber"]');
  await page.click('[data-cab="ola"]');
  const cab = await page.evaluate(() => ({ opened: window.__opened, note: document.getElementById("cabNote").textContent }));
  assert.equal(cab.opened.length, 2, JSON.stringify(cab));
  assert.equal(new URL(cab.opened[0]).searchParams.get("dropoff[formatted_address]"), "Cyber Hub, Gurugram");
  assert.equal(cab.opened[1], "https://www.olacabs.com/");
  assert.match(cab.note, /cannot be pre-filled/);
  await page.fill("#cabDrop", "");
  await page.click('[data-cab="maps"]');
  assert.match(await page.textContent("#cabNote"), /Type where you are going/);
  assert.equal(await page.evaluate(() => window.__opened.length), 2);
  await noOverflow("trips with cab card");
  await page.fill("#hotelPlace", "Goa"); await page.fill("#hotelIn", "2026-12-20"); await page.fill("#hotelOut", "2026-12-22");
  await page.click('#hotelForm button[type="submit"]');
  const hotel = await page.evaluate(() => window.__opened[window.__opened.length - 1]);
  assert.equal(new URL(hotel).searchParams.get("q"), "Hotels in Goa from 2026-12-20 to 2026-12-22 for 2 guests");
  assert.equal(new URL(hotel).host, "www.google.com");
  // Career profile card (Android parity): the form renders every field, and demo mode keeps nothing.
  await open("ai");
  await page.evaluate(() => { document.getElementById("careerProfile").open = true; });
  assert.equal(await page.locator("#careerForm [data-career]").count(), 12);
  await page.fill('[data-career="skills"]', "Kotlin");
  await page.click("#careerUse");
  assert.match(await page.inputValue("#aiText"), /Skills: Kotlin/);
  await page.fill('[data-career="name"]', "Asha");
  await page.click('#careerProfile button[type="submit"]');
  assert.match(await page.textContent("#careerNote"), /Sign in/);
  // The real IndexedDB store: round trip, account binding, and delete.
  const careerReal = await page.evaluate(async () => {
    const c = await import("./career-profile.mjs"); const st = c.indexedDbStore();
    await c.saveProfile(st, "t1", { name: "Asha", skills: "SQL" });
    const mine = await c.loadProfile(st, "t1"), other = await c.loadProfile(st, "t2");
    await c.deleteProfile(st, "t1");
    return { mine, other, after: await c.loadProfile(st, "t1") };
  });
  assert.deepEqual(careerReal, { mine: { name: "Asha", skills: "SQL" }, other: {}, after: {} });
  // Problem report: an uncaught error and a rejected promise are kept locally and shown in Settings.
  await open("settings");
  await page.reload();
  await waitForRoute("settings");
  if (await page.isEnabled("#problemClear")) await page.click("#problemClear");
  await page.evaluate(() => { setTimeout(() => { throw new Error("qa deliberate error"); }, 0); Promise.reject(new Error("qa deliberate rejection")); });
  await page.waitForFunction(() => /2 problems recorded/.test(document.getElementById("problemNote").textContent));
  assert.doesNotMatch(await page.textContent("#problemNote"), /qa deliberate/);
  assert.equal(await page.evaluate(() => localStorage.getItem("sarah.crashlog.v1")), null);
  assert.equal(await page.isEnabled("#problemCopy"), true);
  await page.click("#problemClear");
  assert.match(await page.textContent("#problemNote"), /No problems recorded/);
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
