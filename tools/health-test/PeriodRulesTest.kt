import com.familyhub.app.health.PeriodRules
import com.familyhub.app.health.PeriodRules.Span

private var failures = 0
private fun check(name: String, ok: Boolean) { if (ok) println("PASS $name") else { failures++; println("FAIL $name") } }

fun main() {
    val day = 86_400_000L
    val dayOf: (Long) -> Long = { it / day * day }
    fun d(n: Int, hour: Int = 12) = n * day + hour * 3_600_000L
    val now = d(100)
    val spans = listOf(Span("a", d(60), d(64)), Span("b", d(88), d(92)))
    check("a new period after the others is fine", PeriodRules.problem(spans, d(99), null, now, null, dayOf) == null)
    check("same start day twice is refused (double tap)", PeriodRules.problem(spans, d(88, 0), null, now, null, dayOf) != null)
    check("a period inside another is refused", PeriodRules.problem(spans, d(61), d(62), now, null, dayOf) != null)
    check("a period that runs into another is refused", PeriodRules.problem(spans, d(85), d(88), now, null, dayOf) != null)
    check("editing a period may keep its own dates", PeriodRules.problem(spans, d(88), d(93), now, "b", dayOf) == null)
    check("editing cannot move onto another period", PeriodRules.problem(spans, d(63), d(66), now, "b", dayOf) != null)
    check("future start refused", PeriodRules.problem(spans, d(101), null, now, null, dayOf) != null)
    check("end before start refused", PeriodRules.problem(spans, d(95), d(94), now, null, dayOf) != null)
    check("a long period is the person's record, never refused", PeriodRules.problem(emptyList(), d(70), d(90), now, null, dayOf) == null)
    check("an ongoing period only blocks its start day", PeriodRules.problem(listOf(Span("o", d(70), null)), d(80), null, now, null, dayOf) == null &&
        PeriodRules.problem(listOf(Span("o", d(70), null)), d(70, 20), null, now, null, dayOf) != null)
    check("ending today is fine", PeriodRules.problem(spans, d(96), d(100, 23), now, null, dayOf) == null)
    println(if (failures == 0) "ALL PASSED" else "FAILED: $failures")
}
