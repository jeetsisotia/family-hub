package com.familyhub.app.push

import android.content.Context
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.familyhub.app.work.ChatWorker
import com.familyhub.app.work.Notifier
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import kotlinx.coroutines.tasks.await

/**
 * Runs when the relay wakes the phone. It reads the new record with this phone's own sign-in, so Firestore
 * rules still decide what this person may see, and builds the notification here (content never travels in
 * the push). Chats reuse ChatWorker, which already handles mute, @mentions and what was seen.
 */
class PushWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        val ctx = applicationContext
        val kind = PushLogic.kindOf(inputData.getString("t").orEmpty()) ?: return Result.success()
        val f = inputData.getString("f").orEmpty(); val id = inputData.getString("id").orEmpty()
        val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return Result.success()
        if (!PushLogic.safeId(f) || !PushLogic.safeId(id) || !Notifier.canPost(ctx)) return Result.success()
        return try {
            val db = FirebaseFirestore.getInstance()
            val me = db.collection("users").document(uid).get().await()
            @Suppress("UNCHECKED_CAST")
            val families = (me.get("familyIds") as? List<String>).orEmpty() + listOfNotNull(me.getString("activeFamilyId"))
            if (f !in families) return Result.success()
            val fam = db.collection("families").document(f)
            Notifier.ensureChannels(ctx)
            when (kind) {
                PushLogic.Kind.CHAT -> WorkManager.getInstance(ctx).enqueueUniqueWork("chat_now", ExistingWorkPolicy.REPLACE,
                    OneTimeWorkRequestBuilder<ChatWorker>().build())
                PushLogic.Kind.CALL -> {
                    val c = fam.collection("calls").document(id).get().await()
                    val at = c.getLong("clientAt") ?: 0L
                    if (PushLogic.shouldRing(c.getString("calleeUid").orEmpty(), uid, c.getString("state").orEmpty(), at, System.currentTimeMillis())) {
                        val video = c.getString("type") == "video"
                        Notifier.ringing(ctx, if (video) "Incoming video call" else "Incoming call",
                            "${c.getString("callerName").orEmpty().ifBlank { "Family" }} is calling. Tap to answer.")
                    }
                }
                PushLogic.Kind.EXPENSE -> {
                    val e = fam.collection("expenses").document(id).get().await()
                    if (e.exists() && PushLogic.shouldNotifyExpense(e.getString("createdByUid") ?: e.getString("memberUid").orEmpty(), uid, e.getBoolean("isDeleted") == true)) {
                        val (title, text) = PushLogic.expenseText(
                            e.getString("createdByName") ?: e.getString("memberName").orEmpty(),
                            (e.get("amountInr") as? Number)?.toDouble() ?: 0.0, e.getString("category").orEmpty(), e.getString("title").orEmpty())
                        post(ctx, "expense_$id", title, text, "transactions")
                    }
                }
                PushLogic.Kind.APPROVAL -> {
                    val a = fam.collection("approvals").document(id).get().await()
                    if (a.exists() && PushLogic.shouldNotifyApproval(a.getString("requesterUid").orEmpty(), uid, a.getString("status").orEmpty())) {
                        post(ctx, "approval_$id", "${a.getString("requesterName").orEmpty().ifBlank { "A family member" }} is asking for approval",
                            a.getString("title").orEmpty().ifBlank { "Open SARAH to review it." }, "approvals")
                    }
                }
            }
            Result.success()
        } catch (_: SecurityException) { Result.success() } // no permission to read it: show nothing
        catch (e: com.google.firebase.firestore.FirebaseFirestoreException) {
            if (e.code == com.google.firebase.firestore.FirebaseFirestoreException.Code.PERMISSION_DENIED) Result.success() else Result.retry()
        } catch (_: Exception) { Result.retry() }
    }

    private fun post(ctx: Context, tag: String, title: String, text: String, route: String) {
        val n = NotificationCompat.Builder(ctx, Notifier.CH_ACTIVITY)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title.take(80)).setContentText(text.take(160))
            .setAutoCancel(true)
            .setContentIntent(Notifier.openApp(ctx, route, tag.hashCode()))
            .build()
        try { NotificationManagerCompat.from(ctx).notify(tag, 0, n) } catch (_: SecurityException) { }
    }
}
