package com.familyhub.app.calling

/** A queued service command may describe an expired call; only the current live call supplies its title. */
internal fun currentCallForegroundName(): String? {
    if (CallSessions.captureCurrent() == null) return null
    val group = GroupCallManager.ui.value
    if (GroupCallManager.hasLiveCall() && group.phase == GroupPhase.IN_CALL) return "Group call"
    val call = CallManager.ui.value
    return call.peerName.takeIf {
        CallManager.hasLiveCall() && call.phase in setOf(CallPhase.CALLING, CallPhase.CONNECTING, CallPhase.ACTIVE)
    }
}
