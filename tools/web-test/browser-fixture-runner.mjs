import { loadGeminiKey, saveGeminiKey } from "/fixture/ai-key-vault.mjs";

const frame = document.querySelector("#app"), output = document.querySelector("#result"), status = document.querySelector("#status");
const controls = [...document.querySelectorAll("button")];
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const check = (condition, message) => { if (!condition) throw new Error(message); };
const appDoc = () => frame.contentDocument;
const el = (id) => appDoc().getElementById(id);
const fixture = () => frame.contentWindow.familyHubFixture;
async function until(condition, message, timeout = 15000) {
  const deadline = performance.now() + timeout;
  while (performance.now() < deadline) { if (await condition()) return; await delay(25); }
  throw new Error(message);
}
async function ready() {
  await until(() => fixture() && el("signin") && !el("signin").classList.contains("hidden"), "The fixture app did not initialize");
}
function show(tab) { appDoc().querySelector(`button[data-tab="${tab}"]`).click(); }
async function select(name) {
  await fixture().select(name);
  if (!name) { await until(() => !el("signin").classList.contains("hidden"), "Sign-out UI did not appear"); return; }
  await until(() => el("who").textContent.includes(name === "alice" ? "Alice Fixture" : "Bob Fixture") && !el("btnSaveKey").disabled,
    `Account ${name} did not finish loading`);
  show("ai");
  await until(() => el("aiConvs").textContent.includes(name === "alice" ? "Alice private history" : "Bob private history"), "Owner history did not load");
  el("aiConvs").querySelector('[data-id="fixture-history"]').click();
  check(el("aiLog").textContent.includes(name === "alice" ? "Alice private history fixture" : "Bob private history fixture"), "The restored conversation belongs to another account");
}
async function setKey(name, value) {
  show("settings"); el("geminiKey").value = value; el("btnSaveKey").click();
  await until(async () => !el("btnSaveKey").disabled && await loadGeminiKey(fixture().ids[name]) === value, "Key save/removal did not finish");
}
function ask(text) {
  show("ai"); el("aiNew").click(); el("aiText").value = text; el("aiForm").requestSubmit();
}
const answered = () => until(() => el("aiLog").textContent.includes("Fixture answer for"), "Fixture answer did not reach the UI");
async function vaultRecord(uid) {
  const db = await new Promise((resolve, reject) => { const request = indexedDB.open("sarah-ai-credentials", 1); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  try {
    return await new Promise((resolve, reject) => { const request = db.transaction("accounts").objectStore("accounts").get(uid); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  } finally { db.close(); }
}
async function offline(value) {
  const response = await fetch("/_fixture/offline", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ offline: value }) });
  check(response.ok, "Could not set the fixture-only offline mode");
}

async function run() {
  controls.forEach((button) => { button.disabled = true; });
  output.textContent = "Running real-browser account tests…\n"; status.textContent = "Tests running";
  const passed = [];
  const pass = (label) => { passed.push(label); output.textContent += `PASS · ${label}\n`; };
  let ids;
  try {
    await offline(false);
    const previous = fixture();
    frame.src = `/fixture/?fixtureRun=${crypto.randomUUID()}#ai`;
    await until(() => fixture() && fixture() !== previous, "The fixture iframe did not reload");
    await ready(); ids = fixture().ids;
    await select("alice");
    check(!el("aiConvs").textContent.includes("Bob private history"), "Alice can see Bob's history");
    await setKey("alice", "fixture-alice-key");
    await select("bob");
    check(el("geminiKey").value === "", "Bob received Alice's key");
    check(!el("aiConvs").textContent.includes("Alice private history"), "Bob can see Alice's history");
    await setKey("bob", "fixture-bob-key");
    const stored = await vaultRecord(ids.alice);
    check(stored.key.extractable === false && stored.ciphertext instanceof ArrayBuffer && stored.iv.length === 12, "Expected native non-exportable AES-GCM credential storage");
    check(await loadGeminiKey(ids.alice) === "fixture-alice-key" && await loadGeminiKey(ids.bob) === "fixture-bob-key", "Encrypted owner keys did not round-trip");
    pass("Real IndexedDB/WebCrypto stores separate encrypted credentials for Alice and Bob");

    await select("alice");
    check(el("geminiKey").value === "••••••••", "Alice's key was not restored");
    check(!el("aiConvs").textContent.includes("Bob private history"), "Account round-trip leaked Bob's history");
    ask("Please tell a short fixture story about a lighthouse"); await answered();
    check(fixture().requests.at(-1).key === "fixture-alice-key", "Alice's request used another account's key");
    pass("A → B → A restores only the owning account's private history and key");

    fixture().holdReply = true;
    ask("Please write Alice's delayed fixture lighthouse story");
    await until(() => fixture().heldReply, "The delayed reply was not captured");
    const oldRequest = fixture().requests.at(-1), oldWriteCount = fixture().writes.length;
    await select("bob"); await select("alice");
    fixture().heldReply(); await delay(100);
    check(oldRequest.signal.aborted, "The old account request was not aborted");
    check(fixture().writes.length === oldWriteCount, "A late reply was saved after an account round-trip");
    check(!el("aiLog").textContent.includes("Fixture answer"), "The stale reply repopulated the new session");
    pass("A late provider reply cannot revive an earlier A → B → A session");

    await select("bob"); fixture().holdDecryptUid = ids.alice;
    await fixture().select("alice");
    await until(() => fixture().heldDecrypt, "The native credential decrypt result was not delayed");
    await select("bob"); fixture().heldDecrypt(); await delay(100);
    ask("Please write Bob's fresh fixture story about the moon"); await answered();
    check(fixture().requests.at(-1).key === "fixture-bob-key", "Alice's late credential load replaced Bob's key");
    check(!el("aiConvs").textContent.includes("Alice private history"), "Late credential loading changed the account history");
    pass("A late native WebCrypto key restoration cannot overwrite the next account's credential");

    const before = fixture().requests.length; fixture().quotaOnce = true;
    ask("Please test a free quota fallback with a fixture moon story"); await answered();
    const routed = fixture().requests.slice(before);
    check(routed.length === 2 && routed[0].model === "gemini-3.5-flash-lite" && routed[1].model === "gemini-3.6-flash", "Unexpected model fallback route");
    check(routed.every((request) => request.redirect === "error" && !request.body.tools && request.key === "fixture-bob-key"), "A request enabled tools, redirects, or another owner's key");
    check(fixture().forbidden.length === 0, "An unapproved external endpoint was requested");
    pass("Quota fallback uses only the pinned free-tier models with no paid tools or redirected credentials");

    await select("alice"); await setKey("alice", "");
    await select("bob");
    check(await loadGeminiKey(ids.bob) === "fixture-bob-key", "Alice's key removal affected Bob");
    await select("alice");
    check(el("geminiKey").value === "" && await loadGeminiKey(ids.alice) === "", "A removed key returned after switching accounts");
    el("btnSignOut").click();
    await until(() => !el("signin").classList.contains("hidden"), "Actual sign-out control did not clear the account");
    check(el("geminiKey").value === "" && el("aiLog").textContent === "", "Sign-out left a key or open conversation in the UI");
    pass("Removing Alice's key preserves Bob's key; sign-out clears active credentials and conversation");

    await until(() => frame.contentWindow.navigator.serviceWorker.controller, "The actual service worker did not control the app");
    const names = await caches.keys(), shellName = names.find((name) => name.startsWith("sara-web-"));
    check(shellName, "The application shell was not cached");
    const shell = await caches.open(shellName), entries = await shell.keys();
    check(entries.some((entry) => entry.url.endsWith("/fixture/ai-key-vault.mjs")), "The shell omitted its credential module");
    check(entries.some((entry) => entry.url.endsWith("/fixture/statement-csv.mjs")), "The shell omitted its statement-import module");
    check(entries.every((entry) => new URL(entry.url).origin === location.origin && !/\/users\/|\/families\/|googleapis/.test(entry.url)), "Private/provider data entered the shell cache");
    const appModuleUrl = new URL(appDoc().querySelector('script[type="module"][src^="app.js"]').getAttribute("src"), frame.contentWindow.location.href).href;
    try {
      await offline(true);
      const response = await frame.contentWindow.fetch(appModuleUrl);
      const source = await response.text();
      check(response.ok && source.includes("createAccountSession") && source.includes("/_fixture/firebase.mjs"), "The service worker did not supply the cached application module during a network failure");
    } finally { await offline(false); }
    pass("The actual service worker caches only the shell and serves the application module offline");
    check(fixture().errors.length === 0, `Application runtime errors: ${fixture().errors.join("; ")}`);
    status.textContent = `PASS · ${passed.length} browser scenarios`;
    output.textContent += `\nALL PASSED (${passed.length} browser scenarios). No live Firebase or provider requests.\n`;
    await select("alice");
  } catch (error) {
    status.textContent = "FAIL · see result below";
    output.textContent += `\nFAIL · ${error.message}\n`;
  } finally {
    await offline(false).catch(() => {});
    if (ids) await Promise.all(Object.values(ids).map((uid) => saveGeminiKey(uid, ""))).catch(() => {});
    controls.forEach((button) => { button.disabled = false; });
  }
}
document.querySelector("#run").addEventListener("click", run);
for (const name of ["alice", "bob"]) document.querySelector(`#${name}`).addEventListener("click", () => select(name).catch((error) => { status.textContent = error.message; }));
document.querySelector("#logout").addEventListener("click", () => select(null).catch((error) => { status.textContent = error.message; }));
try { await ready(); status.textContent = "Ready · select Run account tests"; }
catch (error) { status.textContent = `Fixture loading failed: ${error.message}`; }
