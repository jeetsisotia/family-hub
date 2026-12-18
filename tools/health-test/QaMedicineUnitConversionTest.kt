// QA-owned independent unit-conversion regression for candidate med-redesign (owner decision: exact compatible-unit conversion;
// incompatible units need an explicit new count; nothing inferred). Synthetic data only.
import com.familyhub.app.health.MedicineLedger
import com.familyhub.app.health.inventory.Units
import java.math.BigDecimal

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean, d: String = "") { n++; if (!ok) { fails++; println("FAIL $name $d") } }
private var seed = 99L
private fun rnd(b: Int): Int { seed = seed * 6364136223846793005L + 1442695040888963407L; return ((seed ushr 33) % b).toInt() }
@Suppress("UNCHECKED_CAST")
private fun apply(doc: Map<String, Any?>, u: Map<String, Any?>): Map<String, Any?> {
    val out = HashMap<String, Any?>(doc)
    for ((k, v) in u) { val parts = k.split("."); if (parts.size == 1) { out[k] = v; continue }
        var cur = out; for (p in parts.dropLast(1)) { val nx = HashMap<String, Any?>((cur[p] as? Map<String, Any?>).orEmpty()); cur[p] = nx; cur = nx }; cur[parts.last()] = v }
    return out }
private fun bd(s: String) = BigDecimal(s)

