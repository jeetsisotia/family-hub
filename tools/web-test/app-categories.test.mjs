import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {RECORD_GROUPS, RECORD_SPECS} from "../../web/record-catalog.mjs";

const webApp = readFileSync("web/app.js", "utf8");
const android = readFileSync("app/src/main/java/com/familyhub/app/ui/hub/Hubs.kt", "utf8");
const directory = readFileSync("web/app-sections.mjs", "utf8");
const webNav = directory.match(/const APP_DIRECTORY = \[([\s\S]*?)\n\];/)?.[1];
const androidSections = android.split("private val AppHubSections = listOf(")[1]?.split("\n/** A hub's own screen")[0];

test("web app directory categorizes every existing destination once", () => {
  assert.ok(webNav, "web directory exists");
  const titles = webApp.match(/const TITLES = \{([^}]+)\}/)?.[1] || "";
  const validTabs = new Set([...titles.matchAll(/\b([a-z_]+):\s*"/g)].map(m => m[1]));
  const routes = [...webNav.matchAll(/"([a-z_]+)"/g)].map(m => m[1]);
  const sections = [...webNav.matchAll(/\["([^"]+)", \[/g)].map(m => m[1]);
  assert.equal(sections.length, 9);
  assert.equal(routes.length, new Set(routes).size, "no duplicate app destinations");
  for (const route of routes) assert.ok(validTabs.has(route), `unknown web route: ${route}`);
  for (const required of ["ai", "chat", "family", "money", "health", "learning", "docs", "trips", "studio", "outdoor", "settings"]) {
    assert.ok(routes.includes(required), `missing core web destination: ${required}`);
  }
});

test("Android hub groups are unique and retain original working routes", () => {
  assert.ok(androidSections, "Android grouped App Hub exists");
  const androidGroups = [...androidSections.matchAll(/"([^"]+)" to listOf\(/g)].map(m=>m[1]);
  assert.deepEqual([...webNav.matchAll(/\["([^"]+)", \[/g)].map(m=>m[1]),androidGroups);
  const routes = [...androidSections.matchAll(/HubItem\("([^"]+)"/g)].map(m => m[1]);
  assert.equal(routes.length, new Set(routes).size, "no duplicate direct routes");
  for (const required of [
    "assistant", "chats", "family", "finance", "health_hub", "browser", "services",
    "connectors", "agent", "agent_cab", "agent_jobs", "planner", "meeting_notes",
    "tools", "places", "wishlist", "orders", "agent_trip", "projects", "knowledge",
    "research", "flashcards", "study", "capture_inbox", "model_lab", "plugins"
  ]) assert.ok(routes.includes(required), `missing existing Android route: ${required}`);
  assert.match(android, /routeVisible\(item\.route, access\)/, "existing access filter preserved");
  assert.match(android, /env\.navigate\(item\.route\)/, "existing navigation preserved");
});

test("web record catalog groups retain all editor identifiers and unique categories", () => {
  const ids = RECORD_GROUPS.map(x => x.id);
  assert.equal(ids.length, new Set(ids).size);
  for (const [type, spec] of Object.entries(RECORD_SPECS)) {
    assert.ok(ids.includes(spec.group), `uncategorized existing record editor: ${type}`);
  }
  assert.ok(Object.keys(RECORD_SPECS).length >= 30, "existing record editors were retained");
});
