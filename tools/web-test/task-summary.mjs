import assert from "node:assert/strict";
import test from "node:test";
import { sealTasks, openTasks, passphraseProblem } from "../../web/task-summary.mjs";
const tasks = [{ id: "a", t: "Book flights to Goa", s: "WAITING_FOR_USER", u: 5 }, { id: "b", t: "Renew insurance", s: "BLOCKED", u: 6, b: "Needs OTP" }];
const FAST = 100000;
test("round trip keeps tasks and the blocked reason", async () => {
  const e = await sealTasks("u1", "correct horse battery", tasks, FAST);
  assert.deepEqual(await openTasks("u1", "correct horse battery", e), [{ ...tasks[0], b: "" }, tasks[1]]);
});
test("the envelope holds no readable task text", async () => {
  const e = await sealTasks("u1", "correct horse battery", tasks, FAST);
  assert.ok(!JSON.stringify(e).includes("Goa") && !JSON.stringify(e).includes("insurance"));
});
test("wrong passphrase, other account and tampering all fail", async () => {
  const e = await sealTasks("u1", "correct horse battery", tasks, FAST);
  await assert.rejects(openTasks("u1", "wrong passphrase!", e), /wrong/);
  await assert.rejects(openTasks("u2", "correct horse battery", e), /wrong/);
  const bad = { ...e, c: e.c.slice(0, -4) + (e.c.endsWith("AAAA") ? "BBBB" : "AAAA") };
  await assert.rejects(openTasks("u1", "correct horse battery", bad), /wrong/);
});
test("each seal uses fresh salt and nonce; weak passphrases and bad parameters are refused", async () => {
  const a = await sealTasks("u1", "correct horse battery", tasks, FAST), b = await sealTasks("u1", "correct horse battery", tasks, FAST);
  assert.notEqual(a.s, b.s); assert.notEqual(a.n, b.n);
  assert.ok(passphraseProblem("short")); assert.equal(passphraseProblem("long enough pass"), null);
  await assert.rejects(sealTasks("u1", "short", tasks, FAST));
  await assert.rejects(openTasks("u1", "correct horse battery", { ...a, i: 1 }), /unsupported/);
});
