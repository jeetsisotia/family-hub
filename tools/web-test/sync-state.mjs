import assert from "node:assert/strict";
import { clearAccountState, clearFamilyState, shouldFollowRemoteFamily } from "../../web/sync-state.mjs";

const state = {
  user: { uid: "user-a" },
  profile: { activeFamilyId: "family-a" },
  families: [{ id: "family-a" }, { id: "family-b" }],
  familyId: "family-a",
  shared: { expenses: [{ id: "shared-expense" }], items: [{ id: "shared-item" }], events: [{ id: "event" }], tasks: [{ id: "task" }], trips: [{ id: "trip" }] },
  mine: { expenses: [{ id: "personal-expense" }], items: [{ id: "personal-item" }], events: [{ id: "personal-event" }], tasks: [{ id: "personal-task" }] },
  members: [{ uid: "old-member" }],
  calls: [{ id: "old-call" }],
  gcalls: [{ id: "old-group-call" }],
  messages: [{ id: "old-message" }],
  typing: [{ id: "old-typing" }],
  reads: [{ id: "old-read" }],
  replyTo: { id: "reply" },
  editing: { id: "edit" },
  aiChats: [{ id: "chat" }],
  aiCur: { id: "chat" },
  aiPending: "pending",
  aiBusy: true,
  aiSynced: true,
  unsub: [() => {}],
  errors: new Set(["old-family-listener"])
};

clearFamilyState(state);
assert.deepEqual(state.shared, { expenses: [], items: [], events: [], tasks: [], trips: [] });
assert.deepEqual(state.members, []);
assert.deepEqual(state.calls, []);
assert.deepEqual(state.gcalls, []);
assert.deepEqual(state.messages, []);
assert.deepEqual(state.typing, []);
assert.deepEqual(state.reads, []);
assert.equal(state.replyTo, null);
assert.equal(state.editing, null);
// A family switch must not clear the same account's private ("Only me") records or AI history.
assert.equal(state.mine.expenses[0].id, "personal-expense");
assert.equal(state.aiChats[0].id, "chat");

clearAccountState(state);
assert.equal(state.user, null);
assert.equal(state.profile, null);
assert.deepEqual(state.families, []);
assert.equal(state.familyId, "");
assert.deepEqual(state.mine, { expenses: [], items: [], events: [], tasks: [] });
assert.deepEqual(state.aiChats, []);
assert.equal(state.aiCur, null);
assert.equal(state.aiPending, "");
assert.equal(state.aiBusy, false);
assert.equal(state.aiSynced, false);
assert.deepEqual(state.unsub, []);
assert.equal(state.errors.size, 0);

assert.equal(shouldFollowRemoteFamily("family-a", "family-b"), true);
assert.equal(shouldFollowRemoteFamily("family-a", "family-a"), false);
assert.equal(shouldFollowRemoteFamily("", "family-a"), true);
assert.equal(shouldFollowRemoteFamily("family-a", null), false);
assert.equal(shouldFollowRemoteFamily("family-a", ""), false);

console.log("ALL PASSED (28 web family/session isolation checks)");
