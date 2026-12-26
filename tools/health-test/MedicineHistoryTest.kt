import com.familyhub.app.health.HealthMath
import com.familyhub.app.health.MedicineModel
import java.time.LocalDate
import java.time.ZoneId
import java.util.Calendar

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean) { n++; if (ok) println("PASS $name") else { fails++; println("FAIL $name") } }

/** H11b/H11c: past adherence is judged by the schedule in force on each day, through edits and pauses. */
fun main() {
    val zone = ZoneId.systemDefault()
    val today = LocalDate.of(2026, 12, 18)
    val cal = Calendar.getInstance().apply { set(2026, Calendar.DECEMBER, 18, 22, 0, 0); set(Calendar.MILLISECOND, 0) }
    val now = cal.timeInMillis
    fun slot(daysAgo: Int, h: Int, m: Int): String { val c = Calendar.getInstance().apply { timeInMillis = now; add(Calendar.DAY_OF_MONTH, -daysAgo) }; return HealthMath.slot(c.timeInMillis, h, m) }
    fun startMs(daysAgo: Int): Long = Calendar.getInstance().apply { timeInMillis = now; add(Calendar.DAY_OF_MONTH, -daysAgo); set(Calendar.HOUR_OF_DAY, 12) }.timeInMillis

    fun plan(doc: Map<String, Any?>, taken: Set<String>) = HealthMath.MedPlan(
        times = emptyList(), start = null, end = null, taken = taken, skipped = emptySet(),
        timesOn = { y, mo, d -> MedicineModel.adherenceTimesOn(doc, zone, LocalDate.of(y, mo, d), now) })
    fun adherence(doc: Map<String, Any?>, taken: Set<String>) = HealthMath.adherence(listOf(plan(doc, taken)), now, 4)

    val takenAt8 = (1..3).map { slot(it, 8, 0) }.toSet()
    val original = mapOf<String, Any?>("title" to "Syrup", "unit" to "mL", "times" to "08:00", "doseQty" to "5", "status" to "Active", "frequency" to "Every day", "createdAtMillis" to startMs(10))
    val before = adherence(original, takenAt8)
    check("baseline: 3 past days taken at 08:00, today's 08:00 not marked", before.taken == 3 && before.scheduled == 4)

    // H11b: move 08:00 to 09:00 today
    val moved = HashMap(original).apply { put("times", "09:00") }
    check("a time change is a schedule change", MedicineModel.scheduleChanged(original, moved))
    moved[MedicineModel.HISTORY] = MedicineModel.historyAfterChange(original, moved, today)
    val after = adherence(moved, takenAt8)
    check("H11b: after moving 08:00 to 09:00 the earlier 3 of 3 doses are still counted (not excluded, not re-judged)", after.taken == 3 && after.scheduled == before.scheduled)
    check("H11b: today is judged by the new time (09:00 has passed and is not marked)", MedicineModel.dueOnThen(moved, zone, today).map { it.time.hour } == listOf(9))
    check("H11b: yesterday is still judged by 08:00", MedicineModel.dueOnThen(moved, zone, today.minusDays(1)).map { it.time.hour } == listOf(8))

    // H11c: pause today, resume two days later
    val paused = HashMap(original).apply { put("status", "Paused") }
    paused[MedicineModel.HISTORY] = MedicineModel.historyAfterChange(original, paused, today.minusDays(0))
    val pausedAdh = adherence(paused, takenAt8)
    check("H11c: pausing keeps the earlier 3 of 3 taken doses; no dose is due while paused", pausedAdh.taken == 3 && pausedAdh.scheduled == 3 && MedicineModel.dueOnThen(paused, zone, today).isEmpty())
    val resumed = HashMap(paused).apply { put("status", "Active") }
    resumed[MedicineModel.HISTORY] = MedicineModel.historyAfterChange(paused, resumed, today.plusDays(2))
    check("H11c: after resuming, the paused days stay empty and the earlier days stay counted",
        MedicineModel.dueOnThen(resumed, zone, today.plusDays(1)).isEmpty() && MedicineModel.dueOnThen(resumed, zone, today.plusDays(2)).size == 1 && adherence(resumed, takenAt8).taken == 3)

    // several edits keep every era
    val third = HashMap(moved).apply { put("times", "08:00, 20:00"); put("doseQty", "5, 5") }
    third[MedicineModel.HISTORY] = MedicineModel.historyAfterChange(moved, third, today.plusDays(1))
    check("three eras: 08:00 then 09:00 then 08:00 and 20:00", MedicineModel.dueOnThen(third, zone, today.minusDays(2)).map { it.time.hour } == listOf(8)
        && MedicineModel.dueOnThen(third, zone, today).map { it.time.hour } == listOf(9) && MedicineModel.dueOnThen(third, zone, today.plusDays(1)).map { it.time.hour } == listOf(8, 20))
    check("the history keeps one snapshot per change plus the starting schedule", (third[MedicineModel.HISTORY] as Map<*, *>).size == 3)

    // a quantity or food change that changes nothing in the rows is not a schedule change; a note edit is not
    check("editing only the title is not a schedule change", !MedicineModel.scheduleChanged(original, HashMap(original).apply { put("title", "Syrup B") }))

    // older records
    check("a record with no history behaves as before", MedicineModel.dueOnThen(original, zone, today.minusDays(5)).size == 1)
    val legacyCut = HashMap(original).apply { put("scheduleFrom", startMs(1)) }
    check("an older record with only the old cut-off still excludes the days before it (unknown, never guessed)", MedicineModel.dueOnThen(legacyCut, zone, today.minusDays(3)).isEmpty() && MedicineModel.dueOnThen(legacyCut, zone, today).size == 1)
    val legacyChanged = HashMap(legacyCut).apply { put("times", "10:00") }
    legacyChanged[MedicineModel.HISTORY] = MedicineModel.historyAfterChange(legacyCut, legacyChanged, today)
    check("an older record's first tracked change does not invent a base schedule", (legacyChanged[MedicineModel.HISTORY] as Map<*, *>).size == 1 && MedicineModel.dueOnThen(legacyChanged, zone, today.minusDays(2)).isEmpty())

    // a start date inside the snapshot, every other day anchored
    val alt = mapOf<String, Any?>("unit" to "tablet", "times" to "08:00", "frequency" to "Every other day", "status" to "Active", "startMillis" to startMs(10))
    val altNew = HashMap(alt).apply { put("times", "09:00") }
    altNew[MedicineModel.HISTORY] = MedicineModel.historyAfterChange(alt, altNew, today)
    check("every-other-day keeps its anchor in the old era", MedicineModel.dueOnThen(altNew, zone, today.minusDays(2)).size == MedicineModel.dueOnThen(alt, zone, today.minusDays(2)).size)

    // H11d: a course date edit must not reclassify earlier adherence or invent missed doses.
    val course = HashMap(original).apply { put("startMillis", startMs(10)); put("endMillis", startMs(0)) }
    fun change(old: Map<String, Any?>, new: MutableMap<String, Any?>): Map<String, Any?> {
        check("course change is detected", MedicineModel.scheduleChanged(old, new))
        new[MedicineModel.HISTORY] = MedicineModel.historyAfterChange(old, new, today)
        return new
    }
    val shortened = change(course, HashMap(course).apply { put("endMillis", startMs(4)) })
    val shortenedAdh = adherence(shortened, takenAt8)
    check("shortening course today retains the earlier 3/3 taken doses", shortenedAdh.scheduled == 3 && shortenedAdh.taken == 3)
    check("old row remains due yesterday, new course is finished today", MedicineModel.dueOnThen(shortened, zone, today.minusDays(1)).size == 1 && MedicineModel.dueOnThen(shortened, zone, today).isEmpty())
    val restarted = change(course, HashMap(course).apply { put("startMillis", startMs(0)) })
    check("changing only start date retains past doses", adherence(restarted, takenAt8) == before)
    val ended = HashMap(course).apply { put("endMillis", startMs(2)) }
    val extended = change(ended, HashMap(ended).apply { remove("endMillis") })
    val extendedAdh = adherence(extended, takenAt8)
    check("clearing end date does not invent a missed dose on the previously ended day", extendedAdh.scheduled == 3 && extendedAdh.taken == 2)
    val explicitlyCleared = change(ended, HashMap(ended).apply { put("endMillis", null) })
    check("form's explicit null end date has the same historical result", adherence(explicitlyCleared, takenAt8) == extendedAdh)
    val ongoing = HashMap(course).apply { put("endMillis", null) }
    val futureStart = change(ongoing, HashMap(ongoing).apply { put("startMillis", startMs(-1)) })
    check("moving start to tomorrow retains earlier doses but not today's", adherence(futureStart, takenAt8) == shortenedAdh && MedicineModel.dueOnThen(futureStart, zone, today.plusDays(1)).size == 1)
    val lateStart = HashMap(ongoing).apply { put("startMillis", startMs(2)) }
    val clearedStart = change(lateStart, HashMap(lateStart).apply { put("startMillis", null) })
    check("clearing start date does not create missed doses before the old start", adherence(clearedStart, takenAt8) == extendedAdh)
    val converted = change(course, HashMap(course).apply { put("unit", "L"); put("doseQty", "0.005") })
    check("unit and quantity retain the historical interpretation", MedicineModel.scheduleOn(converted, today.minusDays(1), zone)?.let { MedicineModel.unit(it) == "mL" && MedicineModel.rows(it).single().qty?.compareTo(java.math.BigDecimal("5")) == 0 } == true)
    check("unit-only change is detected", MedicineModel.scheduleChanged(course, HashMap(course).apply { put("unit", "dose") }))
    val newNoStart = HashMap(original).apply { put("createdAtMillis", startMs(2)); put("startMillis", null) }
    check("new ongoing medicine without start date counts only from known creation", adherence(newNoStart, takenAt8) == extendedAdh)
    val sourceDir = listOf(java.io.File("app/src/main/java/com/familyhub/app"), java.io.File("../../app/src/main/java/com/familyhub/app")).firstOrNull { it.isDirectory }
    check("Android form records creation time for new medicines", sourceDir?.let { java.io.File(it, "ui/modules/ModuleScreen.kt").readText().contains("if (def.autoCreatedAt || tv == \"medicine\") data[\"createdAtMillis\"]") } == true)
    val unknownCreation = HashMap(original).apply { remove("createdAtMillis") }
    check("without start or creation unknown earlier days are not counted", adherence(unknownCreation, takenAt8).scheduled == 1)
    val legacySnapshot = MedicineModel.snapshot(course).filterKeys { it != "endMillis" && it != "unit" }
    val olderHistory = HashMap(course).apply { put(MedicineModel.HISTORY, mapOf("0000-00-00" to legacySnapshot)) }
    val legacyEdited = change(olderHistory, HashMap(olderHistory).apply { put("endMillis", startMs(4)); put("unit", "dose") })
    check("legacy snapshot's currently known course/unit is frozen before new edit", MedicineModel.scheduleOn(legacyEdited, today.minusDays(1), zone)?.let { it["endMillis"] == course["endMillis"] && MedicineModel.unit(it) == "mL" } == true)
    check("source legacy snapshot not mutated", !legacySnapshot.containsKey("endMillis") && !legacySnapshot.containsKey("unit"))

    // A medicine saved by an earlier version, opened in the form (which fills in the defaults) and saved untouched, is not a schedule change.
    val oldMed = mapOf<String, Any?>("title" to "Old", "times" to "08:00", "startMillis" to startMs(10))
    val resaved = oldMed + mapOf("unit" to MedicineModel.unit(oldMed), "frequency" to MedicineModel.frequency(oldMed), "status" to MedicineModel.status(oldMed), "endMillis" to null, "expiry" to "")
    check("older medicine re-saved untouched keeps its schedule and gets no history", !MedicineModel.scheduleChanged(oldMed, resaved))
    check("adding only a pack expiry is not a schedule change", !MedicineModel.scheduleChanged(oldMed, resaved + ("expiry" to "08/2027")))

    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILURES: $fails")
    if (fails > 0) System.exit(1)
}
