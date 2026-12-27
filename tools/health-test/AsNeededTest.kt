import com.familyhub.app.health.AsNeeded
import com.familyhub.app.health.HealthMath
import com.familyhub.app.health.MedicineLedger
import com.familyhub.app.health.MedicineModel
import java.math.BigDecimal
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

// Doses of a medicine taken when needed: stock, undo, two phones, travel and what is said about them. Run line: see unit-tests.yml.
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; println("FAIL $what") } }
private val india = ZoneId.of("Asia/Kolkata")
private fun ms(t: String, z: ZoneId = india) = LocalDateTime.parse(t).atZone(z).toInstant().toEpochMilli()
private fun apply(doc: Map<String, Any?>, u: Map<String, Any?>): Map<String, Any?> = HashMap(doc).also { d ->
    for ((k, v) in u) if ('.' in k) { val f = k.substringBefore('.'); d[f] = ((d[f] as? Map<*, *>).orEmpty().entries.associate { it.key as String to it.value }) + (k.substringAfter('.') to v) } else d[k] = v
}
private var n = 0
private fun take(doc: Map<String, Any?>, at: Long, amount: String? = "1", unit: String = "tablet", z: ZoneId = india, id: String = "tk-${++n}", now: Long = at): Map<String, Any?>? =
    AsNeeded.take(doc, AsNeeded.slotAt(at, z), at, amount?.let(::BigDecimal), unit, now, id)?.let { apply(doc, it.updates) }

