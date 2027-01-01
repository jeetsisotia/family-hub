/** Family/profile contracts mirror FamilyRepository, Models and Permissions.kt.
 * No Firestore dependency is imported here. The host supplies its initialized SDK.
 * Every privileged action re-reads the family and member documents in a server
 * transaction; cached UI permissions never authorize a write.
 */
export const FAMILY_SECTIONS = Object.freeze([
  ["finance", "Finance"], ["calendar", "Calendar"], ["tasks", "Tasks and shopping"],
  ["documents", "Documents"], ["health", "Health"], ["home", "Home and vehicles"],
  ["family", "Family information"], ["memories", "Memories"], ["travel", "Travel"], ["chat", "Chat"]
].map(([key, label]) => Object.freeze({ key, label })));
const SECTION_KEYS = new Set(FAMILY_SECTIONS.map((section) => section.key));
const MODULES = ["CALENDAR", "FINANCE", "HOME_VAULT", "DOCUMENTS", "HEALTH", "HOUSEHOLD", "TRAVEL", "MEMORIES"];
const LEVELS = new Set(["none", "view", "edit"]);
const obj = (value) => value && typeof value === "object" && !Array.isArray(value);
const fail = (message) => { throw new Error(message); };

export function familyIdentifier(value, label = "Family") {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) fail(`${label} identity is invalid. Refresh and try again.`);
  return value;
}
export function inviteCode(value) {
  const code = String(value || "").trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,32}$/.test(code)) fail("Enter the invite code your family shared with you.");
  return code;
}
export function familyName(value) {
  const name = String(value || "").trim();
  if (!name || name.length > 80) fail("Enter a name between 1 and 80 characters.");
  return name;
}
function ownProfile(data, uid) {
  if (data && data.uid && data.uid !== uid) fail("Your profile identity is inconsistent. No changes were made.");
  return data || {};
}
export function memberIdentity(data, uid, familyId) {
  familyIdentifier(uid, "Member"); familyIdentifier(familyId);
  if (!data || (data.uid && data.uid !== uid) || (data.familyId && data.familyId !== familyId)) {
    fail("The member identity changed. Refresh before trying again.");
  }
  return { ...data, id: uid, uid, familyId };
}
function familyIdentity(data, familyId) {
  if (!data || (data.id && data.id !== familyId)) fail("The family no longer exists or its identity changed.");
  familyIdentifier(data.ownerUid, "Owner");
  return { ...data, id: familyId };
}
export function memberAccessFields(perms) {
  if (!obj(perms)) fail("Choose a valid access level for every section.");
  const clean = {};
  for (const [section, level] of Object.entries(perms)) {
    if (!SECTION_KEYS.has(section) || !LEVELS.has(level)) fail("An unknown section or access level cannot be saved.");
    if (level !== "edit") clean[section] = level;
  }
  return { perms: clean, canEditFinance: clean.finance == null };
}
export function accessSummary(perms = {}) {
  return FAMILY_SECTIONS.filter(({ key }) => perms[key] === "none" || perms[key] === "view")
    .map(({ key, label }) => `${label}: ${perms[key] === "none" ? "No access" : "View only"}`).join(" · ") || "Full section access";
}
export function budgetFields(value) {
  const amount = typeof value === "number" ? value : Number(String(value).trim());
  if ((typeof value === "string" && !value.trim()) || !Number.isFinite(amount) || amount < 0 || amount > 1e12 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.001) {
    fail("Enter a non-negative monthly budget with at most two decimal places.");
  }
  const cents = Math.round(amount * 100);
  return { monthlyBudget: cents / 100, yearlyBudget: cents * 12 / 100 };
}
export function familyIds(profile = {}) {
  const ids = [...new Set([profile.activeFamilyId, ...(Array.isArray(profile.familyIds) ? profile.familyIds : [])].filter(Boolean))];
  if (ids.length > 100) fail("This account has too many family entries to manage in one request.");
  return ids.map((id) => familyIdentifier(id));
}
export function httpsPhoto(value) {
  if (typeof value !== "string" || value.length > 2048) return "";
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? url.href : ""; } catch { return ""; }
}
export function legacyPhoto(value) {
  return typeof value === "string" && value.length <= 850000 && /^\/9j\/[A-Za-z0-9+/\r\n]+={0,2}$/.test(value) ? value.replace(/[\r\n]/g, "") : "";
}
export function profilePhoto(profile = {}, user = {}) {
  const encoded = legacyPhoto(profile?.photoData);
  return encoded ? `data:image/jpeg;base64,${encoded}` : httpsPhoto(profile?.photoUrl || user?.photoURL || user?.photoUrl);
}
export function auditDate(value) {
  if (!value) return null;
  const ms = typeof value.toMillis === "function" ? value.toMillis() : typeof value === "object" && Number.isFinite(value.seconds) ? value.seconds * 1000 : Number(value);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}
