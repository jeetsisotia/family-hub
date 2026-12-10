// QA-07 regression (4 Dec 2026). Scans visible text on each web page in Light and Dark for WCAG AA contrast (4.5:1, 3:1 for large text).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const playwright = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const chromium = playwright.chromium ?? playwright.default.chromium;

const root = path.resolve(process.argv[2] || "web");
const mime = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/manifest+json", ".gif": "image/gif" };
const server = createServer(async (q, r) => {
  try {
    const p = decodeURIComponent(new URL(q.url, "http://x").pathname);
    const f = path.resolve(root, "." + (p === "/" ? "/index.html" : p));
    r.writeHead(200, { "Content-Type": mime[path.extname(f)] || "application/octet-stream" }); r.end(await readFile(f));
  } catch { r.writeHead(404).end(); }
});
await new Promise(res => server.listen(0, "127.0.0.1", res));
const origin = `http://127.0.0.1:${server.address().port}`;
const stub = `const no=()=>{throw new Error("no")};
export const initializeApp=()=>({}),getAuth=()=>({}),initializeFirestore=()=>({}),persistentLocalCache=()=>({}),persistentMultipleTabManager=()=>({});
export class GoogleAuthProvider{setCustomParameters(){}}
export const signInWithPopup=no,signInWithRedirect=no,reauthenticateWithPopup=no,signOut=no,onAuthStateChanged=()=>()=>{};
export const doc=(...p)=>({path:p}),collection=(...p)=>({path:p}),query=(...p)=>({path:p}),where=()=>({}),orderBy=()=>({}),limit=()=>({}),onSnapshot=()=>()=>{};
export const getDoc=no,getDocFromServer=no,getDocsFromServer=no,setDoc=no,updateDoc=no,deleteDoc=no,writeBatch=no,runTransaction=no;
export const serverTimestamp=()=>0,arrayUnion=(...v)=>v,arrayRemove=(...v)=>v,deleteField=()=>null,Timestamp={fromMillis:v=>({toMillis:()=>v})};`;

