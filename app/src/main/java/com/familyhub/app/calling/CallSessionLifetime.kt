package com.familyhub.app.calling

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Process-owned call identity. Activity recreation and PiP do not end a call; an actual auth,
 * selected-family or access transition does. Tokens are objects, so an A-B-A round trip is stale.
 */
object CallSessions {
    class Account internal constructor(val uid: String, internal val identity: Any)
    class FamilyObservation internal constructor(internal val account: Account, val familyId: String)

    class Lease internal constructor(internal val account: Account, val familyId: String) {
        val uid: String get() = account.uid
        fun isCurrent(): Boolean = synchronized(lock) { current === this && accountToken === account && liveAccount(account) }
        fun requireCurrent() {
            if (!isCurrent()) throw CancellationException("The call account or family session changed.")
        }
    }

    class FamilyChange internal constructor(
        internal val account: Account,
        internal val familyId: String
    ) {
        fun requireCurrent() = synchronized(lock) {
            if (pendingChange !== this || accountToken !== account || !liveAccount(account)) {
                throw CancellationException("The family selection changed.")
            }
        }
    }

    class DeferredAction internal constructor(private val lease: Lease, private val action: (Lease) -> Unit) {
        private var consumed = false
        fun runIfCurrent(): Boolean = synchronized(lock) {
            if (consumed) return@synchronized false
            consumed = true
            if (!lease.isCurrent()) return@synchronized false
            action(lease)
            true
        }
    }

    private val lock = Any()
    private val _leases = MutableStateFlow<Lease?>(null)
    val leases: StateFlow<Lease?> = _leases.asStateFlow()
    private var accountToken: Account? = null
    private var familyId = ""
    private var current: Lease? = null
        set(value) { field = value; _leases.value = value }
    private var familyObservation: FamilyObservation? = null
    private var pendingChange: FamilyChange? = null
    private var blockedAccount: Account? = null
    private var accessAllowed: Boolean? = null
    private var verifiedNotificationFamily: String? = null
    private var notificationRedactor: (() -> Unit)? = null

    /** Which account and family the server last confirmed on this phone. Kept because an alarm or a widget usually
     * runs in a new process, or without a connection, where nothing can be confirmed in time. */
    interface ProofStore {
        fun signedInUid(): String?
        fun load(): Pair<String, String>?
        fun save(uid: String, familyId: String)
        fun clear()
    }
    private var proofStore: ProofStore? = null
    private var proof: Pair<String, String>? = null
    private var proofBeforeChange: Pair<String, String>? = null

    /** Install before the redactor and the widget refresher: both ask for the kept proof. */
    fun installProofStore(store: ProofStore?) = synchronized(lock) {
        proofStore = store
        proof = store?.let { runCatching { it.load() }.getOrNull() }
        proofBeforeChange = null
    }

    private fun keepProof(uid: String, family: String) {
        val store = proofStore ?: return
        val next = uid to family
        if (proof == next) return
        proof = next
        runCatching { store.save(uid, family) }
    }

    /** Anything known to contradict the kept proof ends it, on the phone too. */
    private fun dropProof() {
        if (proof == null) return
        proof = null
        runCatching { proofStore?.clear() }
    }

    /**
     * For the person's own reminders and widgets: the live proof, or else the last confirmed one while nothing
     * contradicts it (sign-out, another account, another family, lost access, a family change in progress).
     * Not enough to publish new shared data; that needs [notificationFamilyId].
     */
    fun trustedFamilyId(uid: String): String? = synchronized(lock) {
        notificationFamilyId(uid)?.let { return@synchronized it }
        val (keptUid, keptFamily) = proof ?: return@synchronized null
        if (keptUid != uid || pendingChange != null || accessAllowed == false) return@synchronized null
        if (runCatching { proofStore?.signedInUid() }.getOrNull() != uid) return@synchronized null
        if (accountToken?.uid?.let { it != uid } == true) return@synchronized null
        if (familyObservation != null && familyId != keptFamily) return@synchronized null
        keptFamily
    }

    /** The application supplies a local, bounded tray redactor; no Compose or Activity lifetime. */
    fun installNotificationRedactor(redactor: () -> Unit) = synchronized(lock) {
        notificationRedactor = redactor
        redactNotificationContents() // Masks what is shown unless the kept proof still covers it.
    }

    /** Serialize final scoped notification and launcher publication against observed invalidation. */
    fun withNotificationLock(block: () -> Unit) = synchronized(lock) { block() }

