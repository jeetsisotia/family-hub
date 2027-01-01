import test from "node:test";
import assert from "node:assert/strict";
import { FAMILY_SECTIONS, familyIdentifier, inviteCode, memberAccessFields, accessSummary, budgetFields, memberIdentity, profilePhoto, legacyPhoto, auditDate, createFamilyService } from "../../web/family-tools.mjs";
import { mountFamilyPanel } from "../../web/family-panel.mjs";

const clone = (value) => value == null ? value : structuredClone(value);
const user = { uid: "alice", email: "alice@example.test", displayName: "Alice", photoURL: "https://example.test/alice.jpg" };
const base = () => ({
  "users/alice": { uid: "alice", name: "Alice", familyIds: ["home"], activeFamilyId: "home" },
  "families/home": { id: "home", name: "Our family", ownerUid: "alice", inviteCode: "FH-HOME12", monthlyBudget: 100000, yearlyBudget: 1200000 },
  "families/home/members/alice": { uid: "alice", familyId: "home", name: "Alice", role: "OWNER", status: "ACTIVE", isAdmin: false, perms: {} },
  "families/home/members/bob": { uid: "bob", familyId: "home", name: "Bob", role: "ADULT", status: "ACTIVE", isAdmin: false, perms: {} },
  "families/home/members/carol": { uid: "carol", familyId: "home", name: "Carol", role: "ADULT", status: "PENDING_APPROVAL", isAdmin: false, canEditFinance: false, perms: {} },
  "invites/FH-HOME12": { familyId: "home", familyName: "Our family", createdByUid: "alice", updatedAt: 1 }
});

// A transaction harness verifies reads-before-writes, exact paths, atomic
// failures and field transforms. It is not a substitute for Firestore rules.
function harness(initial = base(), options = {}) {
  const docs = new Map(Object.entries(clone(initial))), log = [], db = {};
  let state = { user: { ...user }, profile: docs.get("users/alice"), familyId: "home" }, generation = 1, nextId = 0, transactions = 0;
  const snapshot = (path) => ({ exists: () => docs.has(path), data: () => clone(docs.get(path)), metadata: { fromCache: options.cached?.has(path) || false, hasPendingWrites: false } });
  function materialize(value, previous) {
    if (!value?.__op) return clone(value);
    if (value.__op === "timestamp") return { seconds: 1796126400, nanoseconds: 0 };
    if (value.__op === "union") return [...new Set([...(Array.isArray(previous) ? previous : []), ...value.values])];
    if (value.__op === "remove") return (Array.isArray(previous) ? previous : []).filter((entry) => !value.values.includes(entry));
    return undefined;
  }
  function apply(write) {
    if (write.op === "delete") { docs.delete(write.ref.path); return; }
    if (write.op === "update" && !docs.has(write.ref.path)) throw new Error("Update target disappeared");
    const before = docs.get(write.ref.path) || {}, out = write.merge || write.op === "update" ? { ...before } : {};
    for (const [key, value] of Object.entries(write.data)) { const next = materialize(value, before[key]); if (next === undefined) delete out[key]; else out[key] = next; }
    docs.set(write.ref.path, out);
  }
  const reference = (path) => ({ path, id: path.split("/").at(-1) });
  const firestore = {
    doc(first, ...parts) { return first === db ? reference(parts.join("/")) : reference(`${first.path}/new_family_${++nextId}`); },
    collection(_db, ...parts) { return reference(parts.join("/")); },
    async getDocFromServer(ref) { log.push({ op: "serverRead", path: ref.path }); if (options.deny?.has(ref.path)) throw new Error("permission-denied"); return snapshot(ref.path); },
    async runTransaction(_db, fn) {
      transactions++; const pending = []; let wrote = false;
      const tx = {
        async get(ref) {
          assert.equal(wrote, false, "all reads precede all writes"); log.push({ op: "read", path: ref.path, transaction: transactions });
          if (options.deny?.has(ref.path)) throw new Error("permission-denied");
          options.onRead?.(ref.path, { docs, state, changeScope() { generation++; } });
          return snapshot(ref.path);
        },
        set(ref, data, settings) { wrote = true; pending.push({ op: "set", ref, data, merge: !!settings?.merge }); },
        update(ref, data) { wrote = true; pending.push({ op: "update", ref, data }); },
        delete(ref) { wrote = true; pending.push({ op: "delete", ref }); }
      };
      const result = await fn(tx);
      if (options.failCommit?.(transactions)) throw new Error("unavailable");
      pending.forEach(apply); log.push(...pending.map((entry) => ({ op: entry.op, path: entry.ref.path, data: entry.data, transaction: transactions })));
      options.afterCommit?.(transactions, docs);
      return result;
    },
    serverTimestamp: () => ({ __op: "timestamp" }), arrayUnion: (...values) => ({ __op: "union", values }),
    arrayRemove: (...values) => ({ __op: "remove", values }), deleteField: () => ({ __op: "delete" })
  };
  const captureScope = () => ({ uid: state.user?.uid, familyId: state.familyId, generation });
  const assertScope = (scope) => { if (scope.uid !== state.user?.uid || scope.familyId !== state.familyId || scope.generation !== generation) throw new Error("Session changed"); };
  const service = createFamilyService({ db, firestore, getState: () => state, captureScope, assertScope, now: () => 1796126400000, makeCode: () => "FH-ABCD1234" });
  return { ...service, docs, log, captureScope, setState(next) { state = { ...state, ...next }; }, state: () => state, changeScope() { generation++; }, writes: () => log.filter((entry) => ["set", "update", "delete"].includes(entry.op)) };
}

