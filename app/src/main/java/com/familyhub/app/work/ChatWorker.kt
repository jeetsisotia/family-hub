package com.familyhub.app.work

import com.familyhub.app.notify.registerIfAbsent
import com.familyhub.app.notify.policy.Category as AlertCategory
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.familyhub.app.data.remote.ChatRepository
import com.familyhub.app.ui.chat.ChatLocalKeys
import com.familyhub.app.ui.chat.ChatLocalPreferences
import com.familyhub.app.ui.navigation.NavigationScope
import com.google.firebase.Timestamp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.tasks.await
import java.util.concurrent.TimeUnit

/**
 * Best-effort chat notifications without a server.
 *
 * Sending a push to a closed app needs a trusted server (FCM with a service key), which would need Cloud
 * Functions and the paid plan. Instead, Android runs this check about every 15 minutes while the phone is
 * online, and shows a notification for chats with new messages. Android may wait longer when the battery
 * is low, in Doze, or for apps it has restricted. Each check reads only a few chat summaries.
 */
class ChatWorker(appContext: Context, params: WorkerParameters) : CoroutineWorker(appContext, params) {

    companion object {
        const val CHANNEL = "family_chat"
        private fun seenKey(familyId: String) = "notifiedUpTo_" + ChatLocalKeys.conversation(familyId, "notifications")

        fun schedule(ctx: Context) {
            val req = PeriodicWorkRequestBuilder<ChatWorker>(15, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("chat_check", ExistingPeriodicWorkPolicy.KEEP, req)
        }

        /** Called when the chats are open, so messages already seen are not notified later. */
        fun markSeen(ctx: Context, familyId: String) {
            val uid = FirebaseAuth.getInstance().currentUser?.uid.orEmpty()
            if (uid.isBlank() || familyId.isBlank()) return
            ChatLocalPreferences.forUid(ctx, uid).edit()
                .putLong(seenKey(familyId), System.currentTimeMillis()).apply()
        }

        private fun ensureChannel(ctx: Context) {
            if (Build.VERSION.SDK_INT >= 26) {
                val nm = ctx.getSystemService(NotificationManager::class.java)
                nm.registerIfAbsent(NotificationChannel(CHANNEL, "Family chat", NotificationManager.IMPORTANCE_DEFAULT), AlertCategory.CHAT_MESSAGE)
            }
        }
    }

    override suspend fun doWork(): Result {
        val ctx = applicationContext
        val auth = FirebaseAuth.getInstance()
        val user = auth.currentUser ?: return Result.success()
        val uid = user.uid
        if (!Notifier.canPost(ctx)) return Result.success()
        return try {
            val db = FirebaseFirestore.getInstance()
            val me = db.collection("users").document(uid).get().await()
            val familyId = me.getString("activeFamilyId").orEmpty()
            val myName = me.getString("name").orEmpty()
            if (familyId.isBlank() || auth.currentUser !== user) return Result.success()
            val prefs = ChatLocalPreferences.forUid(ctx, uid)
            val marker = seenKey(familyId)
            val since = prefs.getLong(marker, System.currentTimeMillis())
            if (!prefs.contains(marker)) { prefs.edit().putLong(marker, since).apply(); return Result.success() }
            val muted = prefs.getStringSet("muted", emptySet()).orEmpty()
            val chats = db.collection("families").document(familyId).collection("chats")
            val docs = chats.whereArrayContains("memberUids", uid).get().await().documents +
                listOfNotNull(chats.document(ChatRepository.FAMILY_CHAT).get().await().takeIf { it.exists() })
            var newest = since
            ensureChannel(ctx)
            for (d in docs) {
                val at = (d.get("lastAt") as? Timestamp)?.toDate()?.time ?: 0L
                // An @mention of me notifies even in a muted chat.
                val mentioned = myName.isNotBlank() && com.familyhub.app.ui.chat.Mentions.mentions(d.getString("lastText").orEmpty(), myName)
                if (auth.currentUser !== user) return Result.success()
                if (at <= since || d.getString("lastSenderUid") == uid ||
                    (ChatLocalKeys.conversation(familyId, d.id) in muted && !mentioned)) continue
                newest = maxOf(newest, at)
                val sos = d.getString("lastText").orEmpty().startsWith("🆘")
                val title = when {
                    sos -> "🆘 SOS: someone in your family needs help"
                    mentioned -> "You were mentioned"
                    d.id == ChatRepository.FAMILY_CHAT -> "Family chat"
                    else -> "New message"
                }
                if (sos) Notifier.ensureChannels(ctx)
                val n = NotificationCompat.Builder(ctx, if (sos) Notifier.CH_SAFETY else CHANNEL)
                    .setSmallIcon(android.R.drawable.sym_action_chat)
                    .setContentTitle(title)
                    .setContentText(com.familyhub.app.core.chat.Stickers.preview(d.getString("lastText").orEmpty()).take(120))
                    .setAutoCancel(true)
                    .setContentIntent(Notifier.openApp(ctx, "chats", d.id.hashCode(), NavigationScope(uid, familyId)))
                    .build()
                if (auth.currentUser !== user) return Result.success()
                val visible = Notifier.scopedOrGeneric(ctx, NavigationScope(uid, familyId), if (sos) Notifier.CH_SAFETY else CHANNEL,
                    d.id.hashCode(), android.R.drawable.sym_action_chat, n, if (sos) "Urgent alert" else "New chat activity") ?: return Result.success()
                try { NotificationManagerCompat.from(ctx).notify("chat", d.id.hashCode(), visible) } catch (e: SecurityException) { }
            }
            if (auth.currentUser === user) prefs.edit().putLong(marker, maxOf(newest, since)).apply()
            Result.success()
        } catch (e: Exception) {
            Result.retry()
        }
    }
}
