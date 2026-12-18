import com.familyhub.app.health.MedicineLedger
import com.familyhub.app.health.MedicineModel
import java.math.BigDecimal
import java.time.LocalDate
import java.time.ZoneId

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean) { n++; if (ok) println("PASS $name") else { fails++; println("FAIL $name") } }

/** Applies a plan's dotted-path updates to a copy of the record, like Firestore update() does (maps merge by key). */
@Suppress("UNCHECKED_CAST")
private fun applyUpdates(doc: Map<String, Any?>, u: Map<String, Any?>): Map<String, Any?> {
    val out = HashMap<String, Any?>(doc)
    for ((k, v) in u) {
        val parts = k.split(".")
        if (parts.size == 1) { out[k] = v; continue }
        var cur = out
        for (p in parts.dropLast(1)) { val next = HashMap<String, Any?>((cur[p] as? Map<String, Any?>).orEmpty()); cur[p] = next; cur = next }
        cur[parts.last()] = v
    }
    return out
}
/** Two phones' writes merged on the server: map fields union by key. */
@Suppress("UNCHECKED_CAST")
private fun merge(base: Map<String, Any?>, a: Map<String, Any?>, b: Map<String, Any?>): Map<String, Any?> = applyUpdates(applyUpdates(base, a), b)

