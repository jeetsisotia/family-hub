package com.familyhub.app.core.ai

import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.UserInfo

/** Session boundary adapter, including distinct same-UID sign-in generations. */
object AiSession {
    data class Lease(val uid: String, val generation: Long)
    @Volatile private var active = Lease("", 0)
    @Synchronized fun enter(uid: String): Lease {
        FirebaseAuth.getInstance().currentUser = uid.takeIf { it.isNotBlank() }?.let {
            FirebaseUser(it, listOf(UserInfo("google.com", "$it@example.test")))
        }
        active = Lease(uid, active.generation + 1)
        return active
    }
    fun leaseFor(uid: String): Lease? = active.takeIf {
        uid.isNotBlank() && it.uid == uid && FirebaseAuth.getInstance().currentUser?.uid == uid
    }
}
