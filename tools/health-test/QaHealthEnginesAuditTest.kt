import com.familyhub.app.health.HealthMath
import com.familyhub.app.health.HealthMath.HealthInterval
import com.familyhub.app.health.PeriodRules
import com.familyhub.app.health.VitalsTrend
import java.util.Calendar
import java.util.TimeZone

// QA-owned Health 2.3 audit, part 2: sleep, nutrition, period rules and vitals boundaries on the REAL pure engines. Synthetic data. Logic level only.
// FINDING lines are reproducible gaps (QA_STRICT_HEALTH=1 makes them fail). No medical interpretation is made anywhere here.
var failures = 0; var findings = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun finding(id: String, name: String, ok: Boolean, detail: Any? = null) {
    if (ok) { println("PASS $id $name"); return }
    if (System.getenv("QA_STRICT_HEALTH") == "1") { println("FAIL $id $name -> $detail"); failures++ } else { println("FINDING $id $name -> $detail"); findings++ }
}
val HOUR = 3_600_000L
fun at(z: String, y: Int, m: Int, d: Int, h: Int, mi: Int = 0) = Calendar.getInstance(TimeZone.getTimeZone(z)).apply { clear(); set(y, m - 1, d, h, mi, 0) }.timeInMillis

fun main() {
    val ist = TimeZone.getTimeZone("Asia/Kolkata")
    // ---- sleep: overlapping sources must not double count
    val n = at("Asia/Kolkata", 2026, 12, 17, 23)
    val phone = HealthInterval(n, n + 7 * HOUR)
    val watch = HealthInterval(n + 30 * 60_000L, n + 7 * HOUR + 20 * 60_000L)
    val merged = HealthMath.distinctSleepIntervals(listOf(watch, phone))
    check("two sources of the same night merge into ONE interval spanning both (union, order-independent)", merged.size == 1 && merged[0].start == n && merged[0].end == n + 7 * HOUR + 20 * 60_000L, merged)
    check("a source fully inside another adds nothing", HealthMath.distinctSleepIntervals(listOf(phone, HealthInterval(n + HOUR, n + 2 * HOUR))).let { it.size == 1 && it[0] == phone })
    check("zero-length and reversed records are dropped, not counted", HealthMath.distinctSleepIntervals(listOf(HealthInterval(n, n), HealthInterval(n + HOUR, n))).isEmpty())
    check("two real sessions (night and an afternoon nap) stay separate", HealthMath.distinctSleepIntervals(listOf(phone, HealthInterval(n + 16 * HOUR, n + 17 * HOUR))).size == 2)
    check("back-to-back records of one night keep the total slept time (no loss, no double count)", HealthMath.distinctSleepIntervals(listOf(HealthInterval(n, n + 4 * HOUR), HealthInterval(n + 4 * HOUR, n + 7 * HOUR))).sumOf { it.end - it.start } == 7 * HOUR)

    // ---- nutrition: zero is a value, unknown is not
    val now = at("Asia/Kolkata", 2026, 12, 18, 12)
    val entries = listOf(HealthMath.FoodEntry(now - HOUR, 250.0), HealthMath.FoodEntry(now - 2 * HOUR, 0.0), HealthMath.FoodEntry(now - 3 * HOUR, null), HealthMath.FoodEntry(now - 4 * HOUR, -50.0))
    val f = HealthMath.foodSummary(entries, now)
    check("today's calories add only valid positive values (250)", f.todayKcal == 250)
    finding("N-1", "an entry with an explicit 0 kcal (water, black coffee) is a known zero, not 'without calories'", f.todayWithoutKcal == 2,
        "todayWithoutKcal=${f.todayWithoutKcal}: expected 2 (unknown + invalid negative); the explicit 0 kcal entry is also counted as 'without calories'")
    check("entries from yesterday never change today's total (local midnight boundary)", HealthMath.foodSummary(listOf(HealthMath.FoodEntry(at("Asia/Kolkata", 2026, 12, 17, 23, 59), 500.0)), now).todayKcal == 0)
    check("a week average uses only days that have calories and is whole kcal", HealthMath.foodSummary(listOf(HealthMath.FoodEntry(now, 100.0), HealthMath.FoodEntry(now - 24 * HOUR, 201.0)), now).weekAverageKcal == 151)
    check("no calories at all: average is unknown (null), not 0", HealthMath.foodSummary(emptyList(), now).weekAverageKcal == null)

    // ---- period: dates and overlaps (records only)
    val day = { m: Long -> (m + 5.5 * HOUR).toLong() / (24 * HOUR) }
    val nowP = at("Asia/Kolkata", 2026, 12, 18, 12)
    val spans = listOf(PeriodRules.Span("a", at("Asia/Kolkata", 2026, 12, 1, 12), at("Asia/Kolkata", 2026, 12, 5, 12)))
    check("a start date in the future is refused", PeriodRules.problem(spans, nowP + 2 * 24 * HOUR, null, nowP, null, day) != null)
    check("an end before the start is refused", PeriodRules.problem(spans, at("Asia/Kolkata", 2026, 12, 10, 12), at("Asia/Kolkata", 2026, 12, 9, 12), nowP, null, day) != null)
    check("overlap with a logged period is refused; editing that period itself is allowed", PeriodRules.problem(spans, at("Asia/Kolkata", 2026, 12, 4, 12), null, nowP, null, day) != null && PeriodRules.problem(spans, at("Asia/Kolkata", 2026, 12, 2, 12), at("Asia/Kolkata", 2026, 12, 6, 12), nowP, "a", day) == null)
    check("noon and midnight on the same date are the same day", PeriodRules.problem(spans, at("Asia/Kolkata", 2026, 12, 5, 0, 30), null, nowP, null, day) != null)

    // ---- vitals: boundaries and incomparable readings
    fun v(id: String, kind: String, value: String, t: Long) = mapOf<String, Any?>("type" to "vital", "id" to id, "kind" to kind, "value" to value, "dateMillis" to t)
    val t0 = at("Asia/Kolkata", 2026, 12, 18, 9)
    val mixed = VitalsTrend.series(listOf(v("1", "Weight (kg)", "70", t0 - 3 * 24 * HOUR), v("2", "Weight (kg)", "154 lb", t0)), t0 + HOUR, ist).first { it.kind == "Weight (kg)" }
    check("mixed units: no change is computed", mixed.w7.mixedUnits && mixed.w7.change == null)
    finding("V-1", "mixed units must not produce a numeric range (min/max across kg and lb is meaningless)", mixed.w7.min == null && mixed.w7.max == null, "min=${mixed.w7.min} max=${mixed.w7.max} while mixedUnits=true")
    val absurd = VitalsTrend.series(listOf(v("1", "Weight (kg)", "99999", t0), v("2", "SpO2 (%)", "150", t0), v("3", "Blood pressure", "20/200", t0), v("4", "Heart rate", "0.001", t0)), t0 + HOUR, ist)
    finding("V-2", "impossible numbers (weight 99999 kg, SpO2 150 %, BP 20/200, heart rate 0.001) are not accepted as readings or are flagged unusable",
        absurd.all { it.points.isEmpty() }, absurd.map { it.kind to it.points.size })
    val sameDay = VitalsTrend.series(listOf(v("1", "Weight (kg)", "70", t0), v("2", "Weight (kg)", "71", t0 + HOUR)), t0 + 2 * HOUR, ist).first()
    check("several readings in one day: one point, the latest", sameDay.points.size == 1 && sameDay.points[0].value == 71.0)
    check("a reading dated tomorrow is skipped, not trended", VitalsTrend.series(listOf(v("1", "Weight (kg)", "70", t0 + 3 * 24 * HOUR)), t0, ist).first().skipped == 1)
    check("blood pressure needs a pair; a single number is skipped", VitalsTrend.series(listOf(v("1", "Blood pressure", "120", t0)), t0, ist).first().skipped == 1)
    check("deleted readings are never trended", VitalsTrend.series(listOf(v("1", "Weight (kg)", "70", t0) + ("isDeleted" to true)), t0, ist).isEmpty())
    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures")
    if (failures > 0) System.exit(1)
}
