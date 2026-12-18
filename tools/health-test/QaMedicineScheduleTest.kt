import com.familyhub.app.health.schedule.*
import java.math.BigDecimal
import java.time.*

// Acceptance test of the QA-developed schedule / immutable-history package. Synthetic data only. Pure Kotlin.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun d(s: String) = BigDecimal(s)
fun ld(s: String) = LocalDate.parse(s)
fun rv(id: String, from: String, t: String, q: String, rec: Recurrence = Recurrence.Daily, end: String? = null, stopped: Boolean = false, prn: Boolean = false) =
    RowVersion(id, ld(from), LocalTime.parse(t), d(q), "ml", "", rec, null, end?.let { ld(it) }, stopped, prn)

fun main() {
    val v = listOf(rv("a", "2026-12-01", "08:00", "10"), rv("b", "2026-12-01", "14:00", "5"), rv("c", "2026-12-01", "20:00", "10"))
    check("three independent rows with their own quantity and time", MedicineSchedule.occurrencesOn(v, ld("2026-12-10")).map { it.time.toString() to it.quantity.toInt() } == listOf("08:00" to 10, "14:00" to 5, "20:00" to 10))
    check("slot keeps the existing yyyyMMdd_HHmm format", MedicineSchedule.occurrencesOn(v, ld("2026-12-10")).first().slot == "20261210_0800")

    // H11: edit from 15 Dec must not change 10 Dec
    val edited = v + rv("a", "2026-12-15", "09:30", "7.5")
    val before = MedicineSchedule.occurrencesOn(edited, ld("2026-12-10")).first()
    val after = MedicineSchedule.occurrencesOn(edited, ld("2026-12-16")).first()
    check("edit from 15 Dec leaves 10 Dec untouched (08:00, 10 ml)", before.time == LocalTime.of(8, 0) && before.quantity.compareTo(d("10")) == 0)
    check("edit applies from its effective day (09:30, 7.5 ml)", after.time == LocalTime.of(9, 30) && after.quantity.compareTo(d("7.5")) == 0)
    val stoppedV = edited + rv("b", "2026-12-12", "14:00", "5", stopped = true)
    check("stopping a row removes it from the stop day on, not before", MedicineSchedule.occurrencesOn(stoppedV, ld("2026-12-11")).any { it.rowId == "b" } && MedicineSchedule.occurrencesOn(stoppedV, ld("2026-12-12")).none { it.rowId == "b" })
    check("a row created later does not appear before it existed", MedicineSchedule.occurrencesOn(v + rv("z", "2026-12-20", "06:00", "1"), ld("2026-12-19")).none { it.rowId == "z" })

    // recurrence
    val ev2 = listOf(rv("e", "2026-12-01", "08:00", "1", Recurrence.EveryNDays(2, ld("2026-12-01"))))
    check("every 2 days: 1,3,5 but not 2,4", listOf(1, 2, 3, 4, 5).map { MedicineSchedule.occurrencesOn(ev2, ld("2026-12-0$it")).size } == listOf(1, 0, 1, 0, 1))
    val wk = listOf(rv("w", "2026-12-01", "08:00", "1", Recurrence.Weekdays(setOf(DayOfWeek.MONDAY, DayOfWeek.THURSDAY))))
    check("weekdays Mon/Thu only (2026-12-14 Mon, 15 Tue, 17 Thu)", listOf("2026-12-14", "2026-12-15", "2026-12-17").map { MedicineSchedule.occurrencesOn(wk, ld(it)).size } == listOf(1, 0, 1))
    val course = listOf(rv("k", "2026-12-01", "08:00", "1", end = "2026-12-05"))
    check("course end inclusive: 5 Dec yes, 6 Dec no", MedicineSchedule.occurrencesOn(course, ld("2026-12-05")).size == 1 && MedicineSchedule.occurrencesOn(course, ld("2026-12-06")).isEmpty())
    check("as-needed (PRN) never expands to scheduled occurrences", MedicineSchedule.occurrencesOn(listOf(rv("p", "2026-12-01", "08:00", "1", prn = true)), ld("2026-12-10")).isEmpty())
    check("two rows at the same minute get distinct slots (no stock/undo collision)", MedicineSchedule.occurrencesOn(listOf(rv("x", "2026-12-01", "08:00", "1"), rv("y", "2026-12-01", "08:00", "2")), ld("2026-12-10")).map { it.slot }.toSet().size == 2)

    // DST / timezone (wall-clock preserved)
    val ny = ZoneId.of("America/New_York")
    val occ = { day: String, t: String -> Occurrence("s", "r", ld(day), LocalTime.parse(t), d("1"), "ml", "") }
    val mar = MedicineSchedule.instant(occ("2027-03-14", "02:30"), ny)   // gap: 02:00-03:00 does not exist
    check("DST gap time fires after the gap, once (03:30 EDT = 07:30Z)", mar == Instant.parse("2027-03-14T07:30:00Z"), mar)
    val nov = MedicineSchedule.instant(occ("2026-11-01", "01:30"), ny)   // ambiguous: earlier offset (EDT)
    check("ambiguous autumn time uses the earlier offset (05:30Z)", nov == Instant.parse("2026-11-01T05:30:00Z"), nov)
    val o8 = occ("2026-12-10", "08:00")
    check("08:00 stays 08:00 local when the zone changes (instants differ, wall clock same)", MedicineSchedule.instant(o8, ZoneId.of("Asia/Kolkata")) == Instant.parse("2026-12-10T02:30:00Z") && MedicineSchedule.instant(o8, ZoneOffset.UTC) == Instant.parse("2026-12-10T08:00:00Z"))

    // status / adherence
    val zone = ZoneOffset.UTC; val now = Instant.parse("2026-12-10T12:00:00Z")
    val os = MedicineSchedule.occurrencesOn(v, ld("2026-12-10")); val past = MedicineSchedule.occurrencesOn(v, ld("2026-12-09"))
    check("untouched past-day dose is MISSED; taken/skipped honoured; later today PENDING",
        MedicineSchedule.status(past[0], emptySet(), emptySet(), now, zone) == OccStatus.MISSED &&
        MedicineSchedule.status(past[1], setOf(past[1].slot), emptySet(), now, zone) == OccStatus.TAKEN &&
        MedicineSchedule.status(past[2], emptySet(), setOf(past[2].slot), now, zone) == OccStatus.SKIPPED &&
        MedicineSchedule.status(os[2], emptySet(), emptySet(), now, zone) == OccStatus.PENDING)
    val takenSet = past.map { it.slot }.take(2).toSet()
    val adh = MedicineSchedule.adherence(v, ld("2026-12-09"), ld("2026-12-10"), takenSet, emptySet(), now, zone)
    check("adherence counts past days only: 2 of 3", adh == (2 to 3), adh)
    val adhEdited = MedicineSchedule.adherence(edited, ld("2026-12-09"), ld("2026-12-10"), takenSet, emptySet(), now, zone)
    check("a later schedule edit does not change past adherence (H11)", adhEdited == adh, adhEdited)
    check("10 ml, 5 ml, 10 ml for the forecast engine come from the version in force", MedicineSchedule.dosesOn(v, ld("2026-12-10")).map { it.second.toInt() } == listOf(10, 5, 10))
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures"); if (failures > 0) System.exit(1)
}
