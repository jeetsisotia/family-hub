import java.io.File

/** Two notices with one number replace each other in the phone's list. Reads the app's sources: every fixed number is used by one notice only, and none lies in the range of the missed calls. */
fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val root = File("app/src/main/java/com/familyhub/app")
    val files = root.walkTopDown().filter { it.extension == "kt" }.associate { it.relativeTo(root).path to it.readText() }
    val posting = files.filterValues { Regex("\\bnotify\\(|startForeground\\(").containsMatchIn(it) || "SUMMARY_ID" in it || "NOTIFICATION_ID" in it }
    val fixed = posting.flatMap { (f, t) -> Regex("const val (\\w*ID)\\s*=\\s*([0-9_]+)\\b").findAll(t).map { Triple(f, it.groupValues[1], it.groupValues[2].replace("_", "").toInt()) } }
    check("the numbers are found: ${fixed.size}", fixed.size >= 14)
    // The step service and the health notice are one notice on purpose.
    val together = setOf("health/StepService.kt", "health/HealthNotification.kt")
    for ((number, uses) in fixed.groupBy { it.third }) check("number $number is used by ${uses.map { "${it.first} ${it.second}" }}", uses.size == 1 || uses.map { it.first }.toSet() == together)
    for ((f, t) in files) check("$f posts with a bare number; give it a named one", !Regex("\\bnotify\\(\\s*[0-9]").containsMatchIn(t))
    val calls = files.getValue("calling/GroupCallManager.kt")
    val first = Regex("FIRST_NOTE = ([0-9_]+)").find(calls)?.groupValues?.get(1)?.replace("_", "")?.toInt()
    check("the range of the missed calls is found", first != null && "FIRST_NOTE + (id and 0xFFFF)" in calls)
    if (first != null) check("no fixed number lies in it", fixed.none { it.third in first..first + 0xFFFF })
    check("a missed call is posted under that range", Regex("notify\\([\\w.]*MissedCalls\\.noteNumber\\(id\\), n\\)").containsMatchIn(files.getValue("work/AlarmScheduler.kt")))
    println("NoteNumbers: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
