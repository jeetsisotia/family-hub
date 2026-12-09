import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Hosted CI only: the actual PWA and native browser storage, with local fake
// accounts/AI replies. No live credentials or Firebase/provider traffic.
const root = fileURLToPath(new URL("../../", import.meta.url));
const artifacts = path.resolve(process.env.WEB_UI_ARTIFACTS || path.join(root, ".artifacts/web-ui"));
await mkdir(artifacts, { recursive: true });
const results = { passed: false, expectedScenarios: 12, scenarios: [], status: "Not started", output: "",
  runtimeErrors: [], fixtureErrors: [], blockedRequests: [], fixtureForbidden: [], cleanupErrors: [] };
let server, browser, page, proxy, serverLog = "", failure;
const proxySockets = new Set();
const appendLog = (chunk) => { serverLog = (serverLog + chunk.toString()).slice(-131072); };
const blocked = (source, value) => {
  let address;
  try { const url = new URL(value); address = url.origin + url.pathname; } catch { address = value; }
  results.blockedRequests.push({ source, address });
};

async function fixtureOrigin() {
  server = spawn("python3", [path.join(root, "tools/web-test/browser-fixture.py"), "--port", "0"],
    { cwd: root, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, PYTHONUNBUFFERED: "1" } });
  server.stdout.on("data", appendLog); server.stderr.on("data", appendLog);
  return new Promise((resolve, reject) => {
    let output = "";
    const cleanup = () => { clearTimeout(timer); server.stdout.off("data", read); server.off("error", error); server.off("exit", exited); };
    const error = (cause) => { cleanup(); reject(cause); };
    const exited = (code, signal) => error(new Error(`Fixture server exited during startup (${code ?? signal})`));
    const read = (chunk) => {
      output += chunk.toString();
      const match = output.match(/Fixture only: (http:\/\/127\.0\.0\.1:([1-9][0-9]*)\/)/);
      if (match) { cleanup(); resolve(new URL(match[1]).origin); }
    };
    const timer = setTimeout(() => error(new Error("Fixture server did not announce its local port")), 10000);
    server.stdout.on("data", read); server.once("error", error); server.once("exit", exited);
  });
}

async function stopServer() {
  if (!server?.pid || server.exitCode !== null || server.signalCode !== null) return;
  await new Promise((resolve) => {
    const force = setTimeout(() => server.kill("SIGKILL"), 2000);
    server.once("exit", () => { clearTimeout(force); resolve(); });
    server.kill("SIGTERM");
  });
}

