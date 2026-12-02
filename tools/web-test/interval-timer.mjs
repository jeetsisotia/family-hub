import assert from "node:assert/strict";
import { INTERVAL_PRESETS, validateIntervalPlan, createIntervalSession } from "../../web/interval-timer.mjs";

assert.equal(INTERVAL_PRESETS.length, 3);
assert.deepEqual(validateIntervalPlan({ work: 20, rest: 10, rounds: 8 }), { work: 20, rest: 10, rounds: 8 });
for (const key of ["work", "rest", "rounds"]) {
  for (const value of [0, -1, 1.5, NaN, Infinity, "20", null, undefined, 1000000]) {
    assert.throws(() => validateIntervalPlan({ work: 20, rest: 10, rounds: 8, [key]: value }), RangeError);
  }
}
let now = 0;
const timer = createIntervalSession(() => now);
assert.equal(timer.snapshot().phase, "idle");
assert.equal(timer.resume().phase, "idle");
assert.deepEqual(timer.begin({work: 20, rest: 10, rounds: 2}), {
  phase: "work", round: 1, totalRounds: 2, remaining: 20, active: true, complete: false
});
now = 1200;
assert.equal(timer.tick().remaining, 19);
now = 20000;
assert.equal(timer.tick().phase, "rest");
assert.equal(timer.tick().remaining, 10);
now = 30001;
assert.equal(timer.tick().phase, "work");
assert.equal(timer.tick().round, 2);
now = 52000;
assert.equal(timer.tick().phase, "complete");
assert.equal(timer.tick().active, false);
assert.equal(timer.resume().phase, "complete");
timer.reset();
assert.equal(timer.snapshot().phase, "idle");
now = 0;
timer.begin({work: 20, rest: 10, rounds: 8});
now = 5000;
timer.pause();
assert.equal(timer.snapshot().remaining, 15);
now = 900000;
assert.equal(timer.tick().remaining, 15);
timer.resume();
now = 903000;
assert.equal(timer.tick().remaining, 12);
timer.reset();
assert.equal(timer.snapshot().remaining, 0);
now = 0;
timer.begin({work: 1, rest: 1, rounds: 30});
now = 60000;
assert.equal(timer.tick().complete, true);
assert.equal(timer.tick().round, 30);
const original = timer.snapshot();
assert.throws(() => timer.begin({work: 0, rest: 10, rounds: 8}), RangeError);
assert.equal(timer.snapshot().complete, true);
assert.equal(original.complete, true);
console.log("Offline HIIT interval timer: validation, rounds, pause/resume, reset and fast-forward passed.");
