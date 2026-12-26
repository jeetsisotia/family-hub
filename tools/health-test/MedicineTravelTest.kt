import com.familyhub.app.health.MedicineModel
import com.familyhub.app.health.schedule.CourseDay
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset

// A course day picked at home is the same day on a phone in any other time zone. Synthetic data only. Run line: see unit-tests.yml.
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; if (fails < 30) println("FAIL $what") } }
private fun noon(d: LocalDate, z: ZoneId) = d.atTime(12, 0).atZone(z).toInstant().toEpochMilli()

fun main() {
    val india = ZoneId.of("Asia/Kolkata"); val la = ZoneId.of("America/Los_Angeles")
    val monday = LocalDate.parse("2026-12-21"); val last = LocalDate.parse("2027-01-11")
    val med = mapOf<String, Any?>("type" to "medicine", "title" to "Weekly", "times" to "08:00", "frequency" to "Once a week",
        "startMillis" to noon(monday, india), "endMillis" to noon(last, india), "stock" to 1.0)

    // The reported case, in the zones a family from India travels to
    for (z in listOf("Asia/Kolkata", "Asia/Dubai", "Europe/London", "America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Asia/Tokyo", "Australia/Sydney", "Pacific/Auckland")) {
        val zone = ZoneId.of(z)
        val due = (0L..40L).map { monday.minusDays(5).plusDays(it) }.filter { MedicineModel.dueOn(med, zone, it).isNotEmpty() }
        check(due == listOf("2026-12-21", "2026-12-28", "2027-01-04", "2027-01-11").map(LocalDate::parse), "weekly medicine from India read in $z: $due")
        check(MedicineModel.adherenceTimesOn(med, zone, monday, 0L).size == 1 && MedicineModel.adherenceTimesOn(med, zone, monday.minusDays(1), 0L).isEmpty(), "adherence starts on the same day in $z")
    }
    val everyOther = med + mapOf("frequency" to "Every other day", "endMillis" to null)
    check(MedicineModel.dueOn(everyOther, la, monday).isNotEmpty() && MedicineModel.dueOn(everyOther, la, monday.plusDays(1)).isEmpty(), "every other day keeps its days")
    // On the last day the course still counts, so an empty stock is still said
    val lastMorning = last.atTime(7, 0).atZone(la).toInstant().toEpochMilli()
    check(MedicineModel.supply(med + ("stock" to 0.0), la, lastMorning).urgent, "out of stock is said on the last day abroad")

    // Every pair of real time zones, winter and summer. "Home" is where the day was picked, "away" where the phone is.
    val zones = ZoneId.getAvailableZoneIds().filter { it.contains('/') && !it.startsWith("Etc/") && !it.startsWith("SystemV/") }.map { ZoneId.of(it) }
    var pairs = 0; var known = 0; var before = 0
    for (d in listOf("2026-12-21", "2026-07-06", "2026-03-29").map(LocalDate::parse)) for (home in zones) {
        val ms = noon(d, home); val off = home.rules.getOffset(Instant.ofEpochMilli(ms)).totalSeconds
        check(CourseDay.of(ms, home) == d, "read at home in $home")
        for (away in zones) {
            pairs++
            val here = Instant.ofEpochMilli(ms).atZone(away)
            if (here.toLocalDate() != d) before++
            // These cannot be told apart: a day picked at UTC-11 or UTC+14 (a few Pacific islands), and a phone where the same moment is noon or
            // midnight of another day (12 or 24 hours away from home).
            val twin = here.toLocalTime() == java.time.LocalTime.MIDNIGHT || here.toLocalTime() == java.time.LocalTime.NOON
            val rare = off <= -11 * 3600 || off == 14 * 3600
            if (CourseDay.of(ms, away) != d) { known++; check(rare || twin, "$d picked in $home, read in $away"); check(rare || here.toLocalDate() != d, "$d picked in $home was right in $away before") }
        }
    }
    println("$pairs zone pairs: wrong day before $before, now $known")
    check(known * 5 < before, "far fewer wrong days than before")

    // Nothing else changes
    val midnight = monday.atStartOfDay(india).toInstant().toEpochMilli()
    check(CourseDay.of(midnight, india) == monday, "a day stored as midnight at home")
    val moment = Instant.parse("2026-12-21T20:15:31Z").toEpochMilli()
    check(CourseDay.of(moment, india) == LocalDate.parse("2026-12-22"), "a real moment is read where the phone is")
    val made = Instant.parse("2026-12-21T19:00:00Z").toEpochMilli()
    val noStart = med - "startMillis" + mapOf("frequency" to "Every day", "createdAtMillis" to made)
    check(MedicineModel.adherenceTimesOn(noStart, india, monday, 0L).isEmpty() && MedicineModel.adherenceTimesOn(noStart, india, monday.plusDays(1), 0L).size == 1, "the time a record was made stays a real moment")
    check(ZoneOffset.UTC.let { CourseDay.of(noon(monday, it), india) == monday }, "picked in UTC")

    println("MedicineTravel: $checks checks, $fails failures")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
