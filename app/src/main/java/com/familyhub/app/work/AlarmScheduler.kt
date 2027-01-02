package com.familyhub.app.work

import com.familyhub.app.notify.registerIfAbsent
import com.familyhub.app.notify.policy.Category as AlertCategory
import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.workDataOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import com.familyhub.app.MainActivity
import com.familyhub.app.ui.navigation.NavigationScope
import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.health.StepService
import com.familyhub.app.health.StepTracker
import com.familyhub.app.ui.common.atTime
import com.familyhub.app.ui.common.dayKey
import com.familyhub.app.ui.common.parseTimes
import com.familyhub.app.ui.modules.bool
import com.familyhub.app.ui.modules.lng
import com.familyhub.app.ui.modules.nextOccurrence
import com.familyhub.app.ui.modules.num
import com.familyhub.app.ui.modules.str
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore

object Notifier {
    const val CH_TIMED = "timed_reminders"
    const val CH_GENERAL = "family_reminders"
    const val CH_STEPS = "step_counter"
    const val CH_CALLS = "calls"
    const val CH_SAFETY = "safety_alerts"
    const val CH_LOCATION = "location_sharing"
    const val CH_RING = "incoming_calls"
    const val CH_MISSED = "missed_calls"
    const val CH_ACTIVITY = "family_activity"
    const val CH_WORKOUT = "workout_recording"

    fun ensureChannels(ctx: Context) {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.registerIfAbsent(
            NotificationChannel(CH_TIMED, "Medicines and timed reminders", NotificationManager.IMPORTANCE_HIGH),
            AlertCategory.MEDICINE
        )
        nm.registerIfAbsent(
            NotificationChannel(CH_GENERAL, "Family reminders", NotificationManager.IMPORTANCE_DEFAULT),
            AlertCategory.REMINDER
        )
        nm.registerIfAbsent(
            NotificationChannel(CH_STEPS, "Step counter", NotificationManager.IMPORTANCE_MIN),
            AlertCategory.STEP_PROGRESS
        )
        nm.registerIfAbsent(
            NotificationChannel(CH_CALLS, "Calls", NotificationManager.IMPORTANCE_LOW),
            null
        )
        nm.registerIfAbsent(
            NotificationChannel(CH_SAFETY, "Safety alerts", NotificationManager.IMPORTANCE_HIGH),
            AlertCategory.SAFETY_ALERT
        )
        nm.registerIfAbsent(
            NotificationChannel(CH_LOCATION, "Location sharing", NotificationManager.IMPORTANCE_LOW),
            AlertCategory.LOCATION_SHARING
        )
        nm.registerIfAbsent(
            NotificationChannel(CH_RING, "Incoming calls", NotificationManager.IMPORTANCE_HIGH),
            AlertCategory.INCOMING_CALL
        )
        nm.registerIfAbsent(
            NotificationChannel(CH_MISSED, "Missed calls", NotificationManager.IMPORTANCE_DEFAULT),
            AlertCategory.MISSED_CALL
        )
        nm.registerIfAbsent(
            NotificationChannel(CH_ACTIVITY, "Family expenses and approvals", NotificationManager.IMPORTANCE_DEFAULT),
            AlertCategory.EXPENSE_APPROVAL
        )
        nm.registerIfAbsent(
            NotificationChannel(CH_WORKOUT, "Workout recording", NotificationManager.IMPORTANCE_LOW),
            null
        )
    }

    private const val RING_ID = 4310

    /** "Asha is calling": shown while a call rings and Family Hub is running (open or in the background). */
    fun ringing(ctx: Context, title: String, text: String, slot: Int = 0) {
        if (!canPost(ctx)) return
        ensureChannels(ctx)
        val n = androidx.core.app.NotificationCompat.Builder(ctx, CH_RING)
            .setSmallIcon(android.R.drawable.sym_call_incoming)
            .setContentTitle(title).setContentText(text)
            .setCategory(androidx.core.app.NotificationCompat.CATEGORY_CALL)
            .setPriority(androidx.core.app.NotificationCompat.PRIORITY_HIGH)
            .setOngoing(true).setAutoCancel(true).setTimeoutAfter(60_000)
            .setContentIntent(openApp(ctx, "calls", 4311))
            .setFullScreenIntent(openApp(ctx, "calls", 4312), true)
            .build()
        runCatching { androidx.core.app.NotificationManagerCompat.from(ctx).notify(RING_ID + slot, n) }
    }

