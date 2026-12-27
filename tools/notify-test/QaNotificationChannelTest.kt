import java.io.File

// QA source-level audit of notification channels / sound policy (owner roadmap 2.1/A02, user-reported "notification without tone"). Source evidence only: NO device
// evidence; the reported defect is NOT reproduced and its cause is UNCONFIRMED. Run from the repo root. QA_STRICT_NOTIF=1 turns findings into failures.
var failures = 0; var findings = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun finding(id: String, ok: Boolean, text: String) { if (ok) println("PASS $id") else { println("FINDING $id $text"); findings++; if (System.getenv("QA_STRICT_NOTIF") == "1") failures++ } }

fun main() {
    val root = File("app/src/main/java/com/familyhub/app")
    val files = root.walkTopDown().filter { it.extension == "kt" }.toList()
    val sched = File(root, "work/AlarmScheduler.kt").readText()
    val chanDef = Regex("NotificationChannel\\(\\s*(CH_\\w+),[^,]+,\\s*NotificationManager\\.(IMPORTANCE_\\w+)").findAll(sched).associate { it.groupValues[1] to it.groupValues[2] }
    check("ten app channels are defined in one place (Notifier.ensureChannels)", chanDef.size == 10, chanDef.keys)
    check("actionable channels are HIGH/DEFAULT (alert by default); routine ones LOW/MIN", chanDef["CH_TIMED"] == "IMPORTANCE_HIGH" && chanDef["CH_SAFETY"] == "IMPORTANCE_HIGH" && chanDef["CH_RING"] == "IMPORTANCE_HIGH" && chanDef["CH_ACTIVITY"] == "IMPORTANCE_DEFAULT" && chanDef["CH_STEPS"] == "IMPORTANCE_MIN" && chanDef["CH_LOCATION"] == "IMPORTANCE_LOW" && chanDef["CH_WORKOUT"] == "IMPORTANCE_LOW")
    // channels are not created at application start
    val app = File(root, "FamilyHubApplication.kt").readText() + File(root, "MainActivity.kt").readText()
    println("INFO channels are created lazily by each posting path, not at app start (Application/MainActivity call ensureChannels: ${app.contains("ensureChannels")}); acceptable while every poster ensures them (N-CH-2)")
    // every file that posts to a Notifier channel must ensure channels itself
    val posters = files.filter { Regex("NotificationCompat\\.Builder\\([^,]+,\\s*(if \\([^)]*\\) )?Notifier\\.CH_").containsMatchIn(it.readText()) && it.name != "AlarmScheduler.kt" && it.name != "DebugFixtures.kt" }
    val missing = posters.filter { !it.readText().contains("ensureChannels") }.map { it.name }
    finding("N-CH-2", missing.isEmpty(), "files that post to a Notifier channel without creating it first (a notification to a missing channel is dropped on API 26+, not shown silently): $missing")
    // quiet/silent usage is only on routine paths
    val silent = files.filter { Regex("setSilent\\(true\\)").containsMatchIn(it.readText()) }.map { it.name }
    check("setSilent(true) only on the ongoing step-counter notification", silent == listOf("HealthNotification.kt"), silent)
    // explicit sound policy
    val explicitSound = files.any { Regex("setSound\\(|setDefaults\\(|DEFAULT_SOUND").containsMatchIn(it.readText()) }
    finding("N-CH-3", explicitSound, "no channel declares an explicit sound/vibration/audio-attributes policy: tone relies on the platform default for the importance level, so there is no category policy (medicine, chat message, call, expense/approval, safety) and no diagnostic / channel-settings handoff (roadmap 2.1/2.5.8)")
    val diag = files.any { Regex("ACTION_CHANNEL_NOTIFICATION_SETTINGS|areNotificationsEnabled|getNotificationChannel\\(").containsMatchIn(it.readText()) }
    finding("N-CH-4", diag, "no code inspects the effective channel (importance, sound, DND/blocked) or opens the system channel settings, so a user-muted channel cannot be diagnosed in-app")
    val sms = File(root, "money/SmsAuto.kt").readText()
    check("bank-SMS alerts are made silent only inside the user's own quiet hours", sms.contains(".setSilent(quietNow)"))
    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures"); if (failures > 0) System.exit(1)
}
