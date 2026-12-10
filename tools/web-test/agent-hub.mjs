// Web Agent Hub (D07) matches Android core/agent/AgentHub.kt: groups, search rules, favourites, honest status.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { AGENTS, GROUPS, STATUS, agent, canOpen, cardHtml, counts, decode, encode, pushRecent, search, toggleFavourite } from "../../web/agent-hub.mjs";
import { RECORD_SPECS } from "../../web/record-catalog.mjs";

const root = new URL("../../", import.meta.url);
const app = readFileSync(new URL("web/app.js", root), "utf8");
const kotlin = readFileSync(new URL("app/src/main/java/com/familyhub/app/core/agent/AgentHub.kt", root), "utf8");
const pages = new Set([...app.match(/const TITLES = \{([^}]*)\}/)[1].matchAll(/(\w+):/g)].map((m) => m[1]));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

test("twelve groups, same as Android, each with a working agent", () => {
  assert.equal(GROUPS.length, 12);
  const androidGroups = [...kotlin.matchAll(/Group\("([a-z]+)", "/g)].map((m) => m[1]);
  assert.deepEqual(GROUPS.map((g) => g.id), androidGroups);
  for (const g of GROUPS) assert.ok(AGENTS.some((a) => a.group === g.id && canOpen(a)), g.id);
});

test("agent ids are unique and shared with Android where both have them", () => {
  assert.equal(new Set(AGENTS.map((a) => a.id)).size, AGENTS.length);
  const androidIds = new Set([...kotlin.matchAll(/Agent\("([a-z_]+)", "[a-z]+"/g)].map((m) => m[1]));
  const shared = AGENTS.filter((a) => androidIds.has(a.id)).length;
  assert.ok(shared >= AGENTS.length - 3, `only ${shared} ids shared`);
});

test("no fake controls: planned agents open nothing, others explain limits", () => {
  for (const a of AGENTS) {
    if (a.status === STATUS.PLANNED) assert.ok(!canOpen(a) && !a.route && !a.prompt, a.id);
    else assert.ok(canOpen(a), a.id);
    if (a.status !== STATUS.AVAILABLE) assert.ok(a.note, a.id);
    if (a.status === STATUS.AVAILABLE) assert.ok(a.route, a.id);
  }
});

test("every route is a real web page or record type", () => {
  assert.ok(pages.has("money") && pages.has("ai"), "TITLES parsed");
  for (const a of AGENTS.filter((x) => x.route)) {
    if (a.route.startsWith("records/")) assert.ok(Object.hasOwn(RECORD_SPECS, a.route.slice(8)), a.route);
    else assert.ok(pages.has(a.route), a.route);
  }
});

test("search matches Android rules", () => {
  assert.equal(search("emi")[0].id, "loans");
  assert.ok(!search("emi").some((a) => a.id === "insurance"), "emi does not match premium");
  assert.ok(search("LinkedIn").some((a) => a.id === "jobs"));
  assert.ok(search("dubai flight").some((a) => a.id === "trip"));
  assert.equal(search("jobs")[0].id, "jobs");
  assert.equal(search("").length, AGENTS.length);
  assert.ok(search("", "travel").every((a) => a.group === "travel"));
  assert.deepEqual(search("zzzz"), []);
});

test("favourites, recents and storage", () => {
  assert.deepEqual(toggleFavourite([], "jobs"), ["jobs"]);
  assert.deepEqual(toggleFavourite(["jobs", "trip"], "jobs"), ["trip"]);
  assert.deepEqual(toggleFavourite(["trip"], "ghost"), ["trip"]);
  assert.deepEqual(pushRecent(["trip", "jobs"], "jobs"), ["jobs", "trip"]);
  assert.equal(pushRecent(AGENTS.map((a) => a.id), "gym").length, 6);
  assert.deepEqual(decode("jobs, trip,,ghost,jobs"), ["jobs", "trip"]);
  assert.deepEqual(decode(encode(["cab", "gym"])), ["cab", "gym"]);
  assert.equal(Object.values(counts()).reduce((x, y) => x + y, 0), AGENTS.length);
});

test("cards escape text and show actions only for working agents", () => {
  const planned = cardHtml(agent("browser"), esc);
  assert.ok(!planned.includes("data-agent-open"));
  assert.ok(cardHtml(agent("loans"), esc).includes('data-agent-open="loans"'));
  assert.ok(cardHtml(agent("tax"), esc).includes("Start in the assistant"));
  assert.ok(cardHtml(agent("jobs"), esc, true).includes('aria-pressed="true"'));
  assert.ok(!cardHtml({ ...agent("loans"), name: "<img src=x>" }, esc).includes("<img"));
});

test("routines is usable on the web as repeating reminders, honestly labelled Limited", () => {
  const r = agent("routines");
  assert.equal(r.status, "Limited"); assert.equal(r.route, "records/reminder"); assert.match(r.note, /Android/);
});

test("email is usable on the web as read-only Gmail, honestly labelled Limited", () => {
  const e = agent("email");
  assert.equal(e.status, "Limited"); assert.equal(e.route, "ai"); assert.match(e.note, /read-only/);
});