// Every route in the app (23 page styles plus Photo studio and Outdoor activity).
const routesSource = await readFile(path.join(root, "sarah-experience-v2.mjs"), "utf8");
const allRoutes = [...routesSource.match(/const ROUTES=Object\.freeze\(\{([\s\S]*?)\n\}\);/)[1].matchAll(/^\s*([a-z]+):\s*\[/gm)].map(m => m[1]);
assert.ok(allRoutes.length >= 25, `found ${allRoutes.length} routes`);
const views = process.env.VIEWS ? process.env.VIEWS.split(",") : allRoutes;
const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] } : {}) });
const all = [];
for (const scheme of ["light", "dark"]) for (const width of [390, 1280]) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, reducedMotion: "reduce", serviceWorkers: "block" });
  await ctx.route("**/*", r => { const u = r.request().url(); if (u.startsWith("https://www.gstatic.com/firebasejs/")) return r.fulfill({ status: 200, contentType: "text/javascript", body: stub }); return u.startsWith(origin) ? r.continue() : r.abort(); });
  const page = await ctx.newPage();
  for (const view of views) {
    await page.goto(`${origin}/?demo&nowelcome#${view}`);
    await page.waitForFunction(v => document.querySelector(`.view[data-view="${v}"]`)?.getClientRects().length > 0, view, { timeout: 8000 })
      .catch(() => { throw new Error(`${view} did not open`); });
    await page.waitForTimeout(700);
    const { out: found, overImage } = await page.evaluate(() => {
      const parse = c => { const m = c.match(/[\d.]+/g); if (!m) return null; const v = m.map(Number); return c.startsWith("color(srgb") ? [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1] : [v[0], v[1], v[2], v[3] ?? 1]; };
      const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const blend = (top, under) => top[3] >= 1 ? top : [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
      const bgOf = el => { // composite background colours up the tree; give up on images/gradients
        const stack = []; let e = el, image = false;
        while (e && e.nodeType === 1) { const s = getComputedStyle(e); if (s.backgroundImage !== "none") image = true; const c = parse(s.backgroundColor); if (c && c[3] > 0) { stack.push(c); if (c[3] >= 1) break; } e = e.parentElement; }
        let base = [255, 255, 255, 1]; for (let i = stack.length - 1; i >= 0; i--) base = blend(stack[i], base);
        return { bg: base, image };
      };
      const out = [], overImage = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const seen = new Set();
      while (walker.nextNode()) {
        const t = walker.currentNode; const el = t.parentElement; const text = t.textContent.trim();
        if (!text || !el || seen.has(el)) continue; seen.add(el);
        const r = el.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < -innerHeight * 4) continue;
        const s = getComputedStyle(el); if (s.visibility === "hidden" || +s.opacity === 0) continue;
        let op = 1; for (let e = el; e; e = e.parentElement) op *= +getComputedStyle(e).opacity; if (op < 0.1) continue;
        if (el.closest("[hidden],[aria-hidden='true'],button[disabled],:disabled")) continue;
        const { bg, image } = bgOf(el);
        let fg = parse(s.color); if (!fg) continue;
        const size = parseFloat(s.fontSize), bold = +s.fontWeight >= 700;
        const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
        // Text over an image or gradient: measured later from the rendered pixels behind it.
        if (image) { if (fg[3] * op >= 0.99 && overImage.length < 80) { el.dataset.contrastScan = overImage.length; overImage.push({ text: text.slice(0, 40), need, fg: fg.slice(0, 3), color: s.color, tag: el.tagName, cls: (el.className?.baseVal ?? el.className ?? "").toString().slice(0, 60) }); } continue; }
        fg = blend([fg[0], fg[1], fg[2], fg[3] * op], bg);
        const cr = ratio(fg, bg);
        if (cr < need) out.push({ text: text.slice(0, 40), cr: +cr.toFixed(2), need, cls: (el.className?.baseVal ?? el.className ?? "").toString().slice(0, 60), tag: el.tagName, fg: s.color, bg: `rgb(${bg.slice(0, 3).map(Math.round)})` });
      }
      return { out, overImage };
    });
    for (const f of found) all.push({ scheme, width, view, ...f });
    for (const [i, item] of overImage.entries()) {
      const box = await page.evaluate(i => {
        const el = document.querySelector(`[data-contrast-scan="${i}"]`); if (!el) return null;
        el.scrollIntoView({ block: "center" });
        el.style.setProperty("color", "transparent", "important"); el.style.setProperty("-webkit-text-fill-color", "transparent", "important"); el.style.setProperty("text-shadow", "none", "important");
        const r = el.getBoundingClientRect();
        // Skip text clipped away by an overflow-hidden ancestor: nothing of it is on screen.
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (!hit || !(el.contains(hit) || hit.contains(el))) return null;
        let [x1, y1, x2, y2] = [r.left, r.top, r.right, r.bottom];
        for (let a = el.parentElement; a; a = a.parentElement) {
          const o = getComputedStyle(a); if (o.overflow === "visible" && o.overflowX === "visible" && o.overflowY === "visible") continue;
          const q = a.getBoundingClientRect(); x1 = Math.max(x1, q.left); y1 = Math.max(y1, q.top); x2 = Math.min(x2, q.right); y2 = Math.min(y2, q.bottom);
        }
        if ((x2 - x1) * (y2 - y1) < 0.6 * r.width * r.height) return null; // mostly clipped away
        return r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight ? { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.width, innerWidth - Math.max(0, r.x)), height: Math.min(r.height, innerHeight - Math.max(0, r.y)) } : null;
      }, i);
      if (!box || box.width < 2 || box.height < 2) continue;
      const png = (await page.screenshot({ clip: box })).toString("base64");
      const cr = await page.evaluate(async ({ png, i, fg }) => {
        const el = document.querySelector(`[data-contrast-scan="${i}"]`);
        for (const p of ["color", "-webkit-text-fill-color", "text-shadow"]) el.style.removeProperty(p);
        const bmp = await createImageBitmap(await (await fetch("data:image/png;base64," + png)).blob());
        const c = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d"); c.drawImage(bmp, 0, 0);
        const d = c.getImageData(0, 0, bmp.width, bmp.height).data;
        const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const lf = lum(fg), ratios = [];
        for (let k = 0; k < d.length; k += 16) { const lb = lum([d[k], d[k + 1], d[k + 2]]); ratios.push((Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05)); }
        ratios.sort((a, b) => a - b);
        return ratios[Math.floor(ratios.length * 0.1)]; // the worst tenth of the background behind the text
      }, { png, i, fg: item.fg });
      if (cr < item.need) all.push({ scheme, width, view, text: item.text, cr: +cr.toFixed(2), need: item.need, cls: item.cls, tag: item.tag, fg: item.color, bg: "image/gradient" });
    }
  }
  await ctx.close();
}
await browser.close(); server.close();
const key = f => `${f.scheme}|${f.cls}|${f.tag}|${f.fg}|${f.bg}`;
const groups = new Map(); for (const f of all) { const k = key(f); if (!groups.has(k)) groups.set(k, { ...f, count: 0, views: new Set() }); const g = groups.get(k); g.count++; g.views.add(`${f.view}@${f.width}`); }
console.log(`${all.length} low-contrast text items, ${groups.size} distinct styles`);
for (const g of [...groups.values()].sort((a, b) => a.cr - b.cr)) console.log(`${g.scheme} ${g.cr}/${g.need} ${g.tag}.${g.cls} fg=${g.fg} bg=${g.bg} x${g.count} "${g.text}" [${[...g.views].slice(0, 4).join(" ")}]`);
assert.equal(all.length, 0, "text below WCAG AA contrast (see list above)");
console.log("ALL PASSED: text contrast in Light and Dark");
