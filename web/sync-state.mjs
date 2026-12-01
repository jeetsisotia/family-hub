/**
 * Pure account/family state resets for the SARAH AI web client.
 * Kept separate so the privacy boundaries can be exercised in Node tests without Firebase or a browser.
 */
export function clearFamilyState(state) {
  state.shared = { expenses: [], items: [], events: [], tasks: [], trips: [] };
  state.members = [];
  state.calls = [];
  state.gcalls = [];
  state.messages = [];
  state.typing = [];
  state.reads = [];
  state.lastGateway = null;
  state.aiBusy = false;
  state.aiPending = "";
  state.replyTo = null;
  state.editing = null;
  state.lastGateway = null;
  state.access = null;
}

export function clearAccountState(state) {
  clearFamilyState(state);
  state.user = null;
  state.profile = null;
  state.families = [];
  state.familyId = "";
  state.mine = { expenses: [], items: [], events: [], tasks: [] };
  state.activity = [];
  state.aiChats = [];
  state.aiCur = null;
  state.aiPending = "";
  state.aiBusy = false;
  state.aiSynced = false;
  state.fitnessProfile = null;
  state.fitnessPlan = null;
  state._fitnessLoadedUid = null;
  state.unsub = [];
  if (state.errors && typeof state.errors.clear === "function") state.errors.clear();
}

/** Follow a non-empty remote active-family id when it differs from the current browser selection. */
export function shouldFollowRemoteFamily(currentId, remoteId) {
  return typeof remoteId === "string" && remoteId.length > 0 && remoteId !== currentId;
}
