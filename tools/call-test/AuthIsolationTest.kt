import android.content.Context
import androidx.credentials.CredentialManager
import com.familyhub.app.calling.CallManager
import com.familyhub.app.calling.CallSessions
import com.familyhub.app.calling.GroupCallManager
import com.familyhub.app.data.remote.AuthRepository
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.MetadataChanges
import com.google.firebase.firestore.SnapshotMetadata
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield

private var checks = 0
private fun verify(name: String, condition: Boolean) {
    check(condition) { "FAIL: $name" }
    checks++
    println("PASS: $name")
}
private fun stale(name: String, action: () -> Unit) {
    val cancelled = try { action(); false } catch (_: CancellationException) { true }
    verify(name, cancelled)
}
private suspend fun drain() { repeat(5) { yield() } }
private fun memberPath(uid: String, familyId: String) = "families/$familyId/members/$uid"
private fun member(
    status: Any? = "ACTIVE", cache: Boolean = false, pending: Boolean = false, present: Boolean = true
) = DocumentSnapshot(mapOf("status" to status), present, SnapshotMetadata(cache, pending))

private class Fixture(uid: String = "account-a") {
    val user = FirebaseUser(uid)
    val auth = FirebaseAuth(user)
    val db = FirebaseFirestore()
    val repository: AuthRepository
    init {
        CredentialManager.reset()
        repository = AuthRepository(auth, db)
        auth.dispatchInitial()
    }
    fun profile(familyId: String, uid: String = auth.currentUser!!.uid) {
        db.emit("users/$uid", DocumentSnapshot(mapOf("activeFamilyId" to familyId)))
    }
    fun active(familyId: String = "family-1"): CallSessions.Lease {
        profile(familyId)
        db.emit(memberPath(auth.currentUser!!.uid, familyId), member())
        return checkNotNull(CallSessions.captureCurrent())
    }
}

private fun seedPrivateCallState() {
    CallManager.privateState = "inert direct call media and history"
    GroupCallManager.privateState = "inert group call media and history"
}
private fun managersCleared() = CallManager.privateState.isEmpty() && GroupCallManager.privateState.isEmpty()

private suspend fun CoroutineScope.initialAndRecreation() {
    val f = Fixture()
    verify("singleton installs process auth listener", f.auth.listenerCount == 1)
    verify("singleton observes current user's profile without a screen collector", f.db.active("users/account-a").size == 1)
    verify("no membership observation means no call lease", CallSessions.captureCurrent() == null)
    f.profile("family-1")
    val memberListener = f.db.latest(memberPath("account-a", "family-1"))
    verify("call membership observes metadata changes", memberListener.metadataChanges == MetadataChanges.INCLUDE)
    verify("a profile alone cannot grant a call lease", CallSessions.captureCurrent() == null)
    memberListener.deliver(member(cache = true))
    verify("cached ACTIVE cannot establish a new lease", CallSessions.captureCurrent() == null)
    memberListener.deliver(member(pending = true))
    verify("local pending ACTIVE cannot establish a new lease", CallSessions.captureCurrent() == null)
    memberListener.deliver(member(status = null))
    verify("missing status is not fabricated ACTIVE", CallSessions.captureCurrent() == null)
    memberListener.deliver(member())
    val lease = checkNotNull(CallSessions.captureCurrent())
    verify("server confirmed ACTIVE grants the captured account and family", lease.uid == "account-a" && lease.familyId == "family-1")
    seedPrivateCallState()
    val directResets = CallManager.resets
    val groupResets = GroupCallManager.resets
    f.auth.dispatchAuth()
    verify("duplicate auth callback preserves the same live lease", CallSessions.captureCurrent() === lease)
    verify("duplicate auth callback does not reset either manager", CallManager.resets == directResets && GroupCallManager.resets == groupResets)
    verify("duplicate auth callback does not create duplicate profile/member listeners", f.db.active("users/account-a").size == 1 && f.db.active(memberPath("account-a", "family-1")).size == 1)
    memberListener.deliver(member(cache = true))
    verify("cached ACTIVE refresh preserves an already confirmed current lease", CallSessions.captureCurrent() === lease)

    val seen = arrayListOf<AuthRepository.AuthState>()
    var screen = launch { f.repository.authStateFlow.collect { seen += it } }
    drain()
    f.auth.dispatchInitial()
    drain()
    verify("screen auth event carries its captured process Account", seen.lastOrNull()?.callAccount === CallSessions.currentAccount())
    verify("screen auth event carries its Firebase identity", seen.lastOrNull()?.user === f.user)
    screen.cancelAndJoin()
    verify("screen disposal removes only its UI auth listener", f.auth.listenerCount == 1)
    verify("screen disposal preserves valid background/PiP call identity", CallSessions.captureCurrent() === lease && !managersCleared())
    screen = launch { f.repository.authStateFlow.collect { seen += it } }
    drain()
    f.auth.dispatchInitial()
    drain()
    verify("recreated screen keeps the same process lease", CallSessions.captureCurrent() === lease)
    verify("recreation does not reset valid call state", CallManager.resets == directResets && GroupCallManager.resets == groupResets)
    screen.cancelAndJoin()
}

