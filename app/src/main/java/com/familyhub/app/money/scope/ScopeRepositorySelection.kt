package com.familyhub.app.money.scope

import com.familyhub.app.calling.CallSessions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.MetadataChanges
import kotlinx.coroutines.flow.MutableStateFlow

/**
 * Repository-owned Money auth/profile selection observer. Unlike a form's familyId, this
 * follows the actual authenticated profile. Cache-only/unconfirmed selection cannot
 * authorize a write. Account epochs come from the app's existing auth lifetime; profile
 * epochs are rotated on every pending/different/missing/failed profile observation.
 *
 * RecordRepository is a process singleton. No new server writes or paid service here.
 */
internal class ScopeRepositorySelection(private val firestore: FirebaseFirestore) {
    private val auth = FirebaseAuth.getInstance()
    private val gate = Any()
    private var observedUser: FirebaseUser? = null
    private var profile: ListenerRegistration? = null
    private var selection: String? = null
    private var profileEpoch: Any = Any()
    private var stamp: Stamp? = null
    private data class Stamp(val profile: Any, val call: Any?, val account: CallSessions.Account, val token: Any)
    private val changes = MutableStateFlow<Any>(Any())
    val flow = changes

    init {
        auth.addAuthStateListener { state ->
            synchronized(gate) {
                val next = state.currentUser
                if (observedUser !== next) {
                    profile?.remove()
                    profile = null
                    observedUser = next
                    invalidate(null, force = true)
                    if (next != null) {
                        profile = firestore.collection("users").document(next.uid)
                            .addSnapshotListener(MetadataChanges.INCLUDE) { snapshot, error ->
                                synchronized(gate) {
                                    if (observedUser !== next || auth.currentUser !== next) return@addSnapshotListener
                                    if (error != null || snapshot == null || !snapshot.exists() || snapshot.metadata.hasPendingWrites()) {
                                        invalidate(null)
                                    } else if (!snapshot.metadata.isFromCache) {
                                        val family = runCatching { snapshot.get("activeFamilyId") }.getOrNull()
                                        // A known legacy profile without this field is solo. Wrong type is not solo.
                                        val confirmed = if (family == null && !snapshot.contains("activeFamilyId")) ""
                                            else family as? String
                                        invalidate(confirmed)
                                    } else if (selection != null) {
                                        // An equal cached profile after a verified server snapshot is not a transition.
                                        // A different cache value must not re-authorize the selection.
                                        val family = runCatching { snapshot.get("activeFamilyId") }.getOrNull()
                                        val cached = if (family == null && !snapshot.contains("activeFamilyId")) ""
                                            else family as? String
                                        if (cached != selection) invalidate(null)
                                    }
                                }
                            }
                    }
                }
            }
        }
    }

    private fun invalidate(next: String?, force: Boolean = false) {
        if (force || selection != next) {
            selection = next
            profileEpoch = Any()
            stamp = null
            changes.value = Any()
        }
    }

    /** A current authoritative selection for the exact captured FirebaseUser. A family
     * change paused by the existing app selection lifetime denies even personal writes.
     * For solo the confirmed profile listener is authoritative; server profile is
     * re-read within every transaction before writing. */
    fun current(user: FirebaseUser, expectedFamily: String): ScopeSnapshot.SelectionContext? = synchronized(gate) {
        if (auth.currentUser !== user || observedUser !== user || selection != expectedFamily) return@synchronized null
        val account = CallSessions.currentAccount()?.takeIf { it.uid == user.uid } ?: return@synchronized null
        val call = if (expectedFamily.isBlank()) null
            else CallSessions.captureFamily(account, expectedFamily) ?: return@synchronized null
        val old = stamp
        val next = if (old != null && old.profile === profileEpoch && old.call === call && old.account === account) old
            else Stamp(profileEpoch, call, account, Any()).also { stamp = it }
        ScopeSnapshotFirebase.captureSelection(auth, user, account, next.token, expectedFamily)
    }
}
