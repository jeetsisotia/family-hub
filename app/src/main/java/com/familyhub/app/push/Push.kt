package com.familyhub.app.push

import android.content.Context
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

/**
 * Instant notifications when the app is closed. After a family member sends a chat message, starts a call, adds a
 * shared expense or asks for approval, this phone tells the free push relay (tools/push-worker) which record is
 * new. The relay checks the sender, finds who should hear about it, and wakes their phones with only
 * {kind, family, record id}; each phone then reads the record itself (see PushWorker). Until the owner sets
 * [PushConfig.RELAY_URL], nothing is sent and the 15-minute background check still runs.
 */
object Push {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private const val PREFS = "sarah_push"

    /** One id per app install (not per account), so each account keeps one device record here. */
    private fun installId(ctx: Context): String {
        val p = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return p.getString("install", null) ?: UUID.randomUUID().toString().replace("-", "").also { p.edit().putString("install", it).apply() }
    }

    /** Saves this phone's push token under the signed-in account (owner-only by the Firestore rules). */
    fun register(ctx: Context, token: String? = null) {
        val app = ctx.applicationContext
        scope.launch {
            try {
                val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return@launch
                val t = token ?: FirebaseMessaging.getInstance().token.await()
                if (FirebaseAuth.getInstance().currentUser?.uid != uid || t.isBlank()) return@launch
                FirebaseFirestore.getInstance().collection("users").document(uid).collection("devices").document(installId(app))
                    .set(mapOf("token" to t, "platform" to "android", "updatedAt" to System.currentTimeMillis())).await()
            } catch (_: Exception) { /* best effort: tried again on next start */ }
        }
    }

    /** Before signing out: this phone stops getting the old account's notifications. */
    suspend fun unregister(ctx: Context) {
        val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return
        try {
            FirebaseFirestore.getInstance().collection("users").document(uid).collection("devices").document(installId(ctx.applicationContext)).delete().await()
        } catch (_: Exception) { }
        try { FirebaseMessaging.getInstance().deleteToken().await() } catch (_: Exception) { }
    }

    /** Tells the relay a new record exists. Fire and forget; never blocks or fails the action itself. */
    fun announce(familyId: String, kind: String, id: String) {
        val url = PushConfig.RELAY_URL
        if (url.isBlank() || familyId.isBlank() || id.isBlank()) return
        scope.launch {
            try {
                val user = FirebaseAuth.getInstance().currentUser ?: return@launch
                val idToken = user.getIdToken(false).await().token ?: return@launch
                val c = (URL(url).openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"; connectTimeout = 10_000; readTimeout = 15_000; doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Authorization", "Bearer $idToken")
                }
                c.outputStream.use { it.write(JSONObject(mapOf("f" to familyId, "k" to kind, "id" to id)).toString().toByteArray()) }
                c.responseCode; c.disconnect()
            } catch (_: Exception) { }
        }
    }
}

object PushConfig {
    /** The owner's free Cloudflare Worker (tools/push-worker/SETUP.md). Not a secret; blank = instant push off. */
    const val RELAY_URL = "https://sarah-push.jeetsisotia.workers.dev/"
}