private fun revocationAndErrors() {
    val f = Fixture()
    val oldLease = f.active()
    val listener = f.db.latest(memberPath("account-a", "family-1"))
    seedPrivateCallState()
    listener.deliver(error = IllegalStateException("inert permission denial"))
    verify("real membership error removes the call lease", CallSessions.captureCurrent() == null)
    verify("real membership error clears both call managers", managersCleared())
    listener.deliver(member(cache = true))
    verify("cached ACTIVE cannot revive a lease after an error", CallSessions.captureCurrent() == null)
    listener.deliver(member(pending = true))
    verify("pending ACTIVE cannot revive a lease after an error", CallSessions.captureCurrent() == null)
    listener.deliver(member())
    val restored = checkNotNull(CallSessions.captureCurrent())
    verify("fresh server ACTIVE restores a fresh lifetime", restored !== oldLease && restored.isCurrent())
    stale("old lease remains invalid after access recovery") { oldLease.requireCurrent() }
    listener.deliver(member(status = "PENDING_APPROVAL"))
    verify("pending membership closes existing call access", CallSessions.captureCurrent() == null)
    listener.deliver(member())
    seedPrivateCallState()
    listener.deliver(member(present = false))
    verify("actual membership removal clears lease and both managers", CallSessions.captureCurrent() == null && managersCleared())
    listener.deliver(member(status = 42))
    verify("malformed membership cannot authorize a call", CallSessions.captureCurrent() == null)
    listener.deliver(member())
    val beforeProfileError = checkNotNull(CallSessions.captureCurrent())
    seedPrivateCallState()
    f.db.emit("users/account-a", error = IllegalStateException("inert profile denial"))
    verify("actual profile error closes call identity and both managers", CallSessions.captureCurrent() == null && managersCleared())
    verify("profile error removes the membership observer", listener.removed)
    listener.deliver(member())
    verify("queued ACTIVE from removed observer cannot recover profile failure", CallSessions.captureCurrent() == null)
    f.profile("family-1")
    f.db.emit(memberPath("account-a", "family-1"), member())
    verify("profile recovery needs a new confirmed membership lease", CallSessions.captureCurrent() !== beforeProfileError && CallSessions.captureCurrent()?.isCurrent() == true)
    f.db.emit("users/account-a", DocumentSnapshot(present = false))
    verify("actual profile deletion clears the selected call family", CallSessions.captureCurrent() == null)
}

