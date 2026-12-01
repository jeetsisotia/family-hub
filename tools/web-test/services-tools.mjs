import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { SERVICE_GROUPS, SERVICE_COUNT, serviceGroups, buildServiceHandoff } from "../../web/services-tools.mjs";
import { mountServicesPanel } from "../../web/services-panel.mjs";

test("every native service category, name and exact HTTPS URL is represented in the web catalog", () => {
  const source = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/ui/browser/ServicesScreen.kt", import.meta.url), "utf8");
  const starts = [...source.matchAll(/ServiceGroup\("([^"]+)",/g)];
  const native = starts.map((match, index) => ({ title: match[1], services: [...source.slice(match.index, starts[index + 1]?.index ?? source.length).matchAll(/Service\("([^"]+)",\s*"([^"]+)"/g)].map((entry) => ({ name: entry[1], url: entry[2] })) }));
  assert.ok(native.length > 5, "the native catalog must be parsed, not silently skipped");
  assert.deepEqual(SERVICE_GROUPS.map((entry) => ({ title: entry.title, services: entry.services.map(({ name, url }) => ({ name, url })) })), native);
  const ids = new Set();
  for (const entry of SERVICE_GROUPS) for (const service of entry.services) {
    const url = new URL(service.url); assert.equal(url.protocol, "https:"); assert.equal(url.username, ""); assert.equal(url.password, "");
    assert.ok(!ids.has(service.id)); ids.add(service.id); assert.ok(Object.isFrozen(service));
  }
  assert.equal(SERVICE_COUNT, ids.size); assert.ok(Object.isFrozen(SERVICE_GROUPS));
});

test("catalog search preserves native categories and filters names/domains without changing destinations", () => {
  const government = serviceGroups("government"); assert.equal(government.length, 1); assert.equal(government[0].services.length, 7);
  assert.equal(serviceGroups("linkedin").flatMap((entry) => entry.services).length, 2);
  assert.equal(serviceGroups("GMAIL")[0].services[0].url, "https://mail.google.com");
  const rides = SERVICE_GROUPS.find((entry) => entry.title === "Rides");
  assert.equal(serviceGroups("", rides.id)[0].services.length, 4); assert.equal(serviceGroups("gmail", rides.id).length, 0);
  assert.equal(serviceGroups("not-a-catalog-service-789").length, 0);
});

test("Maps, flight and job handoffs use the native destinations with only explicit user fields", () => {
  const native = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/ui/agent/AgentScreens.kt", import.meta.url), "utf8");
  for (const prefix of ["https://www.google.com/maps/dir/?api=1&destination=", "https://www.google.com/travel/flights?q=", "https://www.linkedin.com/jobs/search/?keywords="]) assert.ok(native.includes(prefix));
  const maps = new URL(buildServiceHandoff("maps", { destination: "Delhi & Agra" }).url);
  assert.equal(maps.origin, "https://www.google.com"); assert.equal(maps.pathname, "/maps/dir/"); assert.equal(maps.searchParams.get("destination"), "Delhi & Agra"); assert.deepEqual([...maps.searchParams.keys()], ["api", "destination"]);
  const flights = new URL(buildServiceHandoff("flights", { origin: " Mumbai ", destination: "Delhi", date: "2027-01-15" }).url);
  assert.equal(flights.pathname, "/travel/flights"); assert.equal(flights.searchParams.get("q"), "Flights from Mumbai to Delhi 2027-01-15"); assert.equal([...flights.searchParams].length, 1);
  const jobs = new URL(buildServiceHandoff("jobs", { keywords: "Engineer & analyst", location: "Pune" }).url);
  assert.equal(jobs.origin, "https://www.linkedin.com"); assert.equal(jobs.pathname, "/jobs/search/"); assert.equal(jobs.searchParams.get("keywords"), "Engineer & analyst"); assert.equal(jobs.searchParams.get("location"), "Pune");
  assert.deepEqual([...new URL(buildServiceHandoff("jobs", { keywords: "Engineer" }).url).searchParams.keys()], ["keywords"]);
});

test("handoff fields cannot alter origins or inject extra query keys and invalid dates fail", () => {
  const input = 'javascript:alert(1)&token=secret#<img src=x>';
  const url = new URL(buildServiceHandoff("maps", { destination: input }).url);
  assert.equal(url.hostname, "www.google.com"); assert.equal(url.hash, ""); assert.equal(url.searchParams.get("token"), null); assert.equal(url.searchParams.get("destination"), input);
  assert.throws(() => buildServiceHandoff("maps", { destination: "Pune", profile: "should never be forwarded" }), /supported/);
  assert.throws(() => buildServiceHandoff("unknown", {}), /supported/);
  for (const destination of ["", " ", "x".repeat(201), "first\nsecond", 123]) assert.throws(() => buildServiceHandoff("maps", { destination }), /Enter|single line/);
  for (const date of ["2027-02-30", "2027-13-01", "not-a-date", "2027-02-29"]) assert.throws(() => buildServiceHandoff("flights", { destination: "Pune", date }), /valid departure date/);
  assert.ok(buildServiceHandoff("flights", { destination: "Pune", date: "2028-02-29" }).url.includes("2028-02-29"));
});

function harness() {
  const nodes = new Map(), state = { user: { uid: "alice" }, familyId: "family", space: "all", generation: 1 };
  function node(name) {
    if (!nodes.has(name)) nodes.set(name, { value: "", innerHTML: "", textContent: "", dataset: {}, handlers: new Map(),
      addEventListener(event, fn) { this.handlers.set(event, fn); }, removeEventListener(event) { this.handlers.delete(event); },
      replaceChildren() { this.innerHTML = ""; this.textContent = ""; }, contains() { return true; },
      querySelector(selector) { return node(selector.match(/"([^"]+)"/)?.[1] || selector); }
    });
    return nodes.get(name);
  }
  const container = node("container"), panel = mountServicesPanel(container, { getState: () => state,
    captureScope: () => ({ uid: state.user?.uid, familyId: state.familyId, generation: state.generation }),
    assertScope(scope) { if (!scope || scope.uid !== state.user?.uid || scope.familyId !== state.familyId || scope.generation !== state.generation) throw new Error("Account scope changed"); }
  });
  const submit = (kind) => node(kind + "Form").handlers.get("submit")({ preventDefault() {} });
  const click = (dataset) => { let prevented = false; container.handlers.get("click")({ target: { closest: () => ({ dataset }) }, preventDefault() { prevented = true; } }); return prevented; };
  return { state, node, panel, submit, click };
}

test("preparing a handoff only renders an escaped, isolated link with a separate user click", () => {
  const h = harness(); h.node("maps-destination").value = '<img src=x onerror="alert(1)">'; h.submit("maps");
  const html = h.node("mapsResult").innerHTML;
  assert.match(html, /&lt;img/); assert.doesNotMatch(html, /<img/); assert.match(html, /target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"/);
  assert.match(h.node("status").textContent, /Link prepared/); assert.equal(h.click({ serviceHandoff: "maps" }), false);
  h.node("maps-destination").value = "Different place"; h.node("maps-destination").handlers.get("input")();
  assert.equal(h.node("mapsResult").innerHTML, ""); assert.equal(h.click({ serviceHandoff: "maps" }), true, "an invalidated old link cannot be followed");
});

test("a prepared link cannot forward an old account's fields after a family switch before render", () => {
  const h = harness(); h.node("jobs-keywords").value = "Alice private job search"; h.node("jobs-location").value = "Pune"; h.submit("jobs");
  h.state.familyId = "new-family";
  assert.equal(h.click({ serviceHandoff: "jobs" }), true); assert.equal(h.node("jobs-keywords").value, ""); assert.equal(h.node("jobs-location").value, "");
  assert.equal(h.node("jobsResult").innerHTML, ""); assert.match(h.node("status").textContent, /Account or space changed/);
});

test("scope epochs, view changes and teardown clear search and prepared fields", () => {
  const h = harness(); h.node("search").value = "Personal query"; h.node("flights-origin").value = "Private origin"; h.state.generation++; h.panel.render();
  assert.equal(h.node("search").value, ""); assert.equal(h.node("flights-origin").value, "");
  h.node("maps-destination").value = "Home"; h.submit("maps"); h.state.space = "personal"; h.panel.render(); assert.equal(h.node("mapsResult").innerHTML, "");
  h.node("jobs-keywords").value = "Unfinished"; h.panel.reset(); assert.equal(h.node("jobs-keywords").value, ""); assert.equal(h.node("catalog").innerHTML, "");
  h.panel.destroy(); assert.equal(h.node("container").handlers.size, 0);
});
