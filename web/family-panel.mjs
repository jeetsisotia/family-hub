import { HANDOVER_WORD, handoverConfirmed, FAMILY_SECTIONS, accessSummary, profilePhoto, legacyPhoto, auditDate } from "./family-tools.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const day = (value) => { const at = auditDate(value); return at ? new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : ""; };
const keyFor = (state) => `${state.user?.uid || ""}/${state.familyId || ""}`;
const uidFor = (member, familyId) => {
  const id = member.id || member.uid;
  return /^[A-Za-z0-9_-]{1,128}$/.test(id || "") && (!member.uid || member.uid === id) && (!member.familyId || member.familyId === familyId) ? id : "";
};

/**
 * Mount with getState, captureScope, assertScope, commitIntent and loadFamilies.
 * State adds {profile,families,members,access,demo?} to the common panel state.
 * The service performs the authoritative permission checks, never this view.
 * The host should call reset on account/family lifetime changes and render after
 * profile/member snapshots. loadFamilies uses server reads for your memberships.
 */
export function mountFamilyPanel(container, adapter) {
  if (!container || !["getState", "captureScope", "assertScope", "commitIntent", "loadFamilies"].every((name) => typeof adapter?.[name] === "function")) {
    throw new Error("Family tools require state, session, server-read and action adapters.");
  }
  container.dataset.familyPanel = "";
  container.innerHTML = `
    <style>
      [data-family-panel] .family-actions { display:flex; gap:7px; flex-wrap:wrap; align-items:center; }
      [data-family-panel] .family-form { display:grid; gap:12px; }
      [data-family-panel] .family-form label { display:grid; gap:5px; }
      [data-family-panel] .family-form :is(input,select) { width:100%; min-width:0; }
      [data-family-panel] .family-form .family-check { display:flex; flex-direction:row; align-items:center; gap:8px; }
      [data-family-panel] .family-check input { width:auto; }
      [data-family-panel] .family-list li { flex-wrap:wrap; gap:12px; align-items:flex-start; }
      [data-family-panel] .family-list li>div:first-child { flex:1 1 15rem; min-width:0; overflow-wrap:anywhere; }
      [data-family-panel] .family-meta { margin:5px 0; }
      [data-family-panel] .family-avatar { width:64px; height:64px; border-radius:50%; object-fit:cover; background:var(--soft); }
      [data-family-panel] dialog { max-height:calc(100dvh - 32px); overflow:auto; }
      [data-family-panel] .family-access-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:10px; }
      [data-family-panel] .family-code { user-select:all; font-size:1.1rem; font-weight:700; letter-spacing:.08em; }
    </style>
    <div class="card"><div class="row wrap"><div class="grow"><div class="eyebrow">Together, with clear access</div><h3>Family workspace</h3></div>
      <button type="button" class="btn" data-family="refresh">Refresh families</button></div>
      <p class="small muted">Create a family, ask to join with an invite code, and manage the details shared with your people.</p>
      <p class="small" data-family="status" role="status" aria-live="polite"></p>
    </div>
    <div class="grid two">
      <div class="card"><h3>Create a family</h3><form class="family-form" data-family="createForm">
        <label>Family name<input data-family="createName" maxlength="80" required placeholder="Our family" autocomplete="off"></label>
        <p class="small muted">You will own this family and approve new members.</p><button type="submit" class="btn primary">Create family</button>
      </form></div>
      <div class="card"><h3>Join with an invite code</h3><form class="family-form" data-family="joinForm">
        <div class="grid two"><label>Invite code<input data-family="joinCode" maxlength="32" required placeholder="FH-…" autocomplete="off" autocapitalize="characters"></label>
        <label>Relationship<input data-family="joinRelation" maxlength="80" placeholder="Member" autocomplete="off"></label></div>
        <p class="small muted">A family manager must approve your request before you can see shared records.</p><button type="submit" class="btn primary">Request to join</button>
      </form></div>
    </div>
    <div class="card"><h3>Your families</h3><ul class="list family-list" data-family="families"></ul></div>
    <div class="card" data-family="selectedCard"><div class="row wrap"><h3 class="grow" data-family="selectedName"></h3><span class="pill" data-family="selectedStatus"></span></div>
      <p class="small muted" data-family="membershipNote"></p><div class="family-actions" data-family="inviteRow"><span class="small muted">Invite code</span>
        <span class="family-code" data-family="code"></span><button type="button" class="btn" data-family="activateInvite">Activate invite code</button></div>
      <p class="small muted" data-family="familyAudit"></p>
    </div>
    <div class="card" data-family="membersCard"><h3>Members &amp; access</h3><p class="small muted">Family managers approve members and choose section access. The family owner makes or removes managers.</p>
      <ul class="list family-list" data-family="members"></ul></div>
    <div class="grid two">
      <div class="card" data-family="budgetCard"><h3>Family budget</h3><form class="family-form" data-family="budgetForm">
        <label>Monthly budget (₹)<input data-family="monthlyBudget" type="number" min="0" max="1000000000000" step="0.01" required></label>
        <p class="small muted" data-family="budgetNote"></p><button type="submit" class="btn primary" data-family="saveBudget">Save budget</button>
      </form></div>
      <div class="card"><h3>Your profile</h3><form class="family-form" data-family="profileForm">
        <div class="family-actions"><img class="family-avatar hidden" data-family="photo" alt="Your profile photo" referrerpolicy="no-referrer"><span class="small muted" data-family="profileEmail"></span></div>
        <label>Display name<input data-family="displayName" maxlength="80" required autocomplete="name"></label>
        <p class="small muted">This name appears on your existing family member cards.</p>
        <label>Existing custom photo<select data-family="photoAction"><option value="keep">Keep current photo</option><option value="reset">Remove custom photo; use Google photo</option></select></label>
        <label class="family-check"><input data-family="sharePhoto" type="checkbox">Share an existing synced photo thumbnail with my families</label>
        <p class="small muted" data-family="photoNote"></p>
        <button type="submit" class="btn primary">Save profile</button>
      </form></div>
    </div>
    <dialog data-family="dialog" aria-label="Confirm family change"><form class="family-form" data-family="confirmForm">
      <h3 data-family="dialogTitle"></h3><p class="small muted" data-family="dialogText"></p>
      <div class="family-access-grid hidden" data-family="accessGrid">${FAMILY_SECTIONS.map(({ key, label }) => `<label>${esc(label)}<select data-family-permission="${key}"><option value="none">None</option><option value="view">View</option><option value="edit">Full access</option></select></label>`).join("")}</div>
      <label class="hidden" data-family="wordRow">Type ${HANDOVER_WORD}<input data-family="word" maxlength="20" autocomplete="off"></label>
      <p class="small" data-family="dialogStatus" role="status"></p><div class="family-actions"><button type="button" class="btn" data-family="cancel">Cancel</button>
      <button type="submit" class="btn primary" data-family="confirm">Confirm</button></div>
    </form></dialog>`;
  const $ = (name) => container.querySelector(`[data-family="${name}"]`);
  let context = "", revision = 0, loading = false, busy = false, editor = null, loaded = null, profileDirty = false, budgetDirty = false;
  let profileSignature = "", budgetSignature = "", destroyed = false;
  const listeners = [];
  function on(element, event, handler) { element.addEventListener(event, handler); listeners.push(() => element.removeEventListener(event, handler)); }
  function status(text) { $("status").textContent = text; }
  function closeEditor() { if ($("dialog").open) $("dialog").close(); editor = null; $("dialogStatus").textContent = ""; }
  function reset() {
    revision++; context = ""; loaded = null; loading = false; busy = false; profileDirty = false; budgetDirty = false;
    profileSignature = ""; budgetSignature = ""; closeEditor(); status("");
    $("families").replaceChildren(); $("members").replaceChildren(); $("photo").removeAttribute("src"); $("photo").classList.add("hidden");
    for (const name of ["createForm", "joinForm", "profileForm", "budgetForm"]) $(name).reset();
  }
  function activeFamily(state) {
    const live = (state.families || []).find((family) => family.id === state.familyId);
    const server = loaded?.families?.find((family) => family.id === state.familyId);
    return live ? { ...server, ...live } : server;
  }
  function authority(state, family) {
    const access = state.access;
    const verified = access?.verified === true && access.uid === state.user?.uid && access.familyId === state.familyId;
    const active = verified && access.active === true;
    return { active, admin: active && access.admin === true, owner: active && family?.ownerUid === state.user?.uid };
  }
  async function refresh() {
    if (loading || destroyed || !adapter.getState().user || adapter.getState().demo) return;
    const scope = adapter.captureScope(), rev = revision;
    loading = true; $("refresh").disabled = true;
    try {
      const result = await adapter.loadFamilies(scope); adapter.assertScope(scope);
      if (rev !== revision || destroyed) return;
      loaded = result; render();
    } catch (error) { if (rev === revision && !destroyed) status(error.message || "Could not verify your memberships. Try again when online."); }
    finally { if (rev === revision && !destroyed) { loading = false; render(); } }
  }
  async function commit(intent, scope = adapter.captureScope(), fromDialog = false) {
    if (busy) return;
    const rev = revision; busy = true; render();
    try {
      adapter.assertScope(scope);
      const result = await adapter.commitIntent(intent, scope);
      // A successful create/join/switch/leave may change the family immediately.
      // Do not report it as a failure or write into the next session's view.
      if (rev !== revision || destroyed) return;
      status(result?.result || "Saved."); closeEditor();
      if (intent.kind === "profile") { profileDirty = false; profileSignature = ""; }
      if (intent.kind === "budget") { budgetDirty = false; budgetSignature = ""; }
      if (intent.kind === "create") $("createForm").reset();
      if (intent.kind === "join") $("joinForm").reset();
      void refresh();
    } catch (error) {
      if (rev !== revision || destroyed) return;
      (fromDialog && editor ? $("dialogStatus") : $("status")).textContent = error.message || "The change could not be saved. Try again when online.";
    } finally { if (rev === revision && !destroyed) { busy = false; render(); } }
  }
  function openEditor(intent, title, description, button, perms) {
    closeEditor(); editor = { intent, scope: adapter.captureScope() };
    $("dialogTitle").textContent = title; $("dialogText").textContent = description; $("confirm").textContent = button;
    $("accessGrid").classList.toggle("hidden", intent.kind !== "access");
    $("wordRow").classList.toggle("hidden", intent.kind !== "handover"); $("word").value = "";
    for (const select of container.querySelectorAll("[data-family-permission]")) select.value = perms?.[select.dataset.familyPermission] || "edit";
    $("dialog").showModal();
  }
  function render() {
    if (destroyed) return;
    const state = adapter.getState(), key = keyFor(state);
    if (key !== context) { reset(); context = key; if (state.user && !state.demo) queueMicrotask(() => void refresh()); }
    const family = activeFamily(state), { active, admin, owner } = authority(state, family);
    const profile = state.profile || loaded?.profile || {}, disabled = busy || !state.user || state.demo === true;
    const known = new Map((state.families || []).map((entry) => [entry.id, entry]));
    for (const entry of loaded?.families || []) known.set(entry.id, { ...known.get(entry.id), ...entry });
    $("families").innerHTML = [...known.values()].map((entry) => {
      const current = entry.id === state.familyId, pending = entry.member?.status === "PENDING_APPROVAL", own = entry.ownerUid === state.user?.uid;
      return `<li><div><b>${esc(entry.name || "Family")}</b> ${current ? '<span class="pill">Selected</span>' : ""}<p class="small muted family-meta">${esc(entry.unavailable ? entry.error : entry.missing ? "This membership has ended." : pending ? "Waiting for manager approval" : own ? "You are the owner" : "Family membership")}</p></div>
        <div class="family-actions">${!current && !entry.missing && !entry.unavailable ? `<button type="button" class="btn" data-family-action="switch" data-family-id="${esc(entry.id)}">Open family</button>` : ""}
        ${!own && !entry.unavailable ? `<button type="button" class="btn" data-family-action="leave" data-family-id="${esc(entry.id)}">${entry.missing ? "Remove from list" : pending ? "Cancel request" : "Leave family"}</button>` : ""}</div></li>`;
    }).join("") || `<li class="muted">${loading ? "Checking your memberships…" : "Create a family or use an invite code to get started."}</li>`;
    $("selectedCard").classList.toggle("hidden", !family); $("membersCard").classList.toggle("hidden", !family); $("budgetCard").classList.toggle("hidden", !family || !active);
    $("selectedName").textContent = family?.name || "Family";
    $("selectedStatus").textContent = owner ? "Family owner" : admin ? "Family manager" : active ? "Member" : "Access pending";
    $("membershipNote").textContent = active ? "Switching your active family also updates the Android app on this account." : "Shared records become available after a manager approves your membership and the server confirms access.";
    $("inviteRow").classList.toggle("hidden", !active); $("code").textContent = family?.inviteCode || "Not activated yet";
    $("activateInvite").classList.toggle("hidden", !admin);
    $("familyAudit").textContent = family ? [day(family.createdAt) && `Created ${day(family.createdAt)}`, day(family.updatedAt) && `Updated ${day(family.updatedAt)}`].filter(Boolean).join(" · ") : "";
    const rows = (state.members || []).map((member) => ({ ...member, key: uidFor(member, state.familyId) }));
    $("members").innerHTML = active ? rows.map((member) => {
      const self = member.key === state.user?.uid, memberOwner = member.key === family?.ownerUid, pending = member.status === "PENDING_APPROVAL";
      const manageable = admin && member.key && !self && !memberOwner && !member.isAdmin && member.role !== "OWNER";
      const action = (kind, label, extra = "") => `<button type="button" class="btn" data-member-action="${kind}" data-member-uid="${esc(member.key)}" ${extra}>${label}</button>`;
      return `<li><div><b>${esc(member.name || "Family member")}${self ? " (you)" : ""}</b> <span class="pill">${memberOwner ? "Family owner" : pending ? "Awaiting approval" : member.isAdmin ? "Family manager" : "Member"}</span>
        <p class="small muted family-meta">${esc([member.relation, member.email].filter(Boolean).join(" · "))}</p>
        <p class="small muted family-meta">${esc(memberOwner || member.isAdmin ? "Full access" : accessSummary(member.perms))}${day(member.joinedAt) ? ` · Joined ${esc(day(member.joinedAt))}` : ""}</p>
        ${!member.key ? '<p class="small muted">This member identity needs a manager review.</p>' : ""}</div><div class="family-actions">
        ${manageable && pending ? action("approve", "Approve") + action("remove", "Decline") : ""}
        ${manageable && !pending ? action("access", "Section access") + action("remove", "Remove member") : ""}
        ${owner && member.key && !self && !memberOwner && member.status === "ACTIVE" ? action("admin", member.isAdmin ? "Remove manager access" : "Make family manager", `data-admin="${member.isAdmin ? "0" : "1"}"`) : ""}
        ${owner && member.key && !self && !memberOwner && member.status === "ACTIVE" && member.child !== true && member.role !== "CHILD" ? action("handover", "Make family owner…") : ""}</div></li>`;
    }).join("") || '<li class="muted">Member cards are loading…</li>' : '<li class="muted">Your member directory is available after approval.</li>';
    const nextBudget = `${state.familyId}/${family?.monthlyBudget ?? ""}`;
    if (!budgetDirty && nextBudget !== budgetSignature) { $("monthlyBudget").value = Number.isFinite(Number(family?.monthlyBudget)) ? family.monthlyBudget : ""; budgetSignature = nextBudget; }
    $("budgetNote").textContent = `${Number.isFinite(Number(family?.yearlyBudget)) ? `Yearly budget: ${money.format(family.yearlyBudget)}. ` : ""}${admin ? "Saving sets the yearly budget to twelve times the monthly amount." : "A family manager can update this budget."}`;
    const nextProfile = JSON.stringify([state.user?.uid, profile.displayName, profile.name, profile.photoData, profile.photoThumb, profile.sharePhoto]);
    if (!profileDirty && nextProfile !== profileSignature) {
      $("displayName").value = profile.displayName || profile.name || state.user?.name || state.user?.displayName || "";
      $("sharePhoto").checked = profile.sharePhoto !== false; $("photoAction").value = "keep"; profileSignature = nextProfile;
    }
    const photo = profilePhoto(profile, state.user);
    if (photo) $("photo").src = photo; else $("photo").removeAttribute("src");
    $("photo").classList.toggle("hidden", !photo); $("profileEmail").textContent = state.user?.email || "";
    $("photoNote").textContent = String(profile.photoData || "").startsWith("local:") ? "Your custom photo is saved on the Android phone that added it. This browser shows your Google photo. Removing it clears the shared reference; the original stays on that phone."
      : legacyPhoto(profile.photoThumb) ? "Sharing applies to your existing synced thumbnail. Google profile photos remain visible on family cards. New custom photos are added locally from the Android app."
      : "New custom photos are saved locally by the Android app. This browser can keep or remove the existing photo; your Google photo stays available to your family.";
    for (const button of container.querySelectorAll("button")) button.disabled = disabled;
    $("refresh").disabled = disabled || loading;
    $("monthlyBudget").disabled = disabled || !admin; $("saveBudget").disabled = disabled || !admin;
    for (const input of container.querySelectorAll("form input,form select")) if (input !== $("monthlyBudget")) input.disabled = disabled;
  }
  on($("refresh"), "click", () => void refresh());
  on($("createForm"), "submit", (event) => { event.preventDefault(); void commit({ kind: "create", name: $("createName").value }); });
  on($("joinForm"), "submit", (event) => { event.preventDefault(); void commit({ kind: "join", code: $("joinCode").value, relation: $("joinRelation").value }); });
  on($("budgetForm"), "input", () => { budgetDirty = true; });
  on($("budgetForm"), "submit", (event) => { event.preventDefault(); void commit({ kind: "budget", familyId: adapter.getState().familyId, monthlyBudget: $("monthlyBudget").value }); });
  on($("profileForm"), "input", () => { profileDirty = true; });
  on($("profileForm"), "submit", (event) => { event.preventDefault(); void commit({ kind: "profile", displayName: $("displayName").value, photoAction: $("photoAction").value, sharePhoto: $("sharePhoto").checked }); });
  on($("activateInvite"), "click", () => void commit({ kind: "ensureInvite", familyId: adapter.getState().familyId }));
  on($("cancel"), "click", closeEditor);
  on($("dialog"), "cancel", (event) => { if (busy) event.preventDefault(); else closeEditor(); });
  on($("confirmForm"), "submit", (event) => {
    event.preventDefault(); if (!editor) return;
    const intent = { ...editor.intent };
    if (intent.kind === "access") intent.perms = Object.fromEntries([...container.querySelectorAll("[data-family-permission]")].map((select) => [select.dataset.familyPermission, select.value]));
    if (intent.kind === "handover") {
      intent.confirm = $("word").value;
      if (!handoverConfirmed(intent.confirm)) { $("dialogStatus").textContent = `Type ${HANDOVER_WORD} to confirm.`; return; }
    }
    void commit(intent, editor.scope, true);
  });
  on(container, "click", (event) => {
    if (busy) return;
    const button = event.target.closest("[data-family-action],[data-member-action]"); if (!button || !container.contains(button)) return;
    const state = adapter.getState(), familyId = button.dataset.familyId || state.familyId;
    if (button.dataset.familyAction === "switch") { void commit({ kind: "switch", familyId }); return; }
    if (button.dataset.familyAction === "leave") { openEditor({ kind: "leave", familyId }, "Leave this family?", "Your private records remain yours. Family records stay with the family. Joining again will require manager approval.", "Leave family"); return; }
    const member = (state.members || []).find((entry) => uidFor(entry, familyId) === button.dataset.memberUid); if (!member) return;
    const kind = button.dataset.memberAction, intent = { kind, familyId, memberUid: button.dataset.memberUid,
      ...(kind === "remove" ? { expectedStatus: member.status } : {}), ...(kind === "access" ? { expectedPerms: { ...member.perms } } : {}) }, name = member.name || "this member";
    if (kind === "access") openEditor(intent, `Access for ${name}`, "None hides the section. View allows reading. Full access allows changes. Managers always have full access.", "Save section access", member.perms);
    else if (kind === "approve") openEditor(intent, `Approve ${name}?`, "This person will receive access to your shared family records according to their section permissions.", "Approve member");
    else if (kind === "remove") openEditor(intent, member.status === "PENDING_APPROVAL" ? `Decline ${name}?` : `Remove ${name}?`, "Their private records remain their own. They can request to join again with the invite code.", member.status === "PENDING_APPROVAL" ? "Decline request" : "Remove member");
    else if (kind === "handover") openEditor(intent, `Make ${name} the family owner?`, `${name} will own this family: see every section, choose managers, and be the only one who can hand it over again. You stay in the family as a manager. Your Only me entries stay yours. You cannot undo this yourself.`, "Make owner");
    else if (kind === "admin") { intent.isAdmin = button.dataset.admin === "1"; openEditor(intent, intent.isAdmin ? `Make ${name} a manager?` : `Remove manager access for ${name}?`, intent.isAdmin ? "Family managers can approve members, manage section access and edit family settings. Only the owner appoints managers." : "Their saved section permissions will apply again. They remain a family member.", intent.isAdmin ? "Grant admin access" : "Remove manager access"); }
  });
  render();
  return { render, reset, refresh, destroy() { destroyed = true; reset(); listeners.forEach((remove) => remove()); container.replaceChildren(); delete container.dataset.familyPanel; } };
}
