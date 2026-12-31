import com.familyhub.app.health.HealthMath
import com.familyhub.app.health.VitalsTrend
import java.util.Calendar
import java.util.TimeZone

// Independent regression tests (synthetic data) for VitalsTrend: per-day latest, windows, units, duplicates, ownership.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) {
    if (ok) println("PASS $name") else { failures++; println("FAIL $name" + (if (detail != null) " -> $detail" else "")) }
}

val IST = TimeZone.getTimeZone("Asia/Kolkata")
val NYC = TimeZone.getTimeZone("America/New_York")
fun ms(z: TimeZone, y: Int, m: Int, d: Int, h: Int = 9, mi: Int = 0): Long =
    Calendar.getInstance(z).apply { clear(); set(y, m - 1, d, h, mi, 0) }.timeInMillis
fun vital(id: String, kind: String, value: String, at: Long, extra: Map<String, Any?> = emptyMap()): Map<String, Any?> =
    mapOf("id" to id, "type" to "vital", "kind" to kind, "value" to value, "dateMillis" to at) + extra

fun main() {
    val now = ms(IST, 2026, 12, 18, 20)
    fun s(recs: List<Map<String, Any?>>, kind: String, z: TimeZone = IST, n: Long = now, inc: (Map<String, Any?>) -> Boolean = { true }) =
        VitalsTrend.series(recs, n, z, inc).firstOrNull { it.kind == kind }

    // ---- parsing
    for ((txt, a) in listOf("72.5" to 72.5, "72,5" to 72.5, " 72.5 kg " to 72.5, "63" to 63.0)) {
        val r = s(listOf(vital("p", "Weight (kg)", txt, now - 3_600_000)), "Weight (kg)")
        check("parse '$txt'", r?.points?.singleOrNull()?.value == a, r)
    }
    check("weight unit defaults to kg, text unit wins", s(listOf(vital("a", "Weight (kg)", "70", now - 1000), vital("b", "Weight (kg)", "70 lb", now - 2 * 86_400_000L)), "Weight (kg)")!!.points.map { it.unit } == listOf("lb", "kg"))
    for (bad in listOf("abc", "0", "-5", "", "120/80", "NaN", "1e3", "7 2", "72.5.1")) {
        val r = s(listOf(vital("x", "Weight (kg)", bad, now - 1000)), "Weight (kg)")
        check("weight rejects '$bad'", r != null && r.points.isEmpty() && r.skipped == 1, r)
    }
    val bp = s(listOf(vital("b1", "Blood pressure", "120/80", now - 1000)), "Blood pressure")!!
    check("blood pressure pair parsed", bp.points.single().let { it.value == 120.0 && it.second == 80.0 && it.unit == "mmHg" }, bp)
    check("blood pressure with spaces and unit", s(listOf(vital("b", "Blood pressure", "118 / 76 mmHg", now - 1000)), "Blood pressure")!!.points.single().second == 76.0)
    check("blood pressure needs a pair", s(listOf(vital("b", "Blood pressure", "120", now - 1000)), "Blood pressure")!!.skipped == 1)
    check("numeric value field (not text) is accepted", s(listOf(mapOf("id" to "n", "type" to "vital", "kind" to "Heart rate", "value" to 72.0, "dateMillis" to now - 1000)), "Heart rate")!!.points.single().value == 72.0)
    check("temperature has no assumed unit", s(listOf(vital("t", "Temperature", "98.6", now - 1000)), "Temperature")!!.points.single().unit == null)

    // ---- ownership, deletion, type
    val mine = vital("m", "Weight (kg)", "70", now - 1000, mapOf("memberUid" to "u1"))
    val theirs = vital("o", "Weight (kg)", "99", now - 2000, mapOf("memberUid" to "u2"))
    val gone = vital("d", "Weight (kg)", "50", now - 3000, mapOf("memberUid" to "u1", "isDeleted" to true))
    val notVital = mapOf("id" to "w", "type" to "workout", "kind" to "Weight (kg)", "value" to "10", "dateMillis" to now - 1000)
    val r1 = s(listOf(mine, theirs, gone, notVital), "Weight (kg)", inc = { HealthMath.isPersonalMeasurement(it, "u1", "Asha", listOf("Ravi")) })
    check("other person's, deleted and non-vital records are excluded", r1!!.points.map { it.recordId } == listOf("m"), r1)
    check("deleted record is dropped even with include = all", s(listOf(gone), "Weight (kg)") == null)

    // ---- per-day latest and duplicate collapse
    val d = ms(IST, 2026, 12, 10, 8)
    val day = listOf(vital("e", "Weight (kg)", "71", d), vital("l", "Weight (kg)", "70.4", d + 8 * 3_600_000L), vital("m2", "Weight (kg)", "70.8", d + 3_600_000L))
    check("same day: the latest reading by time is kept", s(day, "Weight (kg)")!!.points.single().value == 70.4)
    val dup = listOf(vital("a", "Weight (kg)", "70", d), vital("b", "Weight (kg)", "70", d))
    check("the same reading saved twice collapses to one point", s(dup, "Weight (kg)")!!.points.size == 1)
    val tie = listOf(vital("a", "Weight (kg)", "70", d, mapOf("updatedAt" to 5L)), vital("b", "Weight (kg)", "72", d, mapOf("updatedAt" to 9L)))
    check("two different values at the same moment: the later edit wins", s(tie, "Weight (kg)")!!.points.single().value == 72.0)
    val tie2 = listOf(vital("a", "Weight (kg)", "70", d), vital("b", "Weight (kg)", "72", d))
    check("a complete tie is resolved the same way whatever the input order", s(tie2, "Weight (kg)")!!.points.single().value == s(tie2.reversed(), "Weight (kg)")!!.points.single().value)
    val many = (1..9).map { vital("v$it", "Weight (kg)", (60 + it).toString(), ms(IST, 2026, 12, it, 7 + it % 3)) }
    check("result does not depend on the order of the records", s(many, "Weight (kg)") == s(many.shuffled(java.util.Random(7)), "Weight (kg)") && s(many, "Weight (kg)") == s(many.reversed(), "Weight (kg)"))
    check("points are oldest first", s(many.reversed(), "Weight (kg)")!!.points.map { it.value } == (61..69).map { it.toDouble() })

    // ---- windows
    val ser = (0..100 step 1).map { i -> vital("w$i", "Weight (kg)", (80 - i * 0.1).toString().take(5), ms(IST, 2026, 12, 18, 9) - i * 86_400_000L) }
    val w = s(ser, "Weight (kg)")!!
    check("7-day window = today and the 6 days before", w.w7.count == 7, w.w7.count)
    check("30-day window count", w.w30.count == 30, w.w30.count)
    check("90-day window count", w.w90.count == 90, w.w90.count)
    check("window change = last minus first (7 days)", w.w7.change != null && Math.abs(w.w7.change!! - (w.w7.last!!.value - w.w7.first!!.value)) < 1e-9 && w.w7.change!! > 0, w.w7)
    val last30 = w.points.filter { it.atMillis >= ms(IST, 2026, 12, 18, 9) - 29 * 86_400_000L - 3_600_000L }.map { it.value }
    check("window min and max", w.w30.min == last30.minOrNull() && w.w30.max == last30.maxOrNull(), w.w30)
    val one = s(listOf(vital("o", "Weight (kg)", "70", now - 1000)), "Weight (kg)")!!
    check("one reading: no change is invented", one.w7.count == 1 && one.w7.change == null && one.w30.change == null)
    val oldOnly = s(listOf(vital("o", "Weight (kg)", "70", now - 200L * 86_400_000L)), "Weight (kg)")!!
    check("only an old reading: empty windows, series still lists it", oldOnly.points.size == 1 && oldOnly.w90.count == 0 && oldOnly.w90.first == null && oldOnly.w90.min == null)
    val bpS = s(listOf(vital("a", "Blood pressure", "130/85", now - 5 * 86_400_000L), vital("b", "Blood pressure", "120/80", now - 1000)), "Blood pressure")!!
    check("blood pressure change per number", bpS.w7.change == -10.0 && bpS.w7.changeSecond == -5.0, bpS.w7)
    val mixed = s(listOf(vital("a", "Temperature", "98.6 F", now - 3 * 86_400_000L), vital("b", "Temperature", "37 C", now - 1000)), "Temperature")!!
    check("mixed units: flagged, no change computed", mixed.w7.mixedUnits && mixed.w7.change == null && mixed.w7.count == 2, mixed.w7)
    val same = s(listOf(vital("a", "Temperature", "98.6 F", now - 3 * 86_400_000L), vital("b", "Temperature", "99.1 F", now - 1000)), "Temperature")!!
    check("same unit: change computed", !same.w7.mixedUnits && Math.abs(same.w7.change!! - 0.5) < 1e-9)

    // ---- dates
    val future = s(listOf(vital("f", "Weight (kg)", "70", now + 3 * 86_400_000L), vital("g", "Weight (kg)", "71", now - 1000)), "Weight (kg)")!!
    check("a reading dated days in the future is skipped, not trended", future.points.size == 1 && future.skipped == 1)
    check("missing or zero date is skipped", s(listOf(mapOf("id" to "z", "type" to "vital", "kind" to "Weight (kg)", "value" to "70")), "Weight (kg)")!!.skipped == 1)
    val late = ms(IST, 2026, 12, 17, 23, 59); val early = ms(IST, 2026, 12, 18, 0, 1)
    check("11:59 pm and 12:01 am are different days", s(listOf(vital("a", "Weight (kg)", "70", late), vital("b", "Weight (kg)", "71", early)), "Weight (kg)")!!.points.size == 2)
    val nNow = ms(NYC, 2026, 11, 2, 20)       // US clocks go back on 1 Nov 2026
    val nyc = (0..6).map { vital("n$it", "Weight (kg)", (70 + it).toString(), ms(NYC, 2026, 11, 2, 9) - it * 86_400_000L + (if (it >= 2) 3_600_000L else 0L)) }
    val nS = s(nyc, "Weight (kg)", NYC, nNow)!!
    check("clock change (New York): seven consecutive days stay seven days", nS.points.size == 7 && nS.w7.count == 7, nS.points.map { it.dayKey })
    check("Auckland day key", VitalsTrend.dayKey(ms(TimeZone.getTimeZone("Pacific/Auckland"), 2026, 12, 18, 0, 30), TimeZone.getTimeZone("Pacific/Auckland")) == 20261218)

    // ---- kinds
    val mix = listOf(vital("a", "Weight (kg)", "70", now - 1000), vital("b", "Sugar fasting", "95", now - 1000), vital("c", "Other", "5", now - 1000), vital("d", "weight (kg)", "69", now - 2 * 86_400_000L))
    val all = VitalsTrend.series(mix, now, IST)
    check("kinds are separate series in order of first appearance, case-insensitive", all.map { it.kind } == listOf("Weight (kg)", "Sugar fasting", "Other") && all[0].points.size == 2, all.map { it.kind })
    check("empty input", VitalsTrend.series(emptyList(), now, IST).isEmpty())
    check("a kind with only unreadable values is still reported with its skipped count", VitalsTrend.series(listOf(vital("x", "Sleep (hours)", "lots", now - 1000)), now, IST).single().skipped == 1)

    // ---- the question before saving: the same rule the trends use
    for ((k, v) in listOf("Weight (kg)" to "72.5", "Weight (kg)" to "160 lb", "Blood pressure" to "120/80", "Sugar fasting" to "95", "Temperature" to "98.6 F",
        "SpO2 (%)" to "98", "Sleep (hours)" to "0.5", "Other" to "felt fine")) check("no question: $k $v", VitalsTrend.formQuestion(k, v) == null)
    for ((k, v) in listOf("Weight (kg)" to "99999", "SpO2 (%)" to "150", "Blood pressure" to "20/200", "Blood pressure" to "120", "Heart rate" to "0.001",
        "Sleep (hours)" to "30", "Sugar fasting" to "high")) check("asks: $k $v", VitalsTrend.formQuestion(k, v)?.contains("tap Save again") == true, VitalsTrend.formQuestion(k, v))

    check("sleep typed as a time gets an example", VitalsTrend.formQuestion("Sleep (hours)", "7:30")?.contains("(one number like 7.5)") == true, VitalsTrend.formQuestion("Sleep (hours)", "7:30"))
    check("others are not told about 7.5", VitalsTrend.formQuestion("Weight (kg)", "7:30")?.contains("(one number)") == true)

    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures")
    if (failures > 0) System.exit(1)
}