fun main() {
    // exact fixed ratios
    check("1 L = 1000 mL", Units.convert(bd("1"), "L", "mL")?.compareTo(bd("1000")) == 0)
    check("0.001 L = 1 mL", Units.convert(bd("0.001"), "L", "mL")?.compareTo(bd("1")) == 0)
    check("2.5 mL = 0.0025 L", Units.convert(bd("2.5"), "mL", "L")?.compareTo(bd("0.0025")) == 0)
    check("1 g = 1000 mg", Units.convert(bd("1"), "g", "mg")?.compareTo(bd("1000")) == 0)
    check("1 mg = 1000 mcg", Units.convert(bd("1"), "mg", "mcg")?.compareTo(bd("1000")) == 0)
    check("1 g = 1,000,000 mcg", Units.convert(bd("1"), "g", "mcg")?.compareTo(bd("1000000")) == 0)
    check("250 mcg = 0.25 mg", Units.convert(bd("250"), "mcg", "mg")?.compareTo(bd("0.25")) == 0)
    check("unit names ignore case and spaces", Units.convert(bd("1"), " ML ", "l")?.compareTo(bd("0.001")) == 0)
    // never inferred
    for ((a, b) in listOf("tablet" to "mL", "mg" to "mL", "drops" to "mL", "mL" to "mg", "tablet" to "mg", "capsule" to "g", "IU" to "mg", "puff" to "mL"))
        check("no conversion $a -> $b", Units.convert(bd("1"), a, b) == null && !Units.compatible(a, b))
    check("same unit is identity", Units.convert(bd("3.7"), "tablet", "tablet")?.compareTo(bd("3.7")) == 0)
    // property: round trip never drifts, any decimal up to 6 places, all pairs in a family
    val fam = listOf(listOf("mL", "L"), listOf("mcg", "mg", "g"))
    repeat(2000) {
        val v = bd("${rnd(100000)}.${rnd(1000000).toString().padStart(6, '0')}")
        for (f in fam) for (a in f) for (b in f) {
            var x = v; repeat(7) { x = Units.convert(Units.convert(x, a, b)!!, b, a)!! }
            check("round trip $a<->$b no drift", x.compareTo(v) == 0, "v=$v x=$x")
        }
    }
    // inside the ledger: unit change on a record keeps the real remaining quantity; takes use the new unit
    val base = mapOf<String, Any?>("type" to "medicine", "title" to "QA", "unit" to "mL", "times" to "08:00, 20:00", "doseQty" to "5, 2.5", "stock" to 100.0)
    var d = apply(base, MedicineLedger.take(base, "20261218_0800", 1_800_000_000_000L, "t1")!!.updates)
    check("start: 100 mL minus 5 = 95", MedicineLedger.stockOf(d) == 95.0)
    var clock = 1_800_000_001_000L; var id = 0
    // switch the display unit mL -> L -> mL ... 60 times, each time re-saving the form with the number shown
    repeat(60) { i ->
        val toL = i % 2 == 0
        val shownNow = MedicineLedger.stockOf(d)!!
        val newUnit = if (toL) "L" else "mL"
        val converted = if (toL) shownNow / 1000.0 else shownNow * 1000.0
        val saved = d + mapOf("unit" to newUnit, "stock" to converted)
        val extra = MedicineLedger.onFormSave(d, saved, clock++, "u${id++}")
        d = apply(saved, extra)
        check("unit switch $i keeps the real remaining quantity (95 mL)", Math.abs((if (toL) MedicineLedger.stockOf(d)!! * 1000.0 else MedicineLedger.stockOf(d)!!) - 95.0) < 1e-6,
            "stock=${MedicineLedger.stockOf(d)} unit=$newUnit extra=$extra")
    }
    // after an even number of switches the unit is mL again: a 5 mL dose leaves 90
    check("back in mL", d["unit"] == "mL")
    d = apply(d, MedicineLedger.take(d, "20261219_0800", clock++, "t2")!!.updates)
    check("a take after conversions uses the exact amount (95 -> 90 mL)", Math.abs(MedicineLedger.stockOf(d)!! - 90.0) < 1e-6, "got ${MedicineLedger.stockOf(d)}")
    // undo of the first take after unit conversions restores exactly its own amount
    d = apply(d, MedicineLedger.undo(d, "20261218_0800", clock++, "u-undo")!!.updates)
    check("undo of the earlier take after conversions restores exactly 5 mL (95)", Math.abs(MedicineLedger.stockOf(d)!! - 95.0) < 1e-6, "got ${MedicineLedger.stockOf(d)}")
    // mass: mg -> g, partial deduction, never negative
    val m = mapOf<String, Any?>("type" to "medicine", "title" to "QA", "unit" to "mg", "times" to "08:00", "doseQty" to "500", "stock" to 700.0)
    var dm = apply(m, MedicineLedger.take(m, "20261218_0800", 1_800_000_000_000L, "m1")!!.updates)
    dm = apply(dm, MedicineLedger.take(dm, "20261219_0800", 1_800_000_000_001L, "m2")!!.updates)
    check("700 mg - 500 - 200 (short) = 0, not negative", MedicineLedger.stockOf(dm) == 0.0)
    val saved = dm + mapOf("unit" to "g")
    dm = apply(saved, MedicineLedger.onFormSave(dm, saved, 1_800_000_000_100L, "mu1"))
    check("mg -> g with nothing left stays 0", MedicineLedger.stockOf(dm) == 0.0)
    dm = apply(dm, MedicineLedger.undo(dm, "20261219_0800", 1_800_000_000_200L, "mu2")!!.updates)
    check("undo of the short dose restores the 200 mg it took, shown as 0.2 g", Math.abs((MedicineLedger.stockOf(dm) ?: -1.0) - 0.2) < 1e-9, "got ${MedicineLedger.stockOf(dm)}")
    // incompatible unit change: needs a new count, old events kept and not converted
    val t = mapOf<String, Any?>("type" to "medicine", "title" to "QA", "unit" to "tablet", "times" to "08:00", "stock" to 10.0)
    var dt = apply(t, MedicineLedger.take(t, "20261218_0800", 1_800_000_000_000L, "x1")!!.updates)
    val st = dt + mapOf("unit" to "mL", "stock" to 50.0)
    val ex = MedicineLedger.onFormSave(dt, st, 1_800_000_000_500L, "x2")
    check("tablet -> mL starts a new count (epoch set, no conversion)", ex.containsKey("ledgerEpoch") && ex["ledgerBase"] == 50.0 && ex["ledgerUnit"] == "mL")
    dt = apply(st, ex)
    check("new count is exactly what the person typed (50 mL)", MedicineLedger.stockOf(dt) == 50.0)
    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILED $fails of $n")
    if (fails > 0) System.exit(1)
}
