import {
  calculate, formatToolNumber, TOOL_UNITS, convertUnit, typedCurrency, toolClock,
  emptyStopwatch, stopwatchElapsed, stopwatchAction, emptyTimer, timerRemaining, timerAction,
  worldClocks, TRANSLATION_LANGUAGES, translationUrl, weatherUrl,
  makeQr, qrSvg, decodeQrPixels, utilityCapabilities,
} from "./utility-tools.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const keyFor = (state) => `${state.user?.uid || ""}/${state.familyId || ""}`;
const TABS = [["calculator", "Calculator"], ["converter", "Converter"], ["time", "Timers & clocks"], ["qr", "QR codes"], ["more", "More tools"]];

/** Local-only utilities. Adapter: {getState,captureScope,assertScope,isActive?}.
 * No commit adapter is needed: calculator text, rates, clock state and QR images
 * never enter Firestore. isActive should report whether Tools is the visible app
 * page. Call hide() when leaving Tools, reset() at account/family teardown, and
 * destroy() on unmount. Both stop camera tracks and invalidate pending scans.
 * Optional environment/now/monotonicNow hooks support permission-free tests.
 */
export function mountUtilityPanel(container, adapter) {
  if (!container || !["getState", "captureScope", "assertScope"].every((key) => typeof adapter?.[key] === "function")) throw new Error("Utilities require state and session adapters.");
  const environment = adapter.environment || globalThis, doc = environment.document, wallNow = adapter.now || (() => Date.now());
  const monotonicNow = adapter.monotonicNow || (() => environment.performance?.now() ?? wallNow());
  container.dataset.utilityPanel = "";
  container.innerHTML = `
    <style>
      [data-utility-panel] .utility-tabs,[data-utility-panel] .utility-actions { display:flex; flex-wrap:wrap; gap:8px; }
      [data-utility-panel] .utility-tabs { margin:0 0 16px; }
      [data-utility-panel] .utility-tabs [aria-pressed="true"] { color:var(--accent); border-color:var(--accent); }
      [data-utility-panel] .utility-form { display:grid; gap:12px; }
      [data-utility-panel] .utility-form label { display:grid; gap:5px; }
      [data-utility-panel] .utility-form :is(input,select,textarea) { width:100%; min-width:0; }
      [data-utility-panel] textarea { font:inherit; color:var(--fg); background:var(--card); border:1px solid var(--line); border-radius:10px; padding:10px; }
      [data-utility-panel] .utility-keypad { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; margin-top:12px; }
      [data-utility-panel] .utility-keypad button { min-height:44px; }
      [data-utility-panel] .utility-display { font-family:ui-monospace,monospace; font-size:clamp(1.6rem,5vw,2.7rem); font-weight:700; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; margin:16px 0; }
      [data-utility-panel] .utility-calc-input { font-family:ui-monospace,monospace; font-size:1.25rem; text-align:right; }
      [data-utility-panel] .utility-result { font-size:1.15rem; font-weight:700; overflow-wrap:anywhere; min-height:1.6em; }
      [data-utility-panel] .utility-check { display:flex; gap:6px; align-items:center; }
      [data-utility-panel] .utility-check input { width:auto; }
      [data-utility-panel] .utility-history { max-height:17rem; overflow:auto; }
      [data-utility-panel] .utility-history button { text-align:left; overflow-wrap:anywhere; white-space:normal; }
      [data-utility-panel] .utility-qr { display:grid; place-items:center; margin:16px 0; }
      [data-utility-panel] .utility-qr svg { width:min(100%,320px); height:auto; background:#fff; border-radius:8px; }
      [data-utility-panel] video { display:block; width:100%; max-height:22rem; background:#111; border-radius:12px; margin:12px 0; }
      [data-utility-panel] .utility-read { white-space:pre-wrap; overflow-wrap:anywhere; max-height:15rem; overflow:auto; }
      [data-utility-panel] .utility-clock-list li { display:flex; gap:12px; align-items:center; justify-content:space-between; flex-wrap:wrap; }
      [data-utility-panel] .utility-clock-list time { font-variant-numeric:tabular-nums; font-weight:700; }
      [data-utility-panel] .utility-file { max-width:100%; }
    </style>
    <div class="card"><div class="eyebrow">Everyday helpers</div><h3>A useful little toolbox</h3><p class="small muted">Calculate, convert, time a task or read a QR code. These tools work on this device and do not add records to your family.</p><p class="small muted" data-u="status" role="status" aria-live="polite"></p></div>
    <nav class="utility-tabs" aria-label="Utilities">${TABS.map(([key, title]) => `<button class="btn" type="button" data-utility-tab="${key}" aria-pressed="${key === "calculator"}">${title}</button>`).join("")}</nav>
    <section data-utility-view="calculator"><div class="grid two"><article class="card"><h3>Calculator</h3><form class="utility-form" data-u="calculatorForm">
      <label class="small">Expression<input class="utility-calc-input" data-u="expression" autocomplete="off" spellcheck="false" maxlength="1024" placeholder="0"></label>
      <div class="utility-actions"><label class="utility-check small"><input type="checkbox" data-u="scientific"> Scientific</label><label class="utility-check small"><input type="checkbox" data-u="radians"> Radians</label></div>
      <output class="utility-result" data-u="calcResult" aria-live="polite"></output><div data-u="scientificKeys" class="utility-keypad hidden">
        ${["sin", "cos", "tan", "^", "asin", "acos", "atan", "!", "ln", "log", "√", "π", "e", "abs", "(", ")"].map((key) => `<button type="button" class="btn" data-utility-key="${key}">${key}</button>`).join("")}</div>
      <div class="utility-keypad">${["C", "⌫", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "(", "0", ".", "="].map((key) => `<button type="${key === "=" ? "submit" : "button"}" class="btn ${key === "=" ? "primary" : ""}" data-utility-key="${key}" ${key === "⌫" ? 'aria-label="Backspace"' : key === "C" ? 'aria-label="Clear expression"' : ""}>${key}</button>`).join("")}</div>
      <p class="small muted">Angles use degrees unless Radians is checked. Signs bind before powers, as on mobile: −2^2 = 4. Brackets make the intended order explicit.</p></form></article>
      <article class="card"><div class="row wrap"><h3 class="grow">Calculation history</h3><button class="btn" type="button" data-u="clearHistory">Clear</button></div><p class="small muted">Kept for this session on this device.</p><ul class="list utility-history" data-u="calcHistory"></ul></article></div></section>
    <section data-utility-view="converter" class="hidden"><article class="card"><h3>Units &amp; currency</h3><form class="utility-form" data-u="converterForm"><div class="grid two">
      <label>Category<select data-u="category">${[...Object.keys(TOOL_UNITS), "Currency"].map((value) => `<option>${value}</option>`).join("")}</select></label><label>Value<input data-u="convertValue" type="number" step="any" value="1"></label></div>
      <div class="grid two" data-u="unitFields"><label>From<select data-u="fromUnit"></select></label><label>To<select data-u="toUnit"></select></label></div>
      <button class="btn" type="button" data-u="swap">Swap units</button><div class="grid two hidden" data-u="currencyFields"><label>Currency code<input data-u="currencyCode" value="USD" maxlength="3" autocomplete="off"></label><label>Rupees for 1 unit of that currency<input data-u="rate" type="number" min="0" step="any" placeholder="Type the rate you checked"></label></div>
      <output class="utility-result" data-u="conversion" aria-live="polite"></output><p class="small muted" data-u="conversionNote"></p><a class="btn hidden" data-u="rateLookup" target="_blank" rel="noopener noreferrer">Look up today's rate</a></form></article></section>
    <section data-utility-view="time" class="hidden"><div class="grid two"><article class="card"><h3>Stopwatch</h3><div class="utility-display" data-u="stopwatch">00:00.0</div>
      <div class="utility-actions"><button type="button" class="btn primary" data-u="stopwatchToggle">Start</button><button type="button" class="btn" data-u="lap">Lap</button><button type="button" class="btn" data-u="stopwatchReset">Reset</button></div><ul class="list utility-history" data-u="laps"></ul></article>
      <article class="card"><h3>Countdown</h3><div class="utility-display" data-u="timer">00:00</div><label class="small">Minutes<input data-u="minutes" type="number" min="0.001" max="10080" step="any" value="5"></label>
      <label class="utility-check small"><input type="checkbox" data-u="sound" checked> Sound when finished</label><p class="small muted" data-u="timerState" role="status" aria-live="polite"></p>
      <div class="utility-actions"><button class="btn primary" type="button" data-u="timerToggle">Start</button><button class="btn" type="button" data-u="timerReset">Reset</button></div>
      <p class="small muted">Keep this web page open. Browsers can suspend background pages and sounds; use your phone's clock app for an alarm that must ring while the device is locked.</p></article></div>
      <article class="card"><h3>World clock</h3><ul class="list utility-clock-list" data-u="world"></ul></article></section>
    <section data-utility-view="qr" class="hidden"><div class="grid two"><article class="card"><h3>Make a QR code</h3><form class="utility-form" data-u="qrForm"><label>Text or link<textarea data-u="qrText" rows="4" maxlength="2048" placeholder="A link, message or contact detail"></textarea></label><button class="btn primary" type="submit">Create QR code</button></form>
      <div class="utility-qr" data-u="qrImage"></div><button class="btn" type="button" data-u="downloadQr" disabled>Download SVG</button><p class="small muted">Generated here on your device. The downloaded image has the same content you entered.</p></article>
      <article class="card"><h3>Read a QR code</h3><p class="small muted" data-u="scanCapability">Checking this browser's camera and image support…</p>
        <label class="small">Choose a QR picture<input class="utility-file" data-u="qrFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif"></label>
        <div class="utility-actions"><button class="btn primary" type="button" data-u="cameraStart" disabled>Scan with camera</button><button class="btn" type="button" data-u="cameraStop" disabled>Stop camera</button></div>
        <video class="hidden" data-u="video" autoplay muted playsinline></video><p class="small muted" data-u="scanState" role="status" aria-live="polite"></p>
        <div class="utility-read" data-u="scanResult"></div><button class="btn" type="button" data-u="copyScan" disabled>Copy text</button><p class="small muted">Images and camera frames are read locally. Scanned text is displayed for review; links never open automatically.</p></article></div></section>
    <section data-utility-view="more" class="hidden"><div class="grid two"><article class="card"><h3>Translate</h3><div class="utility-form"><label>Text<textarea data-u="translateText" rows="4" maxlength="5000"></textarea></label><label>Translate to<select data-u="language">${TRANSLATION_LANGUAGES.map((language) => `<option value="${language.code}">${language.name}</option>`).join("")}</select></label><a class="btn primary" data-u="translateLink" target="_blank" rel="noopener noreferrer">Translate with Google</a><p class="small muted">The button opens Google Translate with the text you entered.</p></div></article>
      <article class="card"><h3>Weather</h3><div class="utility-form"><label>City<input data-u="city" maxlength="200" placeholder="City or region"></label><a class="btn primary" data-u="weatherLink" target="_blank" rel="noopener noreferrer">Show forecast on Google</a></div><p class="small muted">Opens a weather search. SARAH AI does not have its own live weather feed.</p><h3>Browser information</h3><p class="small muted" data-u="browserInfo"></p></article></div>
      <article class="card"><h3>Phone tools</h3><p class="small muted">Phone alarms, compass, flashlight and smart-home app controls depend on device support. Use the Android app for its integrated phone tools. Web document-to-PDF scanning and voice recording are still pending.</p></article></section>`;
  const $ = (name) => container.querySelector(`[data-u="${name}"]`), listeners = [], objectUrls = new Set();
  const on = (node, type, handler) => { if (!node?.addEventListener) return; node.addEventListener(type, handler); listeners.push(() => node.removeEventListener(type, handler)); };
  const html = (node, value) => { if (node.dataset.rendered !== value) { node.innerHTML = value; node.dataset.rendered = value; } };
  let context = "", viewScope = null, revision = 0, scanGeneration = 0, disposed = false, tab = "calculator", hidden = false;
  let history = [], stopwatch = emptyStopwatch(), timer = emptyTimer(), qrMarkup = "", camera = null, cameraStarting = false, scanTimer = null, scanningFile = false;
  let audio = null, capabilities = null, capabilitiesPromise = null, lastWorldSecond = -1;
  const active = () => !hidden && (typeof adapter.isActive === "function" ? !!adapter.isActive() : !container.closest?.(".hidden"));
  const say = (value) => { $("status").textContent = value; };
  function assertView() { if (!viewScope || context !== keyFor(adapter.getState())) throw new Error("Your account or family changed. Open this tool again."); adapter.assertScope(viewScope); }
  function current(scope, rev) { try { adapter.assertScope(scope); return rev === revision && !disposed && context === keyFor(adapter.getState()); } catch { return false; } }
  function revoke(url) { if (url) { environment.URL.revokeObjectURL(url); objectUrls.delete(url); } }
  function stopCamera() {
    scanGeneration++; cameraStarting = false; scanningFile = false;
    if (scanTimer !== null) environment.clearTimeout(scanTimer); scanTimer = null;
    if (camera) for (const track of camera.getTracks()) track.stop(); camera = null;
    $("video").pause?.(); $("video").srcObject = null; $("video").classList.add("hidden");
    $("cameraStop").disabled = true; $("cameraStart").disabled = !capabilities?.camera || !capabilities?.fileScan;
  }
  function closeAudio() { const previous = audio; audio = null; if (previous) void previous.close().catch(() => {}); }
  function reset() {
    revision++; context = ""; viewScope = null; stopCamera(); scanningFile = false; closeAudio();
    history = []; stopwatch = emptyStopwatch(); timer = emptyTimer(); qrMarkup = ""; lastWorldSecond = -1;
    for (const url of [...objectUrls]) revoke(url);
    for (const name of ["expression", "qrText", "qrFile", "translateText", "city", "rate"]) $(name).value = "";
    $("currencyCode").value = "USD"; $("convertValue").value = "1"; $("minutes").value = "5"; $("category").value = "Length"; $("language").value = "hi";
    $("scientific").checked = false; $("radians").checked = false; $("sound").checked = true;
    $("scientificKeys").classList.add("hidden");
    for (const name of ["calcResult", "conversion", "scanState", "scanResult", "timerState"]) $(name).textContent = "";
    for (const name of ["calcHistory", "qrImage", "laps"]) { $(name).replaceChildren(); delete $(name).dataset.rendered; }
    $("downloadQr").disabled = true; $("copyScan").disabled = true; say("");
    renderTime(); renderConverter(true); renderLinks();
  }
  function hide() { hidden = true; stopCamera(); scanningFile = false; $("scanState").textContent = ""; }
  function show(next = tab) {
    if (!TABS.some(([key]) => key === next)) return;
    if (next !== "qr") stopCamera();
    tab = next; hidden = false;
    for (const node of container.querySelectorAll("[data-utility-tab]")) node.setAttribute("aria-pressed", String(node.dataset.utilityTab === tab));
    for (const node of container.querySelectorAll("[data-utility-view]")) node.classList.toggle("hidden", node.dataset.utilityView !== tab);
    render();
  }
  function renderHistory() { html($("calcHistory"), history.map((entry, index) => `<li><button class="btn" type="button" data-utility-history="${index}">${esc(entry.expression)} = <b>${esc(entry.result)}</b></button></li>`).join("") || '<li class="muted">Your calculations will appear here.</li>'); }
  function evaluate(commit = false) {
    if (!$("expression").value.trim()) { $("calcResult").textContent = ""; return; }
    try {
      const expression = $("expression").value, result = formatToolNumber(calculate(expression, $("radians").checked));
      $("calcResult").textContent = result;
      if (commit) { history = [{ expression, result }, ...history].slice(0, 20); $("expression").value = result; renderHistory(); }
    } catch (error) { $("calcResult").textContent = commit ? error.message : ""; }
  }
  function insert(key) {
    assertView(); const input = $("expression");
    if (key === "C") { input.value = ""; $("calcResult").textContent = ""; return; }
    let start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? input.value.length;
    if (key === "⌫") { if (start === end && start > 0) start--; key = ""; }
    else if (["sin", "cos", "tan", "asin", "acos", "atan", "ln", "log", "√", "abs"].includes(key)) key += "(";
    if (input.value.length - (end - start) + key.length > 1024) { say("Keep the expression to 1,024 characters."); return; }
    input.value = input.value.slice(0, start) + key + input.value.slice(end); input.focus(); input.setSelectionRange?.(start + key.length, start + key.length); evaluate();
  }
  function renderConverter(resetUnits = false) {
    const category = $("category").value || "Length", currency = category === "Currency";
    $("unitFields").classList.toggle("hidden", currency); $("currencyFields").classList.toggle("hidden", !currency); $("swap").classList.toggle("hidden", currency); $("rateLookup").classList.toggle("hidden", !currency);
    if (!currency) {
      const units = TOOL_UNITS[category] || TOOL_UNITS.Length, options = units.map((unit) => `<option value="${esc(unit.name)}">${esc(unit.name)}</option>`).join("");
      const from = $("fromUnit").value, to = $("toUnit").value; html($("fromUnit"), options); html($("toUnit"), options);
      $("fromUnit").value = !resetUnits && units.some((unit) => unit.name === from) ? from : units[0].name;
      $("toUnit").value = !resetUnits && units.some((unit) => unit.name === to) ? to : units[1].name;
    }
    $("conversionNote").textContent = currency ? "This calculation uses the rate you type. There is no live exchange-rate feed." : category === "Data" ? "Data units use the same 1,024-based factors as the mobile app." : "Uses the same unit factors as the mobile app.";
    const code = $("currencyCode").value.trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(code)) $("rateLookup").href = `https://www.google.com/search?q=${encodeURIComponent(code + " to INR")}`; else $("rateLookup").removeAttribute("href");
    try {
      if (currency) { const value = typedCurrency($("convertValue").value, $("rate").value, code); $("conversion").textContent = `${value.value} ${value.code} = ₹${formatToolNumber(value.toInr)} · ₹${value.value} = ${formatToolNumber(value.fromInr)} ${value.code}`; }
      else $("conversion").textContent = `${$("convertValue").value} ${$("fromUnit").value} = ${formatToolNumber(convertUnit(category, $("convertValue").value, $("fromUnit").value, $("toUnit").value))} ${$("toUnit").value}`;
    } catch (error) { $("conversion").textContent = error.message; }
  }
  function renderTime() {
    const elapsed = stopwatchElapsed(stopwatch, monotonicNow()), remaining = timerRemaining(timer, wallNow());
    $("stopwatch").textContent = toolClock(elapsed, true); $("stopwatchToggle").textContent = stopwatch.running ? "Pause" : "Start"; $("lap").disabled = !stopwatch.running;
    $("timer").textContent = toolClock(remaining); $("timerToggle").textContent = timer.running ? "Pause" : remaining > 0 ? "Resume" : "Start"; $("minutes").disabled = timer.running || remaining > 0;
    $("timerState").textContent = timer.completed ? "Time is up." : timer.running ? "Countdown running in this page." : remaining > 0 ? "Paused." : "";
    html($("laps"), stopwatch.laps.map((value, index) => `<li>Lap ${stopwatch.laps.length - index}: ${toolClock(value, true)}</li>`).join(""));
    const second = Math.floor(wallNow() / 1000);
    if (second !== lastWorldSecond) { lastWorldSecond = second; html($("world"), worldClocks(wallNow()).map((clock) => `<li><div><b>${clock.name}</b><div class="small muted">${esc(clock.offset)} · ${esc(clock.date)}</div></div><time>${esc(clock.time)}</time></li>`).join("")); }
  }
  function renderLinks() {
    try { $("translateLink").href = translationUrl($("translateText").value, $("language").value || "hi"); $("translateLink").setAttribute("aria-disabled", "false"); } catch { $("translateLink").removeAttribute("href"); $("translateLink").setAttribute("aria-disabled", "true"); }
    $("weatherLink").href = weatherUrl($("city").value);
    let zone = "Unavailable"; try { zone = new Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* Actual availability only. */ }
    $("browserInfo").textContent = `Time zone: ${zone}. Language: ${environment.navigator?.language || "Unavailable"}. Browser reports ${environment.navigator?.onLine === false ? "offline" : environment.navigator?.onLine === true ? "online" : "connection status unavailable"}.`;
  }
  function renderCapabilities() {
    if (!capabilities) return;
    $("qrFile").disabled = !capabilities.fileScan || scanningFile; $("cameraStart").disabled = !capabilities.camera || !capabilities.fileScan || cameraStarting || !!camera || scanningFile;
    $("cameraStop").disabled = !camera && !cameraStarting; $("sound").disabled = !capabilities.audio;
    $("copyScan").disabled = !capabilities.clipboard || !$("scanResult").textContent;
    $("scanCapability").textContent = !capabilities.fileScan ? "This browser cannot read local images. You can still generate and download QR codes." : capabilities.camera ? "Choose a picture, or allow camera access when you press Scan with camera." : "Picture scanning is available. Camera scanning needs a secure page and a browser with camera support.";
  }
  function render() {
    if (disposed) return;
    const state = adapter.getState(), key = keyFor(state); if (context && context !== key) reset();
    context = key; viewScope = adapter.captureScope(); if (!active()) stopCamera();
    renderHistory(); renderConverter(); renderTime(); renderLinks(); renderCapabilities();
  }
  function enableSound() {
    if (!$("sound").checked || !capabilities?.audio) return;
    try { audio ||= new (environment.AudioContext || environment.webkitAudioContext)(); void audio.resume().catch(() => {}); } catch { /* Timer's visual completion remains available. */ }
  }
  function beep() {
    if (!$("sound").checked || !audio || audio.state !== "running") return;
    try { const tone = audio.createOscillator(), volume = audio.createGain(); tone.type = "sine"; tone.frequency.value = 880; volume.gain.setValueAtTime(.15, audio.currentTime); volume.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .8); tone.connect(volume); volume.connect(audio.destination); tone.start(); tone.stop(audio.currentTime + .8); tone.onended = () => { tone.disconnect(); volume.disconnect(); }; } catch { /* Never replace timer state with an audio failure. */ }
  }
  function tick() {
    if (disposed) return;
    if (context && context !== keyFor(adapter.getState())) { reset(); return; }
    if ((!active() || doc?.hidden) && (camera || cameraStarting)) stopCamera();
    const before = timer; timer = timerAction(timer, "tick", wallNow()); if (!before.completed && timer.completed) beep();
    renderTime();
  }
  function setScanResult(text) { $("scanResult").textContent = text; $("scanState").textContent = text ? "QR code read. Review the text before using it." : "This QR code does not contain readable text."; renderCapabilities(); }
  async function readImage(source, width, height) {
    if (!width || !height || width * height > 100000000) throw new Error("Choose a smaller QR picture.");
    const scale = Math.min(1, 1280 / Math.max(width, height)), canvas = doc.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale)); canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true }); if (!context) throw new Error("This browser could not read the image.");
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height); return decodeQrPixels(pixels.data, canvas.width, canvas.height);
  }
  async function scanFrame(generation, scope, rev) {
    if (!camera || generation !== scanGeneration || !current(scope, rev) || !active() || doc?.hidden) { if (generation === scanGeneration) stopCamera(); return; }
    try {
      const video = $("video");
      if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
        const result = await readImage(video, video.videoWidth, video.videoHeight);
        if (generation !== scanGeneration || !current(scope, rev)) return;
        if (result) { stopCamera(); setScanResult(result.text); return; }
      }
    } catch (error) { if (generation === scanGeneration && current(scope, rev)) { stopCamera(); $("scanState").textContent = error.message || "The camera frame could not be read."; } return; }
    if (generation === scanGeneration && camera) scanTimer = environment.setTimeout(() => void scanFrame(generation, scope, rev), 350);
  }
  async function startCamera() {
    try { assertView(); } catch (error) { say(error.message); return; }
    if (!capabilities?.camera || !capabilities.fileScan || camera || cameraStarting || !active()) return;
    stopCamera(); const generation = scanGeneration, rev = revision, scope = viewScope; cameraStarting = true; renderCapabilities(); $("scanState").textContent = "Waiting for camera permission…";
    let acquired = null;
    try {
      const stream = await environment.navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false }); acquired = stream;
      if (generation !== scanGeneration || !current(scope, rev) || !active() || doc?.hidden) { for (const track of stream.getTracks()) track.stop(); return; }
      camera = stream; cameraStarting = false; const video = $("video"); video.srcObject = stream; video.classList.remove("hidden");
      await video.play(); if (generation !== scanGeneration || !current(scope, rev)) { for (const track of stream.getTracks()) track.stop(); if (camera === stream) stopCamera(); return; }
      $("scanState").textContent = "Point the camera at a QR code. No frames are uploaded."; renderCapabilities(); void scanFrame(generation, scope, rev);
    } catch (error) {
      if (acquired && (generation !== scanGeneration || !current(scope, rev))) { for (const track of acquired.getTracks()) track.stop(); if (camera === acquired) stopCamera(); }
      else if (generation === scanGeneration && current(scope, rev)) { stopCamera(); $("scanState").textContent = error.name === "NotAllowedError" ? "Camera permission was not granted. Choose a QR picture instead." : error.name === "NotFoundError" ? "No camera was found. Choose a QR picture instead." : "Could not start the camera. Choose a picture or try again."; }
    }
    finally { if (generation === scanGeneration && current(scope, rev)) { cameraStarting = false; renderCapabilities(); } }
  }
  async function scanFile() {
    const file = $("qrFile").files?.[0]; if (!file) return;
    try { assertView(); } catch (error) { say(error.message); return; }
    if (!["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"].includes(file.type) || file.size <= 0 || file.size > 20000000) { $("scanState").textContent = "Choose a JPEG, PNG, WebP, GIF or AVIF picture up to 20 MB."; return; }
    stopCamera(); const generation = scanGeneration, rev = revision, scope = viewScope, url = environment.URL.createObjectURL(file); objectUrls.add(url);
    const image = new environment.Image(); scanningFile = true; renderCapabilities(); $("scanState").textContent = "Reading the picture on this device…";
    try {
      image.src = url; await image.decode(); if (generation !== scanGeneration || !current(scope, rev)) return;
      const result = await readImage(image, image.naturalWidth, image.naturalHeight); if (generation !== scanGeneration || !current(scope, rev)) return;
      if (result) setScanResult(result.text); else { $("scanResult").textContent = ""; $("scanState").textContent = "No QR code found. Try a closer, clearer or cropped picture."; }
    } catch (error) { if (generation === scanGeneration && current(scope, rev)) $("scanState").textContent = error.message || "The picture could not be read."; }
    finally { image.removeAttribute("src"); revoke(url); if (generation === scanGeneration && current(scope, rev)) { scanningFile = false; $("qrFile").value = ""; renderCapabilities(); } }
  }
  on(container, "click", (event) => {
    const button = event.target.closest("[data-utility-tab],[data-utility-key],[data-utility-history]"); if (!button || button.disabled) return;
    try {
      if (button.dataset.utilityTab) { show(button.dataset.utilityTab); return; }
      if (Object.hasOwn(button.dataset, "utilityHistory")) { assertView(); const entry = history[Number(button.dataset.utilityHistory)]; if (entry) { $("expression").value = entry.result; evaluate(); } return; }
      if (button.dataset.utilityKey !== "=") insert(button.dataset.utilityKey);
    } catch (error) { say(error.message); }
  });
  on($("calculatorForm"), "submit", (event) => { event.preventDefault(); try { assertView(); evaluate(true); } catch (error) { say(error.message); } });
  on($("expression"), "input", () => evaluate()); on($("radians"), "change", () => evaluate());
  on($("scientific"), "change", () => $("scientificKeys").classList.toggle("hidden", !$("scientific").checked));
  on($("clearHistory"), "click", () => { history = []; renderHistory(); });
  on($("converterForm"), "submit", (event) => event.preventDefault()); on($("category"), "change", () => renderConverter(true));
  for (const name of ["convertValue", "rate", "currencyCode"]) on($(name), "input", () => renderConverter());
  for (const name of ["fromUnit", "toUnit"]) on($(name), "change", () => renderConverter());
  on($("swap"), "click", () => { const previous = $("fromUnit").value; $("fromUnit").value = $("toUnit").value; $("toUnit").value = previous; renderConverter(); });
  for (const [name, action] of [["stopwatchToggle", "toggle"], ["lap", "lap"], ["stopwatchReset", "reset"]]) on($(name), "click", () => { try { assertView(); stopwatch = stopwatchAction(stopwatch, action === "toggle" ? stopwatch.running ? "pause" : "start" : action, monotonicNow()); renderTime(); } catch (error) { say(error.message); } });
  on($("timerToggle"), "click", () => { try { assertView(); timer = timerAction(timer, timer.running ? "pause" : "start", wallNow(), $("minutes").value); if (timer.running) enableSound(); renderTime(); } catch (error) { $("timerState").textContent = error.message; } });
  on($("timerReset"), "click", () => { timer = emptyTimer(); renderTime(); });
  on($("qrForm"), "submit", (event) => { event.preventDefault(); try { assertView(); qrMarkup = qrSvg(makeQr($("qrText").value)); html($("qrImage"), qrMarkup); $("downloadQr").disabled = false; say("QR code created on this device."); } catch (error) { qrMarkup = ""; html($("qrImage"), ""); $("downloadQr").disabled = true; say(error.message); } });
  on($("qrText"), "input", () => { qrMarkup = ""; html($("qrImage"), ""); $("downloadQr").disabled = true; });
  on($("downloadQr"), "click", () => { try { assertView(); if (!qrMarkup) return; const url = environment.URL.createObjectURL(new Blob([qrMarkup], { type: "image/svg+xml" })); objectUrls.add(url); const link = doc.createElement("a"); link.href = url; link.download = "sarah-qr.svg"; doc.body.appendChild(link); link.click(); link.remove(); environment.setTimeout(() => revoke(url), 1000); } catch (error) { say(error.message); } });
  on($("cameraStart"), "click", () => void startCamera()); on($("cameraStop"), "click", () => { stopCamera(); $("scanState").textContent = "Camera stopped."; });
  on($("qrFile"), "change", () => void scanFile());
  on($("copyScan"), "click", async () => { const scope = viewScope, rev = revision; try { assertView(); if (!$("scanResult").textContent) return; await environment.navigator.clipboard.writeText($("scanResult").textContent); if (current(scope, rev)) $("scanState").textContent = "Text copied."; } catch (error) { if (current(scope, rev)) $("scanState").textContent = "Copy was not available. Select the displayed text to copy it."; } });
  for (const name of ["translateText", "city"]) on($(name), "input", renderLinks); on($("language"), "change", renderLinks);
  on($("translateLink"), "click", (event) => { if (!$("translateLink").getAttribute("href")) { event.preventDefault(); say("Enter some text to translate."); } });
  for (const name of ["translateLink", "weatherLink", "rateLookup"]) on($(name), "click", (event) => { try { assertView(); } catch (error) { event.preventDefault(); say(error.message); } });
  on(doc, "visibilitychange", () => { if (doc.hidden) stopCamera(); }); on(environment, "pagehide", stopCamera);
  reset(); render();
  capabilitiesPromise = utilityCapabilities(environment).then((value) => { if (!disposed) { capabilities = value; renderCapabilities(); } });
  void capabilitiesPromise;
  const interval = environment.setInterval(tick, 200); interval?.unref?.();
  return Object.freeze({ render, reset, show, hide, destroy() { if (disposed) return; disposed = true; reset(); environment.clearInterval(interval); for (const off of listeners) off(); container.replaceChildren(); delete container.dataset.utilityPanel; } });
}
