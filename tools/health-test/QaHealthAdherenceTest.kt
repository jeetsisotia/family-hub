import java.util.Calendar
import com.familyhub.app.health.DoseRules
import com.familyhub.app.health.HealthMath

// QA-owned: medicine adherence must agree with the dose identity used by Health, notifications and SARAH. Synthetic data.
var failed = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failed++ }
fun main() {
    fun at(y: Int, mo: Int, d: Int, h: Int, mi: Int) = Calendar.getInstance().apply { clear(); set(y, mo - 1, d, h, mi, 0) }.timeInMillis
    val t0 = at(2026, 12, 17, 8, 0)
    check("DoseRules.slot and HealthMath.slot give the same identity", DoseRules.slot("20261217", 8, 0) == HealthMath.slot(t0, 8, 0) && DoseRules.slot("20261201", 0, 5) == HealthMath.slot(at(2026, 12, 1, 3, 0), 0, 5))
    val plan = HealthMath.MedPlan(listOf(8 to 0, 20 to 0), at(2026, 12, 10, 9, 0), null, setOf(DoseRules.slot("20261217", 8, 0)))
    val nowT = at(2026, 12, 17, 21, 30)
    val a = HealthMath.adherence(listOf(plan), nowT, 1)
    check("a dose marked through DoseRules counts as taken in adherence (8:00 taken, 20:00 missed)", a.scheduled == 2 && a.taken == 1 && a.missed == 1, a)
    check("a dose exactly one hour old is counted, 59 minutes old is not", HealthMath.adherence(listOf(plan), at(2026, 12, 17, 9, 0), 1).scheduled == 1 &&
        HealthMath.adherence(listOf(plan), at(2026, 12, 17, 8, 59), 1).scheduled == 0)
    check("duplicate schedule times are not double counted", HealthMath.adherence(listOf(plan.copy(times = listOf(8 to 0, 8 to 0))), nowT, 1).scheduled == 1)
    check("doses before the start day and after the end day are not due", HealthMath.adherence(listOf(plan.copy(start = at(2026, 12, 17, 12, 0))), nowT, 7).scheduled == 2 &&
        HealthMath.adherence(listOf(plan.copy(end = at(2026, 12, 16, 12, 0))), nowT, 1).scheduled == 0)
    check("nothing due gives no percentage (never an invented 0% or 100%)", HealthMath.adherence(emptyList(), nowT).percent == null)
    check("percentage rounds to whole percent (2 of 3 = 67)", HealthMath.Adherence(3, 2).percent == 67 && HealthMath.Adherence(1, 0).percent == 0)
    check("undoing a dose removes it from taken (marker false is not taken)", !DoseRules.isTaken(mapOf("taken" to mapOf(DoseRules.slot("20261217", 8, 0) to false)), DoseRules.slot("20261217", 8, 0)))
    println(if (failed == 0) "ALL PASSED" else "FAILURES: $failed")
    if (failed != 0) kotlin.system.exitProcess(1)
}
