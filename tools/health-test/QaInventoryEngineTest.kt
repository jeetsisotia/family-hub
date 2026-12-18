import com.familyhub.app.health.inventory.*
import java.math.BigDecimal

// Acceptance test of the inventory engine (source contract C1..C7 in InventoryEngine.kt). Same expectations as QaMedicineQuantitySpec, now against the real engine.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun d(s: String) = BigDecimal(s)
fun eq(a: BigDecimal, b: String) = a.compareTo(d(b)) == 0
fun occ(day: String, row: String) = "$day/$row"
val D = "20261218"
fun take(id: String, at: Long, row: String, q: String, partial: String? = null) = InvEvent.Take(id, at, occ(D, row), "ml", d(q), partial?.let { d(it) })
fun rep(s: InvState, vararg e: InvEvent) = InventoryEngine.replay(s, e.toList())

fun main() {
    var s = InventoryEngine.initial("ml", d("100"))
    s = rep(s, take("t1", 1, "a", "10"))
    check("after the 08:00 dose: 90 ml, one active take", eq(s.stock, "90") && s.taken.size == 1)
    check("the same event id again deducts nothing (idempotent retry)", eq(rep(s, take("t1", 1, "a", "10")).stock, "90"))
    val dup = rep(s, take("t1b", 2, "a", "10"))
    check("a second take of the same occurrence with a new id deducts nothing and says why", eq(dup.stock, "90") && dup.rejected["t1b"] != null)
    s = rep(s, InvEvent.Skip("k1", 3, occ(D, "b")))
    check("skip changes no stock and is recorded", eq(s.stock, "90") && occ(D, "b") in s.skipped)
    s = rep(s, take("t2", 4, "b", "5"))
    check("a dose logged after a skip is counted once and is no longer skipped", eq(s.stock, "85") && occ(D, "b") !in s.skipped)
    s = rep(s, InvEvent.Undo("u1", 5, "t2"))
    check("undo references the take id: restores exactly that dose, occurrence untaken, not skipped", eq(s.stock, "90") && occ(D, "b") !in s.taken && occ(D, "b") !in s.skipped && "t2" in s.undone)
    check("undo of an unknown take id stays pending, never applied to anything else", rep(s, InvEvent.Undo("u2", 6, "nope")).let { eq(it.stock, "90") && "nope" in it.pendingUndos })
    s = rep(s, InvEvent.Refill("r1", 7, "ml", d("60")))
    check("refill +60: 150 ml", eq(s.stock, "150"))
    s = rep(s, InvEvent.Adjust("a1", 8, "ml", d("30")))
    check("manual adjust to 30 ml", eq(s.stock, "30"))
    check("after an adjust, undoing an earlier take corrects the record but does NOT restore stock into the new count (MEDENG-6)", rep(s, InvEvent.Undo("u3", 9, "t1")).let { eq(it.stock, "30") && occ(D, "a") !in it.taken && "t1" in it.undone })

    var f = InventoryEngine.initial("tablet", d("10.5"))
    f = rep(f, InvEvent.Take("p1", 1, occ(D, "a"), "tablet", d("0.5"), d("0.25")))
    check("partial dose deducts 0.25", eq(f.stock, "10.25"))
    f = rep(f, InvEvent.Undo("pu", 2, "p1"))
    check("undo of a partial dose restores 0.25, not 0.5", eq(f.stock, "10.5"))
    var low = InventoryEngine.initial("ml", d("7"))
    low = rep(low, take("l1", 1, "a", "10"))
    val rec = low.taken[occ(D, "a")]!!
    check("insufficient stock: 7 of 10 ml deducted, stock 0, shortage visible", eq(low.stock, "0") && eq(rec.deducted, "7") && eq(rec.wanted, "10") && rec.short)
    low = rep(low, InvEvent.Undo("lu", 2, "l1"))
    check("undo after a short dose restores the 7 ml really deducted", eq(low.stock, "7"))
    val empty = rep(InventoryEngine.initial("ml", d("0")), take("z", 1, "a", "10"), InvEvent.Undo("zu", 2, "z"))
    check("take with stock already 0 deducts nothing; undo corrects adherence and leaves stock at 0 (MEDENG-6)", eq(empty.stock, "0") && occ(D, "a") !in empty.taken)
    val untracked = rep(InventoryEngine.initial("ml", null), take("n1", 1, "a", "10"))
    check("untracked medicine (no stock count): take recorded, nothing deducted, undo corrects adherence", !untracked.tracked && occ(D, "a") in untracked.taken && rep(untracked, InvEvent.Undo("n2", 2, "n1")).taken.isEmpty())
    check("refill on an untracked medicine is refused (set the count first), adjust starts tracking", rep(untracked, InvEvent.Refill("nr", 3, "ml", d("5"))).let { !it.tracked && it.rejected["nr"] != null } && rep(untracked, InvEvent.Adjust("na", 3, "ml", d("5"))).let { it.tracked && eq(it.stock, "5") })

    val evs = listOf(take("a", 1, "a", "10"), take("b", 2, "b", "5"), InvEvent.Undo("c", 3, "b"), InvEvent.Refill("d", 4, "ml", d("20")), take("e", 5, "c", "10"))
    val base = InventoryEngine.initial("ml", d("100"))
    val r1 = InventoryEngine.replay(base, evs); val r2 = InventoryEngine.replay(base, evs.reversed()); val r3 = InventoryEngine.replay(base, evs + evs.take(3))
    check("replay is order-independent and duplicate-safe (two phones merging): 100-10+20-10 = 100", eq(r1.stock, "100") && r1.stock.compareTo(r2.stock) == 0 && r1.stock.compareTo(r3.stock) == 0 && r1.taken == r2.taken, listOf(r1.stock, r2.stock, r3.stock))
    val back = evs.map { InvEvent.fromMap(it.toMap()) }
    check("events survive a storage round trip unchanged", back == evs)
    check("quantity parsing: valid decimals only", Qty.parse("2.5") != null && Qty.parse(" 10 ") != null && listOf("", "ten", "-1", "0", "1,5", ".5", "1e2", "1.1234567").all { Qty.parse(it) == null } && Qty.parse("0", allowZero = true) != null)
    check("canonical text has no trailing zeros or exponent", Qty.text(d("2.50")) == "2.5" && Qty.text(d("3.0")) == "3" && Qty.text(d("0.000")) == "0" && Qty.text(d("1E+3")) == "1000")
    check("units compare case/space-insensitively, never convert; blank is never a unit", Qty.sameUnit(" ML ", "ml") && !Qty.sameUnit("ml", "tablet") && !Qty.sameUnit("", ""))
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures"); if (failures > 0) System.exit(1)
}
