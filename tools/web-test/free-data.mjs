import assert from "node:assert/strict";
import test from "node:test";
import { parseFx, parseWeatherCity, parseWiki, quickAnswer, HOSTS } from "../../web/free-data.mjs";

const mock = (routes) => { const seen = []; const fn = async (url, o) => { seen.push({ url, o }); for (const [k, v] of routes) if (url.includes(k)) return { ok: true, json: async () => v }; return { ok: false, status: 404 }; }; fn.seen = seen; return fn; };

test("parsing matches the phone's rules", () => {
  assert.deepEqual(parseFx("convert 1,250.50 usd to inr"), { amount: 1250.5, from: "USD", to: "INR" });
  assert.equal(parseFx("100 dollars to rupees"), null);
  assert.equal(parseWeatherCity("weather in Pune"), "Pune"); assert.equal(parseWeatherCity("what's the weather today"), "");
  assert.equal(parseWeatherCity("Goa weather"), "Goa"); assert.equal(parseWeatherCity("how much did I spend"), null);
  assert.equal(parseWiki("wiki Taj Mahal"), "Taj Mahal"); assert.equal(parseWiki("who is the PM"), null);
});
test("currency uses the ECB rate and only the pair is sent", async () => {
  const f = mock([["frankfurter", { rate: 83.5 }]]);
  const a = await quickAnswer("100 usd to inr", { fetchFn: f });
  assert.match(a, /8,350\.00 INR/); assert.deepEqual(f.seen.map((s) => s.url), ["https://api.frankfurter.dev/v2/rate/USD/INR"]);
  assert.equal(f.seen[0].o.credentials, "omit"); assert.equal(f.seen[0].o.redirect, "error");
});
test("weather finds the city, remembers it, and an unknown city is handled", async () => {
  const f = mock([["geocoding", { results: [{ name: "Pune", admin1: "Maharashtra", latitude: 18.5, longitude: 73.8 }] }],
    ["forecast", { current: { temperature_2m: 27.6, apparent_temperature: 29.1, weather_code: 3 }, daily: { temperature_2m_max: [31.2], temperature_2m_min: [21.9], precipitation_probability_max: [40] } }]]);
  let saved = ""; const a = await quickAnswer("weather in Pune", { fetchFn: f, remember: (c) => { saved = c; } });
  assert.match(a, /Pune, Maharashtra\*\*: Cloudy, 27°C \(feels 29°C\)/); assert.equal(saved, "Pune");
  assert.match(await quickAnswer("weather", { fetchFn: f, remembered: "Pune" }), /Pune/);
  assert.match(await quickAnswer("weather", { fetchFn: f }), /Which city/);
  assert.match(await quickAnswer("weather in Nowhere", { fetchFn: mock([["geocoding", {}]]) }), /could not find/);
});
test("wikipedia only on an explicit wiki request, with a safe link", async () => {
  const f = mock([["opensearch", ["x", ["Taj Mahal"]]], ["rest_v1", { title: "Taj Mahal", extract: "A mausoleum in Agra.", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Taj_Mahal" } } }]]);
  assert.match(await quickAnswer("wiki Taj Mahal", { fetchFn: f }), /mausoleum in Agra[\s\S]*wikipedia\.org\/wiki\/Taj_Mahal/);
  const bad = mock([["opensearch", ["x", ["T"]]], ["rest_v1", { title: "T", extract: "e", content_urls: { desktop: { page: "javascript:alert(1)" } } }]]);
  assert.ok(!(await quickAnswer("wiki Tea", { fetchFn: bad })).includes("javascript:"));
});
test("anything else is not answered here, failures say so plainly, and hosts are limited", async () => {
  assert.equal(await quickAnswer("tell me a story", { fetchFn: async () => { throw new Error("no"); } }), null);
  assert.match(await quickAnswer("100 usd to inr", { fetchFn: async () => { throw new Error("offline"); } }), /Could not get that exchange rate/);
  assert.deepEqual([...HOSTS].sort(), ["api.frankfurter.dev", "api.open-meteo.com", "en.wikipedia.org", "geocoding-api.open-meteo.com"]);
});
