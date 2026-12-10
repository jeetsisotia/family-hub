import test from "node:test";
import assert from "node:assert/strict";
import { cabLink, mapsLink, cleanPlace, CAB_SERVICES } from "../../web/cab-links.mjs";

test("uber link carries the drop address and the current location as pickup", () => {
  const { url, prefilled } = cabLink("uber", "Cyber Hub, Gurugram");
  const u = new URL(url);
  assert.equal(u.origin + u.pathname, "https://m.uber.com/ul/");
  assert.equal(u.searchParams.get("action"), "setPickup");
  assert.equal(u.searchParams.get("pickup"), "my_location");
  assert.equal(u.searchParams.get("dropoff[formatted_address]"), "Cyber Hub, Gurugram");
  assert.equal(prefilled, true);
});
test("without a drop address nothing is claimed as prefilled", () => {
  assert.equal(cabLink("uber", "  ").prefilled, false);
  assert.equal(new URL(cabLink("uber", "").url).searchParams.has("dropoff[formatted_address]"), false);
  assert.equal(cabLink("ola", "x").prefilled, false);
  assert.equal(cabLink("rapido", "x").prefilled, false);
});
test("only the three service pages open, and an unknown service has no link", () => {
  assert.equal(cabLink("lyft", "x"), null);
  assert.deepEqual(CAB_SERVICES.map((s) => s.id), ["uber", "ola", "rapido"]);
  for (const s of CAB_SERVICES) assert.match(cabLink(s.id, "x").url, /^https:\/\/(m\.uber\.com|www\.olacabs\.com|www\.rapido\.bike)\//);
});
test("hostile text cannot change the destination host or add parameters", () => {
  const evil = "x&action=evil#frag https://evil.example/\n\u0000";
  const u = new URL(cabLink("uber", evil).url);
  assert.equal(u.host, "m.uber.com");
  assert.equal(u.hash, "");
  assert.equal(u.searchParams.get("action"), "setPickup");
  assert.equal(u.searchParams.getAll("dropoff[formatted_address]").length, 1);
  const m = new URL(mapsLink(evil));
  assert.equal(m.host, "www.google.com");
  assert.equal(m.searchParams.get("api"), "1");
  assert.equal(m.hash, "");
});
test("maps link needs a place, and long text is capped", () => {
  assert.equal(mapsLink(""), null);
  assert.equal(cleanPlace("a".repeat(500)).length, 200);
  assert.equal(new URL(mapsLink("Delhi")).searchParams.get("destination"), "Delhi");
});

import { hotelLink } from "../../web/cab-links.mjs";
test("hotel link needs a place and keeps valid dates and guests", () => {
  assert.equal(hotelLink("  ", "2026-12-20", "2026-12-22", 2), null);
  const u = new URL(hotelLink("Goa", "2026-12-20", "2026-12-22", 3));
  assert.equal(u.origin + u.pathname, "https://www.google.com/travel/hotels/Goa");
  assert.equal(u.searchParams.get("q"), "Hotels in Goa from 2026-12-20 to 2026-12-22 for 3 guests");
  assert.equal(new URL(hotelLink("Goa", "", "", 0)).searchParams.get("q"), "Hotels in Goa");
});
test("hotel dates that are not real or are reversed are dropped, guests are bounded, text cannot escape", () => {
  assert.equal(new URL(hotelLink("Goa", "20/12/2026", "x", 1)).searchParams.get("q"), "Hotels in Goa for 1 guest");
  assert.equal(new URL(hotelLink("Goa", "2026-12-22", "2026-12-20", 99)).searchParams.get("q"), "Hotels in Goa from 2026-12-22 for 20 guests");
  const u = new URL(hotelLink("x/../../evil?a=b#c", "", "", 0));
  assert.equal(u.host, "www.google.com"); assert.equal(u.hash, ""); assert.ok(u.pathname.startsWith("/travel/hotels/"));
});
