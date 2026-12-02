package com.familyhub.app.work

import android.app.NotificationManager
import android.content.Context
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.familyhub.app.core.connectors.FreeData
import androidx.work.workDataOf
import com.familyhub.app.core.security.AccountScope
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.Calendar
import java.util.concurrent.TimeUnit

/**
 * Morning brief at about 7:30: today's weather for your city (free) and a tap into Home for your plan, bills and tasks.
 * Off by default; turned on in You → Themes → Morning brief. Runs on the phone only, with no server.
 */
class MorningBriefWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        val ctx = applicationContext
        val uid = FirebaseAuth.getInstance().currentUser?.uid ?: return Result.success()
        val owner = inputData.getString("owner") ?: return Result.success()
        fun canDeliver() = owner == AccountScope.key(uid) && enabled(ctx, uid) && Notifier.canPost(ctx)
        if (!canDeliver()) return Result.success()
        val w = FreeData.savedPlace(ctx, uid)?.let { p -> runCatching { FreeData.weather(p) }.getOrNull() }
        val line = if (w != null) "${w.place}: ${w.tempC}°, ${w.summary.lowercase()}, ${w.loC}–${w.hiC}°" +
            (if (w.rainPct >= 40) ". ${w.rainPct}% chance of rain: take an umbrella." else ".") else "Set your city on Home for the weather."
        Notifier.ensureChannels(ctx)
        val n = NotificationCompat.Builder(ctx, Notifier.CH_GENERAL)
            .setSmallIcon(android.R.drawable.ic_menu_today)
            .setContentTitle("Good morning: your day")
            .setContentText(line)
            .setStyle(NotificationCompat.BigTextStyle().bigText("$line\nTap for today's plan, bills due and what I can do for you."))
            .setAutoCancel(true)
            .setContentIntent(Notifier.openApp(ctx, "home", 4501))
            .build()
        withContext(Dispatchers.Main.immediate) {
            if (!canDeliver()) return@withContext
            runCatching { (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(TAG + owner, 4501, n) }
        }
        return Result.success()
    }

    companion object {
        private const val NAME = "morning_brief"
        private const val TAG = "sarah.morning_brief."
        private fun p(c: Context) = c.applicationContext.getSharedPreferences("fh_brief_accounts", Context.MODE_PRIVATE)

        fun install(c: Context) {
            val ctx = c.applicationContext
            // Old requests carried neither an owner nor an account-specific opt-in.
            WorkManager.getInstance(ctx).cancelUniqueWork(NAME)
            FirebaseAuth.getInstance().addAuthStateListener { auth ->
                val activeTag = AccountScope.key(auth.currentUser?.uid.orEmpty())?.let { TAG + it }
                val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                nm.activeNotifications.filter { record ->
                    (record.tag?.startsWith(TAG) == true && record.tag != activeTag) ||
                        (record.id == 4501 && record.tag == null &&
                            record.notification.extras.getCharSequence(android.app.Notification.EXTRA_TITLE)?.toString() == "Good morning: your day")
                }.forEach { nm.cancel(it.tag, it.id) }
            }
        }

        fun enabled(c: Context, uid: String): Boolean {
            val owner = AccountScope.activeKey(uid, FirebaseAuth.getInstance().currentUser?.uid) ?: return false
            return p(c).getBoolean(owner, false)
        }

        fun setEnabled(c: Context, uid: String, on: Boolean) {
            val owner = AccountScope.activeKey(uid, FirebaseAuth.getInstance().currentUser?.uid) ?: return
            p(c).edit().putBoolean(owner, on).apply()
            val workName = NAME + "_" + owner
            runCatching {
                val wm = WorkManager.getInstance(c)
                if (!on) {
                    wm.cancelUniqueWork(workName)
                    (c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(TAG + owner, 4501)
                    return
                }
                val now = Calendar.getInstance()
                val next = (now.clone() as Calendar).apply { set(Calendar.HOUR_OF_DAY, 7); set(Calendar.MINUTE, 30); set(Calendar.SECOND, 0)
                    if (before(now)) add(Calendar.DAY_OF_MONTH, 1) }
                wm.enqueueUniquePeriodicWork(workName, ExistingPeriodicWorkPolicy.UPDATE,
                    PeriodicWorkRequestBuilder<MorningBriefWorker>(24, TimeUnit.HOURS)
                        .setInputData(workDataOf("owner" to owner))
                        .setInitialDelay(next.timeInMillis - now.timeInMillis, TimeUnit.MILLISECONDS).build())
            }
        }
    }
}
