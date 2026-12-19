// QA-owned, independent of Primary's MedicineHistoryTest. Random edit / pause / resume sequences against an oracle: the schedule in force on a day is the
// last edit made on or before that day. Candidate Build 368 (MedicineModel.historyAfterChange / scheduleOn / dueOnThen). Synthetic data only.
// Build: kotlinc InventoryEngine.kt MedicineSchedule.kt LegacyMigration.kt TimeText.kt DoseRules.kt MedicineModel.kt QaMedicineScheduleHistoryTest.kt
import com.familyhub.app.health.MedicineModel
import java.time.LocalDate
import java.time.ZoneId

private var fails = 0; private var n = 0; private var findings = 0
private fun check(name: String, ok: Boolean, d: String = "") { n++; if (!ok) { fails++; println("FAIL $name $d") } }
private fun finding(name: String, d: String) { findings++; println("FINDING $name: $d") }
private var seed = 20261219L
private fun rnd(b: Int): Int { seed = (seed * 6364136223846793005L + 1442695040888963407L); return ((seed ushr 33) % b).toInt() }
private val TIMES = listOf("06:00", "08:00", "09:30", "13:00", "21:00", "08:00,20:00", "07:00,14:00,22:00")

fun main() {
    val zone = ZoneId.systemDefault()
    val d0 = LocalDate.of(2026, 10, 1)
    for (iter in 1..600) {
        var doc: Map<String, Any?> = mapOf("type" to "medicine", "title" to "QA", "unit" to "tablet", "times" to TIMES[rnd(TIMES.size)], "status" to "Active",
            "frequency" to "Every day", "startMillis" to d0.minusDays(5).atStartOfDay(zone).toInstant().toEpochMilli())
        // oracle: list of (effective-from day, snapshot of times/status)
        val oracle = ArrayList<Triple<LocalDate, String, String>>(); oracle.add(Triple(LocalDate.MIN, doc["times"] as String, "Active"))
        var day = d0
        repeat(1 + rnd(6)) {
            day = day.plusDays(1L + rnd(6))
            val new = HashMap(doc)
            when (rnd(3)) { 0 -> new["times"] = TIMES[rnd(TIMES.size)]; 1 -> new["status"] = if (doc["status"] == "Active") "Paused" else "Active"; else -> { new["times"] = TIMES[rnd(TIMES.size)]; new["status"] = "Active" } }
            if (MedicineModel.scheduleChanged(doc, new)) {
                new[MedicineModel.HISTORY] = MedicineModel.historyAfterChange(doc, new, day)
                oracle.add(Triple(day, new["times"] as String, new["status"] as String))
            } else { new[MedicineModel.HISTORY] = doc[MedicineModel.HISTORY] }
            if (new[MedicineModel.HISTORY] == null) new.remove(MedicineModel.HISTORY)
            doc = new
        }
        for (k in -3..45) {
            val date = d0.plusDays(k.toLong())
            val want = oracle.last { it.first <= date }
            val rows = MedicineModel.dueOnThen(doc, zone, date).map { "%02d:%02d".format(it.time.hour, it.time.minute) }.sorted()
            val expect = if (want.third == "Active") want.second.split(",").sorted() else emptyList()
            check("day $date judged by the schedule in force (iter $iter)", rows == expect, "got=$rows want=$expect")
        }
        // every history snapshot holds the full field set, so a merge-save can never leave a stale key behind
        (doc[MedicineModel.HISTORY] as? Map<*, *>)?.values?.forEach { v ->
            val m = v as Map<*, *>
            check("snapshot is complete", listOf("times", "doseQty", "doseFood", "food", "frequency", "status", "startMillis").all { it in m.keys }, "$m")
        }
    }
    // legacy record with an old scheduleFrom cut-off and no history: days before it are unknown (not counted), days from it use the saved schedule
    val from = LocalDate.of(2026, 11, 10)
    val legacy = mapOf<String, Any?>("type" to "medicine", "title" to "L", "unit" to "tablet", "times" to "08:00", "status" to "Active", "frequency" to "Every day",
        "scheduleFrom" to from.atStartOfDay(zone).toInstant().toEpochMilli())
    check("legacy: day before the cut-off is not counted", MedicineModel.dueOnThen(legacy, zone, from.minusDays(1)).isEmpty())
    check("legacy: cut-off day counts", MedicineModel.dueOnThen(legacy, zone, from).size == 1)
    // a record with no history and no cut-off behaves exactly as before
    val plain = legacy - "scheduleFrom"
    check("plain: unchanged behaviour", MedicineModel.dueOnThen(plain, zone, from.minusDays(30)).size == 1)
    // clock moved back (device date set earlier than an existing entry): the older entry must not rewrite later days
    val a = mapOf<String, Any?>("type" to "medicine", "title" to "C", "unit" to "tablet", "times" to "08:00", "status" to "Active", "frequency" to "Every day")
    val b = HashMap(a).apply { put("times", "09:00") }; b[MedicineModel.HISTORY] = MedicineModel.historyAfterChange(a, b, LocalDate.of(2026, 12, 10))
    val c = HashMap(b).apply { put("times", "10:00") }; c[MedicineModel.HISTORY] = MedicineModel.historyAfterChange(b, c, LocalDate.of(2026, 12, 5))
    val d10 = MedicineModel.dueOnThen(c, zone, LocalDate.of(2026, 12, 12)).map { it.time.hour }
    if (d10 != listOf(9)) finding("H11d", "an edit saved while the device date is earlier than a previous edit changes how a later, already-recorded day is judged: 12 Dec is judged at $d10 (the 10 Dec schedule was 09:00)")
    println(if (fails == 0) "ALL PASSED ($n checks, $findings finding(s))" else "FAILED $fails of $n")
    if (fails != 0) kotlin.system.exitProcess(1)
}
