import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
const web = "web/legal";
const android = "app/src/main/assets/legal";
const files = readdirSync(web).sort();
const expected = ["index.html", "terms.html", "privacy.html", "disclaimer.html", "safety.html", "permissions.html", "deletion.html", "contact.html", "style.css"].sort();
assert.deepEqual(files, expected, "The eight legal pages and stylesheet must exist");
for (const file of files) {
  assert.equal(readFileSync(join(web, file), "utf8"), readFileSync(join(android, file), "utf8"), file + " differs between Android and PWA");
}
const worker = readFileSync("web/sw.js", "utf8");
for (const file of files) {
  assert.ok(worker.includes('"legal/' + file + '"'), file + " missing from offline cache");
  if (!file.endsWith(".html")) continue;
  const html = readFileSync(join(web, file), "utf8");
  for (const [, target] of html.matchAll(/href="([^"]+)"/g)) {
    assert.ok(files.includes(target), file + " links to missing local document " + target);
  }
}
const index = readFileSync("web/index.html", "utf8");
const script = readFileSync("web/app.js", "utf8");
const login = readFileSync("app/src/main/java/com/familyhub/app/ui/auth/LoginScreen.kt", "utf8");
const native = readFileSync("app/src/main/java/com/familyhub/app/MainActivity.kt", "utf8");
const settings = readFileSync("app/src/main/java/com/familyhub/app/ui/modules/FamilyScreens.kt", "utf8");
assert.match(index, /id="legalAccepted" type="checkbox"/);
assert.match(index, /id="btnSignIn"[^>]*disabled/);
assert.match(script, /if \(!\$\("legalAccepted"\)\.checked\) return/);
assert.match(login, /legalAccepted/);
assert.match(native, /LegalActivity\.intent/);
assert.match(settings, /Legal & safety/);
assert.match(readFileSync("app/src/main/AndroidManifest.xml", "utf8"), /\.LegalActivity/);
assert.match(readFileSync("web/sw.js", "utf8"), /legal\/privacy\.html/);
console.log("Legal policy parity and entry-point tests passed");