    fun stopRinging(ctx: Context, slot: Int = 0) { runCatching { androidx.core.app.NotificationManagerCompat.from(ctx).cancel(RING_ID + slot) } }

    /** A missed call (one-to-one or group), opening the Calls screen. */
    fun missedCall(ctx: Context, id: Int, title: String, text: String) {
        if (!canPost(ctx)) return
        ensureChannels(ctx)
        val n = androidx.core.app.NotificationCompat.Builder(ctx, CH_MISSED)
            .setSmallIcon(android.R.drawable.sym_call_missed)
            .setContentTitle(title).setContentText(text)
            .setCategory("missed_call")
            .setAutoCancel(true)
            .setContentIntent(openApp(ctx, "calls", 4320 + (id and 0xFF)))
            .build()
        runCatching { androidx.core.app.NotificationManagerCompat.from(ctx).notify(com.familyhub.app.calling.MissedCalls.noteNumber(id), n) }
    }

    fun canPost(ctx: Context): Boolean =
        Build.VERSION.SDK_INT < 33 ||
            ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    private const val TRAY_MASKED = "sarah_scope_masked_v1"

    /** Redact only our exact timed/chat/due notification identities. Keep the reminder itself. */
    fun redactScopedTray(ctx: Context) {
        if (!canPost(ctx)) return
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val active = runCatching { nm.activeNotifications }.getOrElse {
            Log.w("NotificationPrivacy", "Could not inspect notifications", it)
            return
        }
        for (entry in active) {
            if (entry.packageName != ctx.packageName) continue
            val old = entry.notification
            val channel = old.channelId ?: continue
            val target = ReminderRules.trayRedaction(channel, entry.tag, entry.id) ?: continue
            if (old.extras?.getBoolean(TRAY_MASKED) == true) continue
            try {
                // A fresh builder deliberately retains no original extras, title, content, route, or actions.
                val replacement = NotificationCompat.Builder(ctx, channel)
                    .setSmallIcon(if (target == ReminderRules.TrayRedaction.CHAT) android.R.drawable.sym_action_chat else android.R.drawable.ic_popup_reminder)
                    .setContentTitle(target.title)
                    .setContentText("Open SARAH AI to review.")
                    .setContentIntent(openRedactedApp(ctx, channel, entry.tag, entry.id))
                    .setCategory(if (target == ReminderRules.TrayRedaction.CHAT) NotificationCompat.CATEGORY_MESSAGE else NotificationCompat.CATEGORY_REMINDER)
                    .setPriority(if (target == ReminderRules.TrayRedaction.TIMED) NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_DEFAULT)
                    .setAutoCancel(true)
                    .setOnlyAlertOnce(true)
                    .addExtras(Bundle().apply { putBoolean(TRAY_MASKED, true) })
                    .build()
                nm.notify(entry.tag, entry.id, replacement)
            } catch (e: Exception) {
                Log.w("NotificationPrivacy", "Could not replace scoped notification", e)
            }
        }
    }