fun main() {
    val med = mapOf<String, Any?>("type" to "medicine", "title" to "Tablet B", "frequency" to "As needed", "unit" to "tablet", "stock" to 10.0)
    val t1 = ms("2026-12-20T14:20:35"); val t2 = ms("2026-12-20T18:05")
    val one = take(med, t1, "2")!!
    check(MedicineLedger.stockOf(one) == 8.0 && AsNeeded.doses(one, india) == listOf(AsNeeded.Dose("20261220_1420", t1, "2 tablet")), "one dose: ${AsNeeded.doses(one, india)}")
    val two = take(one, t2, "0.5")!!
    check(MedicineLedger.stockOf(two) == 7.5 && AsNeeded.doses(two, india).map { it.at to it.amount } == listOf(t2 to "0.5 tablet", t1 to "2 tablet"), "newest first, exact amounts")
    check(take(two, t1 + 20_000, "1") == null && take(two, t2, "1", id = "tk-again") == null, "the same minute is never counted twice")
    check(MedicineModel.supply(two, india, t2).label == null && MedicineModel.dueOn(two, india, LocalDate.parse("2026-12-20")).isEmpty(), "never due, no refill guess")
    val short = take(med + ("stock" to 1.0), t1, "2")!!
    check(MedicineLedger.stockOf(short) == 0.0 && MedicineModel.supply(short, india, t2).label == "Out of stock", "stock never goes below zero")
    check(MedicineLedger.stockOf(take(med - "stock", t1)!!) == null, "no count stays no count")

    // Removing gives back exactly what that dose used
    val undone = apply(two, MedicineLedger.undo(two, "20261220_1420", t2 + 1000, "ud-1")!!.updates)
    check(MedicineLedger.stockOf(undone) == 9.5 && AsNeeded.doses(undone, india).map { it.slot } == listOf("20261220_1805"), "removed: ${MedicineLedger.stockOf(undone)}")
    val again = take(undone, t1, "3", now = t2 + 5000)!!
    check(MedicineLedger.stockOf(again) == 6.5 && AsNeeded.doses(again, india).last().amount == "3 tablet", "marked again with another amount")

    // Two phones offline: both doses stay, the same minute counts once
    val a = AsNeeded.take(med, "20261220_1420", t1, BigDecimal(1), "tablet", t1, "tk-a")!!.updates; val b = AsNeeded.take(med, "20261220_1500", t1 + 2_400_000, BigDecimal(1), "tablet", t1 + 2_400_000, "tk-b")!!.updates
    check(MedicineLedger.stockOf(apply(apply(med, a), b).minus("ledgerMirror")) == 8.0 && AsNeeded.doses(apply(apply(med, a), b), india).size == 2, "two phones, two doses")
    val same = AsNeeded.take(med, "20261220_1420", t1 + 9000, BigDecimal(1), "tablet", t1 + 9000, "tk-c")!!.updates
    check(MedicineLedger.stockOf(apply(apply(med, a), same).minus("ledgerMirror")) == 9.0, "two phones, one minute")

    // The unit the person saw must be the unit of the medicine
    check(runCatching { AsNeeded.take(med + ("unit" to "mL"), "20261220_1420", t1, BigDecimal(5), "tablet", t1, "tk-u") }.exceptionOrNull() is IllegalStateException, "changed unit is refused")
    val said = take(med, t1, null, "")!!
    check(MedicineLedger.stockOf(said) == 9.0 && AsNeeded.doses(said, india).single().amount == null, "without an amount: one is counted, none is shown as entered")

    // Suggested amount: never a guess for a liquid or a weight
    check(AsNeeded.suggested(med, india) == "1" && AsNeeded.suggested(two, india) == "0.5" && AsNeeded.suggested(med + ("unit" to "mL"), india) == "" && AsNeeded.suggested(med + ("unit" to "mg"), india) == "", "suggested")
    check(AsNeeded.suggested(two + ("unit" to "puff"), india) == "1" && AsNeeded.suggested(take(med + ("unit" to "half pack"), t1, "3", "half pack")!!, india) == "3", "suggested after another unit, own unit with a space")

    // The time that has passed is right after a journey and a clock change; doses marked elsewhere use the clock time
    val ny = ZoneId.of("America/New_York")
    check(AsNeeded.ago(AsNeeded.doses(two, ny).first().at, t2 + 3 * 3_600_000L) == "3 h ago", "after a journey")
    val fall = ms("2026-11-01T00:30", ny)
    check(AsNeeded.ago(AsNeeded.doses(take(med, fall, z = ny)!!, ny).single().at, ms("2026-11-01T03:30", ny)) == "4 h ago", "the night the clocks go back")
    check(AsNeeded.doses(mapOf("taken" to mapOf("20261220_0800" to true, "20261221_0800" to false, "bad" to true, "20261399_9999" to true, "20260231_0800" to true)), india) == listOf(AsNeeded.Dose("20261220_0800", ms("2026-12-20T08:00"), null)), "earlier fixed times count, damaged marks do not")
    check(AsNeeded.doses(mapOf("taken" to "x", "takenAt" to 5), india).isEmpty(), "damaged record")

    // The same clock time twice in one day: both doses are kept, each with its own moment
    val london = ZoneId.of("Europe/London")
    val home = ms("2026-12-20T10:30"); val there = ms("2026-12-20T10:30", london)
    val both = take(take(med, home)!!, there, z = london)
    check(both != null && AsNeeded.doses(both, london).map { it.at } == listOf(there, home), "10:30 in India and 10:30 in London: " + both?.let { AsNeeded.doses(it, london) })
    check(take(both!!, there, z = london) == null && take(both, home) == null, "the same dose twice is still refused")
    val second = ms("2026-11-01T01:30", ny) + 3_600_000L
    check(take(take(med, second - 3_600_000L, z = ny)!!, second, z = ny)?.let { AsNeeded.doses(it, ny).size } == 2, "1:30 twice when the clocks go back")
    val late = take(take(med, ms("2026-12-20T23:59"))!!, ms("2026-12-20T23:59", london), z = london)
    check(late != null && (late["taken"] as Map<*, *>).keys == setOf("20261220_2359", "20261221_0000"), "over midnight: ${late?.get("taken")}")
    check(take(med + ("taken" to mapOf("20261220_1030" to true)), there, z = london) == null, "a mark without a moment is not doubled")

    // What is said
    val now = ms("2026-12-20T20:00")
    for ((min, want) in listOf(0L to "just now", 1L to "1 min ago", 59L to "59 min ago", 60L to "1 h ago", 190L to "3 h 10 min ago", 1439L to "23 h 59 min ago", 1440L to "1 day ago", 2880L to "2 days ago", -5L to ""))
        check(AsNeeded.ago(now - min * 60_000L, now) == want, "$min min: ${AsNeeded.ago(now - min * 60_000L, now)}")
    check(AsNeeded.ago(now - 239 * 60_000L - 59_000L, now) == "3 h 59 min ago", "rounded down, never up")
    val d = AsNeeded.doses(two, india)
    check(AsNeeded.lastDay(d, t1 + 24 * 3_600_000L - 1).size == 2 && AsNeeded.lastDay(d, t1 + 24 * 3_600_000L).size == 1, "the last 24 hours")

    // Never in the share of doses taken, not even after it gets fixed times
    fun share(doc: Map<String, Any?>) = HealthMath.adherence(listOf(HealthMath.MedPlan(emptyList(), null, null, (doc["taken"] as Map<*, *>).filter { it.value == true }.keys.map { it as String }.toSet(),
        timesOn = { y, m, dd -> MedicineModel.adherenceTimesOn(doc, ZoneId.systemDefault(), LocalDate.of(y, m, dd), t2) })), t2).scheduled
    check(share(two) == 0, "not counted as due")

    println("AsNeeded: $checks checks, $fails failures")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
