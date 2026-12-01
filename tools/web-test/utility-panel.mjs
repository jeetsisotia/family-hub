import assert from "node:assert/strict";
import test from "node:test";
import { mountUtilityPanel } from "../../web/utility-panel.mjs";

const tick = () => new Promise((resolve) => setImmediate(resolve));
function harness(t) {
  const nodes = new Map(), mediaRequests = [], revoked = [], created = [], timers = new Map(); let timerId = 0;
  const node = (name) => {
    if (!nodes.has(name)) nodes.set(name, { value: "", textContent: "", innerHTML: "", dataset: {}, disabled: false, checked: false, srcObject: null, attributes: new Map(), handlers: new Map(),
      classList: { add() {}, remove() {}, toggle() {} }, addEventListener(event, fn) { if (!this.handlers.has(event)) this.handlers.set(event, []); this.handlers.get(event).push(fn); },
      removeEventListener(event, fn) { this.handlers.set(event, (this.handlers.get(event) || []).filter((entry) => entry !== fn)); },
      setAttribute(key, value) { this.attributes.set(key, value); }, getAttribute(key) { return key === "href" ? this.href || null : this.attributes.get(key) || null; }, removeAttribute(key) { this.attributes.delete(key); if (key === "href") this.href = ""; },
      replaceChildren() { this.innerHTML = ""; }, pause() {}, async play() {}, focus() {}, click() {}, remove() {}, readyState: 0, videoWidth: 0, videoHeight: 0 });
    return nodes.get(name);
  };
  const container = node("container"); container.querySelector = (selector) => node(selector.match(/"([^"]+)"/)?.[1]); container.querySelectorAll = () => []; container.closest = () => null;
  const document = node("document"); document.hidden = false; document.body = { appendChild() {} }; document.createElement = (type) => type === "canvas" ? { getContext: () => ({}) } : node(`created:${type}`);
  const environment = { document, isSecureContext: true, navigator: { language: "en-IN", onLine: true,
    mediaDevices: { getUserMedia() { return new Promise((resolve, reject) => mediaRequests.push({ resolve, reject })); } }, clipboard: { async writeText() {} } },
    URL: { createObjectURL() { const url = `blob:test-${created.length}`; created.push(url); return url; }, revokeObjectURL(url) { revoked.push(url); } },
    setInterval(fn) { const id = ++timerId; timers.set(id, fn); return id; }, clearInterval(id) { timers.delete(id); },
    setTimeout(fn) { const id = ++timerId; timers.set(id, fn); return id; }, clearTimeout(id) { timers.delete(id); },
    addEventListener() {}, removeEventListener() {}, performance: { now: () => 1000 } };
  const state = { user: { uid: "asha" }, familyId: "family", generation: 1 };
  const adapter = { getState: () => state, environment, now: () => 1800000000000, isActive: () => true,
    captureScope: () => ({ uid: state.user.uid, familyId: state.familyId, generation: state.generation }),
    assertScope(scope) { if (!scope || scope.uid !== state.user.uid || scope.familyId !== state.familyId || scope.generation !== state.generation) throw new Error("Scope changed"); } };
  const panel = mountUtilityPanel(container, adapter); t.after(() => panel.destroy());
  const fire = (name, type = "click") => { const event = { preventDefault() {} }; return Promise.all((node(name).handlers.get(type) || []).map((fn) => fn(event))); };
  return { state, node, panel, environment, mediaRequests, revoked, created, timers, fire };
}

test("mounting utilities never asks for the camera; explicit scan does", async (t) => {
  const h = harness(t); await tick(); assert.equal(h.mediaRequests.length, 0);
  h.panel.show("qr"); await h.fire("cameraStart"); assert.equal(h.mediaRequests.length, 1);
  assert.match(h.node("scanState").textContent, /permission/);
  h.mediaRequests[0].reject(Object.assign(new Error("Denied"), { name: "NotAllowedError" })); await tick();
  assert.match(h.node("scanState").textContent, /not granted/); assert.equal(h.node("video").srcObject, null);
});
test("camera permission resolving after hide stops the acquired tracks immediately", async (t) => {
  const h = harness(t); await tick(); h.panel.show("qr"); await h.fire("cameraStart"); h.panel.hide();
  let stopped = 0; h.mediaRequests[0].resolve({ getTracks: () => [{ stop() { stopped++; } }] }); await tick();
  assert.equal(stopped, 1); assert.equal(h.node("video").srcObject, null);
});
test("an account switch while video playback starts cannot keep the old camera stream", async (t) => {
  const h = harness(t); await tick(); h.panel.show("qr"); let play;
  h.node("video").play = () => new Promise((resolve) => { play = resolve; });
  await h.fire("cameraStart"); let stopped = 0; const stream = { getTracks: () => [{ stop() { stopped++; } }] };
  h.mediaRequests[0].resolve(stream); await tick(); assert.equal(h.node("video").srcObject, stream);
  h.state.user = { uid: "ravi" }; h.state.generation++; play(); await tick();
  assert.ok(stopped >= 1); assert.equal(h.node("video").srcObject, null);
});
test("a stale rendered view cannot ask for camera permission in the next family", async (t) => {
  const h = harness(t); await tick(); h.panel.show("qr"); h.state.familyId = "other";
  await h.fire("cameraStart"); assert.equal(h.mediaRequests.length, 0); assert.match(h.node("status").textContent, /family changed/);
});
test("QR edits invalidate the displayed/downloadable code and teardown revokes local downloads", async (t) => {
  const h = harness(t); await tick(); h.node("qrText").value = "<script>alert(1)</script>"; await h.fire("qrForm", "submit");
  assert.match(h.node("qrImage").innerHTML, /<svg/); assert.doesNotMatch(h.node("qrImage").innerHTML, /<script/);
  await h.fire("downloadQr"); assert.equal(h.created.length, 1);
  h.node("qrText").value = "A different code"; await h.fire("qrText", "input");
  assert.equal(h.node("qrImage").innerHTML, ""); assert.equal(h.node("downloadQr").disabled, true);
  h.panel.reset(); assert.ok(h.revoked.includes(h.created[0])); assert.equal(h.node("qrText").value, "");
});
