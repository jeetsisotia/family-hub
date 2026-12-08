package com.familyhub.app.core.platform

/** A server-confirmed family listener never accepts another account's cache or
 * a callback queued before disposal. Ignored optimistic snapshots require the
 * following server acknowledgment to redraw, even if only metadata changed.
 */
class FamilyReadGate<T : Any>(
    private val owner: T,
    private val keepVerifiedCache: Boolean = false,
    private val currentOwner: () -> T?
) {
    enum class Decision { IGNORE, CLEAR, PUBLISH }
    private var active = true
    private var sent = false
    private var confirmed = false

    @Synchronized
    fun snapshot(fromCache: Boolean, pendingWrites: Boolean, changed: Boolean): Decision {
        if (!active) return Decision.IGNORE
        if (currentOwner() !== owner) return failure()
        if (!fromCache && !pendingWrites) confirmed = true
        if ((fromCache || pendingWrites) && !(keepVerifiedCache && confirmed)) {
            sent = false
            return Decision.IGNORE
        }
        if (sent && !changed) return Decision.IGNORE
        sent = true
        return Decision.PUBLISH
    }

    @Synchronized
    fun failure(): Decision {
        if (!active) return Decision.IGNORE
        sent = false
        confirmed = false
        return Decision.CLEAR
    }

    @Synchronized
    fun close() { active = false; sent = false; confirmed = false }
}
