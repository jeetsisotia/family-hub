import android.content.Context
import callfixture.Fixture
import callfixture.MainQueue
import com.familyhub.app.calling.*
import com.familyhub.app.data.remote.CallRecord
import com.familyhub.app.data.remote.CallRepository
import com.familyhub.app.data.remote.GroupCall
import com.familyhub.app.data.remote.GroupCallRepository
import kotlinx.coroutines.CancellationException
import org.webrtc.PeerConnection.PeerConnectionState
import org.webrtc.VideoTrack

/** Actual managers + actual process lifetime; Android, WebRTC and remote I/O are inert adapters. */
private var checks = 0
private var scenarios = 0
private var label = "setup"
private class Identity(val uid: String)
private var live: Identity? = null
private var context = Context()
private data class Session(val account: CallSessions.Account, val observation: CallSessions.FamilyObservation, val lease: CallSessions.Lease)
private fun expect(ok: Boolean, reason: String) {
    if (!ok) throw IllegalStateException("$label: $reason")
    checks++
}
private fun cancelled(reason: String, block: () -> Unit) {
    var caught = false
    try { block() } catch (_: CancellationException) { caught = true }
    expect(caught, reason)
}
private fun flush() = MainQueue.runCurrent()
private fun bind(s: Session) {
    CallManager.attach(context, s.lease.familyId, s.lease.uid, "Name ${s.lease.uid}", s.lease)
    GroupCallManager.attach(context, s.lease.familyId, s.lease.uid, "Name ${s.lease.uid}", s.lease)
    flush()
}
private fun activate(uid: String = "a", family: String = "f1", identity: Identity = Identity(uid)): Session {
    live = identity
    val account = checkNotNull(CallSessions.observeAccount(uid, identity))
    val observation = checkNotNull(CallSessions.observeFamily(account, family))
    CallSessions.observeAccess(observation, true)
    val result = Session(account, observation, checkNotNull(CallSessions.capture(account, family)))
    bind(result)
    return result
}
private fun family(s: Session, id: String): Session {
    val observation = checkNotNull(CallSessions.observeFamily(s.account, id))
    CallSessions.observeAccess(observation, true)
    return Session(s.account, observation, checkNotNull(CallSessions.capture(s.account, id))).also(::bind)
}
private fun reset(name: String) {
    live = null
    CallSessions.observeAccount(null, null)
    flush()
    expect(Fixture.observers == 0, "all old remote listeners are cancelled between scenarios")
    MainQueue.clear()
    Fixture.clear()
    CallRepository.histories.clear(); CallRepository.answers.clear()
    GroupCallRepository.histories.clear(); GroupCallRepository.records.clear(); GroupCallRepository.signals.clear()
    CallEngine.created.clear(); GroupCallEngine.created.clear()
    context = Context()
    label = name
    scenarios++
}
private fun oneStart(s: Session, peer: String = "z"): String {
    CallManager.startCall(peer, "Peer $peer", video = true, expectedLease = s.lease)
    flush()
    val id = CallManager.ui.value.callId
    expect(id.isNotEmpty(), "one-to-one call reserves an ID")
    expect(currentCallForegroundName() == "Peer $peer", "foreground title comes from live outgoing call")
    return id
}
private fun incoming(s: Session, id: String = "incoming"): String {
    CallRepository.history(s.lease.familyId, s.lease.uid).value = listOf(CallRecord(id, "peer", "Peer", s.lease.uid, video = true))
    flush()
    expect(CallManager.ui.value.phase == CallPhase.INCOMING, "incoming one-to-one call rings")
    expect(currentCallForegroundName() == null, "incoming call does not authorize stale foreground service command")
    return id
}
private fun groupRecord(s: Session, id: String, joined: List<String>, host: String = s.lease.uid, state: String = "open") =
    GroupCall(id, host, "Host", true, listOf(s.lease.uid, "z", "peer").distinct(),
        mapOf(s.lease.uid to "Me", "z" to "Z", "peer" to "Peer"), joined, state, System.currentTimeMillis())
private fun groupStart(s: Session, invited: Map<String, String> = mapOf("z" to "Z")): String {
    expect(GroupCallManager.start(invited, true, s.lease) == null, "group call starts")
    flush()
    val id = GroupCallManager.ui.value.callId
    expect(id.isNotEmpty(), "group call has an ID after start")
    expect(currentCallForegroundName() == "Group call", "foreground title comes from live joined group")
    return id
}
private fun groupIncoming(s: Session, id: String = "group-incoming"): String {
    GroupCallRepository.history(s.lease.familyId, s.lease.uid).value = listOf(groupRecord(s, id, listOf("peer"), "peer"))
    flush()
    expect(GroupCallManager.ui.value.phase == GroupPhase.RINGING, "incoming group call rings")
    expect(currentCallForegroundName() == null, "ringing group does not authorize stale foreground service command")
    return id
}
private fun noPrivateState() {
    expect(CallManager.ui.value == CallUi(), "one-to-one UI resets synchronously")
    expect(GroupCallManager.ui.value == GroupUi(), "group UI resets synchronously")
    expect(CallManager.history.value.isEmpty() && GroupCallManager.history.value.isEmpty(), "both histories reset synchronously")
    expect(CallManager.remoteVideo.value == null && GroupCallManager.remoteVideos.value.isEmpty(), "both video stores reset synchronously")
    expect(CallManager.engine == null && GroupCallManager.engine == null, "both engine references clear synchronously")
    expect(!Fixture.service && Fixture.ringSlots.isEmpty(), "foreground service and ringing stop synchronously")
    expect(currentCallForegroundName() == null, "revoked session provides no foreground title")
}