private fun familyRoundTripAndSelection() {
    val f = Fixture()
    val first = f.active()
    val oldF1 = f.db.latest(memberPath("account-a", "family-1"))
    f.profile("family-2")
    verify("real family change invalidates old lease before new membership", !first.isCurrent() && CallSessions.captureCurrent() == null)
    oldF1.deliver(member())
    verify("old family ACTIVE cannot grant a lease in the next family", CallSessions.captureCurrent() == null)
    f.db.emit(memberPath("account-a", "family-2"), member())
    val second = checkNotNull(CallSessions.captureCurrent())
    oldF1.deliver(member(present = false))
    verify("old family removal cannot close the current other-family lease", CallSessions.captureCurrent() === second)
    f.profile("family-1")
    val newF1 = f.db.latest(memberPath("account-a", "family-1"))
    newF1.deliver(member())
    val roundTrip = checkNotNull(CallSessions.captureCurrent())
    verify("F1 to F2 to F1 issues a different lease and membership observer", roundTrip !== first && newF1 !== oldF1)
    oldF1.deliver(member(present = false))
    verify("old F1 observer cannot revoke the new F1 lifetime", CallSessions.captureCurrent() === roundTrip)
    newF1.deliver(member(status = "REMOVED"))
    oldF1.deliver(member())
    verify("old F1 observer cannot reopen revoked new F1 lifetime", CallSessions.captureCurrent() == null)
    newF1.deliver(member())
    val priorSelection = checkNotNull(CallSessions.captureCurrent())
    val account = checkNotNull(CallSessions.currentAccount())
    val pending = checkNotNull(CallSessions.invalidateFamily(account))
    verify("explicit selection immediately invalidates existing call identity", !priorSelection.isCurrent() && CallSessions.captureCurrent() == null)
    verify("pending selection hides noninvalidating family capture", CallSessions.captureFamily(account, "family-1") == null)
    f.profile("family-1")
    newF1.deliver(member(status = "PENDING_APPROVAL"))
    newF1.deliver(member())
    verify("old-family profile and access round trip cannot reopen pending selection", CallSessions.captureCurrent() == null)
    pending.requireCurrent()
    CallSessions.restoreFamily(pending)
    val recovered = checkNotNull(CallSessions.captureCurrent())
    verify("failed selection publishes a fresh usable lease", recovered !== priorSelection && CallSessions.leases.value === recovered)
    stale("work holding the prior lease stays stale after failed selection") { priorSelection.requireCurrent() }
    val replaced = checkNotNull(CallSessions.invalidateFamily(account))
    f.profile("family-2")
    f.db.emit(memberPath("account-a", "family-2"), member())
    val newFamily = checkNotNull(CallSessions.captureCurrent())
    CallSessions.restoreFamily(replaced)
    verify("old failed-selection completion cannot restore a different current family", CallSessions.captureCurrent() === newFamily)
    stale("old selection cannot issue a later write after family replacement") { replaced.requireCurrent() }
}

private fun authLagAndRoundTrips() {
    val f = Fixture()
    val aLease = f.active()
    val aProfile = f.db.latest("users/account-a")
    val aMember = f.db.latest(memberPath("account-a", "family-1"))
    val aAccount = CallSessions.currentAccount()
    seedPrivateCallState()
    f.auth.currentUser = FirebaseUser("account-b")
    verify("live auth change invalidates old lease before listener dispatch", !aLease.isCurrent())
    verify("live auth change blocks current-account and lease capture before listener dispatch", CallSessions.currentAccount() == null && CallSessions.captureCurrent() == null)
    verify("delayed permission action cannot capture old identity during listener lag", CallSessions.defer { } == null)
    aProfile.deliver(DocumentSnapshot(mapOf("activeFamilyId" to "family-stale")))
    aMember.deliver(member())
    verify("stale process callbacks cannot reopen previous auth during listener lag", CallSessions.captureCurrent() == null)
    f.auth.dispatchAuth()
    verify("auth event clears both managers and removes prior-user observers", managersCleared() && aProfile.removed && aMember.removed)
    val bLease = f.active()
    verify("new user lease belongs to new account", bLease.uid == "account-b" && CallSessions.currentAccount() !== aAccount)
    aProfile.deliver(DocumentSnapshot(mapOf("activeFamilyId" to "family-stale")))
    aMember.deliver(member(present = false))
    verify("queued old-user profile/member callbacks cannot disturb new user", CallSessions.captureCurrent() === bLease)

    f.auth.currentUser = FirebaseUser("account-a")
    f.auth.dispatchAuth()
    val aAgain = f.active()
    verify("A to B to A produces a different account lifetime", aAgain !== aLease && CallSessions.currentAccount() !== aAccount)
    aProfile.deliver(DocumentSnapshot(mapOf("activeFamilyId" to "family-stale")))
    aMember.deliver(member(present = false))
    verify("first A callbacks cannot mutate the later A session", CallSessions.captureCurrent() === aAgain)
    val recentProfile = f.db.latest("users/account-a")
    val recentMember = f.db.latest(memberPath("account-a", "family-1"))
    val recentAccount = CallSessions.currentAccount()
    seedPrivateCallState()
    f.auth.currentUser = FirebaseUser("account-a")
    verify("same UID with a replaced Firebase user object fails closed before event", !aAgain.isCurrent() && CallSessions.currentAccount() == null)
    f.auth.dispatchAuth()
    verify("same-UID replacement resets media and membership authority", managersCleared() && CallSessions.captureCurrent() == null)
    val sameUidFresh = f.active()
    verify("same-UID replacement creates a different Account token", CallSessions.currentAccount() !== recentAccount && sameUidFresh !== aAgain)
    recentProfile.deliver(DocumentSnapshot(mapOf("activeFamilyId" to "family-stale")))
    recentMember.deliver(member(present = false))
    verify("old same-UID callbacks cannot alter replacement session", CallSessions.captureCurrent() === sameUidFresh)
    f.auth.currentUser = null
    verify("null live auth blocks lease before sign-out listener", !sameUidFresh.isCurrent() && CallSessions.captureCurrent() == null)
    f.auth.dispatchAuth()
    verify("sign-out listener removes private process watchers", f.db.listeners.none { !it.removed })
}

