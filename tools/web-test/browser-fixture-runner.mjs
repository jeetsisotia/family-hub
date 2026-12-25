import { loadGeminiCredential, loadGeminiKey, saveGeminiKey } from "/fixture/ai-key-vault.mjs";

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
function change(element, event) { element.dispatchEvent(new frame.contentWindow.Event(event, { bubbles: true })); }
async function setKey(name, value, confirmed = !!value) {
  show("settings"); el("geminiKey").value = value; change(el("geminiKey"), "input");
  el("geminiFreeTierConfirmed").checked = !!value && confirmed; change(el("geminiFreeTierConfirmed"), "change");
  el("btnSaveKey").click();
  await until(async () => {
    const stored = await loadGeminiCredential(fixture().ids[name]);
    return !el("btnSaveKey").disabled && stored.key === value && stored.freeTierConfirmed === (!!value && confirmed);
  }, "Key/confirmation save did not finish");
}
async function confirmKey(name, confirmed) {
  show("settings"); check(el("geminiKey").value === "••••••••", "Expected the saved masked key");
  el("geminiFreeTierConfirmed").checked = confirmed; change(el("geminiFreeTierConfirmed"), "change");
  if (confirmed) el("btnSaveKey").click();
  await until(async () => !el("btnSaveKey").disabled && (await loadGeminiCredential(fixture().ids[name])).freeTierConfirmed === confirmed,
    "Masked key confirmation/revocation did not finish");
}
function ask(text) {
  show("ai"); el("aiNew").click(); el("aiText").value = text; el("aiForm").requestSubmit();
}
// The answer streams in; it counts as answered once it is saved (no pending, still-arriving message).
const answered = () => until(() => el("aiLog").textContent.includes("Fixture answer for") && !el("aiLog").querySelector(".pending"), "Fixture answer did not reach the UI");
async function vaultRecord(uid) {
  const db = await new Promise((resolve, reject) => { const request = indexedDB.open("sarah-ai-credentials", 1); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  try {
    return await new Promise((resolve, reject) => { const request = db.transaction("accounts").objectStore("accounts").get(uid); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  } finally { db.close(); }
}
async function seedLegacyKey(uid, value) {
  await saveGeminiKey(uid, value); // Create the native store, then replace only this fixture UID with the older format.
  const { key } = await vaultRecord(uid), iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(uid) }, key, new TextEncoder().encode(value));
  const db = await new Promise((resolve, reject) => { const request = indexedDB.open("sarah-ai-credentials", 1); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction("accounts", "readwrite");
      tx.objectStore("accounts").put({ key, iv, ciphertext }, uid);
      tx.oncomplete = resolve; tx.onabort = () => reject(tx.error);
    });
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
  let ids, peerFrame;
  try {
    await offline(false);
    const previous = fixture();
    frame.src = `/fixture/?fixtureRun=${crypto.randomUUID()}#ai`;
    await until(() => fixture() && fixture() !== previous, "The fixture iframe did not reload");
    await ready(); ids = fixture().ids;
    await seedLegacyKey(ids.alice, "fixture-legacy-key");
    await select("alice");
    check(!el("geminiFreeTierConfirmed").checked, "Legacy credentials inherited a billing confirmation");
    const initialRequests = fixture().requests.length;
    ask("Please test an unconfirmed legacy key with a fixture lighthouse story");
    await until(() => el("aiLog").textContent.includes("Cloud AI is paused"), "An unconfirmed key did not stay local");
    check(fixture().requests.length === initialRequests, "An unconfirmed legacy key made a cloud request");
    await confirmKey("alice", true);
    ask("Please tell an explicitly confirmed fixture lighthouse story"); await answered();
    check(fixture().requests.at(-1).key === "fixture-legacy-key", "Explicit confirmation did not enable the saved key");
    fixture().holdReply = true;
    ask("Please delay this confirmed fixture request while its configuration is revoked");
    await until(() => fixture().heldReply, "The pre-revocation request was not captured");
    const revokedRequest = fixture().requests.at(-1), writesBeforeRevocation = fixture().writes.length;
    await confirmKey("alice", false);
    check(revokedRequest.signal.aborted, "Revocation did not cancel the active cloud request");
    fixture().heldReply(); await delay(100);
    check(fixture().writes.length === writesBeforeRevocation, "A revoked answer was saved");
    await setKey("alice", "fixture-replacement-key", false);
    const requestsBeforeReplacement = fixture().requests.length;
    ask("Please test a replacement key without another confirmation");
    await until(() => el("aiLog").textContent.includes("Cloud AI is paused"), "A replacement key inherited eligibility");
    check(fixture().requests.length === requestsBeforeReplacement, "An unconfirmed replacement made a cloud request");
    pass("Legacy and replacement keys stay blocked until explicit confirmation; revocation cancels an active request");

    await select("alice");
    check(!el("aiConvs").textContent.includes("Bob private history"), "Alice can see Bob's history");
    await setKey("alice", "fixture-alice-key");
    show("money");
    const gst = (name) => appDoc().querySelector(`[data-gst-${name}]`);
    gst("amount").value = "12345.67";
    gst("rate").value = "7.5";
    gst("form").requestSubmit();
    check(gst("result").textContent.includes("12,345.67"), "Alice's GST estimate did not render");
    show("health");
    const interval = (name) => appDoc().querySelector(`[data-interval-${name}]`);
    interval("work").value = "99";
    interval("rounds").value = "13";
    interval("form").requestSubmit();
    check(interval("status").textContent.includes("round 1 of 13"), "Alice's custom interval did not start");
    const appWindow = frame.contentWindow;
    const nativeInputClick = appWindow.HTMLInputElement.prototype.click;
    let openedPicker, resolveCamera, stoppedTracks = 0;
    appWindow.HTMLInputElement.prototype.click = function () {
      if (this.type === "file") openedPicker = this;
      else nativeInputClick.call(this);
    };
    Object.defineProperty(appWindow.navigator.mediaDevices, "getUserMedia", { configurable: true,
      value: () => new Promise(resolve => { resolveCamera = resolve; }) });
    const finishPicker = (picker, name) => {
      const transfer = new appWindow.DataTransfer();
      transfer.items.add(new appWindow.File(["synthetic attachment"], name, { type: "text/plain" }));
      picker.files = transfer.files;
      picker.dispatchEvent(new appWindow.Event("change", { bubbles: true }));
    };
    show("chat");
    el("btnAttach").click();
    const alicePicker = openedPicker;
    check(alicePicker && alicePicker.isConnected, "Alice's native chooser did not open");
    el("btnChatCamera").click();
    check(resolveCamera && el("sarahCameraDialog").open, "Alice's camera permission did not start");
    await select("bob");
    check(el("geminiKey").value === "", "Bob received Alice's key");
    check(!el("aiConvs").textContent.includes("Alice private history"), "Bob can see Alice's history");
    show("chat");
    el("btnAttach").click();
    const bobPicker = openedPicker, writesBeforeSelection = fixture().writes.length;
    check(!alicePicker.isConnected && bobPicker !== alicePicker && bobPicker.isConnected,
      "The chooser was not bound to its original account");
    check(!el("sarahCameraDialog").open, "Alice's camera dialog stayed open in Bob's account");
    resolveCamera({ getTracks: () => [{ stop() { stoppedTracks++; } }] });
    finishPicker(alicePicker, "alice-private.txt");
    await until(() => stoppedTracks === 1, "The delayed camera permission did not release its stale stream");
    check(fixture().writes.length === writesBeforeSelection, "Alice's delayed chooser sent a file into Bob's chat");
    finishPicker(bobPicker, "bob-current.txt");
    await until(() => fixture().writes.slice(writesBeforeSelection).some(write =>
      write.path.startsWith(`families/family-${ids.bob}/chats/family/messages/`) && write.uid === ids.bob),
    "Bob's current chooser did not send to his own chat");
    appWindow.HTMLInputElement.prototype.click = nativeInputClick;
    delete appWindow.navigator.mediaDevices.getUserMedia;
    show("money");
    check(gst("amount").value === gst("amount").defaultValue && gst("rate").value === gst("rate").defaultValue &&
      !gst("result").textContent.includes("12,345.67"), "Bob received Alice's GST inputs or estimate");
    show("health");
    check(interval("work").value === interval("work").defaultValue && interval("rounds").value === interval("rounds").defaultValue &&
      interval("status").textContent === "Ready to train", "Bob received Alice's custom interval");
    await setKey("bob", "fixture-bob-key");
    const stored = await vaultRecord(ids.alice);
    check(stored.version === 2 && stored.key.extractable === false && stored.ciphertext instanceof ArrayBuffer && stored.iv.length === 12, "Expected native versioned non-exportable AES-GCM credential storage");
    check(await loadGeminiKey(ids.alice) === "fixture-alice-key" && await loadGeminiKey(ids.bob) === "fixture-bob-key", "Encrypted owner keys did not round-trip");
    pass("Real IndexedDB/WebCrypto stores separate encrypted credentials for Alice and Bob");

    const maker = appDoc().querySelector('dialog[aria-label="Create a GIF"]');
    const caption = maker.querySelector("textarea");
    const preview = maker.querySelector("img");
    const sendGif = maker.querySelector("[data-send]");
    const generateCaption = text => {
      show("chat");
      appDoc().querySelector(".sarah-more-button").click();
      appDoc().querySelector('[data-share="gif"]').click();
      const create = [...el("sarahChatShareDialog").querySelectorAll("button")].find(button =>
        button.textContent === "Create a GIF");
      create.click();
      caption.value = text;
      change(caption, "input");
      maker.querySelector("[data-local]").click();
      check(maker.open && !sendGif.disabled && preview.src.startsWith("blob:"), "Expected a local GIF preview");
    };
    const requestsBeforeGif = fixture().requests.length;
    generateCaption("Bob's route-private caption");
    show("home");
    check(!maker.open && !caption.value && sendGif.disabled && !preview.hasAttribute("src"),
      "Leaving chat retained a private GIF draft");
    generateCaption("Bob sends this GIF");
    const writesBeforeGif = fixture().writes.length;
    sendGif.click();
    await until(() => fixture().writes.slice(writesBeforeGif).some(write =>
      write.path.startsWith(`families/family-${ids.bob}/chats/family/messages/`) && write.uid === ids.bob),
    "A generated GIF did not reach the initiating family's chat");
    generateCaption("Bob's account-private caption");
    await select("alice");
    check(!maker.open && !caption.value && sendGif.disabled && !preview.hasAttribute("src"),
      "An account switch retained the previous GIF draft");
    check(fixture().requests.length === requestsBeforeGif, "Creating a GIF used a provider credential");
    check(el("geminiKey").value === "••••••••", "Alice's key was not restored");
    check(!el("aiConvs").textContent.includes("Bob private history"), "Account round-trip leaked Bob's history");
    ask("Please tell a short fixture story about a lighthouse"); await answered();
    check(fixture().requests.at(-1).key === "fixture-alice-key", "Alice's request used another account's key");
    pass("A → B → A restores only the owning account's private history and key");

    // An attachment goes with one question only, as inline data, and is never saved with the conversation.
    show("ai");
    const dt = new frame.contentWindow.DataTransfer(); dt.items.add(new frame.contentWindow.File(["fixture attachment text"], "fixture-note.txt", { type: "text/plain" }));
    el("aiFile").files = dt.files; change(el("aiFile"), "change");
    await until(() => !el("aiAttached").classList.contains("hidden"), "The attachment was not shown");
    ask("What does the attached note say?"); await answered();
    const sent = fixture().requests.at(-1).body.contents.at(-1).parts;
    check(sent.some((p) => p.inline_data?.mime_type === "text/plain" && p.inline_data.data === btoa("fixture attachment text")), "The attachment was not sent with the question");
    check(el("aiAttached").classList.contains("hidden"), "The attachment stayed after sending");
    check(!JSON.stringify(fixture().requests.at(-1).body.contents.slice(0, -1)).includes("inline_data"), "An earlier turn carried file data");
    const dt2 = new frame.contentWindow.DataTransfer(); dt2.items.add(new frame.contentWindow.File(["x"], "carry.txt", { type: "text/plain" }));
    el("aiFile").files = dt2.files; change(el("aiFile"), "change");
    await until(() => !el("aiAttached").classList.contains("hidden"), "The second attachment was not shown");
    await select("bob"); await select("alice");
    check(el("aiAttached").classList.contains("hidden"), "An attachment survived an account switch");
    pass("Attachments go with one question only and never survive an account switch");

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
    pass("Quota fallback uses only the pinned models with explicit confirmation and no paid tools or redirected credentials");

    await select("alice");
    peerFrame = document.createElement("iframe"); peerFrame.title = "Second account-isolation test tab";
    document.body.appendChild(peerFrame);
    const peerFixture = () => peerFrame.contentWindow.familyHubFixture;
    const peerEl = (id) => peerFrame.contentDocument.getElementById(id);
    const openPeer = async () => {
      const previousPeer = peerFixture();
      peerFrame.src = `/fixture/?fixtureOwner=${encodeURIComponent(fixture().ownerRun)}&peerRun=${crypto.randomUUID()}#ai`;
      await until(() => peerFixture() && peerFixture() !== previousPeer && peerEl("signin"), "The second PWA did not initialize");
      await peerFixture().select("alice");
      await until(() => !peerEl("btnSaveKey").disabled && peerEl("geminiFreeTierConfirmed").checked,
        "The second PWA did not restore the same owner's confirmed native credential");
    };
    const askPeer = (text) => {
      peerFrame.contentDocument.querySelector('button[data-tab="ai"]').click();
      peerEl("aiNew").click(); peerEl("aiText").value = text; peerEl("aiForm").requestSubmit();
    };
    await openPeer();
    peerFixture().holdReply = true;
    askPeer("Please hold the second tab's fixture lighthouse answer during revocation");
    await until(() => peerFixture().heldReply, "The second tab's request was not captured");
    const peerRequest = peerFixture().requests.at(-1), peerWrites = peerFixture().writes.length;
    await confirmKey("alice", false);
    await until(() => peerRequest.signal.aborted && !peerEl("geminiFreeTierConfirmed").checked,
      "The native key-free notice did not pause the second tab");
    const peerRequests = peerFixture().requests.length;
    askPeer("Please attempt a fresh second-tab request after the saved key was revoked");
    await until(() => peerEl("aiLog").textContent.includes("Cloud AI is paused"), "The revoked second tab did not stay local");
    check(peerFixture().requests.length === peerRequests, "The second tab sent a new request after revocation");
    const afterLocalWrites = peerFixture().writes.length;
    peerFixture().heldReply(); await delay(100);
    check(peerFixture().writes.length === afterLocalWrites && afterLocalWrites > peerWrites, "A revoked peer answer was saved");
    check(peerFixture().errors.length === 0 && peerFixture().forbidden.length === 0, "The second tab had a runtime or endpoint error");

    await confirmKey("alice", true);
    await openPeer();
    peerFixture().holdCredentialNotices = true; peerFixture().holdReply = true;
    const peerRevision = (await loadGeminiCredential(ids.alice)).revision;
    askPeer("Please hold the second tab's answer across same-key revoke and reconfirm");
    await until(() => peerFixture().heldReply, "The same-key delayed peer reply was not captured");
    const delayedRequest = peerFixture().requests.at(-1), writesBeforeEpochChange = peerFixture().writes.length;
    await confirmKey("alice", false); await confirmKey("alice", true);
    check((await loadGeminiCredential(ids.alice)).revision !== peerRevision, "Same-key reconfirmation reused the stored credential revision");
    await until(() => peerFixture().heldCredentialNotices.length >= 2, "The native peer notices were not delayed");
    check(!delayedRequest.signal.aborted, "The notification delay did not preserve the stale in-memory request for the revision check");
    peerFixture().heldReply();
    await until(() => delayedRequest.signal.aborted && !peerEl("geminiFreeTierConfirmed").checked,
      "The authoritative encrypted revision did not reject the stale same-key response");
    check(peerFixture().writes.length === writesBeforeEpochChange, "A prior same-key credential revision saved a response");
    peerFixture().releaseCredentialNotices();
    check(peerFixture().errors.length === 0 && peerFixture().forbidden.length === 0, "The delayed-notice peer had a runtime or endpoint error");
    peerFrame.remove(); peerFrame = null;
    pass("A second PWA tab honors revocation and rejects old same-key replies even when native change notices are delayed");

    await select("alice"); await setKey("alice", "");
    await select("bob");
    check(await loadGeminiKey(ids.bob) === "fixture-bob-key", "Alice's key removal affected Bob");
    await select("alice");
    check(el("geminiKey").value === "" && await loadGeminiKey(ids.alice) === "", "A removed key returned after switching accounts");
    el("btnSignOut").click();
    await until(() => !el("signin").classList.contains("hidden"), "Actual sign-out control did not clear the account");
    check(el("geminiKey").value === "" && el("aiLog").textContent === "", "Sign-out left a key or open conversation in the UI");
    pass("Removing Alice's key preserves Bob's key; sign-out clears active credentials and conversation");

    function showSpace(space) {
      show("today");
      el("space").value = space;
      change(el("space"), "change");
    }
    const items = () => el("todayItems").textContent;
    await select("alice");
    showSpace("all");
    await until(() => items().includes("Alice personal task") && items().includes("Alice family task"), "Both collections did not sync to Today");
    showSpace("personal");
    await until(() => items().includes("Alice personal task") && !items().includes("Alice family task"),
      "A shared task entered Personal because of its stored attribution");
    showSpace("all");
    await fixture().selectFamilyFromPhone(true);
    await until(() => el("family").value === `alternate-${ids.alice}` && items().includes("Alice alternate task"),
      "The phone's active-family change did not reach the PWA");
    check(items().includes("Alice personal task") && !items().includes("Alice family task"),
      "Switching families dropped private tasks or kept the previous family's tasks");
    el("family").value = `family-${ids.alice}`;
    change(el("family"), "change");
    await until(() => fixture().activeFamily("alice") === `family-${ids.alice}` && items().includes("Alice family task"),
      "The PWA did not write the active family to the shared profile used by Android");
    check(items().includes("Alice personal task") && !items().includes("Alice alternate task"),
      "The browser family switch dropped private tasks or kept the previous family's tasks");
    const browser = frame.contentWindow;
    browser.dispatchEvent(new browser.ErrorEvent("error", {
      error: new browser.TypeError("Alice private message"), filename: browser.location.href + "?private=alice", lineno: 30
    }));
    show("settings");
    await until(() => el("problemNote").textContent.includes("TypeError"), "The current session did not show its diagnostic");
    check(!el("problemNote").textContent.includes("Alice private message"), "Diagnostic included raw error text");
    await select("bob");
    show("settings");
    await until(() => el("problemCopy").disabled && el("problemNote").textContent.includes("No problems recorded"),
      "The next account received the prior account's diagnostic");
    showSpace("all");
    await until(() => items().includes("Bob personal task") && items().includes("Bob family task"),
      "The next account's records did not sync");
    check(!items().includes("Alice"), "Changing accounts retained the previous account's records");
    showSpace("personal");
    await until(() => items().includes("Bob personal task") && !items().includes("Bob family task"),
      "Switching to Personal retained shared records");
    check(!items().includes("Alice"), "Personal retained the previous account's records");
    showSpace("all");
    pass("The PWA exchanges active-family changes through the phone’s profile contract and isolates Personal records");

    await select("alice");
    show("money");
    el("txMonth").value = "all";
    change(el("txMonth"), "input");
    const purchaseRow = () => el("txList").querySelector('[data-id="purchase"][data-priv="false"]');
    await until(purchaseRow, "The refund purchase did not sync");
    purchaseRow().click();
    check(el("txRefundChoice").options.length === 1 && el("txRefundChoice").textContent.includes("Alice partial refund"),
      "A Personal credit with the same id was offered for a Family purchase");
    const purchase = () => fixture().expense("alice", "purchase", false);
    const funding = el("txPaid");
    check(funding.value === "|" && funding.textContent.includes("Alice household account") &&
      !funding.textContent.includes("Alice personal account"), "Family funding was guessed or mixed with Personal");
    el("txPrivate").checked = true; change(el("txPrivate"), "change");
    check(funding.value === "|" && funding.textContent.includes("Alice personal account") &&
      !funding.textContent.includes("Alice household account"), "Changing to Personal reused a Family funding option");
    el("txPrivate").checked = false; change(el("txPrivate"), "change");
    funding.value = "account|funding";
    el("txSave").click();
    await until(() => purchase()?.account === "Alice household account", "The matching Family account did not save");
    check(purchase().accountId === "funding" && !purchase().paymentMethod, "Linking a funding instrument guessed a payment rail");
    purchaseRow().click();
    const familyCredit = () => fixture().expense("alice", "credit", false);
    const privateCredit = () => fixture().expense("alice", "credit", true);
    const apply = () => el("txRefundApply").click();
    fixture().refundFailure = "before";
    apply();
    await until(() => el("txRefundStatus").textContent.includes("try again"), "The interruption was not shown");
    check(!purchase().refundAmount && !familyCredit().refundOf, "An interrupted transaction wrote one side of the link");
    fixture().refundFailure = "after";
    apply();
    await until(() => purchase().refundAmount === 140 && familyCredit().refundOf === "purchase" &&
      !el("txRefundApply").disabled, "The committed refund or interruption did not reach the app");
    const committedWrites = fixture().writes.length;
    apply();
    await until(() => !el("txDialog").open, "Retry did not finish");
    check(fixture().writes.length === committedWrites && purchase().refundAmount === 140,
      "Retrying after an interrupted acknowledgment applied the refund twice");
    await until(() => purchaseRow()?.textContent.includes("Original"), "The purchase did not show its refund");
    purchaseRow().click();
    apply();
    await until(() => !el("txDialog").open, "Unlink did not finish");
    check(purchase().refundAmount === 0 && !familyCredit().refundOf && familyCredit().isRefund &&
      !privateCredit().refundOf && privateCredit().amountInr === 120, "Unlink changed the wrong credit or did not restore the purchase");
    pass("Refunds commit together, survive interrupted acknowledgment, unlink safely and preserve Personal isolation");

    // An installed worker intentionally does not claim existing editors or
    // other PWA tabs. Wait for activation before opening a fresh real app
    // document; do not reload or disturb the preceding account scenarios.
    const serviceWorkers = frame.contentWindow.navigator.serviceWorker;
    let registration;
    await until(async () => {
      registration = await serviceWorkers.getRegistration();
      return registration?.active?.state === "activated";
    }, "The actual service worker did not activate", 45000);
    peerFrame = document.createElement("iframe");
    peerFrame.title = "Fresh controlled PWA for offline acceptance";
    const peerURL = new URL(registration.scope);
    peerURL.searchParams.set("fixtureOwner", fixture().ownerRun);
    peerURL.searchParams.set("peerRun", crypto.randomUUID());
    peerURL.hash = "ai";
    peerFrame.src = peerURL.href;
    document.body.appendChild(peerFrame);
    await until(() => peerFrame.contentWindow.location.href === peerURL.href &&
      peerFrame.contentWindow.familyHubFixture &&
      peerFrame.contentWindow.navigator.serviceWorker.controller?.scriptURL === registration.active.scriptURL,
      "The actual service worker did not control a fresh app page", 30000);
    const names = await caches.keys(), scopeSuffix = ":" + encodeURIComponent(registration.scope);
    const shellName = names.find((name) => name.startsWith("sara-web-") && name.endsWith(scopeSuffix));
    check(shellName, "The application shell was not cached");
    const shell = await caches.open(shellName), entries = await shell.keys();
    check(entries.some((entry) => entry.url.endsWith("/fixture/ai-key-vault.mjs")), "The shell omitted its credential module");
    check(entries.some((entry) => entry.url.endsWith("/fixture/statement-csv.mjs")), "The shell omitted its statement-import module");
    check(entries.every((entry) => new URL(entry.url).origin === location.origin && !/\/users\/|\/families\/|googleapis/.test(entry.url)), "Private/provider data entered the shell cache");
    const appModuleUrl = new URL(appDoc().querySelector('script[type="module"][src^="app.js"]').getAttribute("src"), frame.contentWindow.location.href).href;
    try {
      await offline(true);
      const response = await peerFrame.contentWindow.fetch(appModuleUrl);
      const source = await response.text();
      check(response.ok && source.includes("createAccountSession") && source.includes("/_fixture/firebase.mjs"), "The service worker did not supply the cached application module during a network failure");
    } finally { await offline(false); }
    check(peerFrame.contentWindow.familyHubFixture.errors.length === 0 &&
      peerFrame.contentWindow.familyHubFixture.forbidden.length === 0,
      "The fresh controlled PWA had a runtime or endpoint error");
    peerFrame.remove(); peerFrame = null;
    pass("The actual service worker caches only the shell and serves the application module offline");
    check(fixture().errors.length === 0, `Application runtime errors: ${fixture().errors.join("; ")}`);
    status.textContent = `PASS · ${passed.length} browser scenarios`;
    output.textContent += `\nALL PASSED (${passed.length} browser scenarios). No live Firebase or provider requests.\n`;
    await select("alice");
  } catch (error) {
    status.textContent = "FAIL · see result below";
    output.textContent += `\nFAIL · ${error.message}\n`;
  } finally {
    peerFrame?.remove();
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
