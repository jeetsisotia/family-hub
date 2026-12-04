import assert from "node:assert/strict";
import { createShareScope } from "../../web/chat-share-scope.mjs";
const guard = createShareScope();
const first = guard.capture();
assert.ok(guard.isCurrent(first), "fresh async share may complete");
guard.invalidate(); // family/account switch or navigation
assert.equal(guard.isCurrent(first), false, "stale device result must be discarded");
const second = guard.capture();
assert.ok(guard.isCurrent(second), "new account may start its own share");
guard.invalidate();
guard.invalidate();
assert.equal(guard.isCurrent(second), false, "multiple switches cannot revive old permission");
assert.equal(guard.isCurrent(undefined), false, "unscoped callbacks must fail closed");
console.log("ALL PASSED: stale geolocation/contact callbacks are rejected after session changes.");