fun main() {
    expect(CallSessions.observeAccount("a", Any()) == null && CallSessions.captureCurrent() == null, "missing auth authority fails closed")
    CallSessions.installAuthIdentityProvider { live?.uid to live }
    val uncaught = mutableListOf<Throwable>()
    Thread.setDefaultUncaughtExceptionHandler { _, error -> uncaught += error; error.printStackTrace() }

    reset("authority, access and account ABA")
    val identity = Identity("a"); live = identity
    val account = checkNotNull(CallSessions.observeAccount("a", identity))
    val observed = checkNotNull(CallSessions.observeFamily(account, "f1"))
    expect(CallSessions.captureCurrent() == null && CallSessions.leases.value == null, "unknown membership grants no lease")
    CallSessions.observeAccess(observed, false)
    expect(CallSessions.captureCurrent() == null, "inactive membership grants no lease")
    CallSessions.observeAccess(observed, true)
    val initial = checkNotNull(CallSessions.captureCurrent())
    expect(initial.isCurrent() && CallSessions.leases.value === initial, "real access grants observable lease")
    expect(CallSessions.observeAccount("a", identity) === account, "duplicate live auth keeps account lifetime")
    val b = activate("b")
    expect(!initial.isCurrent() && !CallSessions.isCurrentAccount(account), "A to B revokes old account and lease")
    val aAgain = activate("a", identity = identity)
    expect(aAgain.account !== account && aAgain.lease !== initial, "A B A produces a new account and lease even with reused identity")
    CallSessions.observeAccess(observed, true)
    expect(CallSessions.captureCurrent() === aAgain.lease && !b.lease.isCurrent(), "old account callbacks cannot reopen access")

    reset("verified notification scope, not cached selection")
    val notices = activate()
    expect(CallSessions.notificationFamilyId("a") == null, "membership alone does not prove server profile family")
    CallSessions.observeNotificationProfile(notices.account, "f1")
    expect(CallSessions.notificationFamilyId("a") == "f1" && CallSessions.notificationFamilyId("b") == null, "matching live profile and membership grant scoped details")
    CallSessions.observeNotificationProfile(notices.account, null)
    expect(CallSessions.notificationFamilyId("a") == null, "cache, pending or failed profile revokes details")
    CallSessions.observeNotificationProfile(notices.account, "f1")
    CallSessions.observeAccess(notices.observation, false)
    expect(CallSessions.notificationFamilyId("a") == null, "revoked membership masks details")
    CallSessions.observeAccess(notices.observation, true)
    val noticeFamilyChange = checkNotNull(CallSessions.invalidateFamily(notices.account))
    CallSessions.observeNotificationProfile(notices.account, "f1")
    expect(CallSessions.notificationFamilyId("a") == null, "old profile cannot authorize notification content during switch")
    CallSessions.restoreFamily(noticeFamilyChange)
    expect(CallSessions.notificationFamilyId("a") == null, "failed switch still needs a fresh verified profile")
    val switched = family(notices, "f2")
    CallSessions.observeNotificationProfile(notices.account, "f1")
    expect(CallSessions.notificationFamilyId("a") == null, "old family proof cannot authorize new family")
    CallSessions.observeNotificationProfile(switched.account, "f2")
    expect(CallSessions.notificationFamilyId("a") == "f2", "fresh family proof restores details")
    CallSessions.observeFamily(switched.account, "")
    expect(CallSessions.notificationFamilyId("a") == null, "unknown empty family is not personal proof")
    CallSessions.observeNotificationProfile(switched.account, "")
    expect(CallSessions.notificationFamilyId("a") == "", "explicit server-confirmed empty family is personal scope")
    val replacementIdentity = Identity("a")
    live = replacementIdentity
    expect(CallSessions.notificationFamilyId("a") == null, "same uid replacement identity invalidates stale proof immediately")
    val replacementAccount = checkNotNull(CallSessions.observeAccount("a", replacementIdentity))
    CallSessions.observeNotificationProfile(switched.account, "")
    expect(CallSessions.notificationFamilyId("a") == null, "stale observer cannot grant new account's private details")
    CallSessions.observeNotificationProfile(replacementAccount, "")
    expect(CallSessions.notificationFamilyId("a") == "", "fresh account needs own explicit server profile")
    CallSessions.invalidateAccount()
    expect(CallSessions.notificationFamilyId("a") == null, "sign-out invalidates proof before Firebase auth changes")

    reset("notification tray transitions and duplicate profile events")
    var redactions = 0
    var familyAtRedaction: String? = null
    CallSessions.installNotificationRedactor {
        redactions++
        familyAtRedaction = CallSessions.notificationFamilyId("a")
    }
    expect(redactions == 1, "cold process masks old unverified displayed notices")
    val tray = activate()
    CallSessions.observeNotificationProfile(tray.account, "f1")
    val verifiedRedactions = redactions
    CallSessions.observeFamily(tray.account, "f1")
    CallSessions.observeNotificationProfile(tray.account, "f1")
    expect(redactions == verifiedRedactions, "routine unchanged family/profile does not redact")
    CallSessions.observeNotificationProfile(tray.account, null)
    expect(redactions == verifiedRedactions + 1 && familyAtRedaction == null, "profile proof loss masks displayed details synchronously")
    CallSessions.observeNotificationProfile(tray.account, null)
    expect(redactions == verifiedRedactions + 1, "duplicate loss of proof does not repeat masking")
    CallSessions.observeNotificationProfile(tray.account, "f1")
    val beforeSwitch = redactions
    CallSessions.withNotificationLock { expect(CallSessions.notificationFamilyId("a") == "f1", "post lock is reentrant for scope decision") }
    checkNotNull(CallSessions.invalidateFamily(tray.account))
    expect(redactions == beforeSwitch + 1 && familyAtRedaction == null, "switch initiation masks before profile write")
    CallSessions.observeFamily(tray.account, "")
    CallSessions.observeNotificationProfile(tray.account, "")
    val personalRedactions = redactions
    CallSessions.observeFamily(tray.account, "")
    CallSessions.observeNotificationProfile(tray.account, "")
    expect(redactions == personalRedactions, "repeated confirmed personal profile does not redact")
    CallSessions.observeFamily(tray.account, "")
    CallSessions.observeNotificationProfile(tray.account, null)
    expect(redactions == personalRedactions + 1 && familyAtRedaction == null, "personal profile cache/error loss also masks details")
    val beforeSignout = redactions
    CallSessions.invalidateAccount()
    expect(redactions == beforeSignout + 1 && familyAtRedaction == null, "sign-out masks tray before auth changes")
    CallSessions.installNotificationRedactor {} // No test callback retained in later scenarios.

    reset("verified launcher scope changes without UI profile catchup")
    var widgetRefreshes = 0
    var refreshedScope: CallSessions.WidgetScope? = null
    var callbackConsistent = true
    fun refreshed(uid: String, family: String) = refreshedScope?.uid == uid && refreshedScope?.familyId == family
    CallSessions.installWidgetRefresher {
        widgetRefreshes++
        refreshedScope = CallSessions.widgetScopes.value
        // Callback exceptions are intentionally caught by production; assert outside the callback.
        callbackConsistent = callbackConsistent &&
            refreshedScope?.let { CallSessions.notificationFamilyId(it.uid) == it.familyId } != false
    }
    expect(widgetRefreshes == 1 && refreshedScope == null, "cold process refresh masks persisted launcher views")
    val widget = activate()
    expect(CallSessions.widgetScopes.value == null, "membership alone cannot publish widget")
    CallSessions.observeNotificationProfile(widget.account, "f1")
    expect(refreshed("a", "f1"), "verified profile refreshes and enables family summary publication")
    val beforeDuplicate = widgetRefreshes
    CallSessions.observeNotificationProfile(widget.account, "f1")
    expect(widgetRefreshes == beforeDuplicate, "unchanged verified profile does not refresh launcher")
    val newObservation = checkNotNull(CallSessions.observeFamily(widget.account, "f2"))
    expect(refreshedScope == null && CallSessions.widgetScopes.value == null, "external same-account family switch masks old launcher before UI changes")
    CallSessions.observeNotificationProfile(widget.account, "f2")
    expect(CallSessions.widgetScopes.value == null, "new family needs verified membership")
    CallSessions.observeAccess(newObservation, true)
    expect(refreshed("a", "f2"), "new verified family refresh enables new summary only")
    val firstGeneration = refreshedScope?.generation
    CallSessions.observeAccess(newObservation, false)
    expect(refreshedScope == null, "membership revoke masks launcher")
    CallSessions.observeAccess(newObservation, true)
    expect(refreshed("a", "f2") && refreshedScope?.generation != firstGeneration,
        "membership re-grant requests fresh publication even if UI conflates the null state")
    CallSessions.observeNotificationProfile(widget.account, null)
    expect(refreshedScope == null, "cached or lost profile proof masks launcher")
    CallSessions.observeNotificationProfile(widget.account, "f2")
    checkNotNull(CallSessions.invalidateFamily(widget.account))
    expect(refreshedScope == null, "local pending family switch masks launcher synchronously")
    CallSessions.observeFamily(widget.account, "")
    CallSessions.observeNotificationProfile(widget.account, "")
    expect(CallSessions.widgetScopes.value == null, "verified personal scope never enables family widget")
    val replacementSession = activate("a", "f1")
    CallSessions.observeNotificationProfile(widget.account, "f2")
    expect(refreshedScope == null, "stale account observer cannot revive launcher")
    CallSessions.observeNotificationProfile(replacementSession.account, "f1")
    expect(refreshed("a", "f1"), "replacement account needs its own proof")
    CallSessions.invalidateAccount()
    expect(refreshedScope == null, "explicit sign-out masks launcher before auth transition")
    expect(callbackConsistent, "every widget refresh either masks or has live verified family")
    CallSessions.installWidgetRefresher {}

    reset("kept proof: new process, no connection, and everything that ends it")
    var signedIn: String? = "a"
    var disk: Pair<String, String>? = null
    val store = object : CallSessions.ProofStore {
        override fun signedInUid() = signedIn
        override fun load() = disk
        override fun save(uid: String, familyId: String) { disk = uid to familyId }
        override fun clear() { disk = null }
    }
    /** A new process: nothing observed yet, only what is on the disk. */
    fun newProcess(kept: Pair<String, String>?) { reset("kept proof"); disk = kept; signedIn = "a"; CallSessions.installProofStore(store) }
    var masks = 0
    newProcess(null)
    CallSessions.installNotificationRedactor { masks++ }
    expect(masks == 1 && CallSessions.trustedFamilyId("a") == null, "without a kept proof a new process masks and trusts nothing")
    val kept = activate()
    expect(disk == null && CallSessions.trustedFamilyId("a") == null, "membership alone keeps no proof")
    CallSessions.observeNotificationProfile(kept.account, "f1")
    expect(disk == ("a" to "f1") && CallSessions.trustedFamilyId("a") == "f1", "a server-confirmed family is kept")
    masks = 0
    CallSessions.observeNotificationProfile(kept.account, null)
    expect(CallSessions.notificationFamilyId("a") == null && CallSessions.widgetScopes.value == null, "a lost connection still stops publishing")
    expect(CallSessions.trustedFamilyId("a") == "f1" && masks == 0, "a lost connection keeps reminder details and shown notices")

    newProcess("a" to "f1"); masks = 0
    CallSessions.installNotificationRedactor { masks++ }
    expect(masks == 0 && CallSessions.trustedFamilyId("a") == "f1", "an alarm in a new process keeps its details")
    expect(CallSessions.notificationFamilyId("a") == null, "the kept proof is not a live proof")
    expect(CallSessions.trustedFamilyId("b") == null, "the kept proof is for one account")
    signedIn = "b"; expect(CallSessions.trustedFamilyId("a") == null, "another signed-in account is not trusted")
    signedIn = null; expect(CallSessions.trustedFamilyId("a") == null, "signed out is not trusted")
    signedIn = "a"
    val again = activate()
    expect(masks == 0 && disk == ("a" to "f1"), "opening the app in the same family masks nothing")
    CallSessions.observeAccess(again.observation, false)
    expect(masks == 1 && disk == null && CallSessions.trustedFamilyId("a") == null, "lost access ends the kept proof and masks")

    newProcess("a" to "f1"); masks = 0
    activate("a", "f2")
    expect(disk == null && masks > 0 && CallSessions.trustedFamilyId("a") == null, "another family ends the kept proof before the server answers")

    newProcess("a" to "f1"); masks = 0
    signedIn = "b"; activate("b", "f1")
    expect(disk == null && masks > 0 && CallSessions.trustedFamilyId("b") == null, "another account does not inherit the kept proof")

    newProcess("a" to "f1")
    val leaving = activate(); masks = 0
    CallSessions.observeNotificationProfile(leaving.account, "f1")
    val failed = checkNotNull(CallSessions.invalidateFamily(leaving.account))
    expect(masks == 1 && disk == null && CallSessions.trustedFamilyId("a") == null, "a family change in progress trusts nothing, also after a restart")
    CallSessions.restoreFamily(failed)
    expect(disk == ("a" to "f1") && CallSessions.trustedFamilyId("a") == "f1", "a failed family change gives the kept proof back")
    CallSessions.invalidateAccount()
    expect(disk == null && CallSessions.trustedFamilyId("a") == null, "signing out ends it on the phone")

    newProcess("a" to "f1"); masks = 0
    live = null; signedIn = null
    CallSessions.observeAccount(null, null)
    expect(disk == null && masks == 1, "a new process that finds nobody signed in masks what is shown")

    newProcess("a" to "")
    expect(CallSessions.trustedFamilyId("a") == "", "a confirmed personal space is kept too")
    CallSessions.installNotificationRedactor {}
    CallSessions.installProofStore(null)

    reset("live auth listener lag")
    val lag = activate()
    oneStart(lag)
    val lagEngine = checkNotNull(CallManager.engine)
    val lagListener = checkNotNull(lagEngine.listener)
    val beforeLag = Fixture.writes.size
    live = Identity("b")
    expect(currentCallForegroundName() == null, "queued old service command has no title while auth listener lags")
    expect(!lag.lease.isCurrent() && CallSessions.currentAccount() == null && CallSessions.captureCurrent() == null, "live auth change invalidates captures before listener dispatch")
    lagListener.onConnectionState(PeerConnectionState.FAILED)
    lagListener.onRemoteVideo(VideoTrack("old"))
    CallManager.hangUp()
    flush()
    expect(Fixture.writes.size == beforeLag && CallManager.remoteVideo.value == null, "queued old callbacks cannot write or expose media while listener lags")
    expect(CallSessions.observeAccount("a", lag.account.identity) == null, "late old auth observation is rejected")
    CallSessions.observeAccount(live!!.uid, live)
    noPrivateState()
    expect(lagEngine.closed, "real auth observer closes the old engine")
    flush()
    val newTitleOwner = activate("b", identity = checkNotNull(live))
    oneStart(newTitleOwner, "new-peer")
    expect(currentCallForegroundName() == "Peer new-peer", "replacement owner supplies its own foreground title")
    val same = activate("a")
    live = Identity("a")
    expect(!same.lease.isCurrent(), "same UID with replacement auth identity revokes old lease before listener")
    val replaced = checkNotNull(CallSessions.observeAccount("a", live))
    expect(replaced !== same.account, "replacement identity creates a fresh account lifetime")

    reset("explicit signout cannot be reopened")
    val signingOut = activate()
    oneStart(signingOut)
    CallSessions.invalidateAccount()
    noPrivateState()
    expect(CallSessions.observeAccount(signingOut.lease.uid, live) == null, "duplicate old auth during CredentialManager await stays blocked")
    expect(CallSessions.currentAccount() == null, "explicit signout leaves no current account")
    live = null; CallSessions.observeAccount(null, null)
    expect(activate().lease.isCurrent(), "genuine signed-out transition permits next sign-in")

    reset("family ABA and failed selection")
    val f1 = activate()
    val f2 = family(f1, "f2")
    val f1Again = family(f2, "f1")
    expect(!f1.lease.isCurrent() && !f2.lease.isCurrent(), "family round trip revokes both old leases")
    CallSessions.observeAccess(f1.observation, false)
    expect(CallSessions.captureCurrent() === f1Again.lease, "old F1 inactive callback cannot close new F1 lifetime")
    CallSessions.observeAccess(f1.observation, true)
    expect(CallSessions.captureCurrent() === f1Again.lease, "old F1 active callback cannot replace new lease")
    val change = checkNotNull(CallSessions.invalidateFamily(f1Again.account))
    expect(!f1Again.lease.isCurrent() && CallSessions.leases.value == null, "pending selection immediately revokes current lease")
    expect(CallSessions.captureFamily(f1Again.account, "f1") == null, "pending selection blocks old retained-family observation")
    CallSessions.observeFamily(f1Again.account, "f1")
    CallSessions.observeAccess(f1Again.observation, false)
    CallSessions.observeAccess(f1Again.observation, true)
    expect(CallSessions.captureCurrent() == null, "false to true access cannot reopen a pending selection")
    change.requireCurrent()
    CallSessions.restoreFamily(change)
    val restored = checkNotNull(CallSessions.captureCurrent())
    expect(restored !== f1Again.lease && restored.isCurrent(), "failed selection restores a fresh lease")
    expect(CallSessions.capture(f1Again.account, "f1") !== f1Again.lease && !f1Again.lease.isCurrent(), "old retained-family operation stays stale after failed restore")
    cancelled("completed selection ticket cannot write") { change.requireCurrent() }
    val superseded = checkNotNull(CallSessions.invalidateFamily(f1Again.account))
    val latest = checkNotNull(CallSessions.invalidateFamily(f1Again.account))
    cancelled("superseded selection ticket cannot write") { superseded.requireCurrent() }
    CallSessions.restoreFamily(superseded)
    expect(CallSessions.captureCurrent() == null, "superseded failed selection cannot restore")
    CallSessions.observeAccess(f1Again.observation, false)
    CallSessions.restoreFamily(latest)
    expect(CallSessions.captureCurrent() == null, "failed selection never restores revoked access")
    CallSessions.observeAccess(f1Again.observation, true)
    expect(CallSessions.captureCurrent() != null, "later verified membership can restore access")

    reset("deferred permission actions")
    val permission = activate()
    var executions = 0
    var selected = "original"
    val frozenTarget = selected
    val deferred = checkNotNull(CallSessions.defer(permission.lease) { lease ->
        expect(lease === permission.lease && frozenTarget == "original", "permission action keeps initiating owner and target snapshot")
        executions++
    })
    selected = "changed"
    expect(selected == "changed" && deferred.runIfCurrent(), "current permission action executes")
    expect(!deferred.runIfCurrent() && executions == 1, "duplicate permission result is consumed once")
    expect(CallSessions.defer(null) { executions++ } == null, "missing rendered lease cannot launch permission action")
    val stalePermission = checkNotNull(CallSessions.defer(permission.lease) { executions++ })
    val nextPermission = family(permission, "f2")
    family(nextPermission, "f1")
    expect(!stalePermission.runIfCurrent() && executions == 1, "family ABA rejects delayed permission result")
    expect(CallSessions.defer(permission.lease) { executions++ } == null, "stale rendered UI cannot capture new owner's lease")
    val currentPermission = checkNotNull(CallSessions.captureCurrent())
    val pendingPermission = checkNotNull(CallSessions.defer(currentPermission) { executions++ })
    val pendingChange = checkNotNull(CallSessions.invalidateFamily(checkNotNull(CallSessions.currentAccount())))
    CallSessions.restoreFamily(pendingChange)
    expect(!pendingPermission.runIfCurrent(), "failed selection restoration cannot revive pending permission action")

    reset("one-to-one offer resumes after account ABA")
    val offerOwner = activate()
    val pausedOffer = Fixture.pause("call.offer")
    oneStart(offerOwner)
    val oldOfferEngine = checkNotNull(CallManager.engine)
    expect(pausedOffer.entered, "actual manager pauses in non-cancellable offer")
    activate("b"); val offerNewOwner = activate("a")
    oneStart(offerNewOwner)
    val newerEngine = checkNotNull(CallManager.engine)
    val newerId = CallManager.ui.value.callId
    val startsBefore = Fixture.writes.count { it.kind == "call.start" }
    pausedOffer.release("late offer"); flush()
    expect(Fixture.writes.count { it.kind == "call.start" } == startsBefore, "stale offer cannot initiate a repository write")
    expect(CallManager.engine === newerEngine && !newerEngine.closed && Fixture.service, "stale offer cannot tear down newer call")
    expect(CallManager.ui.value.callId == newerId && oldOfferEngine.closed, "old account media closes and new call ID survives")

    reset("one-to-one offer resumes after family ABA")
    val offerFamily = activate()
    val familyOffer = Fixture.pause("call.offer")
    oneStart(offerFamily)
    val middleFamily = family(offerFamily, "f2")
    val returnedFamily = family(middleFamily, "f1")
    familyOffer.release("late family offer"); flush()
    expect(Fixture.writes.none { it.kind == "call.start" }, "F1 F2 F1 stale offer cannot write")
    expect(CallManager.ui.value == CallUi() && returnedFamily.lease.isCurrent(), "family transition leaves no old call UI")

    reset("old offer failure cannot finish new call")
    val failureOwner = activate()
    val failedOffer = Fixture.pause("call.offer")
    oneStart(failureOwner)
    CallManager.hangUp(); flush()
    oneStart(failureOwner)
    val liveEngine = checkNotNull(CallManager.engine)
    val liveId = CallManager.ui.value.callId
    failedOffer.fail(IllegalStateException("late engine failure")); flush()
    expect(CallManager.engine === liveEngine && CallManager.ui.value.callId == liveId && Fixture.service, "old exception catch cannot finish same-owner replacement call")
    expect(!liveEngine.closed, "replacement engine remains open")

    reset("one-to-one answer read cancelled")
    val readOwner = activate()
    val incomingId = incoming(readOwner)
    val readPause = Fixture.pause("call.read")
    CallManager.accept(incomingId, readOwner.lease); flush()
    expect(readPause.entered, "accept pauses at actual repository read")
    family(readOwner, "f2")
    readPause.release("late offer"); flush()
    expect(CallEngine.created.isEmpty() && Fixture.writes.none { it.kind == "call.accept" }, "stale read cannot create media or accept")

    reset("one-to-one answer generation cancelled")
    val answerOwner = activate()
    val answerId = incoming(answerOwner)
    val answerPause = Fixture.pause("call.answer")
    CallManager.accept(answerId, answerOwner.lease); flush()
    expect(answerPause.entered && CallManager.engine != null, "answer generation pauses with old engine")
    activate("b")
    answerPause.release("late answer"); flush()
    expect(Fixture.writes.none { it.kind == "call.accept" } && CallManager.engine == null, "stale answer cannot accept under new auth")

    reset("one-to-one accept uses exact call identity")
    val acceptOwner = activate()
    incoming(acceptOwner, "first")
    CallManager.decline(); flush()
    incoming(acceptOwner, "second")
    CallManager.accept("first", acceptOwner.lease); flush()
    expect(CallManager.ui.value.callId == "second" && CallManager.ui.value.phase == CallPhase.INCOMING, "old permission result cannot accept replacement incoming call")
    expect(Fixture.writes.none { it.kind == "call.accept" }, "old expected call ID sends no accept")
    CallManager.accept("second", acceptOwner.lease); flush()
    expect(Fixture.writes.any { it.kind == "call.accept" && it.id == "second" && it.uid == "a" }, "current incoming call accepts with captured owner")

    reset("answer apply and stale callbacks")
    val applyOwner = activate()
    val applyId = oneStart(applyOwner)
    val applyEngine = checkNotNull(CallManager.engine)
    val oldCallbacks = checkNotNull(applyEngine.listener)
    val applyPause = Fixture.pause("call.apply")
    CallRepository.answer("f1", applyId).value = "answer"; flush()
    expect(applyPause.entered && CallManager.ui.value.phase == CallPhase.CONNECTING, "outgoing answer application pauses")
    CallManager.hangUp(); flush()
    oneStart(applyOwner)
    val replacement = checkNotNull(CallManager.engine)
    val replacementId = CallManager.ui.value.callId
    oldCallbacks.onConnectionState(PeerConnectionState.FAILED)
    oldCallbacks.onRemoteVideo(VideoTrack("old track"))
    applyPause.release(false); flush()
    expect(CallManager.engine === replacement && !replacement.closed, "late failed answer does not close newer call")
    expect(CallManager.ui.value.callId == replacementId && CallManager.remoteVideo.value == null, "old engine callbacks cannot mutate replacement call")
    expect(Fixture.service, "old callback cannot stop current foreground service")

    reset("same lease reattach preserves PiP lifetime")
    val stable = activate()
    oneStart(stable)
    val stableEngine = checkNotNull(CallManager.engine)
    val stableListener = checkNotNull(stableEngine.listener)
    stableListener.onConnectionState(PeerConnectionState.CONNECTED)
    stableListener.onRemoteVideo(VideoTrack("current")); flush()
    val listeners = Fixture.observers
    val serviceStops = Fixture.serviceStops
    bind(stable)
    expect(CallManager.engine === stableEngine && !stableEngine.closed && CallManager.ui.value.phase == CallPhase.ACTIVE, "ordinary reattachment retains active engine and call")
    expect(Fixture.observers == listeners && Fixture.serviceStops == serviceStops, "ordinary reattachment does not duplicate watchers or stop service")
    expect(CallManager.remoteVideo.value?.name == "current", "ordinary reattachment preserves current media")
    CallSessions.observeAccess(stable.observation, false)
    noPrivateState()
    expect(stableEngine.closed, "real access revocation closes media")
    flush()
    expect(Fixture.observers == 0, "real revocation removes all manager repository watchers")

    reset("history ringing and notification teardown")
    val historyOwner = activate()
    incoming(historyOwner)
    GroupCallRepository.history("f1", "a").value = listOf(groupRecord(historyOwner, "past-group", emptyList(), "peer", "ended"))
    flush()
    expect(CallManager.history.value.isNotEmpty() && GroupCallManager.history.value.isNotEmpty(), "both actual histories contain owner data")
    expect(0 in Fixture.ringSlots, "incoming one-to-one ring is active")
    expect(Fixture.missed.isNotEmpty(), "group missed notification is recorded")
    CallSessions.invalidateAccount()
    noPrivateState()
    flush()
    expect(Fixture.observers == 0 && Fixture.cancelledNotifications.isNotEmpty(), "teardown cancels watchers and owner notification IDs")
    CallRepository.history("f1", "a").value = listOf(CallRecord("late", "peer", "Peer", "a")); flush()
    expect(CallManager.history.value.isEmpty(), "old history emissions remain unobserved")

    reset("group ringing teardown")
    val ringingOwner = activate()
    groupIncoming(ringingOwner)
    expect(1 in Fixture.ringSlots, "group ring slot is active")
    CallSessions.invalidateAccount()
    noPrivateState()

    reset("pending group start reserves both managers")
    val reserved = activate()
    val groupStartPause = Fixture.pause("group.start")
    expect(GroupCallManager.start(mapOf("z" to "Z"), true, reserved.lease) == null, "group start accepts initial reservation")
    flush()
    expect(groupStartPause.entered && GroupCallManager.hasLiveCall() && GroupCallManager.ui.value.phase == GroupPhase.IDLE, "group pending repository await counts as busy before UI enters call")
    expect(currentCallForegroundName() == null, "pending group reservation provides no foreground title")
    CallManager.startCall("peer", "Peer", true, reserved.lease); flush()
    expect(CallEngine.created.isEmpty() && Fixture.writes.none { it.kind == "call.start" }, "one-to-one start cannot overlap pending group start")
    groupStartPause.release(Unit); flush()
    expect(GroupCallManager.ui.value.phase == GroupPhase.IN_CALL && GroupCallManager.engine != null, "valid pending group enters normally")
    val reservationEngine = GroupCallManager.engine
    bind(reserved)
    expect(GroupCallManager.engine === reservationEngine && Fixture.service, "group reattachment preserves ongoing call")

    reset("pending one-to-one start reserves group")
    val reciprocal = activate()
    val reciprocalPause = Fixture.pause("call.offer")
    oneStart(reciprocal)
    expect(GroupCallManager.start(mapOf("z" to "Z"), true, reciprocal.lease) != null, "group start rejects pending one-to-one offer")
    expect(GroupCallEngine.created.isEmpty(), "rejected group call creates no media")
    reciprocalPause.release("offer"); flush()

    reset("group start resume after account change")
    val startOwner = activate()
    val oldStart = Fixture.pause("group.start")
    expect(GroupCallManager.start(mapOf("z" to "Z"), true, startOwner.lease) == null, "group start begins")
    flush(); expect(oldStart.entered, "group start repository await is paused")
    activate("b")
    oldStart.release(Unit); flush()
    expect(GroupCallEngine.created.isEmpty() && GroupCallManager.ui.value == GroupUi() && !Fixture.service, "stale group start cannot enter media after account change")
    expect(Fixture.writes.single { it.kind == "group.start" }.uid == "a", "already-started group write retains initiating UID")

    reset("group join resume after family round trip")
    val joinOwner = activate()
    val joinId = groupIncoming(joinOwner)
    val joinPause = Fixture.pause("group.join")
    GroupCallManager.accept(joinId, joinOwner.lease); flush()
    expect(joinPause.entered, "group accept pauses at join await")
    GroupCallManager.accept(joinId, joinOwner.lease); flush()
    expect(Fixture.writes.count { it.kind == "group.join" } == 1, "repeated group accept cannot start duplicate join")
    val joinF2 = family(joinOwner, "f2"); family(joinF2, "f1")
    joinPause.release(Unit); flush()
    expect(GroupCallEngine.created.isEmpty() && GroupCallManager.engine == null && GroupCallManager.ui.value.phase != GroupPhase.IN_CALL, "stale group join cannot enter after family ABA; a freshly observed invitation may still ring")

    reset("group expected call identity")
    val groupAccept = activate()
    groupIncoming(groupAccept, "g-first")
    GroupCallManager.decline(); flush()
    groupIncoming(groupAccept, "g-second")
    GroupCallManager.accept("g-first", groupAccept.lease); flush()
    expect(Fixture.writes.none { it.kind == "group.join" } && GroupCallManager.ui.value.callId == "g-second", "old group permission action cannot join replacement invitation")

    reset("group offer cannot signal after revocation")
    val signalOwner = activate()
    val signalId = groupStart(signalOwner)
    val offerPause = Fixture.pause("group.offer")
    GroupCallRepository.record("f1", signalId).value = groupRecord(signalOwner, signalId, listOf("a", "z")); flush()
    expect(offerPause.entered, "actual group peer offer pauses")
    family(signalOwner, "f2")
    offerPause.release("late group offer"); flush()
    expect(Fixture.writes.none { it.kind == "group.signal" }, "stale peer offer cannot write signal in later family")

    reset("group answer cannot signal after revocation")
    val groupAnswerOwner = activate("z")
    val groupAnswerId = groupStart(groupAnswerOwner, mapOf("a" to "A"))
    GroupCallRepository.record("f1", groupAnswerId).value = groupRecord(groupAnswerOwner, groupAnswerId, listOf("z", "a")); flush()
    val groupAnswerPause = Fixture.pause("group.answer")
    GroupCallRepository.signal("f1", groupAnswerId, "a", "z", "offer").value = GroupCallRepository.Signal("offer", "nonce"); flush()
    expect(groupAnswerPause.entered, "group answer pauses in engine")
    activate("b")
    groupAnswerPause.release("late group answer"); flush()
    expect(Fixture.writes.none { it.kind == "group.signal" }, "stale group answer cannot signal under new auth")

    reset("group stats and old callbacks cannot update new call")
    val statsOwner = activate()
    val statsId = groupStart(statsOwner)
    GroupCallRepository.record("f1", statsId).value = groupRecord(statsOwner, statsId, listOf("a", "z")); flush()
    val statsEngine = checkNotNull(GroupCallManager.engine)
    val groupCallbacks = checkNotNull(statsEngine.listener)
    val statsPause = Fixture.pause("group.stats")
    MainQueue.advance(2_000)
    expect(statsPause.entered, "actual group stats await pauses")
    GroupCallManager.leave(); flush()
    val newStatsId = groupStart(statsOwner)
    val newStatsEngine = checkNotNull(GroupCallManager.engine)
    groupCallbacks.onRemoteVideo("z", VideoTrack("old group video"))
    groupCallbacks.onPeerState("z", PeerConnectionState.FAILED)
    statsPause.release(mapOf("old-peer" to GroupCallEngine.PeerStats(900.0, .2, .8))); flush()
    expect(GroupCallManager.engine === newStatsEngine && !newStatsEngine.closed && statsEngine.closed, "old stats completion cannot close replacement engine")
    expect(GroupCallManager.ui.value.callId == newStatsId && GroupCallManager.ui.value.quality.isEmpty() && GroupCallManager.ui.value.speaking == null, "old stats cannot alter replacement call quality or speaker")
    expect(GroupCallManager.remoteVideos.value.isEmpty() && Fixture.service, "old video callback cannot expose media or stop current service")
    MainQueue.advance(2_500)
    expect(GroupCallManager.ui.value.callId == newStatsId && GroupCallManager.ui.value.phase == GroupPhase.IN_CALL, "old ended reset cannot clear replacement call")

    reset("group retry cancelled on family transition")
    val retryOwner = activate()
    val retryId = groupStart(retryOwner)
    GroupCallRepository.record("f1", retryId).value = groupRecord(retryOwner, retryId, listOf("a", "z")); flush()
    val retryEngine = checkNotNull(GroupCallManager.engine)
    checkNotNull(retryEngine.listener).onPeerState("z", PeerConnectionState.FAILED); flush()
    val offersBefore = retryEngine.offerCount
    family(retryOwner, "f2")
    MainQueue.advance(3_000)
    expect(retryEngine.offerCount == offersBefore && retryEngine.closed, "old delayed peer retry cannot reopen engine after family switch")
    expect(GroupCallManager.ui.value == GroupUi(), "old retry leaves replacement session untouched")

    reset("group peer job replacement guards pending offer")
    val peerOwner = activate()
    val peerId = groupStart(peerOwner)
    val oldPeerOffer = Fixture.pause("group.offer")
    GroupCallRepository.record("f1", peerId).value = groupRecord(peerOwner, peerId, listOf("a", "z")); flush()
    expect(oldPeerOffer.entered, "first peer offer is paused")
    GroupCallRepository.record("f1", peerId).value = groupRecord(peerOwner, peerId, listOf("a")); flush()
    GroupCallRepository.record("f1", peerId).value = groupRecord(peerOwner, peerId, listOf("a", "z")); flush()
    val replacementSignals = Fixture.writes.count { it.kind == "group.signal" }
    oldPeerOffer.release("old peer offer"); flush()
    expect(Fixture.writes.count { it.kind == "group.signal" } == replacementSignals && replacementSignals == 1, "old peer coroutine cannot signal for rejoined peer")

    reset("one-to-one cleanup uses immutable old call")
    val cleanupOwner = activate()
    val cleanupId = oneStart(cleanupOwner)
    CallManager.hangUp(); flush()
    val newCleanupId = oneStart(cleanupOwner)
    MainQueue.advance(2_000)
    expect(Fixture.writes.any { it.kind == "call.cleanup" && it.id == cleanupId && it.family == "f1" }, "finished-call cleanup remains allowed in initiating owner lifetime")
    expect(Fixture.writes.none { it.kind == "call.cleanup" && it.id == newCleanupId }, "old cleanup never targets replacement call")
    CallManager.hangUp(); flush()
    activate("b")
    MainQueue.advance(2_000)
    expect(Fixture.writes.none { it.kind == "call.cleanup" && it.id == newCleanupId }, "account switch cancels delayed old cleanup")

    reset("group cleanup await checkpoints")
    val leaveOwner = activate()
    val leaveId = groupStart(leaveOwner)
    val leavePause = Fixture.pause("group.leave")
    GroupCallManager.leave(endForAll = true); flush()
    expect(leavePause.entered && Fixture.writes.any { it.kind == "group.leave" && it.id == leaveId && it.uid == "a" }, "leave starts with captured owner and ID")
    activate("b")
    leavePause.release(Unit); flush()
    expect(Fixture.writes.none { it.kind in setOf("group.end", "group.cleanup") }, "resume after account switch cannot end or clean old group")

    reset("group end await checkpoints")
    val endOwner = activate()
    groupStart(endOwner)
    val endPause = Fixture.pause("group.end")
    GroupCallManager.leave(endForAll = true); flush()
    expect(endPause.entered, "group cleanup pauses after end request")
    family(endOwner, "f2")
    endPause.release(Unit); flush()
    expect(Fixture.writes.none { it.kind == "group.cleanup" }, "resume after family switch cannot perform later cleanup")

    reset("missed notification isolation and preserved legacy data")
    val legacyIds = setOf("legacy-one", "legacy-two")
    context.getSharedPreferences("missed_calls", Context.MODE_PRIVATE).edit().putStringSet("ids", legacyIds).apply()
    val notificationA = activate()
    val expectedLegacy = legacyIds.map { 4400 + (it.hashCode() and 0x3FF) }.toSet()
    expect(Fixture.cancelledNotifications.toSet() == expectedLegacy, "first attach retires only known legacy notification IDs")
    expect(context.getSharedPreferences("missed_calls", Context.MODE_PRIVATE).getStringSet("ids", emptySet()) == legacyIds, "legacy unowned stored IDs are preserved")
    val cancellationCount = Fixture.cancelledNotifications.size
    MissedCalls.clearLegacyNotifications(context)
    expect(Fixture.cancelledNotifications.size == cancellationCount, "legacy notification retirement runs only once")
    MissedCalls.notify(context, notificationA.lease, "same-call", "A caller", false)
    MissedCalls.notify(context, notificationA.lease, "same-call", "A caller", false)
    expect(Fixture.missed.size == 1, "one owner's duplicate missed call stays deduplicated")
    val firstNotification = Fixture.missed.single().first
    val notificationB = activate("b")
    expect(Fixture.cancelledNotifications.contains(4400 + (firstNotification and 0x3FF)), "switch removes old owner's known scoped notification")
    expect(Fixture.cancelledNotifications.contains(MissedCalls.noteNumber(firstNotification)), "switch also removes it under the numbers used since Build 401")
    MissedCalls.notify(context, notificationB.lease, "same-call", "B caller", false)
    expect(Fixture.missed.size == 2 && Fixture.missed.last().first != firstNotification, "different owner does not inherit deduplication or notification identity")
    cancelled("old owner cannot post missed notification") { MissedCalls.notify(context, notificationA.lease, "late", "Old", false) }
    val notificationF2 = family(notificationB, "f2")
    MissedCalls.notify(context, notificationF2.lease, "same-call", "F2 caller", true)
    expect(Fixture.missed.size == 3, "family scope has independent deduplication")
    val notificationF1 = family(notificationF2, "f1")
    MissedCalls.notify(context, notificationF1.lease, "same-call", "B caller", false)
    expect(Fixture.missed.size == 3, "same account/family preserves its own durable seen history")
    expect(context.getSharedPreferences("missed_calls", Context.MODE_PRIVATE).getStringSet("ids", emptySet()) == legacyIds, "scoped use never migrates or deletes legacy data")

    live = null; CallSessions.observeAccount(null, null); flush()
    expect(Fixture.observers == 0, "final teardown removes all repository listeners")
    expect(uncaught.isEmpty(), "no unhandled manager coroutine exception: ${uncaught.firstOrNull()}")
    println("Call session isolation: $checks checks passed across $scenarios scenarios (actual managers, inert I/O).")
}
