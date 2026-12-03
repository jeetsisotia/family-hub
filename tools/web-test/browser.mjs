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
  export const signInWithPopup=forbidden,signInWithRedirect=forbidden,signOut=forbidden,onAuthStateChanged=()=>()=>{};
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
  await page.locator("#sync").click();
  await waitForRoute("settings","Settings");
  assert.equal(await page.locator("#syncCenter").isVisible(),true,
    "Clicking header sync status must open its details");
  await expectAppearance("black-gold", "dark", "auto");
  await systemAppearance("light"); await expectAppearance("pearl", "light", "auto");
  await page.locator('input[name="theme"][value="auto"]').check();
  await expectAppearance("pearl", "light", "auto");
  await systemAppearance("dark"); await expectAppearance("black-gold", "dark", "auto");
  for (const [finish, theme, opposite, fallback] of [
    ["sapphire", "dark", "light", "pearl"],
    ["champagne", "light", "dark", "black-gold"]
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
  await expectAppearance("black-gold", "dark", "dark");
  await systemAppearance("dark"); await systemAppearance("light");
  await expectAppearance("black-gold", "dark", "dark");
  await page.locator('input[name="theme"][value="light"]').check();
  await expectAppearance("pearl", "light", "light");
  await systemAppearance("dark"); await expectAppearance("pearl", "light", "light");
  await systemAppearance("light");
  await page.locator('input[name="theme"][value="auto"]').check();
  await expectAppearance("pearl", "light", "auto");
  findings.push({ check: "Black & Gold default, explicit finishes, automatic OS appearance and stored theme preferences", passed: true });
  await open("today");
  assert.equal(await page.locator("#todayCards .today-item").count(), 4);
  assert.equal(await page.locator('html').getAttribute("data-luxury"), "pearl");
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
  assert.equal(await page.locator(".s2-launcher-item").count(), 25,
    "All 25 existing and newly implemented views must be reachable from the new launcher");
  assert.equal(await page.locator(".s2-category-hero").count(), 23,
    "All content views except Home and Chat must have a product scene");
  assert.equal(await page.locator('.view[data-view="home"] .sarah-hero').isVisible(), false);
  assert.equal(await page.locator(".sarah-cinema").count(), 0, "Old stock-photo banners must be removed");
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
  assert.equal(await page.locator('.view[data-view="health"] .s2-category-hero').isVisible(), true);
  await open("home");
  assert.equal(await page.locator(".product-launchpad .product-app").count(), 8, "Home should offer eight clickable app icons");
  assert.equal(await page.locator(".product-actionbar .product-action").count(), 5, "Quick dock should expose five functional actions");
  const heroHeight = (await page.locator("#s2HomeHero").boundingBox()).height;
  assert.ok(heroHeight >= 300 && heroHeight <= 600,
    "Desktop home should leave room for app shortcuts");
  await page.locator('.product-app[aria-label="Open Money"]').click();
  await waitForRoute("money", "Money");
  assert.ok((await page.locator('.view[data-view="money"] .s2-category-hero').boundingBox()).height < 200,
    "Money controls should follow a compact header");
  await open("home");
  findings.push({ check: "All categories styled; theme switching, launcher, quick dock and Ctrl+K navigation work", passed: true });
  assert.equal(await page.locator("#side .brand img").getAttribute("src"), "icon-192.png");
  assert.equal(await page.locator("#family").isVisible(), true);
  await page.locator(".luxury-menu summary").click();
  await page.locator('.luxury-menu [data-luxury-choice="black-gold"]').click();
  await expectAppearance("black-gold","dark","dark");
  const iconColors = {};
  iconColors.gold = await page.locator('.product-app[data-app="money"] .product-icon').evaluate(n => getComputedStyle(n).color);
  const goldBrand = await page.locator("#side .brand img").evaluate(n => getComputedStyle(n).filter);
  await page.locator(".luxury-menu summary").click();
  await page.locator('.luxury-menu [data-luxury-choice="pearl"]').click();
  iconColors.pearl = await page.locator('.product-app[data-app="money"] .product-icon').evaluate(n => getComputedStyle(n).color);
  const pearlBrand = await page.locator("#side .brand img").evaluate(n => getComputedStyle(n).filter);
  assert.notEqual(goldBrand,pearlBrand,"SARAH AI brand icon should adapt to selected theme");
  assert.notEqual(iconColors.gold,iconColors.pearl,"Money icon must switch color when luxury theme changes");
  await page.locator(".luxury-menu summary").click();
  await page.locator('.luxury-menu [data-luxury-choice="black-gold"]').click();
  await expectAppearance("black-gold","dark","dark");
  assert.equal(await page.locator(".product-app[data-app]").count(),8);
  assert.equal(await page.locator("#s2Story .s2-story-chapter").count(),3);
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
  await noOverflow("Desktop Home");
  await viewportScreenshot("desktop-home-viewport");
  await screenshot("desktop-home");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  async function centerChapter(stageNumber) {
    await page.evaluate((number) => {
      const element = document.querySelectorAll("#s2Story .s2-story-chapter")[number];
      const box = element.getBoundingClientRect();
      window.scrollTo({ top: window.scrollY + box.top + box.height / 2 - innerHeight / 2, behavior:"instant" });
    },stageNumber);
  }
  await centerChapter(0);
  await page.waitForFunction(() => document.getElementById("s2Story")?.dataset.active === "0");
  await centerChapter(1);
  await page.waitForFunction(() => document.getElementById("s2Story")?.dataset.active === "1");
  await viewportScreenshot("desktop-scroll-story");
  await centerChapter(2);
  await page.waitForFunction(() => document.getElementById("s2Story")?.dataset.active === "2");
  await page.evaluate(() => scrollTo(0,0));
  findings.push({ check:"Original motion-led product story with live route actions and three chapters",passed:true });
  await page.setViewportSize({ width: 1440, height: 620 });
  // Global navigation replaces the old independently scrolling sidebar.
  const navBefore = await page.locator("#s2GlobalNav").boundingBox();
  await page.mouse.move(950,480); await page.mouse.wheel(0,1200);
  await page.waitForFunction(() => scrollY>100);
  const navAfter = await page.locator("#s2GlobalNav").boundingBox();
  assert.ok(Math.abs(navBefore.y-navAfter.y)<1,"Global navigation must remain fixed");
  await page.locator(".s2-global-more").click();
  assert.equal(await page.locator("#s2Launcher").isVisible(),true);
  await page.locator(".s2-launcher-search").fill("family");
  assert.ok(await page.locator("#s2Launcher .s2-launcher-item:not(.hidden)").count()>=1);
  await page.locator("#s2Launcher .s2-launcher-close").click();
  await page.locator('.s2-global-link[data-sarah-route="money"]').click();
  await waitForRoute("money", "Money");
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
  await screenshot("desktop-money");
  await open("apps");
  assert.equal(await page.locator("#recordDirectory .module-link").count(), 37);
  assert.equal(await page.locator("#appDirectory").evaluate(n =>
    Boolean(n.compareDocumentPosition(document.querySelector("#recordDirectory")) & Node.DOCUMENT_POSITION_FOLLOWING)), true,
    "Primary category shortcuts should appear before the long record catalog");
  assert.equal(await page.locator("#appDirectory .app-category-card").count(), 9,
    "all nine organized categories should be navigable");
  assert.equal(await page.locator('#appDirectory a[href="#ai"]').count(), 1);
  assert.equal(await page.locator('#appDirectory a[href="#chat"]').count(), 1);
  assert.equal(await page.locator('#appDirectory a[href="#money"]').count(), 1);
  await noOverflow("Categorized desktop App Hub");
  await screenshot("desktop-organized-app-hub");

  for(const [query,route] of [["calendar","plan"],["messages","chat"],["wishlist","products"]]){
    await page.locator("#appSearch").fill(query);
    assert.equal(await page.locator('#appDirectory a[href="#'+route+'"]').isVisible(),true);
  }
  await page.locator("#appSearch").fill("");
  const sectionNav=page.locator('.view[data-view="apps"] .section-jump');
  await sectionNav.locator("summary").click();
  await sectionNav.getByRole("button",{name:"Health & wellbeing",exact:true}).click();
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),"Health & wellbeing");
  const recordRoutes = await page.locator("#recordDirectory a").evaluateAll(links => links.map(link=>link.hash.slice(1)));
  let checkedOptions=0;
  for(const route of recordRoutes){
    await page.locator('#recordDirectory a[href="#'+route+'"]').click();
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
  await centerChapter(1);
  await page.waitForFunction(() => document.getElementById("s2Story")?.dataset.active === "1");
  await noOverflow("Mobile scroll-linked product story");
  await viewportScreenshot("mobile-scroll-story");
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await page.locator("#s2Story .s2-story-device").evaluate(n => getComputedStyle(n).transitionDuration), "0s",
    "Reduce Motion must disable story transitions");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  assert.ok((await page.locator("#s2Story .s2-story-device").boundingBox()).width <= 240,
    "The product showcase must fit the phone viewport");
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
  await page.locator(".s2-global-more").click();
  await page.locator('.s2-launcher-item[data-sarah-route="chat"]').click();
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
  assert.equal(await page.locator("#s2HomeHero").count(),1,"New cinematic home hero must survive 320px layouts");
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
      if(route==="health"){
        assert.equal(await page.locator('[data-health-tab="steps"]').isVisible(),true);
        await page.locator('[data-health-tab="steps"]').click();
        assert.equal(await page.locator('[data-health-view="steps"]').isVisible(),true,
          "Steps & activity tab is unavailable");
        const reading=await page.locator('[data-h="stepTodayDetail"]').textContent();
        assert.ok(reading.includes("—")||reading.includes("steps"),"Step status inaccurate");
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
  const writes = await page.evaluate(() => globalThis.__firebaseTestWrites || 0);
  assert.equal(writes, 0, "Demo attempted a real Firebase operation");
  assert.deepEqual(errors, [], "Browser runtime errors");
  findings.push({ check: "37 discoverable modules, responsive dialogs and no horizontal overflow at 320px/390px/1440px", passed: true });
  await writeFile(path.join(artifacts, "results.json"), JSON.stringify({ findings, errors, productionWrites: writes }, null, 2));
  console.log(`ALL PASSED: cinematic product UI, ${routes.length} routes, sticky controls, editors, mobile chat and demo isolation.`);
} finally {
  await writeFile(path.join(artifacts, "browser-errors.json"), JSON.stringify(errors, null, 2));
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
