package com.familyhub.app.health

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.familyhub.app.work.Notifier
import com.google.firebase.auth.FirebaseAuth
import java.time.LocalDate
import java.time.ZoneId

/**
 * Break reminders. The settings stay on this phone, separately for each account. One alarm is set at a time, for the next break,
 * exact like the medicine alarms: Android may hold back other alarms by an hour, which is longer than most breaks are apart.
 */
object BreakReminders {
    private const val NOTE_ID = 4501
    private const val KEY_PLAN = "plan"
    private const val KEY_HANDLED = "handled"
    private const val KEY_SKIP = "skip"
    const val ACTION_DUE = "com.familyhub.app.health.BREAK_DUE"
    const val ACTION_NOT_TODAY = "com.familyhub.app.health.BREAK_NOT_TODAY"
    private const val EXTRA_DAY = "day"
    private const val EXTRA_UID = "uid"

    private fun prefs(ctx: Context, uid: String) = ctx.applicationContext.getSharedPreferences("break_reminders_$uid", Context.MODE_PRIVATE)

    fun plan(ctx: Context, uid: String): BreakPlan = if (uid.isBlank()) BreakPlan() else BreakPlan.decode(prefs(ctx, uid).getString(KEY_PLAN, null))

    /** Breaks are left out for this day because the person tapped "Not today". */
    fun skipped(ctx: Context, uid: String): LocalDate? =
        if (uid.isBlank()) null else prefs(ctx, uid).getString(KEY_SKIP, null)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

    fun save(ctx: Context, uid: String, plan: BreakPlan) {
        if (uid.isBlank()) return
        // Only breaks from now on count, and an earlier "Not today" ends.
        prefs(ctx, uid).edit().putString(KEY_PLAN, plan.encode()).putLong(KEY_HANDLED, System.currentTimeMillis()).remove(KEY_SKIP).apply()
        if (!plan.on) NotificationManagerCompat.from(ctx).cancel(NOTE_ID)
        arm(ctx, uid)
    }

    /** Sets the alarm for the next break of this account, or removes it. Safe to call at any time. */
    fun arm(ctx: Context, uid: String) {
        try {
            val am = ctx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val pi = PendingIntent.getBroadcast(ctx, NOTE_ID, Intent(ctx, BreakReceiver::class.java).setAction(ACTION_DUE), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            val at = if (uid.isBlank()) null else plan(ctx, uid).alarm(prefs(ctx, uid).getLong(KEY_HANDLED, 0L), System.currentTimeMillis(), ZoneId.systemDefault(), skipped(ctx, uid))
            when {
                at == null -> am.cancel(pi)
                Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms() -> am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
                else -> am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            }
        } catch (e: Exception) {
            Log.w("BreakReminders", "Alarm not set: ${e.javaClass.simpleName}")
        }
    }

    internal fun onAlarm(ctx: Context, uid: String) {
        val now = System.currentTimeMillis()
        val plan = plan(ctx, uid)
        val slot = if (uid.isBlank()) null else plan.due(prefs(ctx, uid).getLong(KEY_HANDLED, 0L), now, ZoneId.systemDefault(), skipped(ctx, uid))
        if (slot != null) {
            prefs(ctx, uid).edit().putLong(KEY_HANDLED, now).apply()
            show(ctx, uid, plan, slot.day)
        }
        arm(ctx, uid)
    }

    internal fun notToday(ctx: Context, uid: String, day: String) {
        NotificationManagerCompat.from(ctx).cancel(NOTE_ID)
        if (uid.isBlank() || runCatching { LocalDate.parse(day) }.isFailure) return
        prefs(ctx, uid).edit().putString(KEY_SKIP, day).apply()
        arm(ctx, uid)
    }

    private fun show(ctx: Context, uid: String, plan: BreakPlan, day: LocalDate) {
        if (!Notifier.canPost(ctx)) return
        Notifier.ensureChannels(ctx)
        val notToday = PendingIntent.getBroadcast(
            ctx, NOTE_ID + 1, Intent(ctx, BreakReceiver::class.java).setAction(ACTION_NOT_TODAY).putExtra(EXTRA_DAY, day.toString()).putExtra(EXTRA_UID, uid),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val note = NotificationCompat.Builder(ctx, Notifier.CH_GENERAL)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle("Time for a break")
            .setContentText("Stand up, stretch or look away from the screen for a moment.")
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setContentIntent(Notifier.openApp(ctx, "health_hub", NOTE_ID))
            .addAction(0, "Not today", notToday)
            .setAutoCancel(true)
            // Gone before the next one, so missed breaks do not pile up.
            .setTimeoutAfter(plan.every * 60_000L)
            .build()
        try { NotificationManagerCompat.from(ctx).notify(NOTE_ID, note) } catch (e: SecurityException) { Log.w("BreakReminders", "Notification blocked") }
    }

    /** The account of a tapped button must still be the one signed in. */
    internal fun receive(ctx: Context, intent: Intent) {
        val uid = FirebaseAuth.getInstance().currentUser?.uid.orEmpty()
        when (intent.action) {
            ACTION_DUE -> onAlarm(ctx, uid)
            ACTION_NOT_TODAY -> notToday(ctx, uid.takeIf { it == intent.getStringExtra(EXTRA_UID) }.orEmpty(), intent.getStringExtra(EXTRA_DAY).orEmpty())
        }
    }
}

class BreakReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = try {
        BreakReminders.receive(context, intent)
    } catch (e: Exception) {
        Log.w("BreakReceiver", "Break reminder failed: ${e.javaClass.simpleName}"); Unit
    }
}
