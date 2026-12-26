import com.familyhub.app.health.AsNeeded
import com.familyhub.app.health.HealthDay
import com.familyhub.app.health.HealthMath
import com.familyhub.app.health.MedicineModel
import java.time.LocalDate
import java.time.ZoneId

// Everything one person recorded on one day. Synthetic records only. Run line: see unit-tests.yml.
/** Dotted field names written into a copy of the record, as the database does. */
private object AsNeededTestApply {
    fun apply(doc: Map<String, Any?>, u: Map<String, Any?>): Map<String, Any?> = HashMap(doc).also { d ->
        for ((k, v) in u) if ('.' in k) d[k.substringBefore('.')] = ((d[k.substringBefore('.')] as? Map<*, *>).orEmpty().entries.associate { it.key as String to it.value }) + (k.substringAfter('.') to v) else d[k] = v
    }
}
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; println("FAIL $what") } }
private val zone = ZoneId.of("Asia/Kolkata")
private fun ms(d: String, h: Int = 12, min: Int = 0, z: ZoneId = zone) = LocalDate.parse(d).atTime(h, min).atZone(z).toInstant().toEpochMilli()
private fun rec(vararg p: Pair<String, Any?>) = mapOf<String, Any?>("_private" to true, "createdByUid" to "me") + p
private val mine = { r: Map<String, Any?> -> HealthMath.isPersonalMeasurement(r, "me", "Asha", listOf("Ravi")) }
private fun day(records: List<Map<String, Any?>>, d: String = "2026-12-20", now: Long = ms("2026-12-26"), z: ZoneId = zone) = HealthDay.build(records, LocalDate.parse(d), z, now, mine)
private fun lines(records: List<Map<String, Any?>>, d: String = "2026-12-20", now: Long = ms("2026-12-26"), z: ZoneId = zone) = day(records, d, now, z).sections.flatMap { s -> s.lines.map { "${s.title} | $it" } }

