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
 * Morning brief at about 7:30: today's weather for your city (free) and a tap into Home for your plan, bills and tasks.
 * Off by default; turned on in You → Themes → Morning brief. Runs on the phone only, with no server.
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
            .setContentIntent(Notifier.openApp(ctx, "home", 4501))
            .build()
        runCatching { (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(4501, n) }
        return Result.success()
    }

    companion object {
        private const val NAME = "morning_brief"
        private fun p(c: Context) = c.applicationContext.getSharedPreferences("fh_brief", Context.MODE_PRIVATE)
        fun enabled(c: Context) = p(c).getBoolean("on", false)
        fun setEnabled(c: Context, on: Boolean) {
            p(c).edit().putBoolean("on", on).apply()
            runCatching {
                val wm = WorkManager.getInstance(c)
                if (!on) { wm.cancelUniqueWork(NAME); return }
                val now = Calendar.getInstance()
                val next = (now.clone() as Calendar).apply { set(Calendar.HOUR_OF_DAY, 7); set(Calendar.MINUTE, 30); set(Calendar.SECOND, 0)
                    if (before(now)) add(Calendar.DAY_OF_MONTH, 1) }
                wm.enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.UPDATE,
                    PeriodicWorkRequestBuilder<MorningBriefWorker>(24, TimeUnit.HOURS)
                        .setInitialDelay(next.timeInMillis - now.timeInMillis, TimeUnit.MILLISECONDS).build())
            }
        }
    }
}
