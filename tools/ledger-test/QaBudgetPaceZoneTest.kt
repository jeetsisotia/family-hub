// QA-owned. Independent check of BudgetPace.pace over real local-calendar months, in whatever
// time zone the JVM runs in (run with -Duser.timezone=<zone>). Synthetic dates only.
// Build: kotlinc QaBudgetPaceZoneTest.kt app/.../money/BudgetPace.kt -include-runtime -d qp.jar
import com.familyhub.app.money.BudgetPace as B
import java.util.Calendar

private fun ms(y: Int, m: Int, d: Int, h: Int = 0, mi: Int = 0, s: Int = 0, x: Int = 0) =
    Calendar.getInstance().apply { clear(); set(y, m, d, h, mi, s); set(Calendar.MILLISECOND, x) }.timeInMillis

fun main() {
    var bad = 0; var n = 0
    for (y in 2026..2028) for (m in 0..11) {
        val dim = Calendar.getInstance().apply { clear(); set(y, m, 1) }.getActualMaximum(Calendar.DAY_OF_MONTH)
        val s = ms(y, m, 1); val e = ms(y, m, dim, 23, 59, 59, 999)
        for (d in 1..dim) for (h in listOf(0, 12, 23)) {
            val p = B.pace(3_000_000, 0, 0, s, e, ms(y, m, d, h, 30)); n++
            if (p.daysLeft != dim - d || p.expectedByNowPaise != 3_000_000L * d / dim) { bad++; println("FAIL $y-${m + 1}-$d h=$h daysLeft=${p.daysLeft}") }
        }
    }
    println("tz=${java.util.TimeZone.getDefault().id} cases=$n failures=$bad")
    if (bad > 0) System.exit(1) else println("ALL PASSED")
}
