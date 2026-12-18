// QA-owned, independent of Primary's MedicineLedgerTest. Random sequences against a simple oracle (candidate med-redesign).
// Build: kotlinc InventoryEngine.kt MedicineSchedule.kt LegacyMigration.kt TimeText.kt DoseRules.kt MedicineModel.kt MedicineLedger.kt QaMedicineLedgerPropertyTest.kt
import com.familyhub.app.health.MedicineLedger
import java.math.BigDecimal

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean, d: String = "") { n++; if (!ok) { fails++; if (fails < 40) println("FAIL $name $d") } }
private var seed = 77L
private fun rnd(b: Int): Int { seed = seed * 6364136223846793005L + 1442695040888963407L; return ((seed ushr 33) % b).toInt() }

@Suppress("UNCHECKED_CAST")
private fun applyUpdates(doc: Map<String, Any?>, u: Map<String, Any?>): Map<String, Any?> {
    val out = HashMap<String, Any?>(doc)
    for ((k, v) in u) {
        val parts = k.split("."); if (parts.size == 1) { out[k] = v; continue }
        var cur = out
        for (p in parts.dropLast(1)) { val nx = HashMap<String, Any?>((cur[p] as? Map<String, Any?>).orEmpty()); cur[p] = nx; cur = nx }
        cur[parts.last()] = v
    }
    return out
}

private val TIMES = listOf("08:00", "14:00", "20:00")
private fun slot(day: Int, t: Int) = "202612%02d_%s".format(10 + day, TIMES[t].replace(":", ""))
private val QTY = listOf("0.5", "1", "1.5")

private class Oracle(var stock: Double) {
    val taken = HashMap<String, Double>(); val skipped = HashSet<String>()
    fun take(s: String, q: Double): Boolean { if (s in taken) return false; val d = minOf(q, stock); stock = (stock - d); taken[s] = d; skipped.remove(s); return true }
    fun undo(s: String): Boolean { val d = taken.remove(s) ?: return false; stock += d; return true }
    fun skip(s: String): Boolean { if (s in taken || s in skipped) return false; skipped.add(s); return true }
    fun refill(r: Double) { stock += r }
}
private fun near(a: Double?, b: Double) = a != null && Math.abs(a - b) < 1e-6

fun main() {
    for (iter in 1..300) {
        val start = (rnd(40) + 1) * 0.5
        var d: Map<String, Any?> = mapOf("type" to "medicine", "title" to "QA", "unit" to "tablet", "times" to TIMES.joinToString(", "), "doseQty" to QTY.joinToString(", "), "stock" to start)
        val o = Oracle(start); var clock = 1_800_000_000_000L; var idn = 0
        for (step in 1..40) {
            clock += 1000; val id = "ev${idn++}"
            val day = rnd(4); val t = rnd(3); val s = slot(day, t)
            when (rnd(4)) {
                0 -> { val p = MedicineLedger.take(d, s, clock, id); val ok = o.take(s, QTY[t].toDouble())
                    check("take no-op agrees (iter $iter step $step)", (p != null) == ok); if (p != null) d = applyUpdates(d, p.updates) }
                1 -> { val p = MedicineLedger.undo(d, s, clock, id); val ok = o.undo(s)
                    check("undo no-op agrees (iter $iter step $step)", (p != null) == ok); if (p != null) d = applyUpdates(d, p.updates) }
                2 -> { val p = MedicineLedger.skip(d, s, clock, id); val ok = o.skip(s)
                    check("skip no-op agrees (iter $iter step $step)", (p != null) == ok); if (p != null) d = applyUpdates(d, p.updates) }
                else -> { val r = (rnd(6) + 1) * 0.5; val p = MedicineLedger.refill(d, BigDecimal(r.toString()), clock, id)
                    if (p != null) { d = applyUpdates(d, p.updates); o.refill(r) } else check("refill accepted (iter $iter)", false) }
            }
            val st = MedicineLedger.stockOf(d)
            check("stock equals oracle (iter $iter step $step)", near(st, o.stock), "got=$st want=${o.stock}")
            check("stock never negative", st != null && st >= 0.0)
            check("old stock field mirrors the count", near((d["stock"] as? Number)?.toDouble(), o.stock))
            for (dd in 0..3) for (tt in 0..2) { val ss = slot(dd, tt)
                check("taken marker agrees $ss", ((d["taken"] as? Map<*, *>)?.get(ss) == true) == (ss in o.taken)) }
        }
    }
    // two phones offline from the same record, different and same doses, merged in both orders
    for (iter in 1..300) {
        val start = (rnd(30) + 2) * 0.5
        val base0: Map<String, Any?> = mapOf("type" to "medicine", "title" to "QA", "unit" to "tablet", "times" to TIMES.joinToString(", "), "doseQty" to QTY.joinToString(", "), "stock" to start)
        // give the record a ledger first
        var base = applyUpdates(base0, MedicineLedger.take(base0, slot(0, 0), 1_800_000_000_000L, "seed")!!.updates)
        val o = Oracle(start); o.take(slot(0, 0), 0.5)
        val a = HashMap<String, Any?>(); val b = HashMap<String, Any?>()
        var da: Map<String, Any?> = base; var db: Map<String, Any?> = base
        val used = HashSet<String>(); var clock = 1_800_000_100_000L
        val ops = ArrayList<String>()
        for (step in 1..6) {
            val day = 1 + rnd(3); val t = rnd(3); val s = slot(day, t)
            clock += 10
            val phoneA = rnd(2) == 0
            val cur = if (phoneA) da else db
            val p = MedicineLedger.take(cur, s, clock, (if (phoneA) "A" else "B") + step) ?: continue
            if (phoneA) { da = applyUpdates(da, p.updates); a.putAll(p.updates) } else { db = applyUpdates(db, p.updates); b.putAll(p.updates) }
            ops.add("${if (phoneA) 'A' else 'B'}:$s")
        }
        val ab = applyUpdates(applyUpdates(base, a), b); val ba = applyUpdates(applyUpdates(base, b), a)
        val sa = MedicineLedger.stockOf(ab); val sb = MedicineLedger.stockOf(ba)
        // oracle: each distinct slot taken at least once is deducted exactly once?  A slot taken by both phones deducts once.
        val slots = ops.map { it.substringAfter(':') }.toSet()
        val want = slots.fold(o) { acc, s -> acc.also { it.take(s, QTY[TIMES.indexOf(TIMES.first { x -> s.endsWith(x.replace(":", "")) })].toDouble()) } }.stock
        check("merge order does not matter (iter $iter)", sa != null && sb != null && Math.abs(sa - sb) < 1e-6, "ab=$sa ba=$sb")
        check("two phones: each dose deducted once (iter $iter)", near(sa, want), "got=$sa want=$want ops=$ops")
        check("two phones: never negative", (sa ?: -1.0) >= 0.0)
    }
    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILED $fails of $n")
    if (fails > 0) System.exit(1)
}
