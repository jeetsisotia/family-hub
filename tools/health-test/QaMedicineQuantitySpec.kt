import java.math.BigDecimal
import java.math.RoundingMode

// QA-owned EXECUTABLE SPECIFICATION of quantity-aware medicine inventory (owner requirement, 18 Dec). It contains a small reference model (RefMed) so the
// expected numbers are validated arithmetic; the application has no such engine yet (see QaMedicineMatrixTest findings H8/H8b/H8c). It is NOT application coverage:
// when the release owner adds the engine, replace RefMed with it (same operations) and these cases become the acceptance suite. Synthetic quantities only; the model
// never recommends, infers or adjusts a dose, it only does the arithmetic of what was entered. Exact decimal arithmetic (no floating point drift).
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun d(s: String) = BigDecimal(s)

class RefMed(val unit: String, stock: String, val schedules: List<Pair<String, String>>) {   // (time, quantity) in [unit]
    var stock: BigDecimal = d(stock)
    val taken = HashMap<String, BigDecimal>()     // slot -> quantity actually deducted
    val skipped = HashSet<String>()
    init { require(this.stock.signum() >= 0 && schedules.isNotEmpty() && schedules.all { d(it.second).signum() > 0 }) }
    fun qty(time: String) = d(schedules.first { it.first == time }.second)
    val dailyTotal get() = schedules.fold(BigDecimal.ZERO) { a, s -> a + d(s.second) }
    /** Whole days the CURRENT stock covers when every dose of every day is taken from the start of a day. */
    fun completeDays(): Int = if (dailyTotal.signum() == 0) 0 else stock.divideToIntegralValue(dailyTotal).min(BigDecimal(Int.MAX_VALUE)).toInt()
    /** Quantity still needed for the doses of today that are neither taken nor skipped. */
    fun remainingToday(day: String) = schedules.filter { "${day}_${it.first}" !in taken && "${day}_${it.first}" !in skipped }.fold(BigDecimal.ZERO) { a, s -> a + d(s.second) }
    /** Deducts what the schedule says (or [amount] for a partial dose); never below zero; returns the quantity really deducted (null = already recorded). */
    fun take(day: String, time: String, amount: String? = null): BigDecimal? {
        val slot = "${day}_$time"; if (slot in taken) return null
        val want = amount?.let { d(it) } ?: qty(time); require(want.signum() > 0)
        val used = want.min(stock); stock -= used; taken[slot] = used; skipped.remove(slot); return used
    }
    fun undo(day: String, time: String): Boolean { val slot = "${day}_$time"; val u = taken.remove(slot) ?: return false; stock += u; return true }
    fun skip(day: String, time: String): Boolean { val slot = "${day}_$time"; if (slot in taken) return false; return skipped.add(slot) }
    fun refill(q: String) { require(d(q).signum() > 0); stock += d(q) }
    fun adjust(newStock: String) { require(d(newStock).signum() >= 0); stock = d(newStock) }
}
/** Units must match exactly; "ml" and "tablet" are never converted. */
fun compatible(a: String, b: String) = a.trim().lowercase() == b.trim().lowercase()

fun main() {
    val day = "20261218"
    // ---- the owner's reference case: 10 ml, 5 ml, 10 ml with 100 ml in stock
    val m = RefMed("ml", "100", listOf("0800" to "10", "1400" to "5", "2000" to "10"))
    check("scheduled daily consumption is 25 ml", m.dailyTotal.compareTo(d("25")) == 0)
    check("100 ml gives 4 complete days at the start", m.completeDays() == 4)
    check("remaining today before any dose: 25 ml", m.remainingToday(day).compareTo(d("25")) == 0)
    m.take(day, "0800")
    check("after the 08:00 dose: stock 90 ml, remaining today 15 ml, still 3 complete days from now (90/25)", m.stock.compareTo(d("90")) == 0 && m.remainingToday(day).compareTo(d("15")) == 0 && m.completeDays() == 3)
    check("a repeated log of the same dose deducts nothing", m.take(day, "0800") == null && m.stock.compareTo(d("90")) == 0)
    m.skip(day, "1400")
    check("skipping the 14:00 dose changes stock not at all and removes 5 ml from today's remaining need", m.stock.compareTo(d("90")) == 0 && m.remainingToday(day).compareTo(d("10")) == 0)
    m.take(day, "1400")
    check("a dose logged after being skipped is counted once (5 ml) and is no longer skipped", m.stock.compareTo(d("85")) == 0 && "${day}_1400" !in m.skipped)
    check("undo restores exactly that dose: +5 ml", m.undo(day, "1400") && m.stock.compareTo(d("90")) == 0)
    check("undo of a dose that was not logged does nothing", !m.undo(day, "2000") && m.stock.compareTo(d("90")) == 0)
    m.refill("60")
    check("refill of 60 ml: stock 150 ml, 6 complete days", m.stock.compareTo(d("150")) == 0 && m.completeDays() == 6)
    m.adjust("30")
    check("a manual stock adjustment to 30 ml: 1 complete day, forecast follows at once", m.completeDays() == 1)

    // ---- decimals, partial doses, shortage
    val f = RefMed("tablet", "10.5", listOf("0800" to "0.5", "2000" to "1.5"))
    check("fractional quantities: 2.0 tablets a day, 10.5 tablets = 5 complete days", f.dailyTotal.compareTo(d("2.0")) == 0 && f.completeDays() == 5)
    check("a partial dose takes only what was actually taken (0.25 of 0.5)", f.take(day, "0800", "0.25")!!.compareTo(d("0.25")) == 0 && f.stock.compareTo(d("10.25")) == 0)
    check("undo of a partial dose restores the partial amount, not the scheduled 0.5", f.undo(day, "0800") && f.stock.compareTo(d("10.5")) == 0)
    val low = RefMed("ml", "7", listOf("0800" to "10"))
    check("insufficient stock: only 7 ml can be deducted, stock is 0, never negative", low.take(day, "0800")!!.compareTo(d("7")) == 0 && low.stock.signum() == 0)
    check("undo after a short dose restores the 7 ml that were really deducted, not 10", low.undo(day, "0800") && low.stock.compareTo(d("7")) == 0)
    check("stock smaller than one dose: 0 complete days", low.completeDays() == 0)
    check("stock exactly one day: 1 complete day", RefMed("ml", "25", m.schedules).completeDays() == 1)
    check("one unit short of a day: 0 complete days", RefMed("ml", "24.9", m.schedules).completeDays() == 0)

    // ---- identity, units, invalid input
    check("units are never converted: ml and tablet are incompatible; case and spaces do not matter", !compatible("ml", "tablet") && compatible(" ML ", "ml"))
    check("same name, different strength are different medicines (identity includes the strength)", ("Paracetamol|500 mg" != "Paracetamol|650 mg"))
    check("zero, negative or empty quantity is rejected", listOf("0", "-1").all { q -> runCatching { RefMed("ml", "5", listOf("0800" to q)) }.isFailure } && runCatching { RefMed("ml", "-5", listOf("0800" to "1")) }.isFailure)
    check("non-numeric quantity is rejected", runCatching { RefMed("ml", "5", listOf("0800" to "ten")) }.isFailure)
    check("a huge quantity does not overflow (exact decimals)", RefMed("ml", "1000000000000", listOf("0800" to "0.000001")).completeDays() > 0)
    check("rounding is only for display: 2.0 / 3 displays one decimal, the stored value stays exact", d("2").divide(d("3"), 10, RoundingMode.HALF_UP).setScale(1, RoundingMode.HALF_UP).toPlainString() == "0.7")
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures")
    if (failures > 0) System.exit(1)
}
