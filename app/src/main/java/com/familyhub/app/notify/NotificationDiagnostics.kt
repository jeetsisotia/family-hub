package com.familyhub.app.notify

import com.familyhub.app.storage.AppHealth
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.os.Build
import android.provider.Settings
import com.familyhub.app.notify.policy.Alert
import com.familyhub.app.notify.policy.Category
import com.familyhub.app.notify.policy.Interruption
import com.familyhub.app.notify.policy.NotificationPolicy
import com.familyhub.app.notify.policy.SystemState
import com.familyhub.app.notify.policy.UserPrefs
import com.familyhub.app.work.Notifier
import java.util.Calendar

/**
 * Reads the phone's notification state per category and explains, in plain words, whether an alert would make a sound.
 * It only READS and explains: it never changes system settings, never recreates a channel and never works around
 * Do Not Disturb, silent mode or a category the person switched off. No device-model logic (QA's NotificationPolicy).
 */
object NotificationDiagnostics {
    data class Row(val label: String, val channelId: String, val summary: String, val reasons: List<String>, val exists: Boolean)
    data class Notice(val text: String, val intent: Intent)
    /** [appMayPost] is false when the whole app's notifications are off: then no single category is the switch to change. */
    data class Overview(val rows: List<Row>, val notices: List<Notice>, val appMayPost: Boolean = true) {
        /** Categories switched off one by one in the phone's settings. */
        val turnedOff: List<Row> get() = AppHealth.switchedOff(appMayPost, rows) { it.exists && it.summary == TURNED_OFF }
    }
    const val TURNED_OFF = "Turned off"

    private val categories = listOf(
        Triple("Medicines and timed reminders", Notifier.CH_TIMED, Category.MEDICINE),
        Triple("Safety alerts", Notifier.CH_SAFETY, Category.SAFETY_ALERT),
        Triple("Incoming calls", Notifier.CH_RING, Category.INCOMING_CALL),
        Triple("Missed calls", Notifier.CH_MISSED, Category.MISSED_CALL),
        Triple("Family reminders", Notifier.CH_GENERAL, Category.REMINDER),
        Triple("Family expenses and approvals", Notifier.CH_ACTIVITY, Category.EXPENSE_APPROVAL),
        Triple("Family chat", "family_chat", Category.CHAT_MESSAGE),
        Triple("Bank transactions", "bank_transactions", Category.BANK_SMS),
        Triple("Step counter", Notifier.CH_STEPS, Category.STEP_PROGRESS),
        Triple("Location sharing", Notifier.CH_LOCATION, Category.LOCATION_SHARING),
    )

    val channelLabels = categories.map { it.first }

