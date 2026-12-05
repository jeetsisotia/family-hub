// Web tour and What's new follow Android WhatsNewTest; the content file is shared.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { decide, seenUpTo, webReleases } from "../../web/whats-new.mjs";

const content = JSON.parse(readFileSync(new URL("../../web/whats-new.json", import.meta.url), "utf8"));
const android = readFileSync(new URL("../../app/src/main/assets/whats-new.json", import.meta.url), "utf8");

test("web and Android ship the same content file", () => assert.equal(readFileSync(new URL("../../web/whats-new.json", import.meta.url), "utf8"), android));
test("tour first, then unseen web notes, then nothing", () => {
  assert.deepEqual(decide(content, false, 0), { show: "tour" });
  const top = seenUpTo(content);
  assert.equal(decide(content, true, top), null);
  const r = decide(content, true, 0);
  assert.equal(r.show, "news"); assert.ok(r.releases.length <= 3 && r.releases.every((x) => x.web));
  assert.ok(r.releases[0].id >= r.releases.at(-1).id, "newest first");
});
test("phone-only updates are not announced on the web", () => {
  assert.ok(webReleases(content).every((r) => r.web));
  assert.ok(content.releases.some((r) => !r.web), "the content has phone-only notes to skip");
});
test("the tour has short, plain pages", () => {
  assert.ok(content.tour.length >= 4 && content.tour.length <= 8);
  for (const p of content.tour) assert.ok(p.title && p.text.length <= 220 && p.emoji, p.id);
});