fun main() {
    val med = rec("type" to "medicine", "title" to "Tablet A", "times" to "20:00, 08:00", "startMillis" to ms("2026-12-01"),
        "taken" to mapOf("20261220_0800" to true, "20261221_0800" to true), "skipped" to mapOf("20261220_2000" to true))
    val all = listOf(med,
        rec("type" to "vital", "kind" to "Blood pressure", "value" to "118/78", "dateMillis" to ms("2026-12-20", 9, 30) + 1234, "notes" to "after  a walk"),
        rec("type" to "food", "title" to "Poha", "meal" to "Breakfast", "kcalText" to "320 kcal", "dateMillis" to ms("2026-12-20")),
        rec("type" to "workout", "activity" to "Yoga", "minutes" to 40.0, "dateMillis" to ms("2026-12-20"), "memberName" to "asha"),
        rec("type" to "habit", "title" to "Morning walk", "doneDays" to listOf("20261219", "20261220")),
        rec("type" to "habit", "title" to "No sugar", "doneDays" to listOf("20261219")),
        rec("type" to "health", "category" to "Doctor visit", "title" to "Check-up", "dateMillis" to ms("2026-12-20")),
        rec("type" to "health", "category" to "Medical report", "title" to "HbA1c", "labValue" to "7.1", "labUnit" to "%", "labDateMillis" to ms("2026-12-20"), "dateMillis" to ms("2026-12-22")))
    check(lines(all) == listOf("Medicines | 08:00 Tablet A: marked taken", "Medicines | 20:00 Tablet A: marked skipped", "Readings | Blood pressure: 118/78. Notes: after a walk",
        "Lab results | HbA1c: 7.1 %", "Health records | Doctor visit: Check-up", "Food | Breakfast: Poha, 320 kcal", "Workouts | Yoga, 40 min", "Habits done | Morning walk"), "a full day: ${lines(all)}")
    check(lines(all, "2026-12-22") == listOf("Medicines | 08:00 Tablet A: not marked", "Medicines | 20:00 Tablet A: not marked", "Health records | Follow-up date of Medical report: HbA1c"), "the follow-up is not the result: ${lines(all, "2026-12-22")}")
    val odd = all.last() + mapOf("labValue" to "<0.5", "labUnit" to "", "dateMillis" to null)
    check(lines(listOf(odd)) == listOf("Lab results | HbA1c: <0.5") && lines(listOf(odd - "labDateMillis" + ("dateMillis" to ms("2026-12-20")))) == listOf("Health records | Medical report: HbA1c"), "a result that cannot be read as a number is still shown: ${lines(listOf(odd))}")
    check(lines(listOf(all.last()), z = ZoneId.of("America/Los_Angeles")).single().startsWith("Lab results"), "the day of the test abroad")
    val diary = rec("id" to "d", "type" to "health", "category" to "Diary", "title" to "x", "memberUid" to "me", "diaryAtMillis" to ms("2026-12-20", 21, 5), "diaryMood" to "Low", "diarySymptoms" to listOf("Headache|Strong"), "notes" to "long\nday")
    check(lines(listOf(diary)) == listOf("Symptoms and mood | 21:05 Mood: Low, Headache (Strong). Notes: long day"), "the diary on its day: ${lines(listOf(diary))}")
    check(day(listOf(diary + ("memberUid" to "ravi"))).let { it.sections.isEmpty() && it.unnamed == 0 } && day(listOf(diary - "memberUid" + ("_private" to false))).let { it.sections.isEmpty() && it.unnamed == 0 }, "somebody else's or a shared diary is not shown or counted")
    check(day(all, "2026-11-20").sections.isEmpty(), "nothing before anything was recorded")

    // Today: a dose is open until an hour after its time, and never called missed
    check(lines(listOf(med), "2026-12-26", ms("2026-12-26", 8, 59)) == listOf("Medicines | 08:00 Tablet A: not marked yet", "Medicines | 20:00 Tablet A: not marked yet"), "still open")
    check(lines(listOf(med), "2026-12-26", ms("2026-12-26", 9, 0)) == listOf("Medicines | 08:00 Tablet A: not marked", "Medicines | 20:00 Tablet A: not marked yet"), "one hour later")

    // An earlier day keeps its schedule; a mark at another time stays visible
    val weekly = med + ("frequency" to "Once a week")
    val changed = weekly + (MedicineModel.HISTORY to MedicineModel.historyAfterChange(med, weekly, LocalDate.parse("2026-12-23")))
    check(lines(listOf(changed), "2026-12-21").size == 2 && lines(listOf(changed), "2026-12-24").isEmpty() && lines(listOf(changed), "2026-12-29", ms("2026-12-30")).size == 2, "schedule of that day")
    val moved = med + mapOf("times" to "09:00", "taken" to mapOf("20261220_0800" to true, "20261220_9999" to true, "20261220_0900" to false), "skipped" to null)
    check(lines(listOf(moved)) == listOf("Medicines | 08:00 Tablet A: marked taken (not a time of this schedule)", "Medicines | 09:00 Tablet A: not marked"), "marked at another time: ${lines(listOf(moved))}")
    check(lines(listOf(med + ("status" to "Paused"))).size == 2 && lines(listOf(med + mapOf("status" to "Paused", "taken" to null, "skipped" to null))).isEmpty(), "a paused medicine shows only what was marked")
    check(lines(listOf(med + mapOf("frequency" to "As needed", "taken" to null, "skipped" to null))).isEmpty(), "as needed has no due dose")

    val now = ms("2026-12-20", 14, 20); val needed = rec("type" to "medicine", "title" to "Tablet B", "frequency" to "As needed", "times" to "08:00", "unit" to "tablet")
    val plan = AsNeeded.take(needed, "20261220_1420", now, java.math.BigDecimal(2), "tablet", now, "tk-1")!!
    check(lines(listOf(AsNeededTestApply.apply(needed, plan.updates))) == listOf("Medicines | 14:20 Tablet B: marked taken, 2 tablet (when needed)"), "taken when needed")

    // Whose: another person's records are neither shown nor hinted at; unnamed shared ones are counted only for their day
    val shared = rec("type" to "vital", "kind" to "Weight (kg)", "value" to "60", "dateMillis" to ms("2026-12-20"), "_private" to false)
    check(day(listOf(shared + ("memberName" to "Ravi"))) == HealthDay.Day(emptyList(), 0) && day(listOf(shared + ("memberUid" to "other"))) == HealthDay.Day(emptyList(), 0), "someone else's")
    check(day(listOf(shared)) == HealthDay.Day(emptyList(), 1) && day(listOf(shared), "2026-12-19").unnamed == 0, "unnamed is counted")
    check(day(all.map { it + ("isDeleted" to true) }) == HealthDay.Day(emptyList(), 0), "deleted")
    val private = listOf("period", "note", "password", "sos").map { rec("type" to it, "title" to "SECRET", "startMillis" to ms("2026-12-20"), "dateMillis" to ms("2026-12-20")) }
    check(day(private) == HealthDay.Day(emptyList(), 0) && day(private.map { it + ("_private" to false) }).unnamed == 0, "period and other records are not read, not even counted")

    // A date picked at home stays that day abroad; damaged records do not stop the rest
    val food = rec("type" to "food", "title" to "Poha", "dateMillis" to ms("2026-12-20"))
    for (z in listOf("America/Los_Angeles", "Pacific/Auckland", "Europe/London")) check(lines(listOf(food), z = ZoneId.of(z)) == listOf("Food | Poha"), "in $z")
    val broken = listOf(rec("type" to "vital", "dateMillis" to "x"), rec("type" to "medicine", "taken" to "x", "times" to 5), rec("type" to "habit", "doneDays" to "x"), rec("type" to "workout", "dateMillis" to ms("2026-12-20")), mapOf("type" to null), emptyMap())
    check(lines(broken + food) == listOf("Food | Poha", "Workouts | Workout"), "damaged records: ${lines(broken + food)}")

    println("HealthDay: $checks checks, $fails failures")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
