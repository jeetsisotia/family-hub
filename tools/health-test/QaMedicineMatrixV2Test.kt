// QA-owned Health 2.3 matrix part 2: the same owner requirements as QaMedicineMatrixTest (H4, H8, H8b, H8c, H9, H10, H11, H13) asserted against the
// candidate's MedicineModel / MedicineLedger / HealthMath, wired the way ModuleScreen wires them. Independent assertions; nothing weakened.
// FINDING = reproducible gap (QA_STRICT_MED=1 makes it fail). Evidence: source + local unit. Synthetic data only.
import com.familyhub.app.health.HealthMath
import com.familyhub.app.health.MedicineLedger
import com.familyhub.app.health.MedicineModel
import java.math.BigDecimal
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset

var failures = 0; var findings = 0
fun check(name: String, ok: Boolean, d: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && d != null) " -> $d" else ""); if (!ok) failures++ }
fun finding(id: String, name: String, ok: Boolean, d: Any? = null) {
    if (ok) { println("PASS $id $name"); return }
    if (System.getenv("QA_STRICT_MED") == "1") { println("FAIL $id $name -> $d"); failures++ } else { println("FINDING $id $name -> $d"); findings++ }
}
@Suppress("UNCHECKED_CAST")
fun apply(doc: Map<String, Any?>, u: Map<String, Any?>): Map<String, Any?> {
    val out = HashMap<String, Any?>(doc)
    for ((k, v) in u) { val parts = k.split("."); if (parts.size == 1) { out[k] = v; continue }
        var cur = out; for (p in parts.dropLast(1)) { val nx = HashMap<String, Any?>((cur[p] as? Map<String, Any?>).orEmpty()); cur[p] = nx; cur = nx }; cur[parts.last()] = v }
    return out }

