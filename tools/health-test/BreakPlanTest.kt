import com.familyhub.app.health.BreakPlan
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

// Break reminders: the right times, late alarms, night shifts and clock changes. Run line: see unit-tests.yml.
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; if (fails < 25) println("FAIL $what") } }
private const val MIN = 60_000L

fun main() {
    val india = ZoneId.of("Asia/Kolkata")
    fun ms(t: String, z: ZoneId = india) = LocalDateTime.parse(t).atZone(z).toInstant().toEpochMilli()
    fun txt(at: Long?, z: ZoneId = india) = at?.let { java.time.Instant.ofEpochMilli(it).atZone(z).toLocalDateTime().toString() }
    val p = BreakPlan(on = true)   // Mon to Fri, 10:00 to 18:00, every 60 minutes
    fun next(t: String) = txt(p.next(ms(t), india)?.at)

    // 2026-12-25 is a Friday
    check(next("2026-12-25T09:00") == "2026-12-25T11:00" && p.perDay == 7, "first break one hour after the start: " + next("2026-12-25T09:00"))
    check(next("2026-12-25T11:00") == "2026-12-25T12:00" && next("2026-12-25T16:59") == "2026-12-25T17:00", "one after the other")
    check(next("2026-12-25T17:00") == "2026-12-28T11:00", "none at the end of the day; the weekend is free")
    check(p.copy(on = false).next(ms("2026-12-25T09:00"), india) == null && !BreakPlan().on, "off means none, and off is the default")
    check(txt(p.next(ms("2026-12-25T12:30"), india, LocalDate.parse("2026-12-25"))?.at) == "2026-12-28T11:00", "not today")
    check(txt(p.copy(days = setOf(DayOfWeek.FRIDAY)).next(ms("2026-12-25T17:00"), india)?.at) == "2027-01-01T11:00", "one day a week")

    // Night shift: belongs to the day it starts on
    val night = p.copy(start = 22 * 60, end = 6 * 60, every = 120, days = setOf(DayOfWeek.FRIDAY))
    check(night.problem == null && night.perDay == 3, "night shift")
    check(txt(night.next(ms("2026-12-26T00:30"), india)?.at) == "2026-12-26T02:00", "Saturday morning belongs to Friday")
    check(txt(night.next(ms("2026-12-26T00:30"), india, LocalDate.parse("2026-12-25"))?.at) == "2027-01-02T00:00", "not today, after midnight, skips this shift only")

    // Late, early and repeated alarms
    val eleven = ms("2026-12-25T11:00"); val before = ms("2026-12-25T09:30")
    check(p.due(before, eleven - 1, india) == null && p.due(before, eleven, india)?.at == eleven, "never early")
    check(p.due(before, eleven + 9 * MIN, india)?.at == eleven && p.due(before, eleven + 59 * MIN, india)?.at == eleven, "a late one is shown until the next is due")
    check(txt(p.due(before, eleven + 61 * MIN, india)?.at) == "2026-12-25T12:00", "then only the newest one, not both")
    val slow = p.copy(every = 120)
    check(txt(slow.due(before, ms("2026-12-25T12:59"), india)?.at) == "2026-12-25T12:00" && slow.due(before, ms("2026-12-25T13:01"), india) == null, "never more than an hour late")
    val five = ms("2026-12-25T17:00")
    check(p.copy(end = 17 * 60 + 20).due(five - MIN, five + 19 * MIN, india)?.at == five && p.copy(end = 17 * 60 + 20).due(five - MIN, five + 20 * MIN, india) == null, "none after the end time")
    check(txt(p.copy(end = 17 * 60 + 20).alarm(five - MIN, five + 20 * MIN, india)) == "2026-12-28T11:00", "and the alarm moves on to the next day")
    check(p.due(before, eleven + 20 * MIN, india, LocalDate.parse("2026-12-25")) == null, "a late one respects not today")
    // A whole day of alarms that are held back: every break is shown unless its hour is over, and none twice
    for (every in BreakPlan.EVERY) for (late in listOf(0L, 5L, 12L, 25L, 29L)) {
        val q = p.copy(every = every); var handled = ms("2026-12-25T09:00"); var now = handled; val seen = mutableListOf<Long>()
        while (true) {
            val at = q.alarm(handled, now, india) ?: break
            if (at >= ms("2026-12-26T00:00")) break
            now = maxOf(at, now) + late * MIN
            q.due(handled, now, india)?.let { seen += it.at; handled = now }
        }
        check(seen.size == q.perDay && seen.toSet().size == seen.size, "every $every, $late late: ${seen.size} of ${q.perDay}")
    }
    // "Paused for today" on the card
    val friday = LocalDate.parse("2026-12-25")
    fun paused(q: BreakPlan, t: String) = q.paused(friday, ms(t), india)
    check(paused(p, "2026-12-25T23:59") && !paused(p, "2026-12-26T00:01") && !p.paused(null, eleven, india) && !paused(p, "2026-12-24T12:00"), "a day shift is paused for that day")
    check(paused(night, "2026-12-26T05:59") && !paused(night, "2026-12-26T06:00"), "a night shift stays paused until it ends")
    check(p.due(eleven + MIN, eleven + 2 * MIN, india) == null, "never twice")
    check(p.alarm(before, eleven + 5 * MIN, india) == eleven, "setting the alarm again does not lose a break that is due")
    check(txt(p.alarm(eleven + 5 * MIN, eleven + 5 * MIN, india)) == "2026-12-25T12:00", "after it was shown the next one is set")
    check(p.alarm(ms("2027-06-01T10:00"), eleven + MIN, india) == ms("2026-12-25T12:00"), "a clock put back does not silence it")

    // A whole year in zones with clock changes, checked against the clock on the wall
    for (zone in listOf("Asia/Kolkata", "America/New_York", "Europe/London", "Australia/Lord_Howe", "Asia/Kathmandu").map { ZoneId.of(it) })
        for (plan in listOf(p, night.copy(days = DayOfWeek.entries.toSet()), p.copy(start = 0, end = 23 * 60 + 59, every = 30, days = DayOfWeek.entries.toSet()))) {
            var t = ms("2026-01-01T00:00", zone); val end = ms("2027-01-01T00:00", zone); var n = 0
            while (true) {
                val s = plan.next(t, zone) ?: break
                if (s.at >= end) break
                val wall = java.time.Instant.ofEpochMilli(s.at).atZone(zone)
                check(s.at > t && s.day.dayOfWeek in plan.days, "$zone: always later, on a chosen day")
                val minute = Math.floorMod(wall.hour * 60 + wall.minute - plan.start, 24 * 60)
                val jump = zone.rules.getTransition(wall.toLocalDateTime().minusMinutes(60)) != null || zone.rules.nextTransition(wall.toInstant().minusSeconds(7200))?.instant?.isBefore(wall.toInstant().plusSeconds(1)) == true
                check(minute % plan.every == 0 || jump, "$zone: $wall is a break time")
                t = s.at; n++
            }
            val days = generateSequence(LocalDate.parse("2026-01-01")) { it.plusDays(1) }.takeWhile { it.year == 2026 }.count { it.dayOfWeek in plan.days }
            check(Math.abs(n - days * plan.perDay) <= 3, "$zone: $n reminders in the year, expected about ${days * plan.perDay}")
        }

    // Wrong input
    check(p.copy(days = emptySet()).problem != null && p.copy(end = p.start).problem != null && p.copy(end = p.start + 60).problem != null && p.copy(end = p.start + 61).perDay == 1, "must fit at least one break")
    for (every in BreakPlan.EVERY) for (start in 0 until 1440 step 15) for (end in 0 until 1440 step 15) {
        val q = BreakPlan(true, BreakPlan.WEEKDAYS, start, end, every)
        check((q.problem == null) == (q.next(ms("2026-12-20T12:00"), india) != null) && (q.problem != null || q.perDay >= 1), "$start-$end every $every")
        if (q.problem == null) check(BreakPlan.decode(q.encode()) == q, "saved and read back")
    }
    for (bad in listOf(null, "", "1", "1;;600;1080;60", "1;9;600;1080;60", "1;1.2;x;1080;60", "1;1.2;600;1080;7", "1;1;600;1080;60;x", "1;1;-5;1080;60"))
        check(BreakPlan.decode(bad) == BreakPlan(), "unreadable settings are the switched-off default: $bad")

    println("BreakPlan: $checks checks, $fails failures")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
