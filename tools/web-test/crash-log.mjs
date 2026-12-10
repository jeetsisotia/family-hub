import test from "node:test";
import assert from "node:assert/strict";
import { record, readLog, clearLog, install, reportText } from "../../web/crash-log.mjs";

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }; };

test("records errors, keeps only the latest eight and merges rapid repeats", () => {
  const s = store();
  for (let i = 0; i < 12; i++) record(s, "error", new Error("boom " + i), "app.js:1", 10_000 * i);
  const rows = readLog(s);
  assert.equal(rows.length, 8); assert.equal(rows.at(-1).message, "boom 11");
  record(s, "error", new Error("boom 11"), "", 10_000 * 11 + 500);
  assert.equal(readLog(s).at(-1).count, 2);
});
test("text is clipped and control characters removed; a broken store never throws", () => {
  const s = store(); record(s, "promise", "x".repeat(900) + "\u0000y", "", 1);
  assert.equal(readLog(s)[0].message.length, 300);
  assert.doesNotThrow(() => record({ getItem() { throw new Error("no"); }, setItem() { throw new Error("no"); } }, "error", "e"));
  assert.deepEqual(readLog({ getItem: () => "not json" }), []);
});
test("install hooks error and unhandledrejection; clear empties; report lists entries", () => {
  const s = store(), handlers = {};
  install({ addEventListener: (n, f) => { handlers[n] = f; } }, s, () => 5);
  handlers.error({ error: new Error("bad"), filename: "app.js", lineno: 7 });
  handlers.unhandledrejection({ reason: "denied" });
  const rows = readLog(s);
  assert.deepEqual(rows.map((r) => r.kind), ["error", "promise"]);
  assert.equal(rows[0].where, "app.js:7");
  const text = reportText(rows, "SARAH AI web", "UA");
  assert.match(text, /SARAH AI web problem report/); assert.match(text, /bad/); assert.match(text, /denied/);
  clearLog(s); assert.deepEqual(readLog(s), []); assert.equal(reportText([]), "");
});