    /** A redacted notice cannot overwrite another unscoped PendingIntent reusing this numeric ID. */
    private fun openRedactedApp(ctx: Context, channel: String, tag: String?, id: Int): PendingIntent {
        val intent = Intent(ctx, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            data = android.net.Uri.Builder().scheme("sarah-notification").authority("masked-tray")
                .appendPath(channel).appendPath(tag.orEmpty()).appendPath(id.toString()).build()
        }
        return PendingIntent.getActivity(ctx, id, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    /** Workers may have read a cached or superseded profile; keep the alert without any record details. */
    fun postScopedOrGeneric(ctx: Context, scope: NavigationScope, channel: String, code: Int, icon: Int,
                            detailed: Notification, genericTitle: String, tag: String? = null) {
        com.familyhub.app.calling.CallSessions.withNotificationLock {
            val visible = scopedOrGeneric(ctx, scope, channel, code, icon, detailed, genericTitle) ?: return@withNotificationLock
            (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(tag, code, visible)
        }
    }

    private fun scopedOrGeneric(ctx: Context, scope: NavigationScope, channel: String, code: Int, icon: Int,
                                detailed: Notification, genericTitle: String): Notification? {
        if (com.google.firebase.auth.FirebaseAuth.getInstance().currentUser?.uid != scope.uid) return null
        if (com.familyhub.app.calling.CallSessions.trustedFamilyId(scope.uid) == scope.familyId) return detailed
        val generic = NotificationCompat.Builder(ctx, channel)
            .setSmallIcon(icon).setContentTitle(genericTitle)
            .setContentText("Open SARAH AI to review.")
            .setContentIntent(openApp(ctx, null, code)).setAutoCancel(true).build()
        return generic.takeIf { com.google.firebase.auth.FirebaseAuth.getInstance().currentUser?.uid == scope.uid }
    }

    /** Opens the app on a given screen (for example "medicines"). */
    fun openApp(ctx: Context, route: String?, requestCode: Int, scope: NavigationScope? = null): PendingIntent {
        val intent = Intent(ctx, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            if (route != null) putExtra(MainActivity.EXTRA_ROUTE, route)
            if (scope != null) {
                putExtra(MainActivity.EXTRA_ROUTE_UID, scope.uid)
                putExtra(MainActivity.EXTRA_ROUTE_FAMILY, scope.familyId)
                // Extras alone do not distinguish PendingIntents. Do not let a new account/family
                // update the old notification's intent when it reuses the same request code.
                data = android.net.Uri.Builder().scheme("sarah-notification").authority("route")
                    .appendPath(scope.uid).appendPath(scope.familyId).appendPath(route.orEmpty()).build()
            }
        }
        return PendingIntent.getActivity(ctx, requestCode, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
}

/**
 * Schedules exact-time notifications for the next 36 hours: every dose of every active medicine
 * and every reminder that has a time. Run again whenever records change, daily, and after a restart.
 */
object AlarmScheduler {
    private const val PREFS = "family_hub_alarms"
    private const val KEY_CODES = "codes"

    const val EXTRA_TITLE = "title"
    const val EXTRA_TEXT = "text"
    const val EXTRA_KIND = "kind"
    const val EXTRA_PATH = "path"
    const val EXTRA_SLOT = "slot"
    const val EXTRA_CODE = "code"
    const val EXTRA_HAS_STOCK = "hasStock"
    const val EXTRA_REPEATING = "repeating"

    data class Planned(
        val code: Int,
        val at: Long,
        val title: String,
        val text: String,
        val kind: String,
        val path: String,
        val slot: String,
        val hasStock: Boolean,
        /** A repeating reminder: "Done" skips this occurrence only. */
        val repeating: Boolean = false,
        /** Originating account and active family; preserved when snoozed. */
        val scope: NavigationScope? = null
    )

    private fun docPath(r: Rec, familyId: String, uid: String): String {
        val id = r.str("id")
        return if (r[PRIVATE_FLAG] == true) "users/$uid/items/$id" else "families/$familyId/items/$id"
    }

    fun plan(
        items: List<Rec>, familyId: String, uid: String, now: Long = System.currentTimeMillis(),
        events: List<Rec> = emptyList(), myName: String = ""
    ): List<Planned> {
        val horizon = now + 36 * 3_600_000L
        val out = ArrayList<Planned>()
        val zone = java.time.ZoneId.systemDefault()
        val dates = ReminderRules.calendarDates(now, horizon, zone)
        for (m in items.filter { it.str("type") == "medicine" && it["isDeleted"] != true }) {
            // Paused, discontinued and archived medicines never ring (their records and history stay); as-needed ones have no times.
            if (!com.familyhub.app.health.MedicineModel.isActive(m) || com.familyhub.app.health.MedicineModel.isAsNeeded(m)) continue
            val taken = m["taken"] as? Map<*, *>
            val skipped = m["skipped"] as? Map<*, *>
            val path = docPath(m, familyId, uid)
            val unit = com.familyhub.app.health.MedicineModel.unit(m)
            for (date in dates) {
                val day = date.atStartOfDay(zone).toInstant().toEpochMilli()
                // The start day, last day and repeat pattern (every other day, weekdays, ...) decide which rows are due today.
                for (row in com.familyhub.app.health.MedicineModel.dueOn(m, zone, date)) {
                    val h = row.time.hour; val min = row.time.minute
                    val at = atTime(day, h, min)
                    val slot = dayKey(day) + "_" + "%02d%02d".format(h, min)
                    if (taken?.get(slot) == true || skipped?.get(slot) == true) continue
                    val amount = row.qty?.let { com.familyhub.app.health.inventory.Qty.text(it) + " " + unit }.orEmpty()
                    val text = listOf(
                        m.str("dose").ifBlank { amount },
                        row.food,
                        m.str("memberName").takeIf { it.isNotBlank() }?.let { "for $it" }.orEmpty()
                    ).filter { it.isNotBlank() }.joinToString(" • ")
                    // A second, gentle check 30 minutes later if it still is not marked as taken.
                    val check = at + 30 * 60_000L
                    val hasStock = com.familyhub.app.health.MedicineLedger.stockOf(m) != null
                    if (check > now && check <= horizon) {
                        out.add(
                            Planned(
                                code = (path + slot + "check").hashCode(),
                                at = check,
                                title = "Did you take " + m.str("title") + "?",
                                text = "It was due at " + "%02d:%02d".format(h, min) + ". Tap Taken if you've had it.",
                                kind = "medicine_check",
                                path = path,
                                slot = slot,
                                hasStock = hasStock
                            )
                        )
                    }
                    if (at <= now || at > horizon) continue
                    out.add(
                        Planned(
                            code = (path + slot).hashCode(),
                            at = at,
                            title = "Time for " + m.str("title"),
                            text = text.ifBlank { "Tap Taken once you have had it." },
                            kind = "medicine",
                            path = path,
                            slot = slot,
                            hasStock = hasStock
                        )
                    )
                }
            }
        }

        for (r in items.filter { it.str("type") == "reminder" && !it.bool("done") && it["isDeleted"] != true }) {
            r.lng("dateMillis") ?: continue
            // A shared reminder for someone else rings only on their phone. Private ones and those for nobody
            // in particular ring here.
            val forName = r.str("memberName").trim()
            if (r[PRIVATE_FLAG] != true && forName.isNotEmpty() && myName.isNotBlank() && !forName.equals(myName.trim(), true)) continue
            val path = docPath(r, familyId, uid)
            val early = ReminderRules.earlyMinutes(r.str("earlyAlert"))
            // Days that were skipped, changed or cut off by the person are left out here as in the lists.
            for (o in RecurrenceEdit.upcoming(r, early, r.str("lastDoneSlot"), now, horizon)) {
                val that = RecurrenceEdit.on(r, o.slot.take(8))
                val time = that.str("time")
                val whenText = ReminderRules.timeText(time).let { if (it == "All day") "Today" else it }
                out.add(
                    Planned(
                        code = (path + o.slot + if (o.early) "early" else "").hashCode(),
                        at = o.at,
                        title = if (o.early) ReminderRules.earlyText(early) + ": " + that.str("title") else that.str("title"),
                        text = that.str("notes").ifBlank { if (o.early) "Due at $whenText." else "Reminder from SARAH AI" },
                        kind = if (o.early) "reminder_early" else "reminder",
                        path = path,
                        slot = o.slot,
                        hasStock = false,
                        repeating = RecurrenceEdit.repeats(r)
                    )
                )
            }
        }

        // Calendar events with a time and an alert (events saved before had neither, so they stay silent).
        for (e in events.filter { it["isDeleted"] != true }) {
            val minutes = ReminderRules.eventAlertMinutes(e.str("alert")) ?: continue
            val time = e.str("time")
            if (ReminderRules.parseTime(time) == null && minutes < 24 * 60) continue
            val date = e.lng("startTimeMillis") ?: continue
            val path = "families/$familyId/events/" + e.str("id")
            val occ = ReminderRules.occurrences(date, time, e.str("recurrence"), 0, minutes, "", now, horizon)
                .filter { it.early || minutes == 0 }
            for (o in occ) {
                val whenText = ReminderRules.timeText(time)
                out.add(
                    Planned(
                        code = (path + o.slot + "event").hashCode(),
                        at = o.at,
                        title = if (minutes == 0) e.str("title") else ReminderRules.earlyText(minutes) + ": " + e.str("title"),
                        text = listOf(if (whenText == "All day") "All day" else "At $whenText", e.str("category"), e.str("notes"))
                            .filter { it.isNotBlank() }.joinToString(" • "),
                        kind = "event",
                        path = path,
                        slot = o.slot,
                        hasStock = false
                    )
                )
            }
        }
        val scope = NavigationScope(uid, familyId)
        return out.sortedBy { it.at }.take(80).map { it.copy(scope = scope) }
    }

    fun scheduleAll(
        ctx: Context, items: List<Rec>, familyId: String, uid: String,
        events: List<Rec> = emptyList(), myName: String = ""
    ) {
        if (uid.isBlank()) return
        // Also after signing in again: the break alarm belongs to the account that is signed in.
        com.familyhub.app.health.BreakReminders.arm(ctx, uid)
        com.familyhub.app.core.platform.FocusAlarm.settle(ctx, uid)
        try {
            val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val planned = plan(items, familyId, uid, System.currentTimeMillis(), events, myName)
            val newCodes = planned.map { it.code }.toSet()
            // Cancel alarms that are no longer needed (medicine deleted, reminder done, time changed).
            val old = prefs.getStringSet(KEY_CODES, emptySet()).orEmpty().mapNotNull { it.toIntOrNull() }
            for (code in old) {
                if (code !in newCodes) am.cancel(pending(ctx, code, null))
            }
            for (p in planned) schedule(ctx, am, p)
            prefs.edit().putStringSet(KEY_CODES, newCodes.map { it.toString() }.toSet()).apply()
        } catch (e: Exception) {
            Log.w("AlarmScheduler", "Could not schedule alarms", e)
        }
    }

    fun schedule(ctx: Context, am: AlarmManager, p: Planned) {
        val pi = pending(ctx, p.code, p)
        if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, p.at, pi)
        } else {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, p.at, pi)
        }
    }

    internal fun scopeOf(intent: Intent): NavigationScope? {
        val uid = intent.getStringExtra(MainActivity.EXTRA_ROUTE_UID)
        val family = intent.getStringExtra(MainActivity.EXTRA_ROUTE_FAMILY)
        return if (!uid.isNullOrBlank() && family != null) NavigationScope(uid, family) else null
    }

    internal fun notificationAccess(intent: Intent): ReminderRules.NotificationAccess {
        val uid = com.google.firebase.auth.FirebaseAuth.getInstance().currentUser?.uid
        return ReminderRules.notificationAccess(
            intent.getStringExtra(MainActivity.EXTRA_ROUTE_UID),
            intent.getStringExtra(MainActivity.EXTRA_ROUTE_FAMILY),
            intent.hasExtra(MainActivity.EXTRA_ROUTE_UID) || intent.hasExtra(MainActivity.EXTRA_ROUTE_FAMILY),
            uid, uid?.let { com.familyhub.app.calling.CallSessions.trustedFamilyId(it) }
        )
    }

    internal fun ownerMatches(intent: Intent): Boolean =
        notificationAccess(intent) == ReminderRules.NotificationAccess.SCOPED

    private fun pending(ctx: Context, code: Int, p: Planned?): PendingIntent {
        val intent = Intent(ctx, AlarmReceiver::class.java).apply {
            action = "com.familyhub.app.ALARM_$code"
            if (p != null) {
                putExtra(EXTRA_TITLE, p.title)
                putExtra(EXTRA_TEXT, p.text)
                putExtra(EXTRA_KIND, p.kind)
                putExtra(EXTRA_PATH, p.path)
                putExtra(EXTRA_SLOT, p.slot)
                putExtra(EXTRA_CODE, code)
                putExtra(EXTRA_HAS_STOCK, p.hasStock)
                putExtra(EXTRA_REPEATING, p.repeating)
                p.scope?.let {
                    putExtra(MainActivity.EXTRA_ROUTE_UID, it.uid)
                    putExtra(MainActivity.EXTRA_ROUTE_FAMILY, it.familyId)
                }
            }
        }
        return PendingIntent.getBroadcast(ctx, code, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
}

/** Shows the notification when a medicine dose or a reminder is due. */
class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        if (!Notifier.canPost(ctx)) return
        val kind = intent.getStringExtra(AlarmScheduler.EXTRA_KIND).orEmpty()
        when (AlarmScheduler.notificationAccess(intent)) {
            ReminderRules.NotificationAccess.REJECT -> return
            ReminderRules.NotificationAccess.LEGACY_GENERIC -> {
                showLegacy(ctx, intent.getIntExtra(AlarmScheduler.EXTRA_CODE, 0))
                return
            }
            // The second reminder first looks whether the dose is settled; any other alarm rings without details.
            ReminderRules.NotificationAccess.SCOPE_GENERIC -> if (kind != "medicine_check") {
                showLegacy(ctx, intent.getIntExtra(AlarmScheduler.EXTRA_CODE, 0))
                return
            }
            ReminderRules.NotificationAccess.SCOPED -> Unit
        }
        if (kind == "medicine_check") {
            // Only remind again if the dose still is not marked as taken.
            val path = intent.getStringExtra(AlarmScheduler.EXTRA_PATH).orEmpty()
            val slot = intent.getStringExtra(AlarmScheduler.EXTRA_SLOT).orEmpty()
            if (path.isBlank() || slot.isBlank()) return
            val pending = goAsync()
            try {
                FirebaseFirestore.getInstance().document(path).get().addOnCompleteListener { task ->
                    try {
                        val doc = if (task.isSuccessful) task.result else null
                        val taken = (doc?.get("taken") as? Map<*, *>)?.get(slot) == true
                        val skipped = (doc?.get("skipped") as? Map<*, *>)?.get(slot) == true
                        val open = doc?.let {
                            it.exists() && !taken && !skipped && it.getBoolean("isDeleted") != true &&
                                com.familyhub.app.health.MedicineModel.isActive(it.data.orEmpty())
                        }
                        when (ReminderRules.secondReminder(AlarmScheduler.notificationAccess(intent), open)) {
                            ReminderRules.SecondReminder.DETAILS -> show(ctx, intent)
                            ReminderRules.SecondReminder.GENERIC -> showLegacy(ctx, intent.getIntExtra(AlarmScheduler.EXTRA_CODE, 0))
                            ReminderRules.SecondReminder.SILENT -> Unit
                        }
                    } finally {
                        pending.finish()
                    }
                }
            } catch (e: Exception) {
                try {
                    if (AlarmScheduler.notificationAccess(intent) == ReminderRules.NotificationAccess.SCOPE_GENERIC)
                        showLegacy(ctx, intent.getIntExtra(AlarmScheduler.EXTRA_CODE, 0))
                } finally {
                    pending.finish()
                }
            }
            return
        }
        show(ctx, intent)
    }

    /** Old alarms have no verifiable owner: ring without reading their stored path or showing private details. */
    private fun showLegacy(ctx: Context, code: Int) {
        Notifier.ensureChannels(ctx)
        val builder = NotificationCompat.Builder(ctx, Notifier.CH_TIMED)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle("Timed reminder")
            .setContentText("Open SARAH AI to check your reminders.")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setContentIntent(Notifier.openApp(ctx, null, code))
            .setAutoCancel(true)
        post(ctx, code, builder)
    }

    private fun show(ctx: Context, intent: Intent) {
        val code = intent.getIntExtra(AlarmScheduler.EXTRA_CODE, 0)
        when (AlarmScheduler.notificationAccess(intent)) {
            ReminderRules.NotificationAccess.REJECT -> return
            ReminderRules.NotificationAccess.LEGACY_GENERIC, ReminderRules.NotificationAccess.SCOPE_GENERIC -> {
                showLegacy(ctx, code)
                return
            }
            ReminderRules.NotificationAccess.SCOPED -> Unit
        }
        Notifier.ensureChannels(ctx)
        val kind = intent.getStringExtra(AlarmScheduler.EXTRA_KIND).orEmpty()
        val isMedicine = kind == "medicine" || kind == "medicine_check"
        val title = intent.getStringExtra(AlarmScheduler.EXTRA_TITLE).orEmpty()
        val text = intent.getStringExtra(AlarmScheduler.EXTRA_TEXT).orEmpty()

        val builder = NotificationCompat.Builder(ctx, Notifier.CH_TIMED)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(if (isMedicine) NotificationCompat.CATEGORY_REMINDER else NotificationCompat.CATEGORY_EVENT)
            .setContentIntent(Notifier.openApp(ctx, when {
                isMedicine -> "health_hub"
                kind == "event" -> "calendar"
                else -> "reminders"
            }, code, AlarmScheduler.scopeOf(intent)))
            .setAutoCancel(true)

        if (isMedicine) {
            // Privacy (H1): on the lock screen only "Medicine reminder" shows; the medicine's name appears once the phone is unlocked.
            builder.setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            builder.setPublicVersion(
                NotificationCompat.Builder(ctx, Notifier.CH_TIMED)
                    .setSmallIcon(android.R.drawable.ic_popup_reminder)
                    .setContentTitle("Medicine reminder")
                    .setContentText("Unlock to see which medicine")
                    .build()
            )
        }
        if (isMedicine) {
            builder.addAction(0, "Taken", actionIntent(ctx, intent, AlarmActionReceiver.ACTION_TAKEN, code + 1))
        }
        if (kind == "reminder") {
            builder.addAction(0, "Done", actionIntent(ctx, intent, AlarmActionReceiver.ACTION_DONE, code + 3))
        }
        builder.addAction(0, "Snooze 10 min", actionIntent(ctx, intent, AlarmActionReceiver.ACTION_SNOOZE, code + 2))

        com.familyhub.app.calling.CallSessions.withNotificationLock {
            when (AlarmScheduler.notificationAccess(intent)) {
                ReminderRules.NotificationAccess.SCOPED -> post(ctx, code, builder)
                ReminderRules.NotificationAccess.SCOPE_GENERIC, ReminderRules.NotificationAccess.LEGACY_GENERIC -> showLegacy(ctx, code)
                ReminderRules.NotificationAccess.REJECT -> Unit
            }
        }
    }

    private fun post(ctx: Context, code: Int, builder: NotificationCompat.Builder) {
        try {
            (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(code, builder.build())
        } catch (e: SecurityException) {
            Log.w("AlarmReceiver", "Notification blocked", e)
        }
    }

    private fun actionIntent(ctx: Context, source: Intent, action: String, requestCode: Int): PendingIntent {
        val i = Intent(ctx, AlarmActionReceiver::class.java).apply {
            this.action = action
            source.extras?.let { putExtras(it) }
            AlarmScheduler.scopeOf(source)?.let {
                // Extras are not part of PendingIntent identity, so an action from another account
                // using the same alarm code cannot overwrite the scope of an old notification action.
                data = android.net.Uri.Builder().scheme("sarah-notification").authority("alarm-action")
                    .appendPath(it.uid).appendPath(it.familyId).appendPath(action).build()
            }
        }
        return PendingIntent.getBroadcast(ctx, requestCode, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
}

/** Handles the Taken and Snooze buttons on medicine and reminder notifications. */
class AlarmActionReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_TAKEN = "com.familyhub.app.TAKEN"
        const val ACTION_SNOOZE = "com.familyhub.app.SNOOZE"
        const val ACTION_DONE = "com.familyhub.app.DONE"
    }

    /** A button that did nothing must say so; it names no record, because the notice may be another account's. */
    private fun notSaved(ctx: Context) {
        android.os.Handler(android.os.Looper.getMainLooper()).post {
            android.widget.Toast.makeText(ctx, "Not saved. Open SARAH AI to mark it there.", android.widget.Toast.LENGTH_LONG).show()
        }
    }

    override fun onReceive(ctx: Context, intent: Intent) {
        // A legacy action may still be present on a notification displayed before this upgrade.
        if (!AlarmScheduler.ownerMatches(intent)) { notSaved(ctx); return }
        val code = intent.getIntExtra(AlarmScheduler.EXTRA_CODE, 0)
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        // Taken clears its notification only once the dose is recorded; a failed write leaves it to tap again (H2).
        if (intent.action != ACTION_TAKEN) nm.cancel(code)
        when (intent.action) {
            ACTION_TAKEN -> {
                val path = intent.getStringExtra(AlarmScheduler.EXTRA_PATH).orEmpty()
                val slot = intent.getStringExtra(AlarmScheduler.EXTRA_SLOT).orEmpty()
                if (path.isBlank() || slot.isBlank()) { nm.cancel(code); return }
                val pending = goAsync()
                // The same idempotent dose operation as Health and SARAH: a replayed or repeated Taken changes nothing.
                kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.IO).launch {
                    try {
                        if (!AlarmScheduler.ownerMatches(intent)) { notSaved(ctx); return@launch }
                        com.familyhub.app.health.MedicineDoses.set(FirebaseFirestore.getInstance().document(path), slot, true)
                        nm.cancel(code)
                    } catch (e: com.familyhub.app.health.DoseRights.Refused) {
                        nm.cancel(code)      // tapping again could never work
                        android.os.Handler(android.os.Looper.getMainLooper()).post {
                            android.widget.Toast.makeText(ctx, e.message, android.widget.Toast.LENGTH_LONG).show()
                        }
                    } catch (e: Exception) {
                        Log.w("AlarmActionReceiver", "dose not saved: ${e.javaClass.simpleName}")
                        android.os.Handler(android.os.Looper.getMainLooper()).post {
                            android.widget.Toast.makeText(ctx, "This dose may not be saved yet. Open Health to check it before you tap again.", android.widget.Toast.LENGTH_LONG).show()
                        }
                    }
                    finally { pending.finish() }
                }
            }
            ACTION_DONE -> {
                // A one-time reminder is marked done; a repeating one skips only this occurrence.
                val path = intent.getStringExtra(AlarmScheduler.EXTRA_PATH).orEmpty()
                val slot = intent.getStringExtra(AlarmScheduler.EXTRA_SLOT).orEmpty()
                if (path.isBlank()) return
                val updates: Map<String, Any> =
                    if (intent.getBooleanExtra(AlarmScheduler.EXTRA_REPEATING, false)) mapOf("lastDoneSlot" to slot)
                    else mapOf("done" to true, "doneAtMillis" to System.currentTimeMillis())
                val pending = goAsync()
                kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.IO).launch {
                    try {
                        if (!AlarmScheduler.ownerMatches(intent)) { notSaved(ctx); return@launch }
                        val ref = FirebaseFirestore.getInstance().document(path)
                        // Without a connection the change is kept on the phone and this never answers, so the button must not wait for it.
                        val saved = ref.update(updates)
                        kotlinx.coroutines.withTimeoutOrNull(4_000L) { saved.await() }
                            ?: runCatching { ref.get(com.google.firebase.firestore.Source.CACHE).await() }
                    } catch (e: Exception) {
                        Log.w("AlarmActionReceiver", "reminder not marked done: ${e.javaClass.simpleName}")
                    } finally { pending.finish() }
                }
            }
            ACTION_SNOOZE -> {
                val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
                val p = AlarmScheduler.Planned(
                    code = code xor 0x5A5A,
                    at = System.currentTimeMillis() + 10 * 60_000L,
                    title = intent.getStringExtra(AlarmScheduler.EXTRA_TITLE).orEmpty(),
                    text = intent.getStringExtra(AlarmScheduler.EXTRA_TEXT).orEmpty(),
                    kind = intent.getStringExtra(AlarmScheduler.EXTRA_KIND).orEmpty(),
                    path = intent.getStringExtra(AlarmScheduler.EXTRA_PATH).orEmpty(),
                    slot = intent.getStringExtra(AlarmScheduler.EXTRA_SLOT).orEmpty(),
                    hasStock = intent.getBooleanExtra(AlarmScheduler.EXTRA_HAS_STOCK, false),
                    repeating = intent.getBooleanExtra(AlarmScheduler.EXTRA_REPEATING, false),
                    scope = AlarmScheduler.scopeOf(intent)
                )
                try {
                    AlarmScheduler.schedule(ctx, am, p)
                } catch (e: Exception) {
                    Log.w("AlarmActionReceiver", "Snooze failed", e)
                }
            }
        }
    }
}

/** After the phone restarts: set the alarms again and resume step counting. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val action = intent.action ?: return
        // Also after the clock or time zone changes, so alarms follow the new local times.
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED &&
            action != Intent.ACTION_TIMEZONE_CHANGED && action != Intent.ACTION_TIME_CHANGED) return
        try {
            WorkManager.getInstance(ctx).enqueue(
                OneTimeWorkRequestBuilder<ReminderWorker>()
                    .setInputData(workDataOf(ReminderWorker.KEY_REFRESH_ONLY to true))
                    .build()
            )
        } catch (e: Exception) {
            Log.w("BootReceiver", "Could not queue refresh", e)
        }
        if (StepTracker.isEnabled(ctx)) StepService.start(ctx)
        // Break reminders follow the new clock or zone at once, without waiting for the internet.
        try { com.familyhub.app.health.BreakReminders.arm(ctx, com.google.firebase.auth.FirebaseAuth.getInstance().currentUser?.uid.orEmpty()) } catch (e: Exception) { Log.w("BootReceiver", "Break reminders not restored", e) }
        // A safe-arrival timer that was running keeps its alarm after a restart.
        try { com.familyhub.app.safety.ArrivalTimer.rearm(ctx) } catch (e: Exception) { Log.w("BootReceiver", "Arrival timer not restored", e) }
    }
}

fun hasPermission(ctx: Context, permission: String): Boolean =
    ContextCompat.checkSelfPermission(ctx, permission) == PackageManager.PERMISSION_GRANTED