test("the ten native sections and legacy finance access flag are kept in sync", () => {
  assert.equal(FAMILY_SECTIONS.length, 10);
  assert.deepEqual(memberAccessFields({ finance: "view", health: "none", chat: "edit" }), { perms: { finance: "view", health: "none" }, canEditFinance: false });
  assert.deepEqual(memberAccessFields({ finance: "edit" }), { perms: {}, canEditFinance: true });
  assert.match(accessSummary({ health: "none", finance: "view" }), /Finance: View only.*Health: No access/);
  for (const data of [{ fake: "edit" }, { finance: "full" }, null, []]) assert.throws(() => memberAccessFields(data));
});
test("identifiers, invite codes, money and photos are validated without path or URL injection", () => {
  assert.equal(inviteCode(" fh-home12 "), "FH-HOME12");
  assert.throws(() => inviteCode("../../users")); assert.throws(() => familyIdentifier("family/other"));
  assert.deepEqual(budgetFields("1234.56"), { monthlyBudget: 1234.56, yearlyBudget: 14814.72 });
  assert.deepEqual(budgetFields(0), { monthlyBudget: 0, yearlyBudget: 0 });
  for (const value of [" ", -1, Infinity, "not money", "0.001"]) assert.throws(() => budgetFields(value));
  assert.equal(profilePhoto({ photoData: "local:phone-file", photoUrl: "https://example.test/photo.jpg" }), "https://example.test/photo.jpg");
  assert.equal(profilePhoto({ photoUrl: "javascript:alert(1)" }), "");
  assert.equal(profilePhoto({ photoUrl: "https://user:secret@example.test/photo.jpg" }), "");
  assert.equal(legacyPhoto("<script>"), ""); assert.equal(legacyPhoto("/9j/QUJDRA=="), "/9j/QUJDRA==");
  assert.equal(auditDate({ seconds: 123, nanoseconds: 5 }), 123000);
  assert.throws(() => memberIdentity({ uid: "eve", familyId: "home" }, "bob", "home"));
});
test("profile photos tolerate null initial state and keep validating every URL source", () => {
  assert.equal(profilePhoto(), "");
  assert.equal(profilePhoto({}, null), "");
  assert.equal(profilePhoto(null, null), "");
  assert.equal(profilePhoto(null, user), user.photoURL);
  assert.equal(profilePhoto({ photoUrl: "https://example.test/custom.jpg" }, null), "https://example.test/custom.jpg");
  assert.equal(profilePhoto({ photoData: "/9j/QUJDRA==" }, null), "data:image/jpeg;base64,/9j/QUJDRA==");
  assert.equal(profilePhoto(null, { photoUrl: "https://example.test/legacy.jpg" }), "https://example.test/legacy.jpg");
  for (const url of ["javascript:alert(1)", "http://example.test/photo.jpg", "data:image/svg+xml,<svg/>", "https://user:secret@example.test/photo.jpg"]) {
    assert.equal(profilePhoto({ photoUrl: url }, null), "");
    assert.equal(profilePhoto(null, { photoURL: url }), "");
    assert.equal(profilePhoto(null, { photoUrl: url }), "");
  }
});
test("the real family panel mounts and refreshes safely before authentication resolves", async () => {
  const nodes = new Map();
  function node(name) {
    if (!nodes.has(name)) {
      const classes = new Set();
      nodes.set(name, { value: "", innerHTML: "", textContent: "", disabled: false, checked: false, open: false,
        classList: { add(value) { classes.add(value); }, contains(value) { return classes.has(value); },
          toggle(value, enabled) { if (enabled) classes.add(value); else classes.delete(value); } },
        addEventListener() {}, removeEventListener() {}, reset() {},
        replaceChildren() { this.innerHTML = ""; }, removeAttribute(name) { delete this[name]; }
      });
    }
    return nodes.get(name);
  }
  const buttons = ["refresh", "activateInvite", "saveBudget", "cancel", "confirm", "createSubmit", "joinSubmit", "profileSubmit"].map(node);
  const inputs = ["createName", "joinCode", "joinRelation", "monthlyBudget", "displayName", "photoAction", "sharePhoto"].map(node);
  const container = { dataset: {}, innerHTML: "", addEventListener() {}, removeEventListener() {}, replaceChildren() {},
    querySelector(selector) { return node(selector.match(/\[data-family="([^"]+)"\]/)[1]); },
    querySelectorAll(selector) {
      if (selector === "button") return buttons;
      if (selector === "form input,form select") return inputs;
      assert.fail(`Unexpected selector: ${selector}`);
    }
  };
  const state = { user: null, profile: null, families: [], members: [], familyId: null, access: null };
  const unexpected = () => assert.fail("Signed-out rendering must not read or write remote family data");
  const panel = mountFamilyPanel(container, { getState: () => state,
    captureScope: unexpected, assertScope: unexpected, commitIntent: unexpected, loadFamilies: unexpected });
  await Promise.resolve();
  await panel.refresh();
  panel.render();
  assert.equal(node("photo").src, undefined);
  assert.equal(node("photo").classList.contains("hidden"), true);
  assert.equal(node("profileEmail").textContent, "");
  assert.equal(buttons.every((button) => button.disabled), true);
  assert.equal(inputs.every((input) => input.disabled), true);
  panel.destroy();
});
test("create is atomic and uses native owner, invite, timestamp and profile fields", async () => {
  const h = harness(); const result = await h.execute({ kind: "create", name: " New family " });
  const id = result.familyId, family = h.docs.get(`families/${id}`), member = h.docs.get(`families/${id}/members/alice`);
  assert.equal(family.name, "New family"); assert.equal(family.ownerUid, "alice"); assert.equal(family.monthlyBudget, 100000);
  assert.equal(member.role, "OWNER"); assert.equal(member.status, "ACTIVE"); assert.equal(member.canViewPrivateDocs, true);
  assert.equal(member.uid, "alice"); assert.equal(member.familyId, id); assert.equal(member.updatedByUid, "alice"); assert.ok(member.joinedAt.seconds);
  assert.deepEqual(Object.keys(h.docs.get("invites/FH-ABCD1234")).sort(), ["createdByUid", "familyId", "familyName", "updatedAt"]);
  assert.deepEqual(h.docs.get("users/alice").familyIds, ["home", id]); assert.equal(h.docs.get("users/alice").activeFamilyId, id);
  assert.equal(h.log.some((entry) => entry.op === "read" && entry.path === `families/${id}`), false, "new families cannot be read before membership exists");
  assert.equal(new Set(h.writes().map((entry) => entry.transaction)).size, 1);
});
test("create with an invite collision or failed commit leaves every document untouched", async () => {
  const initial = { ...base(), "invites/FH-ABCD1234": { familyId: "other" } }, h = harness(initial);
  await assert.rejects(h.execute({ kind: "create", name: "No overwrite" }), /just used/); assert.equal(h.writes().length, 0);
  const failed = harness(base(), { failCommit: () => true });
  await assert.rejects(failed.execute({ kind: "create", name: "Offline" }), /unavailable/); assert.deepEqual(Object.fromEntries(failed.docs), base());
});
test("joining reads the exact invite, creates only a safe own pending card and does not read a forbidden family", async () => {
  const initial = base(); initial["invites/FH-OTHER1"] = { familyId: "other", familyName: "Other" };
  const h = harness(initial, { deny: new Set(["families/other"]) });
  const result = await h.execute({ kind: "join", code: "fh-other1", relation: "Cousin" });
  assert.equal(result.activeFamilyId, "other");
  const member = h.docs.get("families/other/members/alice");
  assert.equal(member.uid, "alice"); assert.equal(member.role, "ADULT"); assert.equal(member.status, "PENDING_APPROVAL");
  assert.equal(member.isAdmin, false); assert.equal(member.canEditFinance, false); assert.equal(member.relation, "Cousin");
  assert.equal(h.log.some((entry) => entry.path === "families/other"), false);
  assert.deepEqual(h.docs.get("users/alice").familyIds, ["home", "other"]);
});
test("joining an existing membership never resets its approval, admin role or permissions", async () => {
  const h = harness(); const before = clone(h.docs.get("families/home/members/alice"));
  await h.execute({ kind: "join", code: "FH-HOME12", relation: "Different" });
  assert.deepEqual(h.docs.get("families/home/members/alice"), before);
  assert.deepEqual(h.docs.get("users/alice").familyIds, ["home"]);
});
test("switching verifies own membership and family existence, then changes the shared active-family profile", async () => {
  const initial = base(); initial["families/other"] = { id: "other", name: "Other", ownerUid: "bob" };
  initial["families/other/members/alice"] = { uid: "alice", familyId: "other", status: "PENDING_APPROVAL" };
  const h = harness(initial); await h.execute({ kind: "switch", familyId: "other" });
  assert.equal(h.docs.get("users/alice").activeFamilyId, "other");
  h.docs.delete("families/other/members/alice");
  await assert.rejects(h.execute({ kind: "switch", familyId: "other" }), /no longer/);
});
test("leaving atomically removes only own membership and selects remaining membership", async () => {
  const initial = base(); initial["families/home"].ownerUid = "bob";
  initial["users/alice"].familyIds.push("other");
  const h = harness(initial); const result = await h.execute({ kind: "leave", familyId: "home" });
  assert.equal(h.docs.has("families/home/members/alice"), false);
  assert.equal(h.docs.has("families/home"), true); assert.equal(h.docs.has("families/home/members/bob"), true);
  assert.equal(result.activeFamilyId, "other"); assert.deepEqual(h.docs.get("users/alice").familyIds, ["other"]);
  assert.equal(new Set(h.writes().map((entry) => entry.transaction)).size, 1);
});
test("the last leave clears active family, owners cannot leave, and removed memberships can be cleaned up", async () => {
  const owner = harness(); await assert.rejects(owner.execute({ kind: "leave", familyId: "home" }), /hand over/); assert.equal(owner.writes().length, 0);
  const initial = base(); initial["families/home"].ownerUid = "bob";
  const h = harness(initial); await h.execute({ kind: "leave", familyId: "home" }); assert.equal(h.docs.get("users/alice").activeFamilyId, "");
  const removed = base(); delete removed["families/home/members/alice"];
  const clean = harness(removed, { deny: new Set(["families/home"]) }); await clean.execute({ kind: "leave", familyId: "home" });
  assert.deepEqual(clean.docs.get("users/alice").familyIds, []); assert.equal(clean.docs.get("users/alice").activeFamilyId, "");
});
test("approval preserves restricted access and updates the legacy finance flag", async () => {
  const initial = base(); initial["families/home/members/carol"].perms = { finance: "view", health: "none" };
  const h = harness(initial); await h.execute({ kind: "approve", familyId: "home", memberUid: "carol" });
  const member = h.docs.get("families/home/members/carol");
  assert.equal(member.status, "ACTIVE"); assert.equal(member.canEditFinance, false); assert.deepEqual(member.perms, { finance: "view", health: "none" });
  assert.equal(member.updatedByUid, "alice"); assert.ok(member.updatedAt.seconds);
  await assert.rejects(h.execute({ kind: "approve", familyId: "home", memberUid: "carol" }), /no longer waiting/);
});
test("cached admin state and forged OWNER role do not authorize privileged actions", async () => {
  const initial = base(); initial["families/home"].ownerUid = "bob";
  initial["families/home/members/alice"].role = "OWNER";
  const h = harness(initial); h.setState({ access: { admin: true, active: true, verified: true } });
  await assert.rejects(h.execute({ kind: "budget", familyId: "home", monthlyBudget: 200 }), /Only a family manager/);
  assert.equal(h.writes().length, 0);
});
test("family admins can edit budget/access but only authoritative owner can toggle admins", async () => {
  const initial = base(); initial["families/home"].ownerUid = "carol";
  Object.assign(initial["families/home/members/alice"], { role: "ADULT", isAdmin: true });
  const h = harness(initial); await h.execute({ kind: "budget", familyId: "home", monthlyBudget: "25000.25" });
  assert.equal(h.docs.get("families/home").yearlyBudget, 300003);
  await h.execute({ kind: "access", familyId: "home", memberUid: "bob", expectedPerms: {}, perms: { finance: "none", chat: "view" } });
  assert.equal(h.docs.get("families/home/members/bob").canEditFinance, false);
  await assert.rejects(h.execute({ kind: "admin", familyId: "home", memberUid: "bob", isAdmin: true }), /Only the family owner/);
});
test("the owner hands the family over in one step and stays as a manager", async () => {
  const initial = base(); initial["families/home/members/bob"].perms = { health: "none", finance: "view" }; initial["families/home/members/bob"].canEditFinance = false;
  const h = harness(initial); const result = await h.execute({ kind: "handover", familyId: "home", memberUid: "bob", confirm: " hand  over " });
  assert.match(result.result, /Bob is now the family owner/);
  assert.equal(h.docs.get("families/home").ownerUid, "bob"); assert.equal(h.docs.get("families/home").name, "Our family");
  const alice = h.docs.get("families/home/members/alice"), bob = h.docs.get("families/home/members/bob");
  assert.equal(alice.role, "ADULT"); assert.equal(alice.isAdmin, true); assert.equal(alice.status, "ACTIVE");
  assert.equal(bob.role, "OWNER"); assert.deepEqual(bob.perms, {}); assert.equal(bob.canEditFinance, true);
  assert.equal(new Set(h.writes().map((entry) => entry.transaction)).size, 1);
  await assert.rejects(h.execute({ kind: "handover", familyId: "home", memberUid: "bob", confirm: "HAND OVER" }), /yourself or the family owner/);
  await assert.rejects(h.execute({ kind: "handover", familyId: "home", memberUid: "carol", confirm: "HAND OVER" }), /Only the family owner/);
  await h.execute({ kind: "leave", familyId: "home" }); assert.equal(h.docs.has("families/home/members/alice"), false);
});
test("a hand-over is refused for others, without the word, and to a child, a waiting or a missing member", async () => {
  const go = (h, extra = {}) => h.execute({ kind: "handover", familyId: "home", memberUid: "bob", confirm: "HAND OVER", ...extra });
  const manager = base(); manager["families/home"].ownerUid = "bob"; Object.assign(manager["families/home/members/alice"], { isAdmin: true });
  manager["families/home/members/dan"] = { uid: "dan", familyId: "home", name: "Dan", role: "ADULT", status: "ACTIVE" };
  const childFlag = base(); childFlag["families/home/members/bob"].child = true;
  const childRole = base(); childRole["families/home/members/bob"].role = "CHILD";
  const gone = base(); delete gone["families/home/members/bob"];
  for (const [initial, extra, words] of [[manager, { memberUid: "dan" }, /Only the family owner/], [base(), { confirm: "yes" }, /Type HAND OVER/], [base(), { memberUid: "carol" }, /Approve this person/],
    [base(), { memberUid: "alice" }, /yourself/], [childFlag, {}, /child/], [childRole, {}, /child/], [gone, {}, /identity changed/]]) {
    const h = harness(initial); await assert.rejects(go(h, extra), words); assert.equal(h.writes().length, 0);
  }
  const lost = harness(base(), { failCommit: () => true }); await assert.rejects(go(lost)); assert.equal(lost.docs.get("families/home").ownerUid, "alice");
  assert.equal(lost.docs.get("families/home/members/alice").role, "OWNER");
});
test("self, owner, admin and pending target protections prevent accidental privilege changes", async () => {
  const h = harness();
  await assert.rejects(h.execute({ kind: "access", familyId: "home", memberUid: "alice", perms: {} }), /yourself/);
  await assert.rejects(h.execute({ kind: "admin", familyId: "home", memberUid: "carol", isAdmin: true }), /approved/);
  await h.execute({ kind: "admin", familyId: "home", memberUid: "bob", isAdmin: true });
  await assert.rejects(h.execute({ kind: "remove", familyId: "home", memberUid: "bob" }), /remove manager access/);
  await h.execute({ kind: "admin", familyId: "home", memberUid: "bob", isAdmin: false });
  await h.execute({ kind: "remove", familyId: "home", memberUid: "bob", expectedStatus: "ACTIVE" }); assert.equal(h.docs.has("families/home/members/bob"), false);
  assert.equal(h.log.some((entry) => entry.path.startsWith("users/bob")), false, "other people's private profiles are not read or written");
});
test("identity mismatch, missing source, denied reads, stale sessions and cross-family actions fail closed", async () => {
  const mismatched = base(); mismatched["families/home/members/bob"].uid = "eve";
  const h = harness(mismatched); await assert.rejects(h.execute({ kind: "remove", familyId: "home", memberUid: "bob" }), /identity changed/); assert.equal(h.writes().length, 0);
  const missing = base(); delete missing["families/home/members/bob"];
  await assert.rejects(harness(missing).execute({ kind: "remove", familyId: "home", memberUid: "bob" }), /identity changed/);
  const denied = harness(base(), { deny: new Set(["families/home/members/alice"]) });
  await assert.rejects(denied.execute({ kind: "budget", familyId: "home", monthlyBudget: 200 }), /permission-denied/); assert.equal(denied.writes().length, 0);
  const stale = harness(base(), { onRead(path, ctx) { if (path === "families/home") ctx.changeScope(); } });
  await assert.rejects(stale.execute({ kind: "budget", familyId: "home", monthlyBudget: 200 }), /Session changed/); assert.equal(stale.writes().length, 0);
  await assert.rejects(harness().execute({ kind: "budget", familyId: "other", monthlyBudget: 200 }), /Open that family/);
});
test("stale access forms and changed approval status cannot overwrite another admin's decision", async () => {
  const h = harness();
  h.docs.get("families/home/members/bob").perms = { finance: "view" };
  await assert.rejects(h.execute({ kind: "access", familyId: "home", memberUid: "bob", expectedPerms: {}, perms: {} }), /changed while/);
  h.docs.get("families/home/members/carol").status = "ACTIVE";
  await assert.rejects(h.execute({ kind: "remove", familyId: "home", memberUid: "carol", expectedStatus: "PENDING_APPROVAL" }), /status changed/);
  assert.equal(h.writes().length, 0);
});
test("invite activation writes exactly the native lookup schema and never overwrites another family", async () => {
  const initial = base(); delete initial["invites/FH-HOME12"];
  const h = harness(initial); await h.execute({ kind: "ensureInvite", familyId: "home" });
  assert.deepEqual(h.docs.get("invites/FH-HOME12"), { familyId: "home", familyName: "Our family", createdByUid: "alice", updatedAt: 1796126400000 });
  h.docs.set("invites/FH-HOME12", { familyId: "other" });
  await assert.rejects(h.execute({ kind: "ensureInvite", familyId: "home" }), /another family/);
  assert.equal(h.docs.get("invites/FH-HOME12").familyId, "other");
});
test("profile save preserves phone-local photos and updates existing own cards without recreating removed memberships", async () => {
  const initial = base(); Object.assign(initial["users/alice"], { familyIds: ["home", "removed"], photoData: "local:phone-photo", photoThumb: "" });
  const h = harness(initial); await h.execute({ kind: "profile", displayName: "Alice New", photoAction: "keep", sharePhoto: true });
  assert.equal(h.docs.get("users/alice").photoData, "local:phone-photo"); assert.equal(h.docs.get("users/alice").displayName, "Alice New");
  assert.equal(h.docs.get("families/home/members/alice").name, "Alice New"); assert.equal(h.docs.has("families/removed/members/alice"), false);
  assert.equal(h.log.some((entry) => entry.path.includes("/members/bob")), false);
});
test("reset removes private legacy photo fields and shared thumbnail while preserving Google photo", async () => {
  const initial = base(); Object.assign(initial["users/alice"], { photoData: "/9j/QUJDRA==", photoThumb: "/9j/QUJDRA==", photoUrl: "https://example.test/google.jpg" });
  initial["families/home/members/alice"].photoData = "/9j/QUJDRA==";
  const h = harness(initial); await h.execute({ kind: "profile", displayName: "Alice", photoAction: "reset", sharePhoto: false });
  const profile = h.docs.get("users/alice"); assert.equal(profile.photoData, ""); assert.equal(profile.photoThumb, ""); assert.equal(profile.photoUrl, "https://example.test/google.jpg");
  assert.equal("photoData" in h.docs.get("families/home/members/alice"), false);
});
test("profile propagation re-reads current profile so a later edit is never replaced by an older card update", async () => {
  const h = harness(base(), { afterCommit(count, docs) { if (count === 1) docs.set("users/alice", { ...docs.get("users/alice"), displayName: "Newer name", name: "Newer name" }); } });
  await h.execute({ kind: "profile", displayName: "Older name", photoAction: "keep", sharePhoto: true });
  assert.equal(h.docs.get("families/home/members/alice").name, "Newer name");
});
test("failed family card propagation reports partial success after the private profile is saved", async () => {
  const h = harness(base(), { failCommit: (count) => count > 1 });
  const result = await h.execute({ kind: "profile", displayName: "Saved privately", photoAction: "keep", sharePhoto: true });
  assert.equal(result.partial, true); assert.match(result.result, /Profile saved.*could not update/);
  assert.equal(h.docs.get("users/alice").name, "Saved privately"); assert.equal(h.docs.get("families/home/members/alice").name, "Alice");
});
test("family listing uses server-confirmed own membership before each family and exposes pending/missing states", async () => {
  const initial = base(); initial["users/alice"].familyIds.push("gone", "pending");
  initial["families/pending"] = { id: "pending", name: "Pending family", ownerUid: "bob" };
  initial["families/pending/members/alice"] = { uid: "alice", familyId: "pending", status: "PENDING_APPROVAL" };
  const h = harness(initial); const result = await h.loadFamilies();
  assert.equal(result.families.find((family) => family.id === "gone").missing, true);
  assert.equal(result.families.find((family) => family.id === "pending").member.status, "PENDING_APPROVAL");
  assert.equal(h.log.some((entry) => entry.path === "families/gone"), false); assert.equal(h.writes().length, 0);
});
test("cached membership documents and demo mode cannot authorize writes or pass server verification", async () => {
  const cached = harness(base(), { cached: new Set(["families/home/members/alice"]) });
  await assert.rejects(cached.execute({ kind: "budget", familyId: "home", monthlyBudget: 200 }), /server has not confirmed/); assert.equal(cached.writes().length, 0);
  const result = await cached.loadFamilies(); assert.equal(result.families[0].unavailable, true);
  const demo = harness(); demo.setState({ demo: true }); await assert.rejects(demo.execute({ kind: "create", name: "Demo" }), /Sign in/); assert.equal(demo.writes().length, 0);
});
