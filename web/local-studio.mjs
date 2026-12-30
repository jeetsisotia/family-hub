import { normalEdit, outputSize, validatePhoto, trackPoint, acceptTrackPoint, trackDistance, trackGeoJSON, TRACK_MAX_POINTS } from "./local-tools.mjs";

const photoMarkup = [
  '<div class="card local-studio"><div class="row wrap"><div class="grow"><h3>SARAH AI Video Studio</h3><p class="small muted">Create and edit videos directly in your browser on iPhone, Android, iPad or Windows. Your selected media stays on this device.</p><p class="small muted">Works in Safari, Chrome and Microsoft Edge. Add it to your home screen or desktop for an app-like experience.</p></div><a class="btn primary" href="./video-studio.html">Launch Video Studio</a></div></div>',
  '<div class="card local-studio"><div class="row wrap"><div class="grow"><h3>Private photo studio</h3><p class="small muted">Crop, rotate and adjust a photo on this device. The original stays untouched. Nothing is uploaded.</p></div></div>',
  '<label>Choose a JPEG, PNG or WebP image (max 15 MB)<input id="studioFile" type="file" accept="image/jpeg,image/png,image/webp"></label>',
  '<div class="local-preview"><canvas id="studioCanvas" aria-label="Photo preview"></canvas></div>',
  '<div class="row wrap"><button class="btn" type="button" id="studioRotate">Rotate 90°</button><button class="btn" type="button" id="studioFlip">Flip horizontally</button><button class="btn" type="button" id="studioUndo">Undo</button><button class="btn" type="button" id="studioRedo">Redo</button></div>',
  '<div class="local-sliders"><label>Center crop <output id="studioCropLabel">100%</output><input id="studioCrop" type="range" min="10" max="100" step="5" value="100"></label>',
  '<label>Brightness <output id="studioBrightLabel">0</output><input id="studioBright" type="range" min="-100" max="100" step="5" value="0"></label>',
  '<label>Contrast <output id="studioContrastLabel">0</output><input id="studioContrast" type="range" min="-100" max="100" step="5" value="0"></label></div>',
  '<div class="row wrap"><button id="studioExport" class="btn primary" type="button">Export edited PNG</button><button id="studioClear" class="btn" type="button">Clear photo</button></div>',
  '<p id="studioStatus" class="small muted" role="status" aria-live="polite">Choose a photo to begin.</p></div>'
].join("");
const geoMarkup = [
  '<div class="card local-studio"><h3>Private outdoor activity</h3><p class="small muted">GPS runs only after you press Start. Coordinates stay in temporary memory, are never synced, and are cleared on account change. Tracking stops when you leave this view, switch tabs, or hide the app. The browser cannot reliably record while closed.</p>',
  '<div class="row wrap"><button id="trackStart" class="btn primary" type="button">Start recording</button><button id="trackStop" class="btn" type="button" disabled>Stop</button><button id="trackClear" class="btn" type="button">Discard track</button><button id="trackExport" class="btn" type="button" disabled>Export GeoJSON</button></div>',
  '<p id="trackStatus" role="status" aria-live="polite">Not recording. No location requested.</p>',
  '<div class="row wrap"><strong id="trackDistance">0.00 km</strong><span id="trackPoints">0 GPS fixes</span></div>',
  '<canvas id="trackCanvas" class="track-preview" width="720" height="260" aria-label="Local activity path preview"></canvas>',
  '<p class="small muted">For planning and personal activity logs only; not a safety, rescue or turn-by-turn navigation service. GPS accuracy varies. No background location permission is requested.</p></div>'
].join("");

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename;
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function paintPhoto(bitmap, canvas, edit, limit) {
  const e = normalEdit(edit), size = outputSize(bitmap.width, bitmap.height, e, limit);
  canvas.width = size.width; canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable on this device.");
  const scale = size.width / (e.quarterTurns % 2 ? size.sourceHeight : size.sourceWidth);
  ctx.translate(size.width / 2, size.height / 2);
  ctx.rotate(e.quarterTurns * Math.PI / 2);
  ctx.scale(e.flip ? -scale : scale, scale);
  ctx.filter = "brightness(" + (100 + e.brightness) + "%) contrast(" + (100 + e.contrast) + "%)";
  const left = Math.round((bitmap.width - size.sourceWidth) / 2), top = Math.round((bitmap.height - size.sourceHeight) / 2);
  ctx.drawImage(bitmap, left, top, size.sourceWidth, size.sourceHeight, -size.sourceWidth / 2, -size.sourceHeight / 2, size.sourceWidth, size.sourceHeight);
  return size;
}
export function mountLocalMedia(container) {
  container.innerHTML = photoMarkup;
  const el = id => container.querySelector("#" + id);
  const canvas = el("studioCanvas");
  let bitmap = null, edits = [normalEdit()], cursor = 0, generation = 0, busy = false;
  const status = message => { el("studioStatus").textContent = message; };
  const current = () => edits[cursor];
  function sync() {
    const e = current();
    for (const [key, value, label] of [["Crop", e.crop, e.crop + "%"], ["Bright", e.brightness, String(e.brightness)], ["Contrast", e.contrast, String(e.contrast)]]) {
      el("studio" + key).value = value; el("studio" + (key === "Crop" ? "CropLabel" : key === "Bright" ? "BrightLabel" : "ContrastLabel")).textContent = label;
    }
    el("studioUndo").disabled = cursor === 0 || !bitmap;
    el("studioRedo").disabled = cursor === edits.length - 1 || !bitmap;
    el("studioExport").disabled = !bitmap || busy;
    el("studioRotate").disabled = !bitmap; el("studioFlip").disabled = !bitmap;
    if (bitmap) {
      try { const s = paintPhoto(bitmap, canvas, e, 1000); status("Preview: " + s.width + " × " + s.height + ". Original remains unchanged."); }
      catch (error) { status(error.message); }
    }
  }
  function commit(change) {
    if (!bitmap || busy) return;
    edits = edits.slice(0, cursor + 1); edits.push(normalEdit({ ...current(), ...change }));
    if (edits.length > 30) edits.shift();
    cursor = edits.length - 1; sync();
  }
  function clear() {
    generation++; busy = false;
    if (bitmap?.close) bitmap.close(); bitmap = null;
    edits = [normalEdit()]; cursor = 0; canvas.width = 1; canvas.height = 1;
    el("studioFile").value = ""; status("Choose a photo to begin."); sync();
  }
  el("studioFile").addEventListener("change", async event => {
    const file = event.target.files?.[0]; if (!file) return;
    const token = ++generation; busy = true; status("Opening photo locally…");
    try {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 15 * 1024 * 1024 || file.size < 1) throw new Error("Choose a JPEG, PNG or WebP under 15 MB.");
      const loaded = await createImageBitmap(file);
      if (token !== generation) { loaded.close?.(); return; }
      try { validatePhoto(file, loaded.width, loaded.height); }
      catch (error) { loaded.close?.(); throw error; }
      bitmap?.close?.(); bitmap = loaded; edits = [normalEdit()]; cursor = 0;
    } catch (error) { if (token === generation) status("Photo not loaded: " + error.message); }
    finally { if (token === generation) { busy = false; sync(); } }
  });
  el("studioRotate").addEventListener("click", () => commit({ quarterTurns: current().quarterTurns + 1 }));
  el("studioFlip").addEventListener("click", () => commit({ flip: !current().flip }));
  for (const [id, property] of [["studioCrop", "crop"], ["studioBright", "brightness"], ["studioContrast", "contrast"]]) {
    el(id).addEventListener("change", event => commit({ [property]: Number(event.target.value) }));
  }
  el("studioUndo").addEventListener("click", () => { if (cursor > 0) { cursor--; sync(); } });
  el("studioRedo").addEventListener("click", () => { if (cursor + 1 < edits.length) { cursor++; sync(); } });
  el("studioClear").addEventListener("click", clear);
  el("studioExport").addEventListener("click", async () => {
    if (!bitmap || busy) return;
    const token = generation; busy = true; el("studioExport").disabled = true; status("Preparing PNG on this device…");
    try {
      const out = document.createElement("canvas"); paintPhoto(bitmap, out, current(), 4096);
      const blob = await new Promise((resolve, reject) => out.toBlob(value => value ? resolve(value) : reject(new Error("Could not encode image")), "image/png"));
      out.width = 0; out.height = 0;
      if (token === generation) { saveBlob(blob, "sarah-photo-edited.png"); status("Edited PNG exported locally. Your source photo was not changed."); }
    } catch (error) { if (token === generation) status("Export failed: " + error.message); }
    finally { if (token === generation) { busy = false; sync(); } }
  });
  sync();
  return { reset: clear };
}
export function mountOutdoorTrack(container) {
  container.innerHTML = geoMarkup;
  const el = id => container.querySelector("#" + id);
  let points = [], watchId = null, recording = false, token = 0;
  const status = message => { el("trackStatus").textContent = message; };
  function render() {
    el("trackDistance").textContent = (trackDistance(points) / 1000).toFixed(2) + " km";
    el("trackPoints").textContent = points.length + " GPS fixes";
    el("trackStop").disabled = !recording; el("trackStart").disabled = recording;
    el("trackExport").disabled = points.length < 2 || recording;
    const canvas = el("trackCanvas"), ctx = canvas.getContext("2d");
    if (!ctx) return; ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!points.length) return;
    const lats = points.map(p => p.lat), lons = points.map(p => p.lon);
    const a = Math.min(...lats), b = Math.max(...lats), c = Math.min(...lons), d = Math.max(...lons);
    const height = Math.max(b - a, 0.0001), width = Math.max(d - c, 0.0001);
    const f = Math.min(660 / width, 200 / height);
    const x = lon => 360 + ((lon - (c + d) / 2) * f), y = lat => 130 - ((lat - (a + b) / 2) * f);
    ctx.beginPath(); ctx.strokeStyle = "#2563eb"; ctx.lineWidth = 3;
    points.forEach((p, i) => i ? ctx.lineTo(x(p.lon), y(p.lat)) : ctx.moveTo(x(p.lon), y(p.lat))); ctx.stroke();
    const last = points.at(-1); ctx.beginPath(); ctx.fillStyle = "#16a34a"; ctx.arc(x(last.lon), y(last.lat), 5, 0, Math.PI * 2); ctx.fill();
  }
  function stop(message = "Stopped. You can export or discard the path.") {
    token++; recording = false;
    if (watchId !== null) navigator.geolocation?.clearWatch(watchId);
    watchId = null; status(message); render();
  }
  function reset() { stop("Not recording. Previous route discarded."); points = []; render(); }
  el("trackStart").addEventListener("click", () => {
    if (recording) return;
    if (!navigator.geolocation || !window.isSecureContext) { status("GPS requires a secure HTTPS page and location permission."); return; }
    points = []; recording = true; const current = ++token; render();
    status("Requesting device location. Keep this page visible.");
    try {
      watchId = navigator.geolocation.watchPosition(position => {
        if (current !== token || !recording) return;
        const point = trackPoint(position);
        if (acceptTrackPoint(points, point)) {
          points.push(point); render();
          if (points.length >= TRACK_MAX_POINTS) { stop("Maximum route length reached. Export the route."); return; }
          status("Recording locally. Accuracy: " + Math.round(point.accuracy) + " m.");
        } else if (point) status("Waiting for an accurate GPS fix; imprecise or implausible jumps are ignored.");
      }, error => {
        if (current !== token) return;
        stop("Location unavailable: " + (error.code === 1 ? "permission denied." : "location service unavailable or timed out."));
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    } catch (error) { stop("Unable to start location: " + error.message); }
  });
  el("trackStop").addEventListener("click", () => stop());
  el("trackClear").addEventListener("click", reset);
  el("trackExport").addEventListener("click", () => {
    if (recording || points.length < 2) return;
    try { saveBlob(new Blob([JSON.stringify(trackGeoJSON(points), null, 2)], { type: "application/geo+json" }), "sarah-outdoor-track.geojson"); status("GeoJSON downloaded locally. No route was uploaded."); }
    catch (error) { status("Export failed: " + error.message); }
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden && recording) stop("Paused: the page was hidden. Export or discard the recorded route."); });
  render();
  return { pause: () => { if (recording) stop("Stopped after leaving the activity page."); }, reset };
}

