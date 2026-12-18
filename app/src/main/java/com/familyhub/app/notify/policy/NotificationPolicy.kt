package com.familyhub.app.notify.policy

// Notification CATEGORY POLICY engine (QA-developed, isolated: pure Kotlin, no Android/Firebase). It DECIDES how an alert should be presented from plain inputs
// that the caller reads from the system; it never changes system settings, never recreates channels to override user choices, never bypasses DND/mute/volume.
// Not wired: integration into Notifier / workers / settings screen belongs to the release owner (roadmap 2.1/A02, 2.5.8).
//
// Principles: (1) the SYSTEM and the USER win: blocked app/channel, importance <= LOW, DND, user mute and quiet hours can only make an alert quieter, never louder;
// (2) actionable categories alert by default (sound + vibration), routine/ongoing ones are silent; (3) lock-screen content is private by default for health, money
// and messages; (4) no device-model logic: only capability inputs (API level, channel state) are used; (5) the result carries plain-language reasons so the app
// can explain "why was this silent" without guessing.
enum class Category(val actionable: Boolean, val sensitive: Boolean, val ongoing: Boolean, val safetyCritical: Boolean = false) {
    MEDICINE(true, true, false), SAFETY_ALERT(true, true, false, true), INCOMING_CALL(true, false, false, true), MISSED_CALL(true, false, false),
    CHAT_MESSAGE(true, true, false), CHAT_MENTION(true, true, false), EXPENSE_APPROVAL(true, true, false), BANK_SMS(true, true, false),
    REMINDER(true, false, false), BILL_DUE(true, true, false), ACTIVITY_DIGEST(false, false, false), STEP_PROGRESS(false, false, true), LOCATION_SHARING(false, true, true)
}

enum class Interruption { ALL, PRIORITY, ALARMS_ONLY, NONE }   // the system Do Not Disturb filter, as read by the caller (ALL = DND off)

data class SystemState(
    val sdk: Int,
    val appNotificationsEnabled: Boolean,        // NotificationManagerCompat.areNotificationsEnabled()
    val postPermissionGranted: Boolean,          // POST_NOTIFICATIONS on API 33+, true below
    val channelExists: Boolean,
    val channelBlocked: Boolean,                 // importance == NONE
    val channelImportance: Int,                  // 0 none,1 min,2 low,3 default,4 high (NotificationManager.IMPORTANCE_*)
    val channelHasSound: Boolean,                // channel sound != null (user may have set "silent")
    val channelVibrates: Boolean = true,         // channel vibration enabled (the user can switch it off per channel)
    val systemVibrationAllowed: Boolean = true,  // device-level vibration/haptics allowed (read by the caller; false = the system will not vibrate)
    val interruption: Interruption,
    val categoryAllowedByPriorityDnd: Boolean,   // does the system let this kind through in "priority only" (e.g. calls/messages/reminders as the user configured)
    val ringerSilentOrVibrate: Boolean = false,  // phone is on silent/vibrate (the system still decides)
)

data class UserPrefs(
    val muted: Set<Category> = emptySet(),
    val quietStartMin: Int? = null, val quietEndMin: Int? = null,   // minutes after midnight, local; null = none; may wrap midnight
    val showSensitiveOnLock: Boolean = false,
    val soundEnabled: Map<Category, Boolean> = emptyMap(),          // user override of the default (only ever to quieter or to the default)
    val vibrationEnabled: Map<Category, Boolean> = emptyMap(),      // same for vibration
)

enum class Alert { SOUND_AND_VIBRATE, SOUND_ONLY, VIBRATE_ONLY, SILENT, DO_NOT_POST }
enum class Lock { FULL, PRIVATE }
data class Decision(val alert: Alert, val lock: Lock, val reasons: List<String>)

object NotificationPolicy {
    fun inQuiet(minuteOfDay: Int, start: Int?, end: Int?): Boolean {
        if (start == null || end == null || start == end) return false
        return if (start < end) minuteOfDay in start until end else minuteOfDay >= start || minuteOfDay < end
    }

