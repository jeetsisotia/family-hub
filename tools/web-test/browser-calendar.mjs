// Calendar (web parity, Dec 2026): repeating events show on their next date in Upcoming and on every matching day
// of the month grid; days open from mouse and arrow keys; events open in the editor (read-only in demo).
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
    await page.goto(`${origin}/?demo&nowelcome#plan`);
    await page.waitForFunction(() => document.querySelectorAll("#calGrid .cal-cell").length === 42);
    const upcoming = await page.locator("#evList").innerText();
    assert.match(upcoming, /Asha's birthday/, `${width}px: a 30-year-old yearly birthday is in Upcoming`);
    assert.match(upcoming, /Swimming class[\s\S]*Every week/, `${width}px: a weekly class that started weeks ago is in Upcoming`);
    const weekly = await page.evaluate(() => [...document.querySelectorAll("#calGrid .cal-cell:not(.out)")].filter(c => /Swimming class/.test(c.textContent) || /event/.test(c.getAttribute("aria-label"))).length);
    // The sample class began 20 days ago and repeats weekly, so late in a month fewer than four of its days are in that month.
    const due = await page.evaluate(() => {
      const today = new Date(), day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 20, 12);
      let n = 0;
      for (let i = 0; i < 9; i++, day.setDate(day.getDate() + 7)) if (day.getMonth() === today.getMonth() && day.getFullYear() === today.getFullYear()) n++;
      return n;
    });
    assert.ok(due >= 3 && weekly >= due, `${width}px: repeating events fill the month (${weekly} days, ${due} expected)`);
    // Keyboard: arrows move the selected day and keep focus in the grid.
    await page.focus("#calGrid .cal-cell.cal-sel");
    const before = await page.getAttribute("#calGrid .cal-cell.cal-sel", "data-day");
    await page.keyboard.press("ArrowDown");
    const after = await page.getAttribute("#calGrid .cal-cell.cal-sel", "data-day");
    assert.equal(Number(after) - Number(before) > 6 * 86400000 - 7200000, true, `${width}px: ArrowDown moves a week`);
    assert.ok(await page.evaluate(() => document.activeElement?.classList.contains("cal-sel")), `${width}px: focus follows the selected day`);
    // Open a day with an event, then the event.
    await page.click("#calToday");
    const day = await page.evaluate(() => [...document.querySelectorAll("#calGrid .cal-cell")].find(c => /event/.test(c.getAttribute("aria-label")))?.dataset.day);
    assert.ok(day, "a day with an event is visible");
    await page.click(`#calGrid .cal-cell[data-day="${day}"]`);
    await page.click("#calDay .cal-event");
    await page.waitForFunction(() => document.getElementById("evDialog").open);
    assert.match(await page.locator("#evEditScope").innerText(), /Demo: nothing is saved/);
    assert.equal(await page.isDisabled("#evSave"), true, "demo cannot save");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.getElementById("evDialog").open);
    // The yearly birthday opens with its repeat.
    await page.click('#evList .cal-event:has-text("Asha")');
    await page.waitForFunction(() => document.getElementById("evDialog").open);
    assert.equal(await page.inputValue("#evEditRepeat"), "YEARLY");
    await page.click("#evCancel");
    await page.evaluate(() => { location.hash = "#records/birthday"; });
    const fromCalendar = page.locator("[data-record-calendar]");
    const sharedBirthday = fromCalendar.getByText("Asha's birthday", { exact: true });
    await sharedBirthday.waitFor();
    await page.locator("#space").selectOption("personal", { force: true });
    await sharedBirthday.waitFor({ state: "hidden" });
    await page.locator("#space").selectOption("family", { force: true });
    await sharedBirthday.waitFor();
    await fromCalendar.getByRole("link", { name: "Open Calendar" }).click();
    await page.locator("#calGrid .cal-cell").first().waitFor();
    assert.equal(await page.evaluate(() => location.hash), "#plan");
    await page.selectOption("#evCat", "Birthday");
    assert.equal(await page.inputValue("#evCat"), "Birthday");
    assert.equal(errors.length, 0, errors.join("; "));
    console.log(`PASS ${width}px: repeating events, month grid, editor and Birthdays projection`);
    await context.close();
  }
} finally { await browser.close(); server.close(); }
console.log("ALL PASSED: calendar");
