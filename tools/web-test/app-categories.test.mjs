import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {APP_DIRECTORY, HOME_WIDGETS} from "../../web/app-sections.mjs";
import {RECORD_GROUPS, RECORD_SPECS} from "../../web/record-catalog.mjs";

const webApp = readFileSync("web/app.js", "utf8");
const android = readFileSync("app/src/main/java/com/familyhub/app/ui/home/YouScreen.kt", "utf8");
const androidSettings = readFileSync("app/src/main/java/com/familyhub/app/ui/modules/FamilyScreens.kt", "utf8");
const androidRoutes = readFileSync("app/src/main/java/com/familyhub/app/ui/ExtraRoutes.kt", "utf8");
const androidHome = readFileSync("app/src/main/java/com/familyhub/app/ui/home/HomeScreen.kt", "utf8");
const androidSections = android.split("val LIBRARY: List<LibCategory> = listOf(")[1]?.split("\n/**")[0];

test("web app directory categorizes every existing destination once", () => {
  const titles = webApp.match(/const TITLES = \{([^}]+)\}/)?.[1] || "";
  const validTabs = new Set([...titles.matchAll(/(?:"([a-z_/]+)"|\b([a-z_]+)):\s*"/g)].map(match => match[1] || match[2]));
  const routes = APP_DIRECTORY.flatMap(([, entries]) => entries);
  assert.equal(APP_DIRECTORY.length, 8);
  assert.equal(routes.length, new Set(routes).size, "no duplicate app destinations");
  const recordRoutes = routes.filter(route => route.startsWith("records/"));
  for (const route of routes.filter(route => !route.startsWith("records/"))) assert.ok(validTabs.has(route), `unknown web route: ${route}`);
  assert.deepEqual(recordRoutes.map(route => route.slice(8)).sort(), Object.keys(RECORD_SPECS).sort());
  for (const required of ["ai", "chat", "family", "money", "health", "learning", "docs", "trips", "studio", "outdoor", "settings", "records/vehicle"]) {
    assert.ok(routes.includes(required), `missing core web destination: ${required}`);
  }
});

test("Android hub groups are unique and retain original working routes", () => {
  assert.ok(androidSections, "Android grouped App Hub exists");
  const androidGroups = [...androidSections.matchAll(/LibCategory\("([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(APP_DIRECTORY.map(([title]) => title),androidGroups);
  const routes = [...androidSections.matchAll(/LibItem\("([^"]+)"/g)].map(m => m[1]);
  assert.equal(routes.length, new Set(routes).size, "no duplicate direct routes");
  for (const required of [
    "assistant", "chats", "family", "finance", "health_hub", "browser", "services",
    "agent", "agent_cab", "agent_jobs", "planner", "meeting_notes", "calls", "omni", "career_profile",
    "money_intel", "approvals",
    "tools", "places", "wishlist", "orders", "agent_trip", "projects", "knowledge",
    "research", "flashcards", "study", "capture_inbox", "model_lab"
  ]) assert.ok(routes.includes(required), `missing existing Android route: ${required}`);
  // Build 373 moved these out of Explore. Each must stay one tap away in Settings or You.
  for (const route of ["connectors", "ai_providers", "app_design", "plugins"]) {
    assert.ok(!routes.includes(route), `duplicated between Explore and Settings: ${route}`);
    assert.ok(androidSettings.includes(`onOpen("${route}")`), `missing Settings entry: ${route}`);
  }
  assert.ok(!routes.includes("privacy"), "duplicated between Explore and You: privacy");
  assert.match(android, /Triple\("privacy", "Privacy & security"/, "missing You entry: privacy");
  // The old hub pages have no tile, but saved links to them must still open Explore.
  for (const route of ["home_hub", "life_hub"]) {
    assert.match(androidRoutes, new RegExp(`"${route}"[^\\n]*-> com\\.familyhub\\.app\\.ui\\.home\\.AppHubScreen\\(`), `old link no longer opens: ${route}`);
  }
  assert.match(android, /routeVisible\(item\.route, access\)/, "existing access filter preserved");
  assert.match(android, /env\.navigate\(item\.route\)/, "existing navigation preserved");
});

test("Android and Web save the same Home widget identifiers and default order", () => {
  const androidWidgets = androidHome.match(/val HomeWidgets = listOf\(([\s\S]*?)\n\)/)?.[1] || "";
  assert.deepEqual([...androidWidgets.matchAll(/SecondaryDestination\("([^"]+)"/g)].map(match => match[1]), Object.keys(HOME_WIDGETS));
});

test("web record catalog groups retain all editor identifiers and unique categories", () => {
  const ids = RECORD_GROUPS.map(x => x.id);
  assert.equal(ids.length, new Set(ids).size);
  for (const [type, spec] of Object.entries(RECORD_SPECS)) {
    assert.ok(ids.includes(spec.group), `uncategorized existing record editor: ${type}`);
  }
  assert.ok(Object.keys(RECORD_SPECS).length >= 30, "existing record editors were retained");
});