try {
  const origin = await fixtureOrigin();
  results.origin = origin;
  // Context routes do not cover every service-worker request. The browser's
  // proxy rejects all other destinations; only literal loopback bypasses it.
  proxy = createServer((request, response) => {
    blocked("proxy", request.url);
    response.writeHead(403, { "Content-Type": "text/plain", Connection: "close" }).end("External traffic is disabled in this fixture");
  });
  proxy.on("connect", (request, socket) => {
    blocked("proxy-connect", request.url);
    socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
  });
  proxy.on("upgrade", (request, socket) => {
    blocked("proxy-upgrade", request.url);
    socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
  });
  proxy.on("connection", (socket) => { proxySockets.add(socket); socket.once("close", () => proxySockets.delete(socket)); });
  await new Promise((resolve, reject) => { proxy.once("error", reject); proxy.listen(0, "127.0.0.1", resolve); });
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
  browser = await chromium.launch({ headless: true, args: ["--disable-quic"],
    proxy: { server: `http://127.0.0.1:${proxy.address().port}`, bypass: "127.0.0.1" } });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: "light", serviceWorkers: "allow" });
  await context.route("**/*", async (route) => {
    const url = route.request().url();
    if (new URL(url).origin === origin) return route.continue();
    blocked("browser-route", url);
    return route.abort("blockedbyclient");
  });
  page = await context.newPage();
  page.on("pageerror", (error) => results.runtimeErrors.push(error.message));
  await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => /^(Ready ·|Fixture loading failed:)/.test(document.querySelector("#status")?.textContent || ""), null, { timeout: 30000 });
  assert.match(await page.locator("#status").innerText(), /^Ready ·/, "The real application fixture failed to initialize");
  await page.getByRole("button", { name: "Run account tests", exact: true }).click();
  await page.waitForFunction(() => !document.querySelector("#run")?.disabled &&
    /^(PASS ·|FAIL ·)/.test(document.querySelector("#status")?.textContent || ""), null, { timeout: 180000 });
  await page.waitForLoadState("networkidle");
  results.status = await page.locator("#status").innerText();
  results.output = await page.locator("#result").innerText();
  results.scenarios = results.output.split(/\r?\n/).filter((line) => line.startsWith("PASS · ")).map((line) => line.slice(7));
  const fixture = await page.locator("#app").evaluate((frame) => ({
    errors: frame.contentWindow.familyHubFixture?.errors ?? ["Fixture state is unavailable"],
    forbidden: frame.contentWindow.familyHubFixture?.forbidden ?? []
  }));
  results.fixtureErrors = fixture.errors; results.fixtureForbidden = fixture.forbidden;
  assert.equal(results.status, "PASS · 12 browser scenarios", results.output);
  assert.equal(results.scenarios.length, 12, "Expected exactly twelve completed browser scenarios");
  assert.equal(new Set(results.scenarios).size, 12, "Each browser scenario must run exactly once");
  assert.match(results.output, /^ALL PASSED \(12 browser scenarios\)\. No live Firebase or provider requests\.$/m);
  assert.doesNotMatch(results.output, /^FAIL ·/m);
  assert.deepEqual(results.runtimeErrors, [], "Browser runtime errors");
  assert.deepEqual(results.fixtureErrors, [], "Application fixture errors");
  assert.deepEqual(results.fixtureForbidden, [], "Fixture rejected an unexpected provider request");
  assert.deepEqual(results.blockedRequests, [], "The browser attempted nonlocal traffic");
  results.passed = true;
} catch (error) {
  failure = error;
  results.failure = error.stack || String(error);
} finally {
  if (page && !page.isClosed()) {
    try {
      results.status = await page.locator("#status").innerText({ timeout: 2000 });
      results.output = await page.locator("#result").innerText({ timeout: 2000 });
      results.scenarios = results.output.split(/\r?\n/).filter((line) => line.startsWith("PASS · ")).map((line) => line.slice(7));
      const fixture = await page.locator("#app").evaluate((frame) => ({
        errors: frame.contentWindow.familyHubFixture?.errors ?? ["Fixture state is unavailable"],
        forbidden: frame.contentWindow.familyHubFixture?.forbidden ?? []
      }));
      results.fixtureErrors = fixture.errors; results.fixtureForbidden = fixture.forbidden;
    } catch { /* Keep the startup/timeout failure if the fixture never became readable. */ }
    try { await page.screenshot({ path: path.join(artifacts, "account-isolation.png"), fullPage: true, timeout: 15000 }); }
    catch (error) { results.cleanupErrors.push(`Screenshot: ${error.message}`); }
  }
  try { await browser?.close(); } catch (error) { results.cleanupErrors.push(`Browser cleanup: ${error.message}`); }
  if (proxy) {
    for (const socket of proxySockets) socket.destroy();
    await new Promise((resolve) => proxy.close(resolve));
  }
  await stopServer();
  if (results.cleanupErrors.length || results.runtimeErrors.length || results.fixtureErrors.length ||
      results.fixtureForbidden.length || results.blockedRequests.length) results.passed = false;
  await writeFile(path.join(artifacts, "account-isolation-results.json"), JSON.stringify(results, null, 2));
  await writeFile(path.join(artifacts, "account-isolation-server.log"), serverLog);
}
if (results.passed) console.log("ALL PASSED: 12 real-browser account-isolation scenarios; no live Firebase/provider requests.");
else { console.error(failure?.stack || "Account fixture failed; inspect account-isolation-results.json for late errors or artifact failures."); process.exitCode = 1; }
