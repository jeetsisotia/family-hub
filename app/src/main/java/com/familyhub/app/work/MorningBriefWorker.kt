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
import java.util.Calendar
import java.util.concurrent.TimeUnit

/**
 * Daily weather and a shortcut to Home. Scheduled locally from Settings → Notifications.
 */
class MorningBriefWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result {
        val ctx = applicationContext
        if (!enabled(ctx) || !Notifier.canPost(ctx)) return Result.success()
        val w = FreeData.savedPlace(ctx)?.let { p -> runCatching { FreeData.weather(p) }.getOrNull() }
        val line = if (w != null) "${w.place}: ${w.tempC}°, ${w.summary.lowercase()}, ${w.loC}–${w.hiC}°" +
            (if (w.rainPct >= 40) ". ${w.rainPct}% chance of rain: take an umbrella." else ".") else "Set your city on Home for the weather."
        Notifier.ensureChannels(ctx)
        val n = NotificationCompat.Builder(ctx, Notifier.CH_GENERAL)
            .setSmallIcon(android.R.drawable.ic_menu_today)
            .setContentTitle("Good morning: your day")
            .setContentText(line)
            .setStyle(NotificationCompat.BigTextStyle().bigText("$line\nTap for today's plan, bills due and what I can do for you."))
            .setAutoCancel(true)
            .setContentIntent(Notifier.openApp(ctx, "home", NOTE_ID))
            .build()
        runCatching { (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NOTE_ID, n) }
        return Result.success()
    }

    companion object {
        private const val NAME = "morning_brief"
        private const val NOTE_ID = 4514
        private fun p(c: Context) = c.applicationContext.getSharedPreferences("fh_brief", Context.MODE_PRIVATE)
        fun enabled(c: Context) = p(c).getBoolean("on", false)
        fun time(c: Context): Int = p(c).getInt("minuteOfDay", 450).coerceIn(0, 1439)

        fun setEnabled(c: Context, on: Boolean) {
            p(c).edit().putBoolean("on", on).apply()
            schedule(c)
        }

        fun setTime(c: Context, minuteOfDay: Int) {
            require(minuteOfDay in 0..1439)
            p(c).edit().putInt("minuteOfDay", minuteOfDay).apply()
            if (enabled(c)) schedule(c)
        }

        fun reset(c: Context) {
            p(c).edit().remove("on").remove("minuteOfDay").apply()
            schedule(c)
        }

        private fun schedule(c: Context) {
            val wm = WorkManager.getInstance(c)
            if (!enabled(c)) {
                wm.cancelUniqueWork(NAME)
                return
            }
            val time = time(c)
            val now = Calendar.getInstance()
            val next = (now.clone() as Calendar).apply {
                set(Calendar.HOUR_OF_DAY, time / 60)
                set(Calendar.MINUTE, time % 60)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
                if (!after(now)) add(Calendar.DAY_OF_MONTH, 1)
            }
            wm.enqueueUniquePeriodicWork(
                NAME, ExistingPeriodicWorkPolicy.CANCEL_AND_REENQUEUE,
                PeriodicWorkRequestBuilder<MorningBriefWorker>(24, TimeUnit.HOURS)
                    .setInitialDelay(next.timeInMillis - now.timeInMillis, TimeUnit.MILLISECONDS).build()
            )
        }
    }
}
