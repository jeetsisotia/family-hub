@file:Suppress("UNUSED_PARAMETER")
package com.google.firebase.auth

import com.google.android.gms.tasks.Task

class FirebaseUser(val uid: String) {
    val displayName: String? = "Inert member"
    val email: String? = "member@example.invalid"
    val photoUrl: Any? = null
    fun delete(): Task<Unit> = Task { error("Unexpected real-account deletion path") }
}
class AuthResult(val user: FirebaseUser?)
object GoogleAuthProvider {
    fun getCredential(idToken: String, unused: String?): Any = error("Unexpected sign-in path")
}

class FirebaseAuth(var currentUser: FirebaseUser?) {
    fun interface AuthStateListener { fun onAuthStateChanged(auth: FirebaseAuth) }
    private val listeners = linkedSetOf<AuthStateListener>()
    private val initial = arrayListOf<AuthStateListener>()
    val listenerCount: Int get() = listeners.size
    var signOutCalls = 0
        private set

    fun addAuthStateListener(listener: AuthStateListener) { listeners += listener; initial += listener }
    fun removeAuthStateListener(listener: AuthStateListener) { listeners -= listener }
    fun dispatchInitial() {
        val queued = initial.toList()
        initial.clear()
        queued.filter { it in listeners }.forEach { it.onAuthStateChanged(this) }
    }
    fun dispatchAuth() { listeners.toList().forEach { it.onAuthStateChanged(this) } }
    fun signOut() { signOutCalls++; currentUser = null }
    fun signInWithCredential(credential: Any): Task<AuthResult> = Task { error("Unexpected real sign-in path") }
}
