import com.familyhub.app.notify.policy.*

// Tests of the notification category policy engine: system and user always win, safety-critical rules, privacy, burst control, no device-model logic.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
val OK = SystemState(sdk = 34, appNotificationsEnabled = true, postPermissionGranted = true, channelExists = true, channelBlocked = false, channelImportance = 4, channelHasSound = true, interruption = Interruption.ALL, categoryAllowedByPriorityDnd = false)
fun sys(f: (SystemState) -> SystemState = { it }) = f(OK)
fun dec(c: Category, s: SystemState = OK, p: UserPrefs = UserPrefs(), minute: Int = 12 * 60, recent: Boolean = false, health: Boolean = false) = NotificationPolicy.decide(c, s, p, minute, recent, health)

fun main() {
    check("defaults: actionable categories alert, routine/ongoing are silent", Category.values().all { dec(it).alert == (if (it.actionable) Alert.SOUND_AND_VIBRATE else Alert.SILENT) })
    check("medicine reminder alerts by default and is private on the lock screen", dec(Category.MEDICINE).let { it.alert == Alert.SOUND_AND_VIBRATE && it.lock == Lock.PRIVATE })
    check("non-sensitive categories show full content; sensitive ones (incl. safety alerts) private unless the user opted in", dec(Category.REMINDER).lock == Lock.FULL && dec(Category.BANK_SMS).lock == Lock.PRIVATE && dec(Category.BANK_SMS, p = UserPrefs(showSensitiveOnLock = true)).lock == Lock.FULL)
    check("step counter / location sharing are silent and ongoing", dec(Category.STEP_PROGRESS).alert == Alert.SILENT && dec(Category.LOCATION_SHARING).alert == Alert.SILENT)
    // system wins
    check("no POST_NOTIFICATIONS permission -> do not post, with a reason", dec(Category.MEDICINE, sys { it.copy(postPermissionGranted = false) }).let { it.alert == Alert.DO_NOT_POST && it.reasons.isNotEmpty() })
    check("app notifications off / channel blocked -> do not post", dec(Category.MEDICINE, sys { it.copy(appNotificationsEnabled = false) }).alert == Alert.DO_NOT_POST && dec(Category.MEDICINE, sys { it.copy(channelBlocked = true, channelImportance = 0) }).alert == Alert.DO_NOT_POST)
    check("channel importance LOW or MIN: silent whatever the app wants (user's system choice kept)", dec(Category.MEDICINE, sys { it.copy(channelImportance = 2) }).alert == Alert.SILENT && dec(Category.SAFETY_ALERT, sys { it.copy(channelImportance = 1) }).alert == Alert.SILENT)
    check("channel with sound removed by the user: vibrate only", dec(Category.CHAT_MESSAGE, sys { it.copy(channelHasSound = false) }).alert == Alert.VIBRATE_ONLY)
    check("channel vibration switched off by the user: sound only; both off: silent", dec(Category.CHAT_MESSAGE, sys { it.copy(channelVibrates = false) }).alert == Alert.SOUND_ONLY && dec(Category.CHAT_MESSAGE, sys { it.copy(channelVibrates = false, channelHasSound = false) }).alert == Alert.SILENT)
    check("system-wide vibration off: never vibrates (sound only), reason given", dec(Category.MEDICINE, sys { it.copy(systemVibrationAllowed = false) }).let { it.alert == Alert.SOUND_ONLY && it.reasons.any { r -> r.contains("vibration") } })
    check("app-level vibration switch per category: sound only; sound switch off: vibrate only; both off: silent but posted", dec(Category.CHAT_MESSAGE, p = UserPrefs(vibrationEnabled = mapOf(Category.CHAT_MESSAGE to false))).alert == Alert.SOUND_ONLY && dec(Category.CHAT_MESSAGE, p = UserPrefs(soundEnabled = mapOf(Category.CHAT_MESSAGE to false))).alert == Alert.VIBRATE_ONLY && dec(Category.CHAT_MESSAGE, p = UserPrefs(soundEnabled = mapOf(Category.CHAT_MESSAGE to false), vibrationEnabled = mapOf(Category.CHAT_MESSAGE to false))).alert == Alert.SILENT)
    check("a user vibration switch can never turn vibration ON for a silent category", dec(Category.STEP_PROGRESS, p = UserPrefs(vibrationEnabled = mapOf(Category.STEP_PROGRESS to true))).alert == Alert.SILENT)
    check("safety privacy: a safety alert whose text carries health/location/emergency-card details is PRIVATE on the lock screen even if the user allowed sensitive details", dec(Category.SAFETY_ALERT, p = UserPrefs(showSensitiveOnLock = true), health = true).lock == Lock.PRIVATE && dec(Category.SAFETY_ALERT, p = UserPrefs(showSensitiveOnLock = true)).lock == Lock.FULL && dec(Category.SAFETY_ALERT).lock == Lock.PRIVATE)
    check("privacy never costs the alert: a private safety alert still sounds and vibrates by default, and is posted even when muted-by-quiet-hours rules do not apply", dec(Category.SAFETY_ALERT, health = true).alert == Alert.SOUND_AND_VIBRATE)
    check("privacy flag applies to every category, and the DO_NOT_POST decisions also carry the private lock", Category.values().all { dec(it, health = true).lock == Lock.PRIVATE } && dec(Category.SAFETY_ALERT, sys { s -> s.copy(channelBlocked = true) }, health = true).lock == Lock.PRIVATE)
    check("DND none/alarms-only: silent for every category INCLUDING safety and calls (never bypassed)", Category.values().all { dec(it, sys { s -> s.copy(interruption = Interruption.NONE) }).alert == Alert.SILENT && dec(it, sys { s -> s.copy(interruption = Interruption.ALARMS_ONLY) }).alert == Alert.SILENT })
    check("DND priority: alerts only when the system lets that category through", dec(Category.INCOMING_CALL, sys { it.copy(interruption = Interruption.PRIORITY, categoryAllowedByPriorityDnd = true) }).alert == Alert.SOUND_AND_VIBRATE && dec(Category.BANK_SMS, sys { it.copy(interruption = Interruption.PRIORITY) }).alert == Alert.SILENT)
    check("silent ringer: still decides sound+vibrate but explains the system may not play it", dec(Category.REMINDER, sys { it.copy(ringerSilentOrVibrate = true) }).let { it.alert == Alert.SOUND_AND_VIBRATE && it.reasons.any { r -> r.contains("silent or vibrate") } })
    // user prefs
    check("user mute makes an actionable alert quiet (still posted, never dropped)", dec(Category.EXPENSE_APPROVAL, p = UserPrefs(muted = setOf(Category.EXPENSE_APPROVAL))).alert == Alert.SILENT)
    check("user can switch sound off for a category: vibrate only; cannot make a silent category loud", dec(Category.CHAT_MESSAGE, p = UserPrefs(soundEnabled = mapOf(Category.CHAT_MESSAGE to false))).alert == Alert.VIBRATE_ONLY && dec(Category.STEP_PROGRESS, p = UserPrefs(soundEnabled = mapOf(Category.STEP_PROGRESS to true))).alert == Alert.SILENT)
    val quiet = UserPrefs(quietStartMin = 22 * 60, quietEndMin = 7 * 60)
    check("quiet hours wrap midnight: 23:00 and 06:59 quiet, 07:00 and 21:59 not", listOf(23 * 60, 6 * 60 + 59).all { dec(Category.REMINDER, p = quiet, minute = it).alert == Alert.SILENT } && listOf(7 * 60, 21 * 60 + 59).all { dec(Category.REMINDER, p = quiet, minute = it).alert == Alert.SOUND_AND_VIBRATE })
    check("quiet hours never silence safety-critical alerts or calls (still subject to DND)", dec(Category.SAFETY_ALERT, p = quiet, minute = 23 * 60).alert == Alert.SOUND_AND_VIBRATE && dec(Category.INCOMING_CALL, p = quiet, minute = 23 * 60).alert == Alert.SOUND_AND_VIBRATE)
    check("equal or missing quiet bounds mean no quiet hours", !NotificationPolicy.inQuiet(100, 60, 60) && !NotificationPolicy.inQuiet(100, null, 500))
    // burst
    check("burst control: a second similar alert right after one is quiet, except safety-critical", dec(Category.BANK_SMS, recent = true).alert == Alert.SILENT && dec(Category.SAFETY_ALERT, recent = true).alert == Alert.SOUND_AND_VIBRATE)
    // explanation / handoff
    check("system-caused quietness offers the system-settings handoff; app-caused quietness does not", NotificationPolicy.needsSystemSettingsHandoff(dec(Category.MEDICINE, sys { it.copy(channelImportance = 2) })) && !NotificationPolicy.needsSystemSettingsHandoff(dec(Category.MEDICINE, p = UserPrefs(muted = setOf(Category.MEDICINE)))))
    check("every quieter-than-default result carries at least one reason", Category.values().all { c -> listOf(sys { it.copy(channelImportance = 2) }, sys { it.copy(interruption = Interruption.NONE) }).all { s -> val x = dec(c, s); x.alert == defaultAlert0(c) || x.reasons.isNotEmpty() } })
    check("API 26..36 behave the same (capability inputs only, no model or manufacturer input exists)", (26..36).all { api -> dec(Category.MEDICINE, sys { it.copy(sdk = api) }) == dec(Category.MEDICINE) })
    check("monotonic: no combination of system/user inputs is ever LOUDER than the default", run {
        var okAll = true
        for (c in Category.values()) for (imp in 0..4) for (sound in listOf(true, false)) for (i in Interruption.values()) for (m in listOf(true, false)) for (rec in listOf(true, false)) for (vibOn in listOf(true, false)) {
            val d = dec(c, sys { it.copy(channelImportance = imp, channelHasSound = sound, channelVibrates = vibOn, interruption = i, channelBlocked = imp == 0) }, UserPrefs(muted = if (m) setOf(c) else emptySet()), recent = rec)
            val hasSound = { a: Alert -> a == Alert.SOUND_AND_VIBRATE || a == Alert.SOUND_ONLY }; val hasVib = { a: Alert -> a == Alert.SOUND_AND_VIBRATE || a == Alert.VIBRATE_ONLY }
            val def = NotificationPolicy.defaultAlert(c)
            if ((hasSound(d.alert) && !hasSound(def)) || (hasVib(d.alert) && !hasVib(def))) okAll = false
        }
        okAll })
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures"); if (failures > 0) System.exit(1)
}
fun defaultAlert0(c: Category) = NotificationPolicy.defaultAlert(c)