    data class WidgetScope(val uid: String, val familyId: String, val generation: Long)
    private var widgetGeneration = 0L
    private val _widgetScopes = MutableStateFlow<WidgetScope?>(null)
    val widgetScopes: StateFlow<WidgetScope?> = _widgetScopes.asStateFlow()
    private var widgetRefresher: (() -> Unit)? = null

    /** Process-owned refresh also masks launcher RemoteViews left behind by an earlier process. */
    fun installWidgetRefresher(refresher: () -> Unit) = synchronized(lock) {
        widgetRefresher = refresher
        updateWidgetScope()
        runCatching { refresher() }
        Unit
    }

    private fun updateWidgetScope() {
        val uid = accountToken?.uid
        val verified = uid?.let { notificationFamilyId(it) }
        if (uid != null && verified != null) keepProof(uid, verified)
        val family = verified?.takeIf { it.isNotBlank() }
        val previous = _widgetScopes.value
        if (uid == null || family == null) {
            if (previous == null) return
            _widgetScopes.value = null
        } else {
            if (previous != null && previous.uid == uid && previous.familyId == family) return
            // A revoke and re-grant of the same family must request fresh publication even if UI
            // collection conflates the intervening null state.
            _widgetScopes.value = WidgetScope(uid, family, ++widgetGeneration)
        }
        runCatching { widgetRefresher?.invoke() }
    }

    private fun redactNotificationContents() {
        // Platform failures must not prevent account or family invalidation.
        updateWidgetScope()
        // A new process or a lost connection is no change of account or family.
        if (proof?.let { trustedFamilyId(it.first) } != null) return
        runCatching { notificationRedactor?.invoke() }
    }

    private var authIdentityProvider: (() -> Pair<String?, Any?>)? = null

    /** Installed by AuthRepository; absent or failing auth authority always fails closed. */
    fun installAuthIdentityProvider(provider: () -> Pair<String?, Any?>) = synchronized(lock) {
        authIdentityProvider = provider
    }

    private fun liveIdentity(): Pair<String?, Any?>? = try { authIdentityProvider?.invoke() } catch (_: Exception) { null }
    private fun liveAccount(account: Account): Boolean {
        val live = liveIdentity() ?: return false
        return live.first == account.uid && live.second === account.identity
    }

    private fun resetManagers() {
        CallManager.resetSession()
        GroupCallManager.resetSession()
    }

    fun observeAccount(uid: String?, identity: Any?): Account? = synchronized(lock) {
        val validUid = uid?.takeIf { it.isNotBlank() }
        val live = liveIdentity() ?: return@synchronized null
        if (live.first?.takeIf { it.isNotBlank() } != validUid || live.second !== identity) return@synchronized null
        if (validUid == null || identity == null) {
            val changed = accountToken != null || proof != null
            dropProof()
            proofBeforeChange = null
            blockedAccount = null
            accountToken = null
            familyId = ""
            familyObservation = null
            current = null
            pendingChange = null
            accessAllowed = null
            verifiedNotificationFamily = null
            if (changed) redactNotificationContents()
            resetManagers()
        } else if (blockedAccount?.uid == validUid && blockedAccount?.identity === identity) {
            return@synchronized null
        } else if (accountToken?.uid != validUid || accountToken?.identity !== identity) {
            blockedAccount = null
            current = null
            pendingChange = null
            familyId = ""
            familyObservation = null
            accessAllowed = null
            verifiedNotificationFamily = null
            if (proof?.first != validUid) dropProof()
            proofBeforeChange = null
            accountToken = Account(validUid, identity)
            redactNotificationContents()
            resetManagers()
        }
        accountToken
    }

    fun currentAccount(): Account? = synchronized(lock) { accountToken?.takeIf(::liveAccount) }
    fun isCurrentAccount(account: Account?): Boolean = synchronized(lock) {
        account != null && accountToken === account && liveAccount(account)
    }

    fun invalidateAccount() = synchronized(lock) {
        blockedAccount = accountToken ?: blockedAccount
        dropProof()
        proofBeforeChange = null
        accountToken = null
        familyId = ""
        familyObservation = null
        current = null
        pendingChange = null
        accessAllowed = null
        verifiedNotificationFamily = null
        redactNotificationContents()
        resetManagers()
    }