fun main() {
    val zone = ZoneId.of("UTC")
    val liquid = mapOf<String, Any?>("type" to "medicine", "title" to "Syrup", "unit" to "mL", "times" to "08:00, 14:00, 20:00", "doseQty" to "10, 5, 10", "stock" to 100.0)
    val s1 = "20261218_0800"; val s2 = "20261218_1400"; val s3 = "20261218_2000"

    // H8: the actual quantity per time, 10 + 5 + 10 ml from 100 ml leaves 75
    var d: Map<String, Any?> = liquid
    for ((i, s) in listOf(s1, s2, s3).withIndex()) d = applyUpdates(d, MedicineLedger.take(d, s, 1000L + i, "t$i")!!.updates)
    check("H8 10+5+10 ml taken from 100 ml leaves 75", MedicineLedger.stockOf(d) == 75.0)
    check("H8 the old stock field mirrors the count for older phones", d["stock"] == 75.0)
    check("taken markers are still written for the existing screens", (d["taken"] as Map<*, *>)[s2] == true)
    check("repeating a tap changes nothing", MedicineLedger.take(d, s1, 2000L, "again") == null)

    // undo reverses exactly that take
    d = applyUpdates(d, MedicineLedger.undo(d, s2, 3000L, "u1")!!.updates)
    check("undo restores exactly the 5 ml that dose took", MedicineLedger.stockOf(d) == 80.0 && (d["taken"] as Map<*, *>)[s2] == false)
    check("undo twice changes nothing", MedicineLedger.undo(d, s2, 3100L, "u2") == null)
    d = applyUpdates(d, MedicineLedger.take(d, s2, 3200L, "t9")!!.updates)
    check("retake after undo deducts again", MedicineLedger.stockOf(d) == 75.0)

    // H4: two phones offline mark the same dose; both writes arrive
    val fresh = mapOf<String, Any?>("type" to "medicine", "unit" to "tablet", "times" to "08:00", "stock" to 10.0)
    val pa = MedicineLedger.take(fresh, s1, 5000L, "phoneA")!!.updates
    val pb = MedicineLedger.take(fresh, s1, 5001L, "phoneB")!!.updates
    val both = merge(fresh, pa, pb)
    check("H4 two phones offline, same dose: stock goes down once (9)", MedicineLedger.stockOf(both) == 9.0)
    // and the undo from one phone reverses the one take that counted
    val pu = MedicineLedger.undo(applyUpdates(fresh, pa), s1, 6000L, "undoA")!!.updates
    check("H4 undo of the first take restores to 10", MedicineLedger.stockOf(merge(fresh, pa, pu)) == 10.0)

    // MEDENG-1: a stale undo from a phone whose clock is behind still only reverses its own take
    val t1 = applyUpdates(fresh, MedicineLedger.take(fresh, s1, 9000L, "tk1")!!.updates)
    val un = MedicineLedger.undo(t1, s1, 9100L, "ud1")!!.updates
    val t2 = applyUpdates(applyUpdates(t1, un), MedicineLedger.take(applyUpdates(t1, un), s1, 9200L, "tk2")!!.updates)
    val replayedStale = applyUpdates(t2, un)
    check("MEDENG-1 replaying an old undo does not reverse the newer retake", MedicineLedger.stockOf(replayedStale) == 9.0)

    // legacy record (no ledger): first take starts the ledger from the current stock, 1 unit per dose
    val legacy = mapOf<String, Any?>("type" to "medicine", "times" to "08:00 20:00", "stock" to 4.0, "dose" to "1 tablet")
    val lp = MedicineLedger.take(legacy, "20261218_0800", 100L, "l1")!!
    check("legacy: the ledger starts from the existing stock", lp.updates["ledgerBase"] == 4.0)
    check("legacy: one unit per dose assumed and flagged", MedicineModel.assumesOneUnit(legacy) && MedicineLedger.stockOf(applyUpdates(legacy, lp.updates)) == 3.0)
    // a dose ticked by an older phone (legacy marker) is undone by the old rule and the ledger records the restore
    val ticked = applyUpdates(applyUpdates(legacy, mapOf("taken.20261218_2000" to true, "stockUsed.20261218_2000" to true, "stock" to 3.0)), mapOf("ledgerBase" to 3.0, "ledger.x1" to com.familyhub.app.health.inventory.InvEvent.Skip("x1", 1L, "20261217/t0800").toMap()))
    val lu = MedicineLedger.undo(ticked, "20261218_2000", 200L, "lu").let { it!!.updates }
    check("legacy-ticked dose undone: stock restored by the old rule", MedicineLedger.stockOf(applyUpdates(ticked, lu)) == 4.0)

    // shortage: less than the dose left deducts what exists, shown as short, never negative
    val low = mapOf<String, Any?>("type" to "medicine", "unit" to "mL", "times" to "08:00", "doseQty" to "10", "stock" to 4.0)
    val sp = MedicineLedger.take(low, s1, 10L, "sh")!!
    check("H12 shortage: records the dose, deducts 4, never negative, flagged short", sp.short && MedicineLedger.stockOf(applyUpdates(low, sp.updates)) == 0.0 && sp.updates["stockShort.$s1"] == true)

    // no stock count: takes are recorded, nothing deducted, count unknown not zero
    val none = mapOf<String, Any?>("type" to "medicine", "times" to "08:00")
    val np = applyUpdates(none, MedicineLedger.take(none, s1, 10L, "nn")!!.updates)
    check("untracked: take recorded, stock stays unknown (not 0)", MedicineLedger.stockOf(np) == null && (np["taken"] as Map<*, *>)[s1] == true)
    val setStock = MedicineLedger.onFormSave(np, np + mapOf("stock" to 20.0), 500L, "adj1")
    check("untracked then a count is typed: ledger records it as an adjustment", MedicineLedger.stockOf(merge(np, emptyMap(), setStock)) == 20.0)

    // form: unchanged count adds nothing; changed count becomes an adjustment; unit change starts a new count
    check("form save with the same count adds nothing", MedicineLedger.onFormSave(d, d + mapOf("stock" to 75.0), 1L, "a").isEmpty())
    val adj = MedicineLedger.onFormSave(d, d + mapOf("stock" to 60.0), 4000L, "adj2")
    check("form save with a counted 60 ml sets the count to 60", MedicineLedger.stockOf(applyUpdates(d, mapOf("ledger.adj2" to (adj["ledger"] as Map<*, *>)["adj2"]))) == 60.0)
    val unitChange = MedicineLedger.onFormSave(d, d + mapOf("unit" to "tablet", "stock" to 30.0), 8000L, "x")
    val afterUnit = applyUpdates(d, unitChange)
    check("unit change: new count in the new unit, history kept", MedicineLedger.stockOf(afterUnit) == 30.0 && (afterUnit["ledger"] as Map<*, *>).size == 5 && (afterUnit["taken"] as Map<*, *>).size >= 3)
    check("the edit form shows the real count, not the mirror", MedicineLedger.forEdit(d + mapOf("stock" to 1.0))["stock"] == 75.0)

    // refill
    val rf = MedicineLedger.refill(d, BigDecimal("25"), 9000L, "rf1")!!
    check("refill adds to the count", MedicineLedger.stockOf(applyUpdates(d, rf.updates)) == 100.0)
    check("refill without a count is refused", MedicineLedger.refill(none, BigDecimal.ONE, 1L, "rf2") == null)

    // skip (H10)
    val sk = MedicineLedger.skip(fresh, s1, 1L, "sk1")!!
    check("H10 a skipped dose is recorded and never touches stock", sk.updates["skipped.$s1"] == true && MedicineLedger.stockOf(applyUpdates(fresh, sk.updates)) == 10.0)
    check("a taken dose cannot be skipped", MedicineLedger.skip(t1, s1, 2L, "sk2") == null)

    // robustness: garbage in the ledger never throws
    val junk = d + mapOf("ledger" to ((d["ledger"] as Map<*, *>) + mapOf("bad" to "x", "bad2" to mapOf("k" to "take"))))
    check("malformed ledger entries are ignored", MedicineLedger.stockOf(junk) == 75.0)

    // model: rows, frequency, status, review
    val rows = MedicineModel.rows(liquid)
    check("rows: independent quantity per time", rows.map { it.qty!!.toPlainString() } == listOf("10", "5", "10"))
    check("rows: a quantity list that does not match the times is ignored (assumed 1)", MedicineModel.rows(liquid + mapOf("doseQty" to "10, 5")).all { it.qty == null })
    check("food per time", MedicineModel.rows(liquid + mapOf("doseFood" to "Before food, , After food")).map { it.food } == listOf("Before food", "", "After food"))
    val mon = LocalDate.of(2026, 12, 14); val sat = LocalDate.of(2026, 12, 19)
    check("H9 weekdays: due Monday, not Saturday", MedicineModel.dueOn(liquid + mapOf("frequency" to "Weekdays (Mon–Fri)"), zone, mon).size == 3 && MedicineModel.dueOn(liquid + mapOf("frequency" to "Weekdays (Mon–Fri)"), zone, sat).isEmpty())
    val start = java.time.LocalDate.of(2026, 12, 14).atStartOfDay(zone).toInstant().toEpochMilli()
    val alt = liquid + mapOf("frequency" to "Every other day", "startMillis" to start)
    check("H9 every other day from the start date", MedicineModel.dueOn(alt, zone, mon).isNotEmpty() && MedicineModel.dueOn(alt, zone, mon.plusDays(1)).isEmpty() && MedicineModel.dueOn(alt, zone, mon.plusDays(2)).isNotEmpty())
    check("H9 as needed: nothing scheduled", MedicineModel.dueOn(liquid + mapOf("frequency" to "As needed"), zone, mon).isEmpty())
    check("H13 paused, discontinued, archived: no reminders, record kept", listOf("Paused", "Discontinued", "Archived").all { MedicineModel.dueOn(liquid + mapOf("status" to it), zone, mon).isEmpty() })
    check("unknown status text is treated as active, never silently stopped", MedicineModel.isActive(liquid + mapOf("status" to "???")))
    check("end before start: nothing scheduled (and flagged elsewhere)", MedicineModel.dueOn(liquid + mapOf("startMillis" to start, "endMillis" to start - 86_400_000L * 3), zone, mon).isEmpty())
    check("problem: quantity must be a number", MedicineModel.problem("08:00", "abc", "", "Every day", null)?.contains("quantity") == true)
    check("problem: counts must match", MedicineModel.problem("08:00, 20:00", "1", "", "Every day", null) == "Each time needs its own quantity.")
    check("problem: as needed needs no time", MedicineModel.problem("", "", "", "As needed", null) == null)
    check("problem: every other day needs a start date", MedicineModel.problem("08:00", "", "", "Every other day", null)?.contains("start date") == true)
    check("problem: a time is required otherwise", MedicineModel.problem("", "", "", "Every day", null)?.contains("at least one time") == true)
    val w = MedicineModel.write(rows.map { it.copy(food = "After food") })
    check("write round trip", MedicineModel.rows(liquid + w).map { it.qty to it.food } == rows.map { it.qty to "After food" })

    // form helpers
    val (t1x, q1x, f1x) = MedicineModel.withTimes("08:00, 20:00", "1, 2", "Before food, After food", "08:00, 14:00, 20:00")
    check("form: adding a time keeps the others' quantity and food", t1x == "08:00, 14:00, 20:00" && q1x == "1, , 2" && f1x == "Before food, , After food")
    val (t2x, q2x, f2x) = MedicineModel.withTimes("08:00, 14:00, 20:00", q1x, f1x, "08:00, 20:00")
    check("form: removing a time removes its own quantity and food", t2x == "08:00, 20:00" && q2x == "1, 2" && f2x == "Before food, After food")
    check("form: no quantities stay empty text, not commas", MedicineModel.withTimes("08:00", "", "", "08:00, 09:00").second == "")
    check("form: edit one row", MedicineModel.withRow("08:00, 20:00", "1, 2", "", 1, newQty = "2.5") == ("1, 2.5" to ""))
    check("form: a blank quantity beside a filled one is caught on save", MedicineModel.problem("08:00, 20:00", "1, ", "", "Every day", null)?.contains("quantity") == true)
    check("form: a time added while others have quantities needs its own", MedicineModel.problem(q1x.let { t1x }, q1x, f1x, "Every day", null) != null)

    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILURES: $fails")
    if (fails > 0) System.exit(1)
}
