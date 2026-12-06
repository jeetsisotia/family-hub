import assert from "node:assert/strict";
import test from "node:test";
import { STATUS, label, counts, arrange, taskHtml } from "../../web/task-centre.mjs";
import { readFileSync } from "node:fs";
const tasks = [{ id: "a", t: "Flights", s: "AWAITING_APPROVAL", u: 3 }, { id: "b", t: "Cab", s: "COMPLETED", u: 9 }, { id: "c", t: "Policy", s: "BLOCKED", u: 5, b: "Needs OTP" }, { id: "d", t: "Jobs", s: "RUNNING", u: 7 }];
test("the ten statuses match the Android enum, in order", () => {
  const kt = readFileSync(new URL("../../app/src/main/java/com/familyhub/app/core/agent/AgentLogic.kt", import.meta.url), "utf8");
  const body = kt.match(/enum class TaskStatus\(val label: String\) \{([\s\S]*?)\n    \}/)[1];
  const pairs = [...body.matchAll(/([A-Z_]+)\("([^"]+)"\)/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(STATUS.map((x) => [...x]), pairs);
  assert.equal(label("NOPE"), "Unknown");
});
test("counts show only statuses that have tasks", () => {
  assert.deepEqual(counts(tasks).map((c) => c.id), ["QUEUED", "RUNNING", "AWAITING_APPROVAL", "COMPLETED", "BLOCKED"].filter((i) => tasks.some((t) => t.s === i)));
});
test("open tasks come first, newest change first; finished ones are apart; the filter narrows", () => {
  const a = arrange(tasks);
  assert.deepEqual(a.open.map((t) => t.id), ["d", "c", "a"]); assert.deepEqual(a.done.map((t) => t.id), ["b"]);
  assert.deepEqual(arrange(tasks, "BLOCKED").open.map((t) => t.id), ["c"]); assert.equal(arrange(tasks, "BLOCKED").done.length, 0);
});
test("task text is escaped", () => {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const html = taskHtml({ t: "<img onerror=x>", s: "BLOCKED", u: 1, b: "<b>" }, esc, () => "now");
  assert.ok(!html.includes("<img") && html.includes("&lt;img") && html.includes("Blocked"));
});