    fun observeFamily(account: Account, nextFamilyId: String): FamilyObservation? = synchronized(lock) {
        if (accountToken !== account || !liveAccount(account)) return@synchronized null
        // A repeated old profile while a selection is pending is not permission to reopen it.
        if (pendingChange?.familyId == nextFamilyId) return@synchronized familyObservation
        if (familyId != nextFamilyId || familyObservation == null) {
            val changed = familyId != nextFamilyId
            current = null
            pendingChange = null
            familyId = nextFamilyId
            accessAllowed = null
            if (changed) {
                verifiedNotificationFamily = null
                if (proof?.second != nextFamilyId) dropProof()
            }
            proofBeforeChange = null
            familyObservation = if (nextFamilyId.isBlank()) null else FamilyObservation(account, nextFamilyId)
            if (changed) redactNotificationContents()
            resetManagers()
        }
        familyObservation
    }

    /** The existing profile observer supplies server-confirmed metadata, not cached/pending UI state. */
    fun observeNotificationProfile(account: Account, confirmedFamilyId: String?) = synchronized(lock) {
        if (accountToken === account && liveAccount(account)) {
            val previous = verifiedNotificationFamily
            verifiedNotificationFamily = confirmedFamilyId?.takeIf { pendingChange == null && it == familyId }
            if (previous != null && previous != verifiedNotificationFamily) redactNotificationContents()
            updateWidgetScope()
        }
    }

    /** A known empty family is a valid personal scope. Null means unverified, including after process restart. */
    fun notificationFamilyId(uid: String): String? = synchronized(lock) {
        val account = accountToken ?: return@synchronized null
        if (account.uid != uid || !liveAccount(account) || pendingChange != null) return@synchronized null
        val verified = verifiedNotificationFamily ?: return@synchronized null
        if (verified != familyId || (verified.isNotBlank() && current?.isCurrent() != true)) null else verified
    }

    fun captureFamily(account: Account?, observedFamilyId: String): FamilyObservation? = synchronized(lock) {
        familyObservation?.takeIf { pendingChange == null && account != null && accountToken === account && it.account === account && it.familyId == observedFamilyId && liveAccount(account) }
    }

    fun capture(account: Account?, observedFamilyId: String): Lease? = synchronized(lock) {
        current?.takeIf { accountToken === account && it.account === account && it.familyId == observedFamilyId && it.isCurrent() }
    }

    fun captureCurrent(): Lease? = synchronized(lock) { current?.takeIf { it.isCurrent() } }

    fun defer(action: (Lease) -> Unit): DeferredAction? = synchronized(lock) {
        current?.takeIf { it.isCurrent() }?.let { DeferredAction(it, action) }
    }

    fun defer(expectedLease: Lease?, action: (Lease) -> Unit): DeferredAction? = synchronized(lock) {
        expectedLease?.takeIf { it.isCurrent() }?.let { DeferredAction(it, action) }
    }

    /** Only real access observations belong here; a recreated screen's synthetic LOADING is ignored by its caller. */
    fun observeAccess(observation: FamilyObservation, active: Boolean) = synchronized(lock) {
        val account = observation.account
        if (familyObservation !== observation || accountToken !== account || !liveAccount(account)) return@synchronized
        if (!active) {
            val hadAccess = current != null || proof != null
            dropProof()
            accessAllowed = false
            current = null
            if (hadAccess) redactNotificationContents()
            resetManagers()
        } else {
            accessAllowed = true
            if (current == null && pendingChange == null && familyId.isNotBlank()) current = Lease(account, familyId)
            updateWidgetScope()
        }
    }

    fun invalidateFamily(account: Account): FamilyChange? = synchronized(lock) {
        if (accountToken !== account || !liveAccount(account)) return@synchronized null
        val change = FamilyChange(account, familyId)
        current = null
        pendingChange = change
        verifiedNotificationFamily = null
        proofBeforeChange = proof?.takeIf { it.first == account.uid && it.second == familyId }
        dropProof()
        redactNotificationContents()
        resetManagers()
        change
    }

    /** Only the failed selection that still owns the pause may restore a fresh family lifetime. */
    fun restoreFamily(change: FamilyChange) = synchronized(lock) {
        if (accountToken === change.account && liveAccount(change.account) && pendingChange === change && current == null && familyId == change.familyId) {
            pendingChange = null
            current = if (familyId.isBlank() || accessAllowed != true) null else Lease(change.account, familyId)
            proofBeforeChange?.let { if (accessAllowed != false) keepProof(it.first, it.second) }
            proofBeforeChange = null
        }
    }
}
