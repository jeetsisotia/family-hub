import com.familyhub.app.health.inventory.*
import java.math.BigDecimal

// Acceptance test of the QA-developed quantity-aware inventory engine (package com.familyhub.app.health.inventory). Same expectations as QaMedicineQuantitySpec,
// now against the real engine, plus idempotency / merge / storage round-trip / malformed input. Synthetic quantities only. Pure Kotlin, runs locally.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun d(s: String) = BigDecimal(s)
fun eq(a: BigDecimal, b: String) = a.compareTo(d(b)) == 0
val D = "20261218"
fun dose(t: String, q: String) = Dose(t, d(q))

fun main() {
    val daily = listOf(dose("08:00", "10"), dose("14:00", "5"), dose("20:00", "10"))
    check("daily total 25 ml; 100 ml = 4 complete days", eq(InventoryEngine.dailyTotal(daily), "25") && InventoryEngine.completeDays(d("100"), daily) == 4)
    val fc0 = InventoryEngine.forecast(d("100"), daily, daily)
    check("forecast from the start of the day: today + 3 more full days, first short dose is day 4 (offset 4) 08:00", fc0.fullDaysAfterToday == 3 && fc0.firstShortDose == (4 to "08:00"), fc0)
    var s = InventoryEngine.initial("ml", d("100"))
    val t1 = InvEvent.Take("t1", 1, "${D}_0800", d("10"))
    s = InventoryEngine.replay(s, listOf(t1))
    check("after 08:00: 90 ml", eq(s.stock, "90") && s.taken.size == 1)
    check("the same event id again deducts nothing (idempotent retry)", InventoryEngine.replay(s, listOf(t1)).stock.compareTo(d("90")) == 0)
    check("a second take of the same slot with a new id deducts nothing", eq(InventoryEngine.replay(s, listOf(InvEvent.Take("t1b", 2, "${D}_0800", d("10")))).stock, "90"))
    s = InventoryEngine.replay(s, listOf(InvEvent.Skip("k1", 3, "${D}_1400")))
    check("skip changes no stock and is recorded", eq(s.stock, "90") && "${D}_1400" in s.skipped)
    s = InventoryEngine.replay(s, listOf(InvEvent.Take("t2", 4, "${D}_1400", d("5"))))
    check("a dose logged after a skip is counted once and is no longer skipped", eq(s.stock, "85") && "${D}_1400" !in s.skipped)
    s = InventoryEngine.replay(s, listOf(InvEvent.Undo("u1", 5, "${D}_1400")))
    check("undo restores exactly that dose", eq(s.stock, "90"))
    check("undo of a dose never logged does nothing", eq(InventoryEngine.replay(s, listOf(InvEvent.Undo("u2", 6, "${D}_2000"))).stock, "90"))
    s = InventoryEngine.replay(s, listOf(InvEvent.Refill("r1", 7, d("60"))))
    check("refill +60: 150 ml, 6 complete days", eq(s.stock, "150") && InventoryEngine.completeDays(s.stock, daily) == 6)
    s = InventoryEngine.replay(s, listOf(InvEvent.Adjust("a1", 8, d("30"))))
    check("manual adjust to 30 ml: 1 complete day", eq(s.stock, "30") && InventoryEngine.completeDays(s.stock, daily) == 1)
    check("after an adjust, earlier takes can no longer be undone into the new count", eq(InventoryEngine.replay(s, listOf(InvEvent.Undo("u3", 9, "${D}_0800"))).stock, "30"))

    // decimals, partial, shortage
    var f = InventoryEngine.initial("tablet", d("10.5"))
    val fd = listOf(dose("08:00", "0.5"), dose("20:00", "1.5"))
    check("10.5 tablets at 2.0/day = 5 complete days", InventoryEngine.completeDays(f.stock, fd) == 5)
    f = InventoryEngine.replay(f, listOf(InvEvent.Take("p1", 1, "${D}_0800", d("0.5"), d("0.25"))))
    check("partial dose deducts 0.25", eq(f.stock, "10.25"))
    f = InventoryEngine.replay(f, listOf(InvEvent.Undo("pu", 2, "${D}_0800")))
    check("undo of a partial dose restores 0.25, not 0.5", eq(f.stock, "10.5"))
    var low = InventoryEngine.initial("ml", d("7"))
    low = InventoryEngine.replay(low, listOf(InvEvent.Take("l1", 1, "${D}_0800", d("10"))))
    val rec = low.taken["${D}_0800"]!!
    check("insufficient stock: 7 ml deducted of 10 wanted, stock 0, shortage visible", eq(low.stock, "0") && eq(rec.deducted, "7") && eq(rec.wanted, "10") && rec.short)
    low = InventoryEngine.replay(low, listOf(InvEvent.Undo("lu", 2, "${D}_0800")))
    check("undo after a short dose restores the 7 ml really deducted", eq(low.stock, "7"))
    check("stock below one dose = 0 complete days; exactly one day = 1; one hair short = 0", InventoryEngine.completeDays(d("7"), listOf(dose("08:00", "10"))) == 0 && InventoryEngine.completeDays(d("25"), daily) == 1 && InventoryEngine.completeDays(d("24.9"), daily) == 0)
    val fcMid = InventoryEngine.forecast(d("12"), listOf(dose("14:00", "5"), dose("20:00", "10")), daily)
    check("forecast: 12 ml with 5+10 pending today is short at 20:00 today", fcMid.firstShortDose == (0 to "20:00"), fcMid)
    check("no schedule: forecast null, no crash", InventoryEngine.forecast(d("5"), emptyList(), emptyList()).fullDaysAfterToday == null)

    // merge / order independence (offline phones)
    val evs = listOf(InvEvent.Take("a", 1, "${D}_0800", d("10")), InvEvent.Take("b", 2, "${D}_1400", d("5")), InvEvent.Undo("c", 3, "${D}_1400"), InvEvent.Refill("d", 4, d("20")), InvEvent.Take("e", 5, "${D}_2000", d("10")))
    val base = InventoryEngine.initial("ml", d("100"))
    val r1 = InventoryEngine.replay(base, evs); val r2 = InventoryEngine.replay(base, evs.reversed()); val r3 = InventoryEngine.replay(base, evs + evs.take(3))
    check("replay is order-independent and duplicate-safe (two phones merging): 100-10+20-10 = 100", eq(r1.stock, "100") && r1.stock.compareTo(r2.stock) == 0 && r1.stock.compareTo(r3.stock) == 0 && r1.taken == r2.taken, listOf(r1.stock, r2.stock, r3.stock))

    // storage round trip and malformed
    val back = evs.map { InvEvent.fromMap(it.toMap()) }
    check("events survive a storage round trip unchanged", back == evs)
    check("malformed stored events are skipped, not thrown", listOf(mapOf("k" to "take"), mapOf("k" to "refill", "id" to "x", "at" to "1", "qty" to "-5"), mapOf("k" to "bogus", "id" to "y", "at" to "1"), mapOf("k" to "refill", "id" to "z", "at" to "1", "qty" to "1e3")).all { InvEvent.fromMap(it) == null })
    check("quantity parsing: valid decimals only", Qty.parse("2.5") != null && Qty.parse(" 10 ") != null && listOf("", "ten", "-1", "0", "1,5", ".5", "1e2", "1.1234567").all { Qty.parse(it) == null } && Qty.parse("0", allowZero = true) != null)
    check("canonical text has no trailing zeros or exponent", Qty.text(d("2.50")) == "2.5" && Qty.text(d("3.0")) == "3" && Qty.text(d("0.000")) == "0" && Qty.text(d("1E+3")) == "1000")
    check("units compare case/space-insensitively, never convert", Qty.sameUnit(" ML ", "ml") && !Qty.sameUnit("ml", "tablet") && !Qty.sameUnit("", ""))
    check("invalid construction rejected", runCatching { Dose("8:00", d("1")) }.isFailure && runCatching { Dose("08:00", d("0")) }.isFailure && runCatching { InventoryEngine.initial("ml", d("-1")) }.isFailure)
    check("huge stock with tiny dose does not overflow", InventoryEngine.completeDays(d("1000000000000"), listOf(dose("08:00", "0.000001"))) == Int.MAX_VALUE)
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures"); if (failures > 0) System.exit(1)
}
