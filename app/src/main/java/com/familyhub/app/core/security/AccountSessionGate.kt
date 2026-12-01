package com.familyhub.app.core.security

/** A late cleanup completion must never unlock a browser session for a newer account. */
class AccountSessionGate {
    data class Lease(val owner: String?, val generation: Long)
    private var generation = 0L
    private var current = Lease(null, 0)
    private var ready = false

    fun begin(uid: String?): Lease {
        ready = false
        current = Lease(uid?.let(AccountScope::key), ++generation)
        return current
    }

    fun isCurrent(lease: Lease): Boolean = current == lease
    fun complete(lease: Lease): Boolean {
        if (!isCurrent(lease) || lease.owner == null) return false
        ready = true
        return true
    }

    fun permits(uid: String): Boolean = ready && AccountScope.key(uid)?.let { it == current.owner } == true
}
