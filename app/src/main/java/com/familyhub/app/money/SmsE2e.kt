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
    suspend fun prepare(c: Context, email: String): String {
        Log.i("SmsE2e", "start ${email.substringBefore('@')}")
        val auth = FirebaseAuth.getInstance()
        auth.signOut()
        val user = runCatching { auth.createUserWithEmailAndPassword(email, "e2e-test-only").await().user }.getOrNull()
            ?: auth.signInWithEmailAndPassword(email, "e2e-test-only").await().user
            ?: error("test sign-in failed")
        Log.i("SmsE2e", "signed in")
        FirebaseFirestore.getInstance().collection("users").document(user.uid)
            .set(mapOf("displayName" to email.substringBefore('@'), "activeFamilyId" to "")).await()
        com.familyhub.app.core.ai.AiSession.start(c, user.uid)
        val lease = com.familyhub.app.core.ai.AiSession.leaseFor(user.uid) ?: error("no session")
        val linked = SmsInbox.setEnabled(c, lease, true)
        Log.i("SmsE2e", "ready uid=${user.uid} sms=${linked} elsewhere=${SmsInbox.linkedElsewhere(c, user.uid)}")
        if (linked) SmsAuto.setAutoAdd(c, user.uid, true)
        return user.uid
    }
}