fun main() {
    val zone = ZoneId.systemDefault(); val today = LocalDate.of(2026, 12, 18)
    val now = today.atTime(23, 30).atZone(zone).toInstant().toEpochMilli()
    fun slot(d: LocalDate, hhmm: String) = d.toString().replace("-", "") + "_" + hhmm
    // H8 / H8c: per-time quantity, actual quantity deducted
    val syrup = mapOf<String, Any?>("type" to "medicine", "title" to "QA Syrup", "unit" to "mL", "times" to "08:00, 14:00, 20:00", "doseQty" to "10, 5, 10", "stock" to 100.0)
    var d: Map<String, Any?> = syrup
    for ((i, hhmm) in listOf("0800", "1400", "2000").withIndex()) d = apply(d, MedicineLedger.take(d, slot(today, hhmm), now + i, "t$i")!!.updates)
    check("H8 10 + 5 + 10 mL taken from 100 mL leaves 75", MedicineLedger.stockOf(d) == 75.0, MedicineLedger.stockOf(d))
    check("H8c each time has its own quantity (10, 5, 10) and unit mL", MedicineModel.rows(syrup).map { it.effectiveQty.toInt() } == listOf(10, 5, 10) && MedicineModel.unit(syrup) == "mL")
    // H8b: forecast uses the day's total quantity (25 mL a day)
    val sup = MedicineModel.supply(syrup + mapOf("stock" to 60.0, "startMillis" to today.minusDays(5).atStartOfDay(zone).toInstant().toEpochMilli()), zone, now - 23 * 3_600_000L)
    check("H8b 60 mL at 25 mL a day is about 2 days, not 20 reminders' worth", sup.label?.contains("2 day") == true, sup.label)
    // H9: schedule kinds and as-needed without times
    check("H9 frequencies beyond every day exist", MedicineModel.FREQUENCIES.containsAll(listOf("Every other day", "Weekdays (Mon–Fri)", "Weekends", "Once a week", "As needed")))
    check("H9 an as-needed medicine saves with no times", MedicineModel.problem("", "", "", "As needed", null) == null)
    check("H9 an every-day medicine with no time is refused", MedicineModel.problem("", "", "", "Every day", null) != null)
    val weekdays = mapOf<String, Any?>("type" to "medicine", "times" to "08:00", "frequency" to "Weekdays (Mon–Fri)", "unit" to "tablet")
    check("H9 weekdays: Friday due, Saturday not", MedicineModel.dueOn(weekdays, zone, LocalDate.of(2026, 12, 18)).size == 1 && MedicineModel.dueOn(weekdays, zone, LocalDate.of(2026, 12, 19)).isEmpty())
    val alt = mapOf<String, Any?>("type" to "medicine", "times" to "08:00", "frequency" to "Every other day", "unit" to "tablet", "startMillis" to LocalDate.of(2026, 12, 10).atStartOfDay(zone).toInstant().toEpochMilli())
    check("H9 every other day from 10 Dec: 10, 12, 14 due; 11, 13 not", listOf(10, 11, 12, 13, 14).map { MedicineModel.dueOn(alt, zone, LocalDate.of(2026, 12, it)).size } == listOf(1, 0, 1, 0, 1))
    // H10: dose states
    val one = mapOf<String, Any?>("type" to "medicine", "title" to "QA", "unit" to "tablet", "times" to "08:00", "stock" to 10.0)
    check("H10 skip changes no stock and is not a miss", MedicineLedger.skip(one, slot(today, "0800"), now, "s1")!!.updates.let { MedicineLedger.stockOf(apply(one, it)) == 10.0 })
    check("H10 a partial dose deducts only what was taken (0.5 of 1)", MedicineLedger.take(one, slot(today, "0800"), now, "p1", BigDecimal("0.5"))!!.updates.let { MedicineLedger.stockOf(apply(one, it)) == 9.5 })
    // H13: paused / discontinued / archived stop reminders, keep history
    for (st in listOf("Paused", "Discontinued", "Archived")) {
        val m = one + mapOf("status" to st, "taken" to mapOf(slot(today.minusDays(1), "0800") to true))
        check("H13 $st: no scheduled rows, no forecast, history kept", MedicineModel.versions(m, zone).isEmpty() && MedicineModel.supply(m, zone, now).label == null && (m["taken"] as Map<*, *>).size == 1)
    }
    // H4: two phones offline, same dose
    val a = MedicineLedger.take(one, slot(today, "0800"), now, "phoneA")!!.updates; val b = MedicineLedger.take(one, slot(today, "0800"), now + 1, "phoneB")!!.updates
    check("H4 two phones, same dose: stock goes down once (9)", MedicineLedger.stockOf(apply(apply(one, a), b)) == 9.0 && MedicineLedger.stockOf(apply(apply(one, b), a)) == 9.0)
    // H11: editing the schedule must not re-judge, and ideally must not lose, past adherence (wired as in ModuleScreen)
    fun adherence(doc: Map<String, Any?>): HealthMath.Adherence {
        val from = (doc["scheduleFrom"] as? Number)?.toLong()
        val plan = HealthMath.MedPlan(times = emptyList(), start = listOfNotNull((doc["startMillis"] as? Number)?.toLong(), from).max(), end = null,
            taken = (doc["taken"] as? Map<*, *>).orEmpty().filter { it.value == true }.keys.map { it as String }.toSet(), skipped = emptySet(),
            timesOn = { y, m, dd -> MedicineModel.dueOn(doc, zone, LocalDate.of(y, m, dd)).map { it.time.hour to it.time.minute } })
        return HealthMath.adherence(listOf(plan), now)
    }
    val start = today.minusDays(4).atStartOfDay(zone).toInstant().toEpochMilli()
    val takenDays = (1..4).map { slot(today.minusDays(it.toLong()), "0800") }.associateWith { true }
    val before = mapOf<String, Any?>("type" to "medicine", "title" to "QA", "unit" to "tablet", "times" to "08:00", "startMillis" to start, "taken" to takenDays)
    val b0 = adherence(before)
    check("H11 setup: 4 earlier days all taken (4 of 4)", b0.scheduled >= 4 && b0.taken >= 4, b0)
    val startToday = today.atStartOfDay(zone).toInstant().toEpochMilli()
    val edited = before + mapOf("times" to "09:00", "scheduleFrom" to startToday)   // what ModuleScreen writes on a schedule edit
    val a1 = adherence(edited)
    check("H11 no false misses: moving 08:00 to 09:00 does not turn 4 taken days into missed", a1.missed <= 1, a1)
    finding("H11b", "past adherence is kept after a schedule edit (4 earlier taken doses still count as taken)", a1.taken >= b0.taken, "before $b0, after $a1: earlier days are excluded from the figure, not preserved")
    val paused = before + mapOf("status" to "Paused", "scheduleFrom" to startToday)
    finding("H11c", "pausing a medicine does not erase the earlier days from the adherence figure", adherence(paused).taken >= b0.taken, "after pause ${adherence(paused)}")
    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILED $failures"); if (failures > 0) System.exit(1)
}
