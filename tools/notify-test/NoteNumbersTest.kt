import java.io.File

/** Two notices with one number replace each other in the phone's list. Reads the app's sources: every fixed number is used by one notice only, and
 * none lies in a range from which numbers are worked out. A number that is worked out in a way this test does not know fails it, so a new range cannot slip in unseen. */
fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val root = File("app/src/main/java/com/familyhub/app")
    val files = root.walkTopDown().filter { it.extension == "kt" }.associate { it.relativeTo(root).path to it.readText() }
    val posting = files.filterValues { Regex("\\bnotify\\(|startForeground\\(").containsMatchIn(it) || "SUMMARY_ID" in it || "NOTIFICATION_ID" in it }
    /** What stands between the brackets, split at the commas of the outer level. */
    fun arguments(t: String, open: Int): List<String> {
        val out = ArrayList<String>(); var depth = 0; var from = open + 1; var quoted = false
        for (i in open until minOf(t.length, open + 4000)) when {
            t[i] == '"' && t[i - 1] != '\\' -> quoted = !quoted
            quoted -> Unit
            t[i] in "([{" -> depth++
            t[i] in ")]}" -> { depth--; if (depth == 0) { out += t.substring(from, i).trim(); return out } }
            t[i] == ',' && depth == 1 -> { out += t.substring(from, i).trim(); from = i + 1 }
        }
        return out
    }
    // SafetyNotify.show(ctx, number, ...) posts as well.
    val shown = files.flatMap { (f, t) -> Regex("SafetyNotify\\.show\\(").findAll(t).map { f to arguments(t, it.range.last).getOrElse(1) { "" } } }
    val fixed = shown.mapNotNull { (f, a) -> a.toIntOrNull()?.let { Triple(f, "SafetyNotify.show", it) } } + posting.flatMap { (f, t) -> Regex("const val (\\w*ID)\\s*=\\s*([0-9_]+)\\b").findAll(t).map { Triple(f, it.groupValues[1], it.groupValues[2].replace("_", "").toInt()) } }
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
    // Numbers that are worked out. Ringing: one number for a call and one for a group call.
    val ring = fixed.single { it.second == "RING_ID" }.third
    check("nothing else lies beside the two ringing numbers", fixed.none { it.third in ring + 1..ring + 9 } && files.values.flatMap { Regex("slot = (\\d+)").findAll(it).map { m -> m.groupValues[1].toInt() }.toList() }.all { it in 0..9 })
    val posts = files.flatMap { (f, t) -> Regex("(?:(?<=NotificationManager\\)|\\bnm|manager|from\\((?:ctx|this|context)\\)|::class\\.java\\)\\?)\\.notify|(?<!\\.)\\bstartForeground)\\(").findAll(t).mapNotNull { m ->
        val a = arguments(t, m.range.last); if (a.size < 2) null else f to (if (m.value.startsWith("startForeground") || a.size == 2) a[0] else a[1]) } }
    check("the places that post are found: ${posts.size}", posts.size >= 15)
    val name = Regex("(?:reader\\.)?\\w*ID|H2_CODE"); val handedOn = setOf("id", "code", "entry.id")
    val spread = Regex("\\([^()]*(?:\\([^()]*\\))?[^()]*\\)\\.hashCode\\(\\)")   // a whole hash: spread over four billion numbers
    for ((f, a) in posts + shown.filter { it.second.toIntOrNull() == null }) check("$f works out a number in a way that is not known here: $a",
        name.matches(a) || a in handedOn || spread.matches(a) || a == "0" || a == "RING_ID + slot" || a.endsWith("MissedCalls.noteNumber(id)"))
    // A cut hash is a small range. Only the missed calls may use one, and their old range may only be cleared.
    for ((f, t) in files) for (l in t.lines().filter { Regex("\\b(and|%) 0?x?[0-9A-F]+\\)").containsMatchIn(it) && Regex("notify\\(|cancel\\(|[nN]ote\\w*\\(id").containsMatchIn(it) })
        check("$f: a small range for notices: ${l.trim()}", f == "calling/GroupCallManager.kt" && (".cancel(4400 + (" in l || "FIRST_NOTE + (" in l))
    println("NoteNumbers: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
