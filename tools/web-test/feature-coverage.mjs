import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RECORD_SPECS } from "../../web/record-catalog.mjs";

const read = name => readFileSync(new URL(`../../${name}`, import.meta.url), "utf8");
const coverage = JSON.parse(read("docs/WEB_FEATURE_COVERAGE.json"));
const hubRoutes = [...new Set([...read("app/src/main/java/com/familyhub/app/ui/hub/Hubs.kt").matchAll(/HubItem\("([^"\n]+)"/g)].map(match => match[1]))].sort();
const nativeTools = [...new Set([...read("app/src/main/java/com/familyhub/app/ui/tools/ToolsScreens.kt").matchAll(/ToolDef\("([^"\n]+)"/g)].map(match => match[1]))].sort();
const webRoutes = new Set([...read("web/index.html").matchAll(/<section\s+data-view="([^"]+)"/g)].map(match => match[1]));
const statuses = new Set(["available", "partial", "device-boundary", "setup-required", "integration-required"]);
assert.equal(coverage.version, 1);
assert.deepEqual(Object.keys(coverage.hubs).sort(), hubRoutes, "A mobile HubItem changed. Deliver its web flow and update the explicit coverage record before merging.");
assert.deepEqual(Object.keys(coverage.tools).sort(), nativeTools, "A native utility changed. Pair it with a browser implementation or document its actual device boundary.");
for (const [key, feature] of [...Object.entries(coverage.hubs), ...Object.entries(coverage.tools)]) {
  assert.ok(statuses.has(feature.status), `${key}: unknown support status`);
  assert.ok(typeof feature.detail === "string" && feature.detail.length >= 20, `${key}: explain actual behavior and boundaries`);
  if (feature.webRoute.startsWith("records/")) assert.ok(RECORD_SPECS[feature.webRoute.slice(8)], `${key}: missing record editor`);
  else assert.ok(webRoutes.has(feature.webRoute), `${key}: missing web destination ${feature.webRoute}`);
}
for (const key of Object.keys(coverage.additionalWebRoutes)) assert.ok(webRoutes.has(key), `${key}: missing additional web route`);
const counts = {};
for (const feature of Object.values(coverage.hubs)) counts[feature.status] = (counts[feature.status] || 0) + 1;
console.log(`ALL PASSED: ${hubRoutes.length} native hub routes and ${nativeTools.length} utilities have explicit web coverage; ${JSON.stringify(counts)}.`);