private suspend fun CoroutineScope.signOutBeforeCredentialAwait() {
    val f = Fixture()
    val lease = f.active()
    val memberListener = f.db.latest(memberPath("account-a", "family-1"))
    seedPrivateCallState()
    val clearStarted = CompletableDeferred<Unit>()
    val clearMayFinish = CompletableDeferred<Unit>()
    var invalidatedAtClear = false
    CredentialManager.onClear = {
        invalidatedAtClear = !lease.isCurrent() && CallSessions.captureCurrent() == null && managersCleared()
        clearStarted.complete(Unit)
        clearMayFinish.await()
    }
    val signOut = launch(start = CoroutineStart.UNDISPATCHED) { f.repository.signOutAndSwitchAccount(Context()) }
    clearStarted.await()
    verify("sign-out invalidates both managers before CredentialManager suspends", invalidatedAtClear)
    verify("test holds actual CredentialManager clear before Firebase sign-out", f.auth.currentUser === f.user && f.auth.signOutCalls == 0)
    f.auth.dispatchAuth()
    memberListener.deliver(member())
    verify("duplicate old auth and member callback cannot reopen pending sign-out", CallSessions.currentAccount() == null && CallSessions.captureCurrent() == null)
    clearMayFinish.complete(Unit)
    signOut.join()
    verify("successful credential clear proceeds to Firebase sign-out", CredentialManager.clearCalls == 1 && f.auth.signOutCalls == 1 && f.auth.currentUser == null)
    f.auth.dispatchAuth()
    f.auth.currentUser = f.user
    f.auth.dispatchAuth()
    val reauthenticated = f.active()
    verify("same Firebase object after observed null gets a fresh valid session", reauthenticated !== lease && reauthenticated.isCurrent())
    stale("pre-signout lease never revives after same-user sign-in") { lease.requireCurrent() }

    val failure = Fixture()
    val failureLease = failure.active()
    CredentialManager.onClear = { throw IllegalStateException("inert unavailable credential provider") }
    failure.repository.signOutAndSwitchAccount(Context())
    verify("credential-provider failure still signs out and keeps lease invalid", failure.auth.signOutCalls == 1 && failure.auth.currentUser == null && !failureLease.isCurrent())
}

fun main() = runBlocking {
    initialAndRecreation()
    revocationAndErrors()
    familyRoundTripAndSelection()
    authLagAndRoundTrips()
    signOutBeforeCredentialAwait()
    println("ALL PASSED ($checks call authentication and membership isolation checks)")
}
