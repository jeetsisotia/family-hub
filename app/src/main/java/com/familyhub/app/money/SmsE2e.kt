package com.familyhub.app.money

import android.content.Context
import android.util.Log
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.tasks.await

/**
 * End-to-end test setup for background bank-SMS tracking, used only by tools/sms-e2e on a CI emulator: DemoActivity
 * calls it with store=emulator, after Auth and Firestore were pointed at local emulators on the test computer
 * (10.0.2.2). It signs in a throwaway test account there, turns on SMS reading and auto-add for it, and logs the
 * uid. Nothing touches a real account or the real database.
 */
object SmsE2e {
    const val PREFS = "sms_e2e"
    const val EMULATORS = "emulators"

    /** Marks this test install so later process starts also use the local emulators (see FamilyHubApplication). */
    fun markEmulators(c: Context) { c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(EMULATORS, true).commit() }

    suspend fun prepare(c: Context, email: String): String {
        Log.i("SmsE2e", "start ${email.substringBefore('@')}")
        val auth = FirebaseAuth.getInstance()
        auth.signOut()
        val user = runCatching { auth.createUserWithEmailAndPassword(email, "e2e-test-only").await().user }.getOrNull()
            ?: auth.signInWithEmailAndPassword(email, "e2e-test-only").await().user
            ?: error("test sign-in failed")
        Log.i("SmsE2e", "signed in")
        val name = email.substringBefore('@')
        FirebaseFirestore.getInstance().collection("users").document(user.uid)
            .set(mapOf("displayName" to name, "name" to name, "email" to email), com.google.firebase.firestore.SetOptions.merge()).await()
        // A family of one, as a real person has after setup, so the app opens normally (not on "Set up your family").
        val doc = FirebaseFirestore.getInstance().collection("users").document(user.uid).get().await()
        if (doc.getString("activeFamilyId").isNullOrBlank()) {
            // The same documents FamilyRepository.createFamilyGroup writes (its call-session guard needs the main app).
            val db = FirebaseFirestore.getInstance()
            val fid = db.collection("families").document().id
            val code = "FH-" + java.util.UUID.randomUUID().toString().take(6).uppercase()
            db.runBatch { b ->
                b.set(db.collection("families").document(fid), com.familyhub.app.data.model.FamilyGroup(id = fid, name = "E2E $name", ownerUid = user.uid, inviteCode = code))
                b.set(db.collection("families").document(fid).collection("members").document(user.uid), com.familyhub.app.data.model.FamilyMember(
                    uid = user.uid, familyId = fid, name = name, email = email, relation = "Owner", role = com.familyhub.app.data.model.FamilyRole.OWNER,
                    status = "ACTIVE", canEditFinance = true, canViewPrivateDocs = true, canViewHealth = true))
                b.set(db.collection("users").document(user.uid), mapOf("activeFamilyId" to fid, "familyIds" to listOf(fid)), com.google.firebase.firestore.SetOptions.merge())
            }.await()
        }
        Log.i("SmsE2e", "family ready")
        com.familyhub.app.core.ai.AiSession.start(c, user.uid)
        val lease = com.familyhub.app.core.ai.AiSession.leaseFor(user.uid) ?: error("no session")
        val linked = SmsInbox.setEnabled(c, lease, true)
        Log.i("SmsE2e", "ready uid=${user.uid} sms=${linked} elsewhere=${SmsInbox.linkedElsewhere(c, user.uid)}")
        if (linked) SmsAuto.setAutoAdd(c, user.uid, true)
        return user.uid
    }
}
