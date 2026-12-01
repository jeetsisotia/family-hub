import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve("web"), html = readFileSync(path.join(root, "index.html"), "utf8"), worker = readFileSync(path.join(root, "sw.js"), "utf8");
const shell = JSON.parse(worker.match(/const SHELL = (\[[\s\S]*?\]);/)[1]);
const files = new Set(shell.map(file => file.replace(/^\.\//, "").split("?")[0]));
for (const file of shell) assert.ok(existsSync(path.join(root, file.split("?")[0])), `Missing shell asset: ${file}`);
for (const file of ["app.js", ...readdirSync(root).filter(file => file.endsWith(".mjs"))]) {
  const code = readFileSync(path.join(root, file), "utf8");
  for (const match of code.matchAll(/(?:from\s+|import\s*)["']\.\/([^"']+)["']/g)) assert.ok(files.has(match[1]), `${file} imports ${match[1]}, which is missing from offline shell`);
}
for (const match of html.matchAll(/(?:src|href)="((?:app\.js|styles\.css)\?[^" ]+)"/g)) assert.ok(shell.includes(match[1]), `Index and cache versions differ: ${match[1]}`);
const ids = [...html.matchAll(/\bid="([^" ]+)"/g)].map(match => match[1]);
assert.equal(new Set(ids).size, ids.length, "Duplicate HTML IDs break form and navigation bindings");
assert.match(html, /id="sideNav"/);
assert.match(html, /class="top"/);
assert.match(html, /id="family"/);
assert.match(html, /id="space"/);
console.log(`ALL PASSED: ${shell.length} cached assets, local imports, matching versions and unique HTML IDs.`);
