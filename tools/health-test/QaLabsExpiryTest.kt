import com.familyhub.app.health.labs.*
import com.familyhub.app.health.inventory.*
import java.math.BigDecimal
import java.time.LocalDate
import kotlin.random.Random

// QA: lab result comparison and medicine expiry arithmetic. Synthetic data only.
//  kotlinc ../../app/src/main/java/com/familyhub/app/health/labs/LabResults.kt ../../app/src/main/java/com/familyhub/app/health/inventory/MedicineExpiry.kt QaLabsExpiryTest.kt -include-runtime -d t.jar && java -jar t.jar
var checks = 0; var fails = 0
fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; println("FAIL $what") } }
fun d(s: String) = BigDecimal(s)
fun r(id: String, test: String, v: String, u: String, lo: String?, hi: String?, on: String, seq: Long = 0) =
    LabResult(id, test, d(v), u, lo?.let(::d), hi?.let(::d), LocalDate.parse(on), seq)

fun main() {
    // L2 flag, edges included
    check(LabResults.flag(r("a", "Hb", "11.9", "g/dL", "12", "16", "2026-01-01")) == LabFlag.LOW, "below low")
    check(LabResults.flag(r("a", "Hb", "12", "g/dL", "12", "16", "2026-01-01")) == LabFlag.IN_RANGE, "low edge")
    check(LabResults.flag(r("a", "Hb", "16", "g/dL", "12", "16", "2026-01-01")) == LabFlag.IN_RANGE, "high edge")
    check(LabResults.flag(r("a", "Hb", "16.01", "g/dL", "12", "16", "2026-01-01")) == LabFlag.HIGH, "above high")
    check(LabResults.flag(r("a", "HbA1c", "9", "%", null, "5.7", "2026-01-01")) == LabFlag.HIGH, "only high bound")
    check(LabResults.flag(r("a", "HbA1c", "4", "%", null, "5.7", "2026-01-01")) == LabFlag.IN_RANGE, "only high bound, below it")
    check(LabResults.flag(r("a", "LDL", "5", "mg/dL", "10", null, "2026-01-01")) == LabFlag.LOW, "only low bound")
    check(LabResults.flag(r("a", "X", "5", "u", null, null, "2026-01-01")) == LabFlag.NO_RANGE, "no range")
    // L1 invalid never flagged, never in series
    val bad = listOf(r("b1", "", "5", "u", "1", "9", "2026-01-01"), r("b2", "X", "5", "", "1", "9", "2026-01-01"),
        r("b3", "X", "5", "u", "9", "1", "2026-01-01"), LabResult("b4", "X", BigDecimal("-1"), "u", null, null, LocalDate.parse("2026-01-01")))
    for (b in bad) { check(b.problem() != null, "invalid ${b.id}"); check(LabResults.flag(b) == LabFlag.NO_RANGE, "invalid not flagged ${b.id}") }
    check(LabResults.series(bad, "X").isEmpty(), "series drops invalid")
    // L4 series ordered by date, same day keeps latest entered, name matching ignores case/space
    val s = listOf(r("1", "Hb", "13", "g/dL", "12", "16", "2026-03-01"), r("2", " hb ", "10", "g/dL", "12", "16", "2026-01-01"),
        r("3", "HB", "11", "g/dL", "12", "16", "2026-01-01", seq = 5), r("4", "Hb", "12", "g/dL", "12", "16", "2026-02-01"))
    val ser = LabResults.series(s, "Hb")
    check(ser.map { it.id } == listOf("3", "4", "1"), "series order/dedup: ${ser.map { it.id }}")
    check(LabResults.trend(ser) == LabTrend.RISING, "rising")
    check(LabResults.trend(ser.take(1)) == null, "one result no trend")
    check(LabResults.trend(listOf(ser[0], ser[0].copy(id = "z", on = LocalDate.parse("2026-05-01")))) == LabTrend.STEADY, "steady")
    // L3 units never mixed: last result in other unit has no comparable previous
    val mixed = listOf(r("1", "Glucose", "90", "mg/dL", "70", "100", "2026-01-01"), r("2", "Glucose", "5", "mmol/L", "3.9", "5.6", "2026-02-01"))
    check(LabResults.trend(LabResults.series(mixed, "Glucose")) == null, "different units not compared")
    // needsAttention: latest per test only
    val att = LabResults.needsAttention(listOf(
        r("1", "Hb", "10", "g/dL", "12", "16", "2026-01-01"), r("2", "Hb", "13", "g/dL", "12", "16", "2026-02-01"),   // recovered: not listed
        r("3", "LDL", "190", "mg/dL", null, "130", "2026-02-10"), r("4", "TSH", "2", "mIU/L", "0.4", "4", "2026-02-11")))
    check(att.map { it.id } == listOf("3"), "needs attention: ${att.map { it.id }}")
    // wording never diagnoses
    for (f in LabFlag.values()) { val m = LabResults.message(f); check(!Regex("(?i)diagnos|you have|disease|take |stop ").containsMatchIn(m), "neutral wording $f") }
    check(LabResults.message(LabFlag.HIGH).contains("doctor") && LabResults.message(LabFlag.LOW).contains("doctor"), "doctor mention")
    // L5 follow-up
    val today = LocalDate.parse("2026-06-10")
    check(LabResults.followUp(LocalDate.parse("2026-06-09"), today) == FollowUpState.OVERDUE, "overdue")
    check(LabResults.followUp(today, today) == FollowUpState.DUE_SOON, "today due soon")
    check(LabResults.followUp(LocalDate.parse("2026-06-17"), today) == FollowUpState.DUE_SOON, "7 days")
    check(LabResults.followUp(LocalDate.parse("2026-06-18"), today) == FollowUpState.LATER, "8 days")
    // property: flag matches definition; series strictly increasing dates; insertion order irrelevant
    val rnd = Random(7)
    repeat(3000) {
        val lo = if (rnd.nextBoolean()) BigDecimal(rnd.nextInt(0, 50)) else null
        val hi = if (rnd.nextBoolean()) (lo ?: BigDecimal.ZERO) + BigDecimal(rnd.nextInt(0, 50)) else null
        val v = BigDecimal(rnd.nextInt(0, 120))
        val x = LabResult("p", "T", v, "u", lo, hi, today)
        val exp = when { lo == null && hi == null -> LabFlag.NO_RANGE; lo != null && v < lo -> LabFlag.LOW; hi != null && v > hi -> LabFlag.HIGH; else -> LabFlag.IN_RANGE }
        check(LabResults.flag(x) == exp, "prop flag $v $lo $hi")
    }
    repeat(500) {
        val list = (1..rnd.nextInt(1, 12)).map { i -> r("i$i", "T", rnd.nextInt(0, 30).toString(), "u", "5", "20", LocalDate.of(2026, 1, 1).plusDays(rnd.nextLong(0, 6)).toString(), seq = i.toLong()) }
        val a = LabResults.series(list, "T"); val b = LabResults.series(list.shuffled(rnd), "T")
        check(a == b, "prop series order independent")
        check(a.zipWithNext().all { (p, q) -> p.on < q.on }, "prop series strictly dated")
    }
    // X1/X2/X3 expiry
    check(MedicineExpiry.parse("08/2026") == LocalDate.parse("2026-08-31"), "month end")
    check(MedicineExpiry.parse("2/2028") == LocalDate.parse("2028-02-29"), "leap Feb")
    check(MedicineExpiry.parse("2026-08-15") == LocalDate.parse("2026-08-15"), "iso")
    for (bad2 in listOf("", "13/2026", "00/2026", "2026-02-30", "08/26", "soon", "08-2026x")) check(MedicineExpiry.parse(bad2) == null, "reject '$bad2'")
    check(MedicineExpiry.parse(null) == null, "null")
    val t = LocalDate.parse("2026-06-10")
    check(MedicineExpiry.state(LocalDate.parse("2026-06-09"), t) == ExpiryState.EXPIRED, "yesterday expired")
    check(MedicineExpiry.state(t, t) == ExpiryState.EXPIRES_SOON, "today still usable day, soon")
    check(MedicineExpiry.state(t.plusDays(30), t) == ExpiryState.EXPIRES_SOON, "30 days")
    check(MedicineExpiry.state(t.plusDays(31), t) == ExpiryState.OK, "31 days")
    check(MedicineExpiry.state(null, t) == ExpiryState.UNKNOWN, "unknown")
    check(MedicineExpiry.overall(listOf(t.minusDays(1), t.plusDays(200)), t) == ExpiryState.OK, "one good batch left")
    check(MedicineExpiry.overall(listOf(t.minusDays(1), t.plusDays(10)), t) == ExpiryState.EXPIRES_SOON, "good batch soon")
    check(MedicineExpiry.overall(listOf(t.minusDays(1), t.minusDays(5)), t) == ExpiryState.EXPIRED, "all expired")
    check(MedicineExpiry.overall(listOf(null, t.minusDays(1)), t) == ExpiryState.EXPIRED, "unknown + expired")
    check(MedicineExpiry.overall(emptyList(), t) == ExpiryState.UNKNOWN, "no batches")
    check(MedicineExpiry.message(ExpiryState.EXPIRED)!!.contains("pharmacist") && MedicineExpiry.message(ExpiryState.OK) == null, "expiry wording")
    println("QaLabsExpiry: $checks checks, $fails failures"); if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
