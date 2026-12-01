package com.familyhub.app.core.platform

import android.content.SharedPreferences
import com.familyhub.app.core.security.AccountScope
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser

/** Phone-local planner focus. Ownerless focus_<day> values are deliberately never adopted. */
class PlannerFocusStore(
    private val preferences: SharedPreferences,
    private val currentUser: () -> FirebaseUser? = { FirebaseAuth.getInstance().currentUser }
) {
    class Lease internal constructor(
        internal val uid: String,
        internal val user: FirebaseUser,
        internal val owner: String,
        internal val slot: String,
        internal val previousSlot: String
    )

    private var active: Lease? = null

    fun bind(expectedUid: String?, day: Long): Lease? = synchronized(preferences) {
        active = null
        val uid = expectedUid?.takeIf { it.isNotBlank() } ?: return@synchronized null
        val user = currentUser()?.takeIf { it.uid == uid } ?: return@synchronized null
        val owner = AccountScope.key(uid) ?: return@synchronized null
        Lease(uid, user, owner, "focus_v2_${owner}_$day", "focus_${owner}_$day").also { active = it }
    }

    fun invalidate() = synchronized(preferences) { active = null }

    private fun valid(lease: Lease?): Boolean {
        if (lease == null || active !== lease) return false
        val user = currentUser() ?: return false
        return user === lease.user && user.uid == lease.uid && user.uid.isNotBlank()
    }

    fun isCurrent(lease: Lease?): Boolean = synchronized(preferences) { valid(lease) }

    fun read(lease: Lease?): String = synchronized(preferences) {
        if (!valid(lease)) return@synchronized ""
        // The earlier account-scoped format used the same SHA-256 owner. Read
        // it only when the current slot is absent; an explicit empty value wins.
        // Neither this fallback nor a write adopts/deletes an ownerless slot.
        val value = runCatching {
            preferences.getString(lease!!.slot, null)
                ?: preferences.getString(lease.previousSlot, "").orEmpty()
        }.getOrDefault("")
        if (valid(lease)) value else ""
    }

    fun write(lease: Lease?, value: String): Boolean = synchronized(preferences) {
        if (!valid(lease)) return@synchronized false
        runCatching {
            val editor = preferences.edit().putString(lease!!.slot, value)
            if (!valid(lease)) return@synchronized false
            editor.apply()
            valid(lease)
        }.getOrDefault(false)
    }

    fun append(lease: Lease?, line: String): Boolean = synchronized(preferences) {
        if (!valid(lease) || line.isBlank()) return@synchronized false
        write(lease, (read(lease) + "\n" + line).trim())
    }

    /** Focus and its owner-scoped receipt commit together; retry never appends a second copy. */
    fun appendOnce(lease: Lease?, line: String, marker: String, signature: String): Boolean = synchronized(preferences) {
        if (!valid(lease) || line.isBlank() || marker.isBlank() || signature.isBlank()) return@synchronized false
        val markerSlot = "focus_action_v1_${lease!!.owner}_${AccountScope.key(marker)}"
        runCatching {
            val recorded = preferences.getString(markerSlot, null)
            if (recorded != null && recorded != signature) return@synchronized false
            val previous = read(lease)
            val next = if (recorded == signature) previous else (previous + "\n" + line).trim()
            val editor = preferences.edit().putString(lease.slot, next).putString(markerSlot, signature)
            if (!valid(lease)) return@synchronized false
            // Recommit even an existing receipt: a failed Android commit may
            // have changed memory without reaching disk on the prior attempt.
            editor.commit() && valid(lease)
        }.getOrDefault(false)
    }
}
