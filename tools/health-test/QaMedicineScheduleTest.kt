import com.familyhub.app.health.schedule.*
import java.math.BigDecimal
import java.time.*

// Acceptance test of the schedule / immutable-history package (source contract S1..S4 in MedicineSchedule.kt). Synthetic data only.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun d(s: String) = BigDecimal(s)
fun ld(s: String) = LocalDate.parse(s)
fun rv(id: String, from: String, t: String, q: String, rec: Recurrence = Recurrence.Daily, end: String? = null, stopped: Boolean = false, prn: Boolean = false, created: Long = 0, start: String? = null, unit: String = "ml") =
    RowVersion(id, ld(from), LocalTime.parse(t), d(q), unit, "", rec, start?.let { ld(it) }, end?.let { ld(it) }, stopped, prn, created)

fun main() {
    val v = listOf(rv("a", "2026-12-01", "08:00", "10"), rv("b", "2026-12-01", "14:00", "5"), rv("c", "2026-12-01", "20:00", "10"))
    check("three independent rows with their own quantity and time", MedicineSchedule.occurrencesOn(v, ld("2026-12-10")).map { it.time.toString() to it.quantity.toInt() } == listOf("08:00" to 10, "14:00" to 5, "20:00" to 10))
    check("occurrence identity is yyyyMMdd/rowId; legacy slot is derived data", MedicineSchedule.occurrencesOn(v, ld("2026-12-10")).first().let { it.occurrenceId == "20261210/a" && it.legacySlot == "20261210_0800" })
    val edited = v + rv("a", "2026-12-15", "09:30", "7.5")
    check("edit from 15 Dec leaves 10 Dec untouched, applies from 15 Dec", MedicineSchedule.occurrencesOn(edited, ld("2026-12-10")).first().time == LocalTime.of(8, 0) && MedicineSchedule.occurrencesOn(edited, ld("2026-12-16")).first().let { it.time == LocalTime.of(9, 30) && it.quantity.compareTo(d("7.5")) == 0 })
    check("stopping a row removes it from the stop day on, not before", MedicineSchedule.occurrencesOn(edited + rv("b", "2026-12-12", "14:00", "5", stopped = true), ld("2026-12-11")).any { it.rowId == "b" } && MedicineSchedule.occurrencesOn(edited + rv("b", "2026-12-12", "14:00", "5", stopped = true), ld("2026-12-12")).none { it.rowId == "b" })
    check("a row created later does not appear before it existed", MedicineSchedule.occurrencesOn(v + rv("z", "2026-12-20", "06:00", "1"), ld("2026-12-19")).none { it.rowId == "z" })
    val ev2 = listOf(rv("e", "2026-12-01", "08:00", "1", Recurrence.EveryNDays(2, ld("2026-12-01"))))
    check("every 2 days: 1,3,5 but not 2,4", listOf(1, 2, 3, 4, 5).map { MedicineSchedule.occurrencesOn(ev2, ld("2026-12-0$it")).size } == listOf(1, 0, 1, 0, 1))
    val wk = listOf(rv("w", "2026-12-01", "08:00", "1", Recurrence.Weekdays(setOf(DayOfWeek.MONDAY, DayOfWeek.THURSDAY))))
    check("weekdays Mon/Thu only", listOf("2026-12-14", "2026-12-15", "2026-12-17").map { MedicineSchedule.occurrencesOn(wk, ld(it)).size } == listOf(1, 0, 1))
    val course = listOf(rv("k", "2026-12-01", "08:00", "1", end = "2026-12-05"))
    check("course end inclusive", MedicineSchedule.occurrencesOn(course, ld("2026-12-05")).size == 1 && MedicineSchedule.occurrencesOn(course, ld("2026-12-06")).isEmpty())
    check("as-needed (PRN) never expands to scheduled occurrences", MedicineSchedule.occurrencesOn(listOf(rv("p", "2026-12-01", "08:00", "1", prn = true)), ld("2026-12-10")).isEmpty())
    val clash = MedicineSchedule.occurrencesOn(listOf(rv("x", "2026-12-01", "08:00", "1"), rv("y", "2026-12-01", "08:00", "2")), ld("2026-12-10"))
    check("two rows at the same minute have distinct identities", clash.map { it.occurrenceId }.toSet().size == 2)

    // DST contract S3 (gap -> end of the gap, overlap -> earlier offset)
    val ny = ZoneId.of("America/New_York")
    val occ = { day: String, t: String -> Occurrence("x/y", "y", ld(day), LocalTime.parse(t), d("1"), "ml", "") }
    val gap = MedicineSchedule.instant(occ("2027-03-14", "02:30"), ny)
    check("DST gap 02:30 (does not exist) fires at the END of the gap, 03:00 EDT = 07:00Z (contract S3), not 03:30", gap == Instant.parse("2027-03-14T07:00:00Z"), gap)
    check("a time just before the gap is unchanged (01:59 EST = 06:59Z), a time after is unchanged (03:00 EDT = 07:00Z)", MedicineSchedule.instant(occ("2027-03-14", "01:59"), ny) == Instant.parse("2027-03-14T06:59:00Z") && MedicineSchedule.instant(occ("2027-03-14", "03:00"), ny) == Instant.parse("2027-03-14T07:00:00Z"))
    check("ambiguous autumn time uses the earlier offset (01:30 EDT = 05:30Z) and is one instant", MedicineSchedule.instant(occ("2026-11-01", "01:30"), ny) == Instant.parse("2026-11-01T05:30:00Z"))
    val lord = ZoneId.of("Australia/Lord_Howe")      // 30-minute DST shift
    check("half-hour DST gap (Lord Howe, 2027-10-03 02:15 does not exist): fires at the end of the gap 02:30", MedicineSchedule.instant(occ("2027-10-03", "02:15"), lord) == LocalDateTime.of(2027, 10, 3, 2, 30).atZone(lord).toInstant())
    val o8 = occ("2026-12-10", "08:00")
    check("08:00 stays 08:00 local when the zone changes", MedicineSchedule.instant(o8, ZoneId.of("Asia/Kolkata")) == Instant.parse("2026-12-10T02:30:00Z") && MedicineSchedule.instant(o8, ZoneOffset.UTC) == Instant.parse("2026-12-10T08:00:00Z"))

    // status / adherence
    val zone = ZoneOffset.UTC; val now = Instant.parse("2026-12-10T12:00:00Z")
    val past = MedicineSchedule.occurrencesOn(v, ld("2026-12-09")); val today = MedicineSchedule.occurrencesOn(v, ld("2026-12-10"))
    check("untouched past-day dose MISSED; taken/skipped honoured; today's untaken stays PENDING (even if overdue)",
        MedicineSchedule.status(past[0], emptySet(), emptySet(), now, zone) == OccStatus.MISSED && MedicineSchedule.status(past[1], setOf(past[1].occurrenceId), emptySet(), now, zone) == OccStatus.TAKEN &&
        MedicineSchedule.status(past[2], emptySet(), setOf(past[2].occurrenceId), now, zone) == OccStatus.SKIPPED && MedicineSchedule.status(today[0], emptySet(), emptySet(), now, zone) == OccStatus.PENDING)
    val takenSet = past.map { it.occurrenceId }.take(2).toSet()
    val adh = MedicineSchedule.adherence(v, ld("2026-12-09"), ld("2026-12-10"), takenSet, now, zone)
    check("adherence counts past days only: 2 of 3; a later edit does not change it", adh == (2 to 3) && MedicineSchedule.adherence(edited, ld("2026-12-09"), ld("2026-12-10"), takenSet, now, zone) == adh, adh)

    // dated forecast (S4): owner's example 10/5/10 ml, 100 ml
    val t0 = ld("2026-12-18")
    val fc = MedicineSchedule.forecast(v, d("100"), "ml", t0, emptySet())
    check("10/5/10 ml with 100 ml: 4 fully covered days, first short dose is 08:00 on day 5 (22 Dec), short by the full 10 ml", fc.fullyCoveredDays == 4 && fc.firstShort!!.date == ld("2026-12-22") && fc.firstShort!!.rowId == "a" && fc.shortBy!!.compareTo(d("10")) == 0, fc)
    val fcPart = MedicineSchedule.forecast(v, d("100"), "ml", t0, setOf("20261218/a", "20261218/b"))
    check("with today's 08:00 and 14:00 already taken (stock passed in is current), only 20:00 is still needed today", fcPart.neededInPeriod.compareTo(d("10") + d("25") * BigDecimal(399)) == 0 && fcPart.fullyCoveredDays == 4, fcPart.fullyCoveredDays)
    val alt = listOf(rv("e", "2026-12-01", "08:00", "10", Recurrence.EveryNDays(2, ld("2026-12-18"))))
    val fAlt = MedicineSchedule.forecast(alt, d("25"), "ml", t0, emptySet())
    check("alternate days (18, 20, 22...) with 25 ml: covers 18 and 20, short on the 22nd; days 19 and 21 need nothing", fAlt.firstShort!!.date == ld("2026-12-22") && fAlt.fullyCoveredDays == 4 && fAlt.shortBy!!.compareTo(d("5")) == 0, fAlt)
    val fWk = MedicineSchedule.forecast(listOf(rv("w", "2026-12-01", "08:00", "10", Recurrence.Weekdays(setOf(DayOfWeek.MONDAY)))), d("20"), "ml", t0, emptySet())
    check("weekly (Mondays 21 Dec, 28 Dec, 4 Jan) with 20 ml: short on 4 Jan", fWk.firstShort!!.date == ld("2027-01-04"), fWk)
    val fEnd = MedicineSchedule.forecast(listOf(rv("k", "2026-12-01", "08:00", "10", end = "2026-12-20")), d("30"), "ml", t0, emptySet())
    check("course ends 20 Dec: 3 days x 10 ml needed, 30 ml is exactly enough to finish, no shortage", fEnd.courseEnds && fEnd.stockEnoughToFinish == true && fEnd.firstShort == null && fEnd.neededInPeriod.compareTo(d("30")) == 0, fEnd)
    check("same course with 29 ml: not enough to finish, short on 20 Dec", MedicineSchedule.forecast(listOf(rv("k", "2026-12-01", "08:00", "10", end = "2026-12-20")), d("29"), "ml", t0, emptySet()).let { it.stockEnoughToFinish == false && it.firstShort!!.date == ld("2026-12-20") })
    val fChange = MedicineSchedule.forecast(listOf(rv("a", "2026-12-01", "08:00", "10"), rv("a", "2026-12-20", "08:00", "20", created = 1)), d("50"), "ml", t0, emptySet())
    check("a future schedule change is honoured: 10 ml on 18, 19 then 20 ml from 20 Dec; 50 ml: short on 21 Dec", fChange.firstShort!!.date == ld("2026-12-21") && fChange.shortBy!!.compareTo(d("10")) == 0, fChange)
    // A future version is not active yet. Course bounds must include the earlier version's remaining dates.
    val untilStop = listOf(rv("a", "2026-12-01", "08:00", "0.3"), rv("a", "2026-12-23", "08:00", "0.3", stopped = true),
        rv("b", "2026-12-01", "14:00", "0.2", end = "2026-12-20"))
    val fStop = MedicineSchedule.forecast(untilStop, d("2.0"), "ml", t0, emptySet())
    check("future stop does not truncate this week's daily quantities; first short 22 Dec by exact 0.1", fStop.neededInPeriod.compareTo(d("2.1")) == 0 &&
        fStop.firstShort?.date == ld("2026-12-22") && fStop.shortBy?.compareTo(d("0.1")) == 0 && fStop.stockEnoughToFinish == false, fStop)
    val untilPrn = untilStop.map { if (it.stopped) it.copy(stopped = false, asNeeded = true) else it }
    val fFuturePrn = MedicineSchedule.forecast(untilPrn, d("2.1"), "ml", t0, emptySet())
    check("future PRN change still includes preceding scheduled doses", fFuturePrn.hasAsNeeded && fFuturePrn.stockEnoughToFinish == true &&
        fFuturePrn.neededInPeriod.compareTo(d("2.1")) == 0 && fFuturePrn.firstShort == null, fFuturePrn)
    val fFutureResume = MedicineSchedule.forecast(untilStop + rv("a", "2026-12-25", "08:00", "0.3", end = "2026-12-26"), d("2.6"), "ml", t0, emptySet())
    check("future resume after a stop includes its newly scheduled dates; gap needs nothing", fFutureResume.neededInPeriod.compareTo(d("2.7")) == 0 &&
        fFutureResume.firstShort?.date == ld("2026-12-26") && fFutureResume.shortBy?.compareTo(d("0.1")) == 0 && fFutureResume.stockEnoughToFinish == false, fFutureResume)
    val longCourse = listOf(rv("z", "2026-12-18", "08:00", "0.1", end = t0.plusDays(3650).toString()))
    val atLimit = MedicineSchedule.forecast(longCourse, d("365"), "ml", t0, emptySet())
    check("course beyond the 3650-day cap cannot certify enough stock to finish", atLimit.courseEnds && atLimit.horizonReached &&
        atLimit.stockEnoughToFinish == null && atLimit.neededInPeriod.compareTo(d("365")) == 0 && atLimit.fullyCoveredDays == 3650, atLimit)
    val knownShort = MedicineSchedule.forecast(longCourse, d("0.05"), "ml", t0, emptySet())
    check("known shortfall stays false despite truncated finite course", knownShort.stockEnoughToFinish == false &&
        knownShort.shortBy?.compareTo(d("0.05")) == 0 && knownShort.firstShort?.date == t0, knownShort)
    val exactLimit = MedicineSchedule.forecast(longCourse.map { it.copy(courseEnd = t0.plusDays(3649)) }, d("365"), "ml", t0, emptySet())
    check("exactly 3650 days is a complete finite course; decimal stock equals scheduled total", exactLimit.stockEnoughToFinish == true &&
        !exactLimit.horizonReached && exactLimit.neededInPeriod.compareTo(d("365")) == 0, exactLimit)
    val fPrn = MedicineSchedule.forecast(listOf(rv("a", "2026-12-01", "08:00", "10"), rv("p", "2026-12-01", "08:00", "1", prn = true)), d("100"), "ml", t0, emptySet())
    check("PRN rows are reported and never forecast", fPrn.hasAsNeeded && fPrn.fullyCoveredDays == 10)
    val fUnit = MedicineSchedule.forecast(listOf(rv("a", "2026-12-01", "08:00", "10"), rv("t", "2026-12-01", "09:00", "1", unit = "tablet")), d("100"), "ml", t0, emptySet())
    check("a row in another unit is excluded and reported, never converted", fUnit.excludedRowIds == listOf("t") && fUnit.fullyCoveredDays == 10)
    check("no schedule: nothing short, nothing needed", MedicineSchedule.forecast(emptyList(), d("5"), "ml", t0, emptySet()).let { it.firstShort == null && it.neededInPeriod.signum() == 0 })
    check("zero stock is short at the first occurrence today", MedicineSchedule.forecast(v, d("0"), "ml", t0, emptySet()).let { it.fullyCoveredDays == 0 && it.firstShort!!.date == t0 })
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures"); if (failures > 0) System.exit(1)
}
