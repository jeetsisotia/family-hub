package com.familyhub.app.notify

import android.content.Context
import com.familyhub.app.calling.CallSessions
import com.google.firebase.auth.FirebaseAuth

/**
 * The account and family the server last confirmed, kept on this phone only (this file is not in the backup rules).
 * Written at once, not in the background: the process may end right after a sign-out.
 */
class ConfirmedScope(context: Context) : CallSessions.ProofStore {
    private val prefs = context.applicationContext.getSharedPreferences("confirmed_scope", Context.MODE_PRIVATE)

    override fun signedInUid(): String? = FirebaseAuth.getInstance().currentUser?.uid

    override fun load(): Pair<String, String>? {
        val uid = prefs.getString("uid", null)?.takeIf { it.isNotBlank() } ?: return null
        val family = prefs.getString("family", null) ?: return null
        return uid to family
    }

    override fun save(uid: String, familyId: String) { prefs.edit().putString("uid", uid).putString("family", familyId).commit() }
    override fun clear() { prefs.edit().clear().commit() }
}