    fun read(ctx: Context): Overview {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        runCatching { Notifier.ensureChannels(ctx) }
        val enabled = runCatching { androidx.core.app.NotificationManagerCompat.from(ctx).areNotificationsEnabled() }.getOrDefault(true)
        val postOk = Build.VERSION.SDK_INT < 33 || ctx.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        val filter = when (runCatching { nm.currentInterruptionFilter }.getOrDefault(NotificationManager.INTERRUPTION_FILTER_ALL)) {
            NotificationManager.INTERRUPTION_FILTER_PRIORITY -> Interruption.PRIORITY
            NotificationManager.INTERRUPTION_FILTER_NONE -> Interruption.NONE
            NotificationManager.INTERRUPTION_FILTER_ALARMS -> Interruption.ALARMS_ONLY
            else -> Interruption.ALL
        }
        val priorityBits = runCatching { nm.notificationPolicy.priorityCategories }.getOrDefault(0)
        val ringerQuiet = runCatching { (ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager).ringerMode != AudioManager.RINGER_MODE_NORMAL }.getOrDefault(false)
        val cal = Calendar.getInstance(); val minute = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
        val rows = categories.map { (label, id, cat) ->
            val ch = runCatching { nm.getNotificationChannel(id) }.getOrNull()
            val allowedInPriority = (ch?.canBypassDnd() == true) || when (cat) {
                Category.MEDICINE, Category.REMINDER -> priorityBits and NotificationManager.Policy.PRIORITY_CATEGORY_REMINDERS != 0
                Category.INCOMING_CALL, Category.MISSED_CALL -> priorityBits and NotificationManager.Policy.PRIORITY_CATEGORY_CALLS != 0
                Category.CHAT_MESSAGE, Category.CHAT_MENTION -> priorityBits and NotificationManager.Policy.PRIORITY_CATEGORY_MESSAGES != 0
                else -> false
            }
            val sys = SystemState(
                sdk = Build.VERSION.SDK_INT, appNotificationsEnabled = enabled, postPermissionGranted = postOk,
                channelExists = ch != null, channelBlocked = ch?.importance == NotificationManager.IMPORTANCE_NONE,
                channelImportance = ch?.importance ?: NotificationManager.IMPORTANCE_DEFAULT,
                channelHasSound = ch?.sound != null, channelVibrates = ch?.shouldVibrate() ?: true,
                interruption = filter, categoryAllowedByPriorityDnd = allowedInPriority, ringerSilentOrVibrate = ringerQuiet,
            )
            val d = NotificationPolicy.decide(cat, sys, UserPrefs(), minute)
            val summary = when {
                ch == null -> "Appears after the first alert"
                else -> when (d.alert) {
                    Alert.SOUND_AND_VIBRATE -> "Sound and vibration"
                    Alert.SOUND_ONLY -> "Sound only"
                    Alert.VIBRATE_ONLY -> "Vibration only"
                    Alert.SILENT -> if (cat.actionable) "Silent right now" else "Silent by design"
                    Alert.DO_NOT_POST -> TURNED_OFF
                }
            }
            Row(label, id, summary, d.reasons.filter { it != "default for an actionable alert" }, ch != null)
        }
        val notices = mutableListOf<Notice>()
        if (!postOk || !enabled) notices += Notice("Notifications are off. Review notification permissions.", appSettingsIntent(ctx))
        if (filter != Interruption.ALL) notices += Notice(
            "Do Not Disturb is on. Review your phone’s sound settings.", Intent(Settings.ACTION_SOUND_SETTINGS))
        if (ringerQuiet) notices += Notice("Your phone is on silent or vibrate.", Intent(Settings.ACTION_SOUND_SETTINGS))
        if (Build.VERSION.SDK_INT >= 31) {
            val am = ctx.getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager
            if (!runCatching { am.canScheduleExactAlarms() }.getOrDefault(true)) notices += Notice(
                "Medicine reminders may arrive late. Review Alarms & reminders.",
                Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, android.net.Uri.parse("package:" + ctx.packageName)))
        }
        val power = ctx.getSystemService(Context.POWER_SERVICE) as? android.os.PowerManager
        if (power != null && !runCatching { power.isIgnoringBatteryOptimizations(ctx.packageName) }.getOrDefault(true))
            notices += Notice("Battery limits may delay reminders. Review Battery in App info.", detailsIntent(ctx))
        return Overview(rows, notices, appMayPost = postOk && enabled)
    }

    fun detailsIntent(ctx: Context): Intent =
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + ctx.packageName))

    fun channelSettingsIntent(ctx: Context, channelId: String): Intent =
        Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
            .putExtra(Settings.EXTRA_CHANNEL_ID, channelId).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    fun appSettingsIntent(ctx: Context): Intent =
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    /** A harmless test alert on one category (no personal content), so the person can hear what that category does. */
    fun sendTest(ctx: Context): Boolean = runCatching {
        val (label, channelId) = categories.first { it.third == Category.MEDICINE }
        val manager = androidx.core.app.NotificationManagerCompat.from(ctx)
        if (!Notifier.canPost(ctx) || !manager.areNotificationsEnabled()) return@runCatching false
        val channel = manager.getNotificationChannel(channelId) ?: return@runCatching false
        if (channel.importance == NotificationManager.IMPORTANCE_NONE) return@runCatching false
        val n = androidx.core.app.NotificationCompat.Builder(ctx, channelId)
            .setSmallIcon(ctx.applicationInfo.icon)
            .setContentTitle("Test alert")
            .setContentText("This is how \"$label\" alerts behave on this phone.")
            .setAutoCancel(true)
            .setPriority(androidx.core.app.NotificationCompat.PRIORITY_DEFAULT)
            .build()
        manager.notify(("test_" + channelId).hashCode(), n)
        true
    }.getOrDefault(false)
}
