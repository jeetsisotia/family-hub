package com.familyhub.app.health
import java.time.*
var fails = 0
fun check(n: String, ok: Boolean, d: String = "") { println((if (ok) "PASS " else "FINDING ") + n + (if (!ok && d.isNotEmpty()) " [$d]" else "")); if (!ok) fails++ }
fun main() {
    val ist = ZoneId.of("Asia/Kolkata"); val ny = ZoneId.of("America/New_York")
    val d = DailySteps.day(1_700_000_000_000L, ist)
    check("endingOn gives N consecutive days ending today, oldest first", DailySteps.endingOn(d, 7).let { it.size == 7 && it.last() == d && it.zipWithNext().all { (a, b) -> a.date.plusDays(1) == b.date } })
    check("endingOn(0) is empty and never throws", DailySteps.endingOn(d, 0).isEmpty())
    val spring = DailySteps.day(LocalDate.of(2026, 3, 8).atStartOfDay(ny).toInstant().toEpochMilli(), ny)
    check("DST spring-forward day starts at local midnight", spring.startMillis == LocalDate.of(2026, 3, 8).atStartOfDay(ny).toInstant().toEpochMilli() && (DailySteps.day(spring.startMillis + 23 * 3_600_000L, ny).date == LocalDate.of(2026, 3, 9)), "day is 23 h long")
    check("a day's key is yyyymmdd", d.key.length == 8 && d.key.all { it.isDigit() })
    val r = { c: Long, n: Long, boot: Int -> DailySteps.Reading(d, boot, n, c) }
    check("normal delta", DailySteps.delta(r(100, 1, 1), r(150, 2, 1)) == 50L)
    check("counter reset (reboot) adds nothing", DailySteps.delta(r(5000, 1, 1), r(10, 2, 2)) == 0L)
    check("counter going down adds nothing", DailySteps.delta(r(500, 1, 1), r(400, 2, 1)) == 0L)
    check("same timestamp adds nothing", DailySteps.delta(r(100, 5, 1), r(200, 5, 1)) == 0L)
    check("implausible jump above 40,000 is ignored", DailySteps.delta(r(0, 1, 1), r(40_001, 2, 1)) == 0L && DailySteps.delta(r(0, 1, 1), r(40_000, 2, 1)) == 40_000L)
    check("first reading adds nothing", DailySteps.delta(null, r(900, 1, 1)) == 0L)
    check("total takes the larger source, ignores negatives and nulls", DailySteps.total(100, 300) == 300L && DailySteps.total(null, null) == null && DailySteps.total(-5, 40) == 40L && DailySteps.total(-5, null) == null)
    val a = DailySteps.Accounts()
    check("no account: nothing accepted", !a.accepts(10))
    a.changeTo("A", null, 100); check("events before the account was set are rejected", !a.accepts(99) && a.accepts(100))
    a.changeTo("B", "A", 500); check("switching account moves the cutoff: A's late events are rejected for B", !a.accepts(400) && a.accepts(500) && a.current()?.uid == "B")
    val g1 = a.current()!!.generation; a.changeTo("A", "B", 900); check("each switch is a new generation", a.current()!!.generation > g1)
    check("same uid again is a no-op", !a.changeTo("A", "A", 2000) && a.accepts(900))
    check("re-login of the same uid after sign-out keeps the cutoff (previousUid equal)", DailySteps.Accounts().let { x -> x.changeTo("A", null, 10); x.changeTo("B", "A", 50); x.changeTo("A", "A", 70); x.accepts(60) }, "documented: previousUid==nextUid keeps cutoff")
    println(if (fails == 0) "ALL PASSED (0 findings)" else "FINDINGS: $fails")
}