function actorCard(profile, user, uid) {
  return { uid, name: familyName(profile.displayName || profile.name || user.displayName || user.name || "Family member"),
    email: typeof user.email === "string" ? user.email : "", photoUrl: httpsPhoto(profile.photoUrl || user.photoURL || user.photoUrl) };
}
function freshMember(profile, user, uid, familyId, owner, joinedAt, relation) {
  return { ...actorCard(profile, user, uid), familyId, relation: owner ? "Owner" : String(relation || "Member").trim().slice(0, 80) || "Member",
    role: owner ? "OWNER" : "ADULT", status: owner ? "ACTIVE" : "PENDING_APPROVAL", isAdmin: false,
    child: false, guardians: [], allowedModules: [...MODULES], canEditFinance: owner,
    canViewPrivateDocs: owner, canViewHealth: true, joinedAt, perms: {} };
}
function freshAuthority(family, me, uid, familyId) {
  const fam = familyIdentity(family, familyId), member = memberIdentity(me, uid, familyId);
  if (member.status !== "ACTIVE") fail("An approved family membership is required for this action.");
  const owner = fam.ownerUid === uid;
  if (!owner && member.isAdmin !== true) fail("Only a family manager can make this change.");
  return { family: fam, member, owner };
}
function snapshotData(snapshot) {
  if (!snapshot || typeof snapshot.exists !== "function" || typeof snapshot.data !== "function") fail("The server did not confirm the document. Try again when online.");
  if (snapshot.metadata?.fromCache || snapshot.metadata?.hasPendingWrites) fail("The server has not confirmed this document yet. Try again when online.");
  return snapshot.exists() ? snapshot.data() : null;
}
/** Typed by the person, because only the new owner could undo a hand-over. */
export const HANDOVER_WORD = "HAND OVER";
export const handoverConfirmed = (typed) => String(typed ?? "").trim().replace(/\s+/g, " ").toUpperCase() === HANDOVER_WORD;
function randomCode() {
  const bytes = new Uint8Array(4); globalThis.crypto.getRandomValues(bytes);
  return "FH-" + [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/**
 * State: {user:{uid,email,displayName,photoURL}, profile, familyId, demo?}.
 * SDK: doc, collection, getDocFromServer, runTransaction, serverTimestamp,
 * arrayUnion, arrayRemove, deleteField. All transaction reads precede writes.
 * execute returns {result,familyId?,activeFamilyId?,partial?}; host profile
 * listeners must follow activeFamilyId, including the empty string after leave.
 */
export function createFamilyService({ db, firestore, getState, captureScope, assertScope, now = () => Date.now(), makeCode = randomCode }) {
  const { doc, collection, getDocFromServer, runTransaction, serverTimestamp, arrayUnion, arrayRemove, deleteField } = firestore || {};
  if (![doc, collection, getDocFromServer, runTransaction, serverTimestamp, arrayUnion, arrayRemove, deleteField, getState, captureScope, assertScope].every((entry) => typeof entry === "function")) {
    fail("Family management requires server reads, transactions and session adapters.");
  }
  const ref = (...path) => doc(db, ...path);
  const stamp = (uid) => ({ updatedAt: serverTimestamp(), updatedByUid: uid });
  function actor(scope) {
    assertScope(scope);
    const state = getState();
    if (!state.user?.uid || state.demo) fail("Sign in to manage your real family.");
    const uid = familyIdentifier(state.user.uid, "Account");
    if ((scope?.session?.uid && scope.session.uid !== uid) || (scope?.uid && scope.uid !== uid)) fail("The signed-in account changed.");
    return { uid, state, user: state.user };
  }
  function check(scope, uid) { if (actor(scope).uid !== uid) fail("The signed-in account changed."); }
  const read = async (transaction, reference) => snapshotData(await transaction.get(reference));
  const readServer = async (reference) => snapshotData(await getDocFromServer(reference));
  function userBase(profile, user, uid) {
    return profile ? { uid } : { ...actorCard({}, user, uid), createdAt: serverTimestamp() };
  }
  async function loadFamilies(scope = captureScope()) {
    const { uid } = actor(scope);
    const profile = ownProfile(await readServer(ref("users", uid)), uid);
    check(scope, uid);
    const entries = await Promise.allSettled(familyIds(profile).map(async (id) => {
      const raw = await readServer(ref("families", id, "members", uid));
      check(scope, uid);
      if (!raw) return { id, name: "Membership no longer available", missing: true, member: null };
      const member = memberIdentity(raw, uid, id);
      const family = familyIdentity(await readServer(ref("families", id)), id);
      check(scope, uid);
      return { ...family, member };
    }));
    check(scope, uid);
    const ids = familyIds(profile);
    return { profile, families: entries.map((entry, index) => entry.status === "fulfilled" ? entry.value
      : { id: ids[index], name: "Family unavailable", unavailable: true, error: entry.reason?.message || "Could not verify this membership." }),
    activeFamilyId: profile.activeFamilyId || "" };
  }
  async function execute(intent, scope = captureScope()) {
    if (!obj(intent)) fail("Choose a family action.");
    const { uid, state, user } = actor(scope), userRef = ref("users", uid);
    if (intent.kind === "create") {
      const name = familyName(intent.name), familyRef = doc(collection(db, "families")), id = familyIdentifier(familyRef.id), code = inviteCode(makeCode());
      const inviteRef = ref("invites", code), memberRef = ref("families", id, "members", uid);
      return runTransaction(db, async (tx) => {
        const [raw, existingInvite] = await Promise.all([read(tx, userRef), read(tx, inviteRef)]);
        const profile = ownProfile(raw, uid); familyIds(profile);
        if (existingInvite) fail("That invite code was just used. Try creating the family again.");
        check(scope, uid);
        tx.set(familyRef, { id, name, ownerUid: uid, inviteCode: code, currency: "INR", monthlyBudget: 100000, yearlyBudget: 1200000, createdAt: serverTimestamp(), ...stamp(uid) });
        tx.set(memberRef, { ...freshMember(profile, user, uid, id, true, serverTimestamp()), ...stamp(uid) });
        tx.set(inviteRef, { familyId: id, familyName: name, createdByUid: uid, updatedAt: now() });
        tx.set(userRef, { ...userBase(raw, user, uid), activeFamilyId: id, familyIds: arrayUnion(id), ...stamp(uid) }, { merge: true });
        return { result: `${name} created. You are its owner.`, familyId: id, activeFamilyId: id };
      });
    }
    if (intent.kind === "join") {
      const code = inviteCode(intent.code), relation = String(intent.relation || "Member").trim();
      if (relation.length > 80) fail("Keep your relationship to 80 characters or fewer.");
      return runTransaction(db, async (tx) => {
        const [invite, raw] = await Promise.all([read(tx, ref("invites", code)), read(tx, userRef)]);
        const profile = ownProfile(raw, uid); familyIds(profile);
        if (!invite) fail("Invite code not found. Check it, or ask a family manager to activate the code.");
        const id = familyIdentifier(invite.familyId), memberRef = ref("families", id, "members", uid);
        const existing = await read(tx, memberRef);
        if (existing) {
          memberIdentity(existing, uid, id);
          if (!["ACTIVE", "PENDING_APPROVAL"].includes(existing.status)) fail("This membership needs a family manager's help.");
        }
        check(scope, uid);
        if (!existing) tx.set(memberRef, { ...freshMember(profile, user, uid, id, false, serverTimestamp(), relation), ...stamp(uid) });
        tx.set(userRef, { ...userBase(raw, user, uid), familyIds: arrayUnion(id), activeFamilyId: id, ...stamp(uid) }, { merge: true });
        return { result: existing?.status === "ACTIVE" ? "Switched to your existing family membership." : "Join request saved. A family manager needs to approve it.", familyId: id, activeFamilyId: id };
      });
    }
    if (intent.kind === "switch" || intent.kind === "leave") {
      const id = familyIdentifier(intent.familyId), memberRef = ref("families", id, "members", uid);
      return runTransaction(db, async (tx) => {
        const [raw, member] = await Promise.all([read(tx, userRef), read(tx, memberRef)]);
        const profile = ownProfile(raw, uid), ids = familyIds(profile);
        if (member) memberIdentity(member, uid, id);
        if (intent.kind === "switch") {
          if (!member || !["ACTIVE", "PENDING_APPROVAL"].includes(member.status)) fail("You no longer have an active or pending membership in this family.");
          familyIdentity(await read(tx, ref("families", id)), id);
          check(scope, uid);
          tx.set(userRef, { ...userBase(raw, user, uid), activeFamilyId: id, familyIds: arrayUnion(id), ...stamp(uid) }, { merge: true });
          return { result: "Active family updated for your account and other devices.", activeFamilyId: id, familyId: id };
        }
        if (member) {
          const family = familyIdentity(await read(tx, ref("families", id)), id);
          if (family.ownerUid === uid) fail("The owner must hand over the family to another member before leaving it.");
        }
        const remaining = ids.filter((entry) => entry !== id);
        const activeFamilyId = profile.activeFamilyId && profile.activeFamilyId !== id ? profile.activeFamilyId : remaining[0] || "";
        check(scope, uid);
        if (member) tx.delete(memberRef);
        tx.set(userRef, { uid, familyIds: arrayRemove(id), activeFamilyId, ...stamp(uid) }, { merge: true });
        return { result: member ? "You left the family. Shared family records remain with the family." : "Removed the unavailable membership from your profile.", activeFamilyId, familyId: id };
      });
    }
    if (intent.kind === "profile") {
      const name = familyName(intent.displayName);
      if (!["keep", "reset"].includes(intent.photoAction) || typeof intent.sharePhoto !== "boolean") fail("Choose how your existing profile photo should be used.");
      const saved = await runTransaction(db, async (tx) => {
        const raw = await read(tx, userRef), profile = ownProfile(raw, uid), ids = familyIds(profile);
        check(scope, uid);
        tx.set(userRef, { ...userBase(raw, user, uid), name, displayName: name, sharePhoto: intent.sharePhoto,
          ...(intent.photoAction === "reset" ? { photoData: "", photoThumb: "" } : {}), ...stamp(uid) }, { merge: true });
        return { ids };
      });
      let updated = 0, failed = 0;
      // Each chunk stays below the rules' per-request document-access budget.
      // Existing member cards only: a stale familyIds entry must never recreate
      // a membership that an admin removed.
      for (let offset = 0; offset < saved.ids.length; offset += 5) {
        const ids = saved.ids.slice(offset, offset + 5);
        try {
          const count = await runTransaction(db, async (tx) => {
            const [freshProfile, cards] = await Promise.all([read(tx, userRef), Promise.all(ids.map(async (id) => {
              const reference = ref("families", id, "members", uid), data = await read(tx, reference);
              if (data) memberIdentity(data, uid, id);
              return { reference, data };
            }))]);
            if (!freshProfile) fail("The saved profile is no longer available.");
            const current = ownProfile(freshProfile, uid);
            const currentName = familyName(current.displayName || current.name || name);
            const currentThumbnail = current.sharePhoto !== false ? legacyPhoto(current.photoThumb) : "";
            check(scope, uid);
            for (const card of cards) if (card.data) tx.update(card.reference, { name: currentName, photoData: currentThumbnail || deleteField(), ...stamp(uid) });
            return cards.filter((card) => card.data).length;
          });
          updated += count;
        } catch (error) {
          // Scope changes stop propagation immediately; the already-confirmed
          // private profile write remains successful and is reported honestly.
          try { check(scope, uid); } catch { return { result: "Profile saved. The session changed before all family cards could update.", partial: true }; }
          failed += ids.length;
        }
      }
      return { result: failed ? `Profile saved. Up to ${failed} family cards could not update; save again when they are available.`
        : `Profile saved${updated ? ` and updated on ${updated} family member card${updated === 1 ? "" : "s"}` : ""}.`, partial: failed > 0 };
    }
    if (!["approve", "remove", "access", "admin", "handover", "budget", "ensureInvite"].includes(intent.kind)) fail("This family action is not supported.");
    const id = familyIdentifier(intent.familyId);
    if (id !== state.familyId) fail("Open that family before changing its settings or members.");
    const familyRef = ref("families", id), meRef = ref("families", id, "members", uid);
    const targetUid = ["approve", "remove", "access", "admin", "handover"].includes(intent.kind) ? familyIdentifier(intent.memberUid, "Member") : null;
    const candidate = intent.kind === "ensureInvite" ? inviteCode(makeCode()) : null;
    return runTransaction(db, async (tx) => {
      const [family, me, target] = await Promise.all([read(tx, familyRef), read(tx, meRef), targetUid ? read(tx, ref("families", id, "members", targetUid)) : null]);
      const authority = freshAuthority(family, me, uid, id);
      if (intent.kind === "budget") {
        const fields = budgetFields(intent.monthlyBudget);
        check(scope, uid); tx.update(familyRef, { ...fields, ...stamp(uid) });
        return { result: "Family budget saved. The yearly budget is twelve times the monthly budget." };
      }
      if (intent.kind === "ensureInvite") {
        const code = family.inviteCode ? inviteCode(family.inviteCode) : candidate, reference = ref("invites", code);
        const existing = await read(tx, reference);
        if (existing && existing.familyId !== id) fail("This invite code belongs to another family. Ask the owner to check the invite settings.");
        check(scope, uid);
        if (!family.inviteCode) tx.update(familyRef, { inviteCode: code, ...stamp(uid) });
        tx.set(reference, { familyId: id, familyName: familyName(family.name), createdByUid: uid, updatedAt: now() });
        return { result: `Invite code ${code} is active. New members still need manager approval.`, code };
      }
      const member = memberIdentity(target, targetUid, id);
      if (targetUid === uid || targetUid === family.ownerUid) fail("You cannot change yourself or the family owner with this action.");
      const targetRef = ref("families", id, "members", targetUid);
      // The same rules as Handover.kt on Android: one transaction, and the former owner stays as a manager.
      if (intent.kind === "handover") {
        if (!authority.owner) fail("Only the family owner can hand over the family.");
        if (!handoverConfirmed(intent.confirm)) fail(`Type ${HANDOVER_WORD} to confirm.`);
        if (member.status !== "ACTIVE") fail("Approve this person before handing over the family.");
        if (member.child === true || member.role === "CHILD") fail("A child cannot be the family owner.");
        check(scope, uid);
        tx.update(familyRef, { ownerUid: targetUid, ...stamp(uid) });
        tx.update(meRef, { role: "ADULT", isAdmin: true, ...stamp(uid) });
        tx.update(targetRef, { role: "OWNER", canViewPrivateDocs: true, ...memberAccessFields({}), ...stamp(uid) });
        return { result: `${member.name || "This member"} is now the family owner. You are a family manager.` };
      }
      if (intent.kind === "admin") {
        if (!authority.owner) fail("Only the family owner can appoint or remove managers.");
        if (member.status !== "ACTIVE" || typeof intent.isAdmin !== "boolean") fail("Only an approved member can become a manager.");
        check(scope, uid); tx.update(targetRef, { isAdmin: intent.isAdmin, ...stamp(uid) });
        return { result: intent.isAdmin ? "Family manager access granted." : "Family manager access removed. Section access applies again." };
      }
      if (member.isAdmin === true || member.role === "OWNER") fail("Ask the owner to remove manager access before changing this member.");
      if (intent.kind === "approve") {
        if (member.status !== "PENDING_APPROVAL") fail("This member is no longer waiting for approval. Refresh the member list.");
        const fields = memberAccessFields(member.perms || {});
        check(scope, uid); tx.update(targetRef, { status: "ACTIVE", ...fields, ...stamp(uid) });
        return { result: "Member approved. Their section access is now active." };
      }
      if (intent.kind === "access") {
        if (member.status !== "ACTIVE") fail("Approve this member before changing section access.");
        const signature = (perms) => JSON.stringify(Object.entries(perms || {}).sort(([left], [right]) => left.localeCompare(right)));
        if (!obj(intent.expectedPerms) || signature(intent.expectedPerms) !== signature(member.perms)) fail("This member's section access changed while you were editing. Reopen the access form.");
        const fields = memberAccessFields(intent.perms);
        check(scope, uid); tx.update(targetRef, { ...fields, ...stamp(uid) });
        return { result: "Section access saved. The member's devices will receive the updated permissions." };
      }
      if (!["ACTIVE", "PENDING_APPROVAL"].includes(intent.expectedStatus) || intent.expectedStatus !== member.status) {
        fail("This member's approval status changed. Refresh before removing them.");
      }
      check(scope, uid); tx.delete(targetRef);
      return { result: member.status === "PENDING_APPROVAL" ? "Join request declined." : "Member removed from this family. Their private records remain their own." };
    });
  }
  return Object.freeze({ execute, loadFamilies });
}
