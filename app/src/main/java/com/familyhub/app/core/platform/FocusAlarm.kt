package com.familyhub.app.core.platform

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
import com.familyhub.app.work.ReminderRules
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.flow.MutableStateFlow

/** Keeps the focus timer of each account on this phone and rings at its end, also after Android ended the app. */
object FocusAlarm {
    private const val NOTE_ID = 4511
    const val ACTION_OVER = "com.familyhub.app.core.platform.FOCUS_OVER"
    /** Goes up with every change, so an open page shows it. */
    val changes = MutableStateFlow(0)

    private fun prefs(ctx: Context, uid: String) = ctx.applicationContext.getSharedPreferences("focus_timer_$uid", Context.MODE_PRIVATE)
    fun state(ctx: Context, uid: String): FocusTimer.State = if (uid.isBlank()) FocusTimer.State() else FocusTimer.decode(prefs(ctx, uid).getString("state", null))
    fun log(ctx: Context, uid: String): Map<String, Pair<Int, Int>> = if (uid.isBlank()) emptyMap() else FocusTimer.decodeLog(prefs(ctx, uid).getString("log", null))

    /** One change at a time: the state and the minutes it adds are kept together or not at all. */
    @Synchronized
    fun change(ctx: Context, uid: String, step: (FocusTimer.State) -> FocusTimer.Step): FocusTimer.Worked? {
        if (uid.isBlank()) return null
        val next = step(state(ctx, uid))
        val edit = prefs(ctx, uid).edit().putString("state", FocusTimer.encode(next.state))
        next.worked?.let { edit.putString("log", FocusTimer.encodeLog(FocusTimer.add(log(ctx, uid), ReminderRules.dayKey(it.atMillis), it))) }
        edit.commit()
        arm(ctx, uid); changes.value++
        return next.worked
    }

    /** Sets the alarm for the end, or removes it. Safe at any time; also called after a restart of the phone. */
    fun arm(ctx: Context, uid: String) {
        try {
            val am = ctx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val pi = PendingIntent.getBroadcast(ctx, NOTE_ID, Intent(ctx, FocusReceiver::class.java).setAction(ACTION_OVER), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            val s = state(ctx, uid)
            when {
                s.phase == FocusTimer.Phase.NONE || s.paused -> am.cancel(pi)
                Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms() -> am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, s.endAt, pi)
                else -> am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, s.endAt, pi)
            }
        } catch (e: Exception) { Log.w("FocusAlarm", "Alarm not set: ${e.javaClass.simpleName}") }
    }

    /** Ends a stretch that is over, called by the alarm and by the open page; whichever is first counts it and tells the person. */
    fun settle(ctx: Context, uid: String) {
        val now = System.currentTimeMillis(); val was = state(ctx, uid)
        if (!was.over(now)) { arm(ctx, uid); return }
        var mine = false
        change(ctx, uid) { s -> mine = s.over(now); FocusTimer.finish(s, now) }
        if (!mine) return
        // Rung much too late (the phone was off): counted, but no sound for something long past.
        if (now - was.endAt < 30 * FocusTimer.MIN) show(ctx, was)
    }

    fun clearNote(ctx: Context) = NotificationManagerCompat.from(ctx).cancel(NOTE_ID)

    private fun show(ctx: Context, was: FocusTimer.State) {
        if (!Notifier.canPost(ctx)) return
        Notifier.ensureChannels(ctx)
        val focus = was.phase == FocusTimer.Phase.FOCUS
        val note = NotificationCompat.Builder(ctx, Notifier.CH_TIMED).setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(if (focus) "Focus time is over" else "The break is over")
            .setContentText(if (focus) "${was.plannedMin} minutes done. Take a short break." else "Ready for the next stretch?")
            .setCategory(NotificationCompat.CATEGORY_ALARM).setContentIntent(Notifier.openApp(ctx, "planner", NOTE_ID))
            .setAutoCancel(true).setTimeoutAfter(30 * FocusTimer.MIN).build()
        try { NotificationManagerCompat.from(ctx).notify(NOTE_ID, note) } catch (e: SecurityException) { Log.w("FocusAlarm", "Notification blocked") }
    }
}

class FocusReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        try {
            if (intent.action == FocusAlarm.ACTION_OVER) FocusAlarm.settle(context, FirebaseAuth.getInstance().currentUser?.uid.orEmpty())
        } catch (e: Exception) { Log.w("FocusReceiver", "Focus end failed: ${e.javaClass.simpleName}") }
    }
}
