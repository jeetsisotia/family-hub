import test from "node:test";
import assert from "node:assert/strict";
import { saveProfile, loadProfile, deleteProfile, cleanProfile, profileText } from "../../web/career-profile.mjs";

const memory = () => { const m = new Map(); return { m, get: async (u) => m.get(u), put: async (u, r) => void m.set(u, r), delete: async (u) => void m.delete(u) }; };

test("a saved profile round-trips and is stored encrypted", async () => {
  const s = memory();
  await saveProfile(s, "u1", { name: "Asha", skills: "Kotlin, SQL" });
  assert.deepEqual(await loadProfile(s, "u1"), { name: "Asha", skills: "Kotlin, SQL" });
  const rec = s.m.get("u1");
  assert.equal(rec.key.extractable, false);
  assert.ok(!Buffer.from(rec.ciphertext).toString("latin1").includes("Asha"));
});
test("another account cannot read it, and moving the record between accounts fails", async () => {
  const s = memory();
  await saveProfile(s, "u1", { name: "Asha" });
  assert.deepEqual(await loadProfile(s, "u2"), {});
  s.m.set("u2", s.m.get("u1"));
  assert.deepEqual(await loadProfile(s, "u2"), {});
  assert.deepEqual(await loadProfile(s, ""), {});
});
test("tampered data reads as empty; saving nothing deletes; delete removes", async () => {
  const s = memory();
  await saveProfile(s, "u1", { name: "Asha" });
  const rec = s.m.get("u1"); const bad = new Uint8Array(rec.ciphertext); bad[0] ^= 1;
  s.m.set("u1", { ...rec, ciphertext: bad.buffer });
  assert.deepEqual(await loadProfile(s, "u1"), {});
  await saveProfile(s, "u1", { name: "Asha" }); await saveProfile(s, "u1", { name: "  " });
  assert.equal(s.m.has("u1"), false);
  await saveProfile(s, "u1", { name: "x" }); await deleteProfile(s, "u1");
  assert.equal(s.m.has("u1"), false);
  await assert.rejects(() => saveProfile(s, "", { name: "x" }));
});
test("unknown fields and control characters are dropped, long text is capped", () => {
  const c = cleanProfile({ name: "A\u0000b", evil: "x", skills: "s".repeat(9000), email: 5 });
  assert.deepEqual(Object.keys(c).sort(), ["email", "name", "skills"]);
  assert.equal(c.name, "Ab"); assert.equal(c.skills.length, 4000);
});
test("profile text lists filled fields in order without the hint in brackets", () => {
  assert.equal(profileText({ skills: "SQL", headline: "Analyst" }), "Headline: Analyst\nSkills: SQL");
  assert.equal(profileText({}), "");
});
