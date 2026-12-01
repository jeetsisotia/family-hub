package com.familyhub.app.core.platform

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext

/** Only family-approval executions use this lifecycle; other app coroutines keep their existing scope. */
class ApprovalExecutionLifetime {
    class Account internal constructor(val uid: String, internal val identity: Any)

    /** A handle stays attached to one family lifetime; a failed selection may issue it a fresh lease. */
    class Scope internal constructor(
        private val owner: ApprovalExecutionLifetime,
        internal val account: Account?,
        val familyId: String
    ) {
        internal lateinit var issued: Lease
        fun lease(): Lease = synchronized(owner.lock) { issued }
        suspend fun <T> changingFamily(change: suspend () -> T): T = lease().changingFamily(change)
    }

    class Lease internal constructor(
        private val owner: ApprovalExecutionLifetime,
        internal val scope: Scope,
        val generation: Long
    ) {
        val uid: String get() = scope.account?.uid.orEmpty()
        val familyId: String get() = scope.familyId
        fun requireCurrent() = owner.requireCurrent(this)

        /** Selection invalidates old work before its profile write or UI recomposition can finish. */
        suspend fun <T> changingFamily(change: suspend () -> T): T {
            owner.invalidate(this)
            try {
                return change()
            } catch (error: Exception) {
                owner.restoreAfterFailedChange(this)
                throw error
            }
        }

        /** The actual UI execution sequence, shared with the paused-preflight regression harness. */
        suspend fun <T> execute(
            assertContext: () -> Unit,
            preflight: suspend (() -> Unit) -> T,
            isCompleted: (T) -> Boolean,
            localEffectAndMarker: (T) -> Unit,
            completeLocal: suspend (() -> Unit) -> Unit,
            localDispatcher: CoroutineDispatcher = Dispatchers.IO
        ): T {
            val context = currentCoroutineContext()
            fun checkpoint() {
                context.ensureActive()
                requireCurrent()
                assertContext()
            }
            checkpoint()
            val result = preflight(::checkpoint)
            checkpoint()
            if (!isCompleted(result)) {
                withContext(localDispatcher) {
                    // Invalidation and a local effect + its existing durable marker have one order.
                    // Once an effect starts, persist its marker without an intervening session check.
                    synchronized(owner.lock) {
                        checkpoint()
                        localEffectAndMarker(result)
                    }
                }
                checkpoint()
                completeLocal(::checkpoint)
                checkpoint()
            }
            return result
        }
    }

    private val lock = Any()
    private var disposed = false
    private var generation = 0L
    private var account: Account? = null
    private var familyId = ""
    private var currentScope: Scope? = null
    private var current: Lease? = null

    private fun issue(scope: Scope): Lease = Lease(this, scope, generation).also { scope.issued = it }

    /** Called before an auth observation reaches Compose. Same-UID reauthentication gets a new token. */
    fun observeAccount(uid: String?, identity: Any?): Account? = synchronized(lock) {
        if (disposed) return@synchronized null
        val nextUid = uid?.takeIf { it.isNotBlank() }
        if (nextUid == null || identity == null) {
            generation++
            account = null
            familyId = ""
            currentScope = null
            current = null
        } else if (account?.uid != nextUid || account?.identity !== identity) {
            generation++
            account = Account(nextUid, identity)
            familyId = ""
            currentScope = null
            current = null
        }
        account
    }

    /** An old profile collector must not change a newer account lifetime, even for the same UID. */
    fun observeFamily(observedAccount: Account, nextFamilyId: String) = synchronized(lock) {
        if (disposed || account !== observedAccount) return@synchronized
        if (familyId != nextFamilyId || current == null) {
            generation++
            if (familyId != nextFamilyId || currentScope == null) {
                currentScope = if (nextFamilyId.isBlank()) null else Scope(this, observedAccount, nextFamilyId)
            }
            familyId = nextFamilyId
            current = currentScope?.let(::issue)
        }
    }

    fun capture(observedAccount: Account?, observedFamilyId: String): Scope = synchronized(lock) {
        currentScope?.takeIf { !disposed && it.account === observedAccount && it.familyId == observedFamilyId }
            ?: Scope(this, observedAccount, observedFamilyId).also { it.issued = Lease(this, it, -1L) }
    }

    private fun requireCurrent(lease: Lease) = synchronized(lock) {
        check(!disposed && current === lease && currentScope === lease.scope && account === lease.scope.account && lease.uid.isNotBlank() && lease.familyId.isNotBlank()) {
            "The account or family session changed. Review this request again."
        }
    }

    private fun invalidate(lease: Lease) = synchronized(lock) {
        requireCurrent(lease)
        generation++
        current = null
    }

    private fun restoreAfterFailedChange(lease: Lease) = synchronized(lock) {
        if (!disposed && current == null && currentScope === lease.scope && account === lease.scope.account && familyId == lease.familyId && generation == lease.generation + 1L) {
            generation++
            current = issue(lease.scope)
        }
    }

    /** Closing the activity is permanent: queued auth/profile callbacks cannot reopen this controller. */
    fun dispose() = synchronized(lock) {
        disposed = true
        generation++
        account = null
        familyId = ""
        currentScope = null
        current = null
    }
}