    /** Default alert for a category before any system/user limit. */
    fun defaultAlert(c: Category) = if (c.actionable) Alert.SOUND_AND_VIBRATE else Alert.SILENT

    /**
     * [payloadHasHealthOrLocation]: the notification text would contain health, emergency-card, medicine or location details. Then the lock screen is ALWAYS the
     * generic private version, even if the person allowed sensitive details on the lock screen for ordinary alerts: safety information is never shown on a locked
     * screen by this policy (the alert still sounds/vibrates; only its content is generic).
     */
    fun decide(c: Category, sys: SystemState, prefs: UserPrefs, minuteOfDay: Int, sameCategoryAlertedRecently: Boolean = false, payloadHasHealthOrLocation: Boolean = false): Decision {
        val why = ArrayList<String>()
        val lock = if (payloadHasHealthOrLocation || (c.sensitive && !prefs.showSensitiveOnLock)) Lock.PRIVATE else Lock.FULL
        if (!sys.postPermissionGranted) return Decision(Alert.DO_NOT_POST, lock, listOf("notification permission is not granted: the app cannot show alerts; ask the person to allow it in system settings"))
        if (!sys.appNotificationsEnabled) return Decision(Alert.DO_NOT_POST, lock, listOf("notifications for this app are turned off in system settings"))
        if (sys.channelExists && sys.channelBlocked) return Decision(Alert.DO_NOT_POST, lock, listOf("this notification category is turned off in system settings"))
        var sound = c.actionable; var vibe = c.actionable
        fun quiet(reason: String) { if (sound || vibe) why.add(reason); sound = false; vibe = false }
        if (c in prefs.muted) quiet("you muted this category in the app")
        if (prefs.soundEnabled[c] == false && sound) { sound = false; why.add("sound is switched off for this category in the app") }
        if (prefs.vibrationEnabled[c] == false && vibe) { vibe = false; why.add("vibration is switched off for this category in the app") }
        if (inQuiet(minuteOfDay, prefs.quietStartMin, prefs.quietEndMin) && !c.safetyCritical) quiet("inside your quiet hours")
        if (sys.channelExists) {
            if (sys.channelImportance <= 2) quiet("the system category setting is low importance (no sound or vibration)")
            else {
                if (!sys.channelHasSound && sound) { sound = false; why.add("the system category setting has no sound") }
                if (!sys.channelVibrates && vibe) { vibe = false; why.add("the system category setting has vibration off") }
            }
        }
        if (!sys.systemVibrationAllowed && vibe) { vibe = false; why.add("vibration is turned off in the phone's system settings") }
        when (sys.interruption) {
            Interruption.NONE, Interruption.ALARMS_ONLY -> quiet("Do Not Disturb is on (the app never bypasses it)")
            Interruption.PRIORITY -> if (!sys.categoryAllowedByPriorityDnd) quiet("Do Not Disturb allows only priority interruptions and this is not one of them")
            Interruption.ALL -> {}
        }
        if (sys.ringerSilentOrVibrate && sound) why.add("the phone is on silent or vibrate: the system may not play the sound")
        if (sameCategoryAlertedRecently && !c.safetyCritical) quiet("a similar alert just sounded; this one is shown quietly to avoid a burst of tones")
        val alert = when { sound && vibe -> Alert.SOUND_AND_VIBRATE; sound -> Alert.SOUND_ONLY; vibe -> Alert.VIBRATE_ONLY; else -> Alert.SILENT }
        if (why.isEmpty() && alert == Alert.SOUND_AND_VIBRATE) why.add("default for an actionable alert")
        return Decision(alert, lock, why)
    }

    /** Whether the app may EXPLAIN settings only (never change them): true when a quieter-than-default outcome came from the system. */
    fun needsSystemSettingsHandoff(d: Decision) = d.reasons.any { it.contains("system") }
}
