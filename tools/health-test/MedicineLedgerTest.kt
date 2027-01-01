import com.familyhub.app.health.MedicineLedger
import com.familyhub.app.health.MedicineModel
import java.math.BigDecimal
import java.time.LocalDate
import java.time.ZoneId

private const val Instant0 = 1_797_573_600_000L  // 18 Dec 2026
private const val Instant1 = 1_797_714_000_000L  // 19 Dec 21:00
private const val Instant2 = 1_797_717_600_000L
private const val Instant3 = 1_797_746_400_000L  // 20 Dec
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

    // H11e: a historical short take pre-dating ledger creation must restore its actual recorded deduction.
    // The no-ledger fix already shipped; this covers the adjacent ledger-backed migration path.
    val historicSlot = "20261217_0800"
    val historic = mapOf<String, Any?>("type" to "medicine", "unit" to "tablet", "times" to "08:00",
        "stock" to 2.0, "taken" to mapOf(historicSlot to true), "stockUsed" to mapOf(historicSlot to true),
        "stockShort" to mapOf(historicSlot to true), "stockDeducted" to mapOf(historicSlot to 0.5))
    val historicLedger = historic + mapOf("ledgerBase" to 2.0, "ledgerUnit" to "tablet", "ledgerSince" to Instant1, "ledgerMirror" to 2.0)
    val legacyOnly = MedicineLedger.undo(historic, historicSlot, Instant2, "old-no-ledger")!!
    check("H11e no-ledger legacy restore remains 0.5", legacyOnly.updates["stock"] == 2.5 && !legacyOnly.requiresOnline)
    for ((name, original) in listOf("with mirror" to historicLedger, "missing raw stock" to historicLedger.minus("stock"))) {
        val restore = MedicineLedger.undo(original, historicSlot, Instant2, "historic-undo")!!
        val result = applyUpdates(original, restore.updates)
        check("H11e $name restores exactly 0.5 and clears marker", MedicineLedger.stockOf(result) == 2.5 &&
            result["stock"] == 2.5 && (result["taken"] as Map<*, *>)[historicSlot] == false &&
            (result["stockDeducted"] as Map<*, *>)[historicSlot] == 0.0)
        check("H11e $name historical positive restore requires fresh online transaction", restore.requiresOnline)
        check("H11e $name repeating online undo does nothing", MedicineLedger.undo(result, historicSlot, Instant3, "retry") == null)
    }
    val externallyAdjusted = historicLedger + ("stock" to 4.0)
    val adjustedRestore = MedicineLedger.undo(externallyAdjusted, historicSlot, Instant2, "historic-adjusted")!!
    check("H11e external physical count supersedes historical deduction",
        MedicineLedger.stockOf(applyUpdates(externallyAdjusted, adjustedRestore.updates)) == 4.0)
    val lateCount = historicLedger + mapOf("stock" to 4.0, "ledgerMirror" to 4.0,
        "ledger" to mapOf("future-count" to com.familyhub.app.health.inventory.InvEvent.Adjust("future-count", Instant3, "tablet", BigDecimal("4")).toMap()))
    val countUndo = MedicineLedger.undo(lateCount, historicSlot, Instant2, "historic-count")!!
    check("H11e future-dated physical count supersedes legacy deduction despite clock skew",
        MedicineLedger.stockOf(applyUpdates(lateCount, countUndo.updates)) == 4.0)
    val lateTake = historicLedger + mapOf("stock" to 0.0, "ledgerMirror" to 0.0,
        "ledger" to mapOf("future-take" to com.familyhub.app.health.inventory.InvEvent.Take("future-take", Instant3, "20261220/t0800", "tablet", BigDecimal("3"), null).toMap()))
    val lateRestore = MedicineLedger.undo(lateTake, historicSlot, Instant2, "historic-clock-skew")!!
    val lateResult = applyUpdates(lateTake, lateRestore.updates)
    check("H11e fresh historic restoration follows later-timestamped take despite clock skew",
        lateResult["stock"] == 0.5 && MedicineLedger.stockOf(lateResult) == 0.5)
    val zeroHistory = historicLedger + ("stockDeducted" to mapOf(historicSlot to 0.0))
    val zeroRestore = MedicineLedger.undo(zeroHistory, historicSlot, Instant2, "historic-zero")!!
    check("H11e zero deduction is not turned into stock", MedicineLedger.stockOf(applyUpdates(zeroHistory, zeroRestore.updates)) == 2.0 &&
        zeroRestore.requiresOnline)
    val unknownShort = historicLedger.minus("stockDeducted")
    val unknownRestore = MedicineLedger.undo(unknownShort, historicSlot, Instant2, "historic-unknown")!!
    check("H11e unknown short deduction never guessed", MedicineLedger.stockOf(applyUpdates(unknownShort, unknownRestore.updates)) == 2.0)
    val badAmount = historicLedger + mapOf("stockShort" to mapOf(historicSlot to false), "stockDeducted" to mapOf(historicSlot to -0.5))
    val badUndo = MedicineLedger.undo(badAmount, historicSlot, Instant2, "historic-invalid")!!
    check("H11e corrupt explicit quantity is not guessed as one", MedicineLedger.stockOf(applyUpdates(badAmount, badUndo.updates)) == 2.0)
    val alreadyUndone = applyUpdates(t1, un)
    val staleMarker = applyUpdates(alreadyUndone, mapOf("taken.$s1" to true, "stockUsed.$s1" to true,
        "markedBy.$s1" to "tk1", "stockDeducted.$s1" to 1.0))
    val staleUndo = MedicineLedger.undo(staleMarker, s1, 9300L, "stale-historic")!!
    check("H11e stale marker for an already reversed take cannot credit stock twice",
        MedicineLedger.stockOf(applyUpdates(staleMarker, staleUndo.updates)) == 10.0)
    val untrackedHistory = historicLedger.minus("stock").minus("ledgerMirror") + mapOf("ledgerBase" to null,
        "ledger" to mapOf("skip" to com.familyhub.app.health.inventory.InvEvent.Skip("skip", Instant1, "20261219/t0800").toMap()))
    val untrackedUndo = MedicineLedger.undo(untrackedHistory, historicSlot, Instant2, "historic-untracked")!!
    check("H11e untracked historical undo keeps unknown count", MedicineLedger.stockOf(applyUpdates(untrackedHistory, untrackedUndo.updates)) == null)
    check("H11e unknown original stock unit after reset refuses before writing",
        runCatching { MedicineLedger.undo(historicLedger + ("ledgerEpoch" to Instant1), historicSlot, Instant2, "reset-undo") }.isFailure)
    check("H11e changed display unit without historic unit provenance refuses before writing",
        runCatching { MedicineLedger.undo(historicLedger + ("unit" to "mL"), historicSlot, Instant2, "changed-unit-undo") }.isFailure)
    check("H11e active ledger undo still supports offline", !MedicineLedger.undo(t1, s1, 9100L, "normal-undo")!!.requiresOnline)

    // A physical count is the last word over everything it was made from, even when another phone's clock ran ahead.
    run {
        val ahead = Instant3 + 86_400_000L * 365
        val fast = historicLedger + mapOf("stock" to 1.0, "ledgerMirror" to 1.0,
            "ledger" to mapOf("fast-take" to com.familyhub.app.health.inventory.InvEvent.Take("fast-take", ahead, "20261220/t0800", "tablet", BigDecimal.ONE, null).toMap()))
        val undone = applyUpdates(fast, MedicineLedger.undo(fast, historicSlot, Instant2, "hist")!!.updates)
        fun count(doc: Map<String, Any?>, id: String): Map<String, Any?> {
            val f = MedicineLedger.onFormSave(doc, doc + ("stock" to 7.0), Instant3, id)
            return doc + f + ("ledger" to ((doc["ledger"] as Map<*, *>) + (f["ledger"] as Map<*, *>)))
        }
        val counted = count(undone, "count-1")
        check("a manual count after a restored old dose on a fast clock is exactly what was typed", MedicineLedger.stockOf(counted) == 7.0)
        val takenNow = MedicineLedger.stockOf(count(fast, "count-2"))
        check("a manual count after a take on a fast clock is exactly what was typed", takenNow == 7.0)
        // Everything recorded after that count, by phones with the right time, still changes it.
        fun step(name: String, doc: Map<String, Any?>, want: Double, p: MedicineLedger.Plan?): Map<String, Any?> {
            val d = applyUpdates(doc, p!!.updates)
            check("$name (got ${MedicineLedger.stockOf(d)}, saved number ${d["stock"]})", MedicineLedger.stockOf(d) == want && d["stock"] == want)
            return d
        }
        val now = Instant3 + 60_000L; val slot = "20261221_0800"
        val t1 = step("a dose after the count is deducted", counted, 6.0, MedicineLedger.take(counted, slot, now, "after-take"))
        val r1 = step("a pack after the count is added", t1, 16.0, MedicineLedger.refill(t1, BigDecimal.TEN, now + 1, "after-refill"))
        val u1 = step("undoing that dose gives it back", r1, 17.0, MedicineLedger.undo(r1, slot, now + 2, "after-undo"))
        val t2 = step("taking it again is deducted once", u1, 16.0, MedicineLedger.take(u1, slot, now + 3, "after-retake"))
        val c2 = count(t2, "count-3")
        check("a second count is again exactly what was typed", MedicineLedger.stockOf(c2) == 7.0)
        // A count typed in the browser is placed after every known event in the same way.
        val web = fast + ("stock" to 9.0)
        check("browser count read", MedicineLedger.stockOf(web) == 9.0)
        step("a dose after a browser count on a fast clock is deducted", web, 8.0, MedicineLedger.take(web, slot, now, "web-after"))
        // With correct clocks nothing is moved: the event keeps the phone's own time.
        val plain = MedicineLedger.take(historicLedger, slot, now, "plain")!!.updates["ledger.plain"] as Map<*, *>
        check("a normal dose keeps its own time", plain["at"] == now.toString())
    }

    // shortage: less than the dose left deducts what exists, shown as short, never negative
    val low = mapOf<String, Any?>("type" to "medicine", "unit" to "mL", "times" to "08:00", "doseQty" to "10", "stock" to 4.0)
    val sp = MedicineLedger.take(low, s1, 10L, "sh")!!
    check("H12 shortage: records the dose, deducts 4, never negative, flagged short", sp.short && MedicineLedger.stockOf(applyUpdates(low, sp.updates)) == 0.0 && sp.updates["stockShort.$s1"] == true)
    check("WEB-2b: a short dose records what it really took (4 of 10 ml)", sp.updates["stockDeducted.$s1"] == 4.0)
    check("WEB-2b: a full dose records the full amount", MedicineLedger.take(mapOf("type" to "medicine", "unit" to "mL", "times" to "08:00", "doseQty" to "10", "stock" to 50.0), s1, 10L, "fd")!!.updates["stockDeducted.$s1"] == 10.0)
    check("WEB-2b: undo clears the recorded amount", MedicineLedger.undo(applyUpdates(low, sp.updates), s1, 20L, "ud")!!.updates["stockDeducted.$s1"] == 0.0)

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
    val afterUnit = applyUpdates(d, unitChange + mapOf("unit" to "tablet", "stock" to 30.0))   // the form save writes the typed fields too
    check("unit change: new count in the new unit, history kept", MedicineLedger.stockOf(afterUnit) == 30.0 && (afterUnit["ledger"] as Map<*, *>).size == 5 && (afterUnit["taken"] as Map<*, *>).size >= 3)
    check("the edit form shows the real count", MedicineLedger.forEdit(d)["stock"] == 75.0)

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

    // Web interop: the browser writes dose markers and stock but never ledger events. The ledger must follow, not be corrupted.
    run {
        var w: Map<String, Any?> = mapOf("type" to "medicine", "title" to "Tab", "times" to "08:00, 20:00", "stock" to 10.0)
        w = applyUpdates(w, MedicineLedger.take(w, "20261218_0800", Instant0, "tk-a")!!.updates)       // phone starts the ledger on 18 Dec
        check("web: ledger started, 9 left", MedicineLedger.stockOf(w) == 9.0)
        // browser marks the evening dose taken on 19 Dec: taken marker, stock - 1, no event, no stock marker
        val webTake = applyUpdates(w, mapOf("taken.20261219_2000" to true, "stock" to 8.0))
        check("web take: ledger follows (8 left, not 9, not double counted)", MedicineLedger.stockOf(webTake) == 8.0)
        // the phone then marks the morning dose: derived event is stored once and the count stays right
        val p1 = MedicineLedger.take(webTake, "20261219_0800", Instant1, "tk-b")!!
        val after = applyUpdates(webTake, p1.updates)
        check("web take then phone take: 7 left", MedicineLedger.stockOf(after) == 7.0)
        check("derived web event is stored on the record", (after["ledger"] as Map<*, *>).keys.any { it.toString().startsWith("web-tk-") })
        check("replaying twice gives the same stock", MedicineLedger.stockOf(after) == MedicineLedger.stockOf(applyUpdates(after, mapOf("taken.20261219_2000" to true))))
        // browser unmarks the dose the phone took: the take is undone, stock comes back
        val webUndo = applyUpdates(after, mapOf("taken.20261218_0800" to false, "stock" to 8.0))
        check("web undo of a phone take restores stock (8)", MedicineLedger.stockOf(webUndo) == 8.0)
        // phone re-takes it later: not lost
        val retake = applyUpdates(webUndo, MedicineLedger.take(webUndo, "20261218_0800", Instant2, "tk-c")!!.updates)
        check("phone retakes after a web undo: 7", MedicineLedger.stockOf(retake) == 7.0)
        // browser edit form changes only the stock number: treated as a counted adjustment
        val webEdit = applyUpdates(retake, mapOf("stock" to 30.0))
        check("web stock edit becomes an adjustment (30)", MedicineLedger.stockOf(webEdit) == 30.0)
        val onward = applyUpdates(webEdit, MedicineLedger.take(webEdit, "20261220_0800", Instant3, "tk-d")!!.updates)
        check("phone take after a web stock edit: 29", MedicineLedger.stockOf(onward) == 29.0)
        // a web take on a record that has no ledger yet is untouched legacy behaviour
        val legacy = mapOf<String, Any?>("type" to "medicine", "times" to "08:00", "stock" to 5.0, "taken" to mapOf("20261219_0800" to true))
        check("web take on a record without a ledger changes nothing", !MedicineLedger.hasLedger(legacy) && MedicineLedger.stockOf(legacy) == 5.0)
        // a marker from before the ledger started is never turned into a take
        val old = applyUpdates(w, mapOf("taken.20261201_0800" to true))
        check("old dose marker before the ledger started is ignored", MedicineLedger.stockOf(old) == 9.0)
    }

    // QA WEB-1..3: stock never negative, undo restores only what was deducted, late phone writes never undo a real take
    run {
        var z: Map<String, Any?> = mapOf("type" to "medicine", "title" to "Z", "times" to "08:00, 20:00", "stock" to 1.0)
        z = applyUpdates(z, MedicineLedger.take(z, "20261218_0800", Instant0, "tk-1")!!.updates)       // 1 -> 0
        check("WEB-1 setup: stock 0 after the last unit", MedicineLedger.stockOf(z) == 0.0)
        val webAtZero = applyUpdates(z, mapOf("taken.20261219_2000" to true, "stock" to -1.0))          // the browser writes -1
        check("WEB-1 web take at stock 0: ledger stock stays 0, never negative", MedicineLedger.stockOf(webAtZero) == 0.0)
        val onwards = applyUpdates(webAtZero, MedicineLedger.refill(webAtZero, java.math.BigDecimal("5"), Instant1, "rf-1")!!.updates)
        check("WEB-1 refill after a web take at zero: exactly the refill", MedicineLedger.stockOf(onwards) == 5.0)

        var sh: Map<String, Any?> = mapOf("type" to "medicine", "title" to "S", "times" to "08:00, 20:00", "stock" to 1.0)
        sh = applyUpdates(sh, MedicineLedger.take(sh, "20261218_0800", Instant0, "tk-1")!!.updates)       // 0 left
        sh = applyUpdates(sh, MedicineLedger.take(sh, "20261218_2000", Instant0 + 1, "tk-2")!!.updates)    // short: deducts nothing
        check("WEB-2 setup: short dose recorded, stock 0", MedicineLedger.stockOf(sh) == 0.0 && (sh["stockShort"] as Map<*, *>)["20261218_2000"] == true)
        val webUndoShort = applyUpdates(sh, mapOf("taken.20261218_2000" to false, "stock" to 1.0))       // browser adds 1 back
        check("WEB-2 web undo of a short dose does not invent stock", MedicineLedger.stockOf(webUndoShort) == 0.0)
        val fullUndo = applyUpdates(sh, mapOf("taken.20261218_0800" to false, "stock" to 1.0))           // browser undoes the dose that did deduct
        check("WEB-2 web undo of a dose that deducted restores exactly that", MedicineLedger.stockOf(fullUndo) == 1.0)

        // MEDENG-1 still holds: a late undo write from another phone (marker false, written by that phone) never undoes the newer retake
        var m: Map<String, Any?> = mapOf("type" to "medicine", "times" to "08:00", "stock" to 5.0)
        m = applyUpdates(m, MedicineLedger.take(m, "20261218_0800", 100L, "tk-a")!!.updates)
        val undoA = MedicineLedger.undo(m, "20261218_0800", 200L, "ud-a")!!.updates
        m = applyUpdates(m, undoA)
        m = applyUpdates(m, MedicineLedger.take(m, "20261218_0800", 300L, "tk-b")!!.updates)
        val lateUndo = applyUpdates(m, undoA)
        check("late phone undo does not undo the newer take, even with a stale marker", MedicineLedger.stockOf(lateUndo) == 4.0)

        // WEB-3: the browser and the phone take different doses at the same moment; both count, once
        var c: Map<String, Any?> = mapOf("type" to "medicine", "times" to "08:00, 20:00", "stock" to 10.0)
        c = applyUpdates(c, MedicineLedger.take(c, "20261218_0800", Instant0, "tk-a")!!.updates)            // 9
        val phoneSide = MedicineLedger.take(c, "20261218_2000", Instant0 + 5, "tk-b")!!.updates
        val webSide = mapOf<String, Any?>("taken.20261219_0800" to true, "stock" to 8.0)
        val both = merge(c, webSide, phoneSide)
        check("WEB-3 concurrent browser and phone doses: both counted once", MedicineLedger.stockOf(both) == 7.0 || MedicineLedger.stockOf(both) == 8.0 && false)
    }

    // QA M-2: fractional quantities, 1,000 take/undo pairs, no drift
    run {
        var f: Map<String, Any?> = mapOf("type" to "medicine", "times" to "08:00", "doseQty" to "0.25", "stock" to 10.0, "unit" to "tablet")
        for (i in 0 until 1000) {
            f = applyUpdates(f, MedicineLedger.take(f, "20261218_0800", 10_000L + i * 2, "tk$i")!!.updates)
            f = applyUpdates(f, MedicineLedger.undo(f, "20261218_0800", 10_001L + i * 2, "ud$i")!!.updates)
        }
        check("M-2 1,000 take/undo pairs of 0.25 leave exactly 10", MedicineLedger.stockOf(f) == 10.0)
        val g = applyUpdates(f, MedicineLedger.take(f, "20261218_0800", 50_000L, "last")!!.updates)
        check("M-2 one more 0.25 take leaves exactly 9.75", MedicineLedger.stockOf(g) == 9.75)
    }

    // Web build with the approved narrow change: partial amounts, stockUsed/stockDeducted markers, floor at zero
    run {
        var w: Map<String, Any?> = mapOf("type" to "medicine", "times" to "08:00, 20:00", "doseQty" to "0.25, 1.5", "stock" to 2.0)
        w = applyUpdates(w, MedicineLedger.take(w, "20261218_0800", Instant0, "tk-a")!!.updates)     // 1.75
        val webTake = applyUpdates(w, mapOf("taken.20261219_2000" to true, "stock" to 0.25, "stockUsed.20261219_2000" to true, "stockDeducted.20261219_2000" to 1.5))
        check("web partial take (1.5) on a ledger record: 0.25 left", MedicineLedger.stockOf(webTake) == 0.25)
        val webShort = applyUpdates(webTake, mapOf("taken.20261220_2000" to true, "stock" to 0.0, "stockUsed.20261220_2000" to true, "stockShort.20261220_2000" to true, "stockDeducted.20261220_2000" to 0.25))
        check("web short dose: stock 0, never negative", MedicineLedger.stockOf(webShort) == 0.0)
        val webBack = applyUpdates(webShort, mapOf("taken.20261220_2000" to false, "stock" to 0.25, "stockUsed.20261220_2000" to false, "stockDeducted.20261220_2000" to 0.0))
        check("web undo restores exactly the 0.25 that was taken", MedicineLedger.stockOf(webBack) == 0.25)
    }

    // Owner decision: exact unit conversion (L/mL, g/mg), never between unrelated units
    run {
        var u: Map<String, Any?> = mapOf("type" to "medicine", "times" to "08:00, 20:00", "unit" to "mL", "doseQty" to "7.5, 2.5", "stock" to 100.0)
        u = applyUpdates(u, MedicineLedger.take(u, "20261218_0800", Instant0, "tk-1")!!.updates)      // 92.5 mL
        check("unit: 100 mL less 7.5 mL is 92.5 mL", MedicineLedger.stockOf(u) == 92.5)
        // the person changes the display unit to L: the form converts the count and the amounts, nothing else changes
        val formL = u + mapOf("unit" to "L", "stock" to 0.0925, "doseQty" to MedicineModel.convertAmounts("7.5, 2.5", "mL", "L")!!)
        check("convert: amounts 7.5, 2.5 mL are 0.0075, 0.0025 L exactly", formL["doseQty"] == "0.0075, 0.0025")
        val extra = MedicineLedger.onFormSave(u, formL, 5000L, "adj-u")
        check("changing mL to L with the converted count adds no adjustment and no new count", extra.keys.all { it == "ledgerMirror" })
        val inL = applyUpdates(formL, extra)
        check("remaining quantity is preserved: 92.5 mL is 0.0925 L", MedicineLedger.stockOf(inL) == 0.0925)
        val takeL = applyUpdates(inL, MedicineLedger.take(inL, "20261218_2000", Instant0 + 5, "tk-2")!!.updates)   // 0.0025 L
        check("a dose after the change deducts in the new unit: 0.09 L", MedicineLedger.stockOf(takeL) == 0.09)
        val back = applyUpdates(takeL, mapOf("unit" to "mL", "stock" to 90.0, "doseQty" to "7.5, 2.5"))
        check("and back to mL: 90 mL, history intact (2 takes)", MedicineLedger.stockOf(back) == 90.0 && (back["ledger"] as Map<*, *>).size == 2)
        // repeated conversion does not drift
        var r = "0.1"; var from = "L"
        for (i in 0 until 50) { val to = if (from == "L") "mL" else "L"; r = MedicineModel.convertAmount(r, from, to)!!; from = to }
        check("repeated L/mL conversion is exact: 0.1 L after 50 round trips", r == "0.1")
        check("g and mg: 0.5 g is 500 mg; 250 mg is 0.25 g", MedicineModel.convertAmount("0.5", "g", "mg") == "500" && MedicineModel.convertAmount("250", "mg", "g") == "0.25")
        check("never converted: tablet/mL, drop/mL, mg/mL", listOf("tablet" to "mL", "drop" to "mL", "mg" to "mL", "mL" to "g").all { MedicineModel.convertAmount("1", it.first, it.second) == null && !MedicineModel.convertible(it.first, it.second) })
        // an unrelated unit needs a new count and keeps the old history
        val toTablet = u + mapOf("unit" to "tablet", "stock" to 30.0, "doseQty" to "1, 1")
        val nc = MedicineLedger.onFormSave(u, toTablet, 9000L, "x")
        val inTab = applyUpdates(toTablet, nc)
        check("mL to tablet: a new count of 30 tablets, old events kept", MedicineLedger.stockOf(inTab) == 30.0 && (inTab["ledger"] as Map<*, *>).size == 1 && inTab["ledgerUnit"] == "tablet")
        // refill and insufficient stock in a converted unit
        val refillL = applyUpdates(inL, MedicineLedger.refill(inL, java.math.BigDecimal("0.5"), Instant1, "rf")!!.updates)
        check("refill of 0.5 L onto 0.0925 L is 0.5925 L", MedicineLedger.stockOf(refillL) == 0.5925)
        val low = mapOf<String, Any?>("type" to "medicine", "times" to "08:00", "unit" to "L", "doseQty" to "500", "stock" to 0.2)
        val lowMl = low + mapOf("unit" to "mL", "doseQty" to "500", "stock" to 200.0)
        val sp = MedicineLedger.take(lowMl, "20261218_0800", 1L, "s")!!
        check("insufficient stock after a unit change: records short, deducts what exists, never negative", sp.short && MedicineLedger.stockOf(applyUpdates(lowMl, sp.updates)) == 0.0)
        // offline: two phones, one in mL and one in L, take the same dose: counted once
        val a = MedicineLedger.take(u, "20261219_0800", Instant1, "pa")!!.updates
        val b = MedicineLedger.take(inL, "20261219_0800", Instant1, "pb")!!.updates
        val both = merge(inL, a, b)
        check("offline: the same dose taken on a mL phone and a L phone counts once", MedicineLedger.stockOf(both) == 0.085)
    }

    // Two phones, one clock ahead: everything recorded later must still count (Claude Code review of 375).
    run {
        val min = 60_000L; val t0 = Instant0
        val med: Map<String, Any?> = mapOf("type" to "medicine", "times" to "08:00, 20:00", "unit" to "tablet", "doseQty" to "1, 1", "stock" to 10.0)
        val counted = applyUpdates(med, MedicineLedger.take(med, "20261218_0800", t0, "a0")!!.updates)
        // the unit is changed on the phone that is 30 minutes ahead
        val form = counted + mapOf("unit" to "mL", "stock" to 200.0, "doseQty" to "1, 1")
        val changed = applyUpdates(form, MedicineLedger.onFormSave(counted, form, t0 + 30 * min, "a1"))
        val dose = applyUpdates(changed, MedicineLedger.take(changed, "20261218_2000", t0 + 5 * min, "a2")!!.updates)
        check("a dose after a unit change on a fast phone counts: 199 mL", MedicineLedger.stockOf(dose) == 199.0)
        val pack = applyUpdates(dose, MedicineLedger.refill(dose, java.math.BigDecimal("50"), t0 + 6 * min, "a3")!!.updates)
        check("a pack after it counts too: 249 mL", MedicineLedger.stockOf(pack) == 249.0)
        val recount = pack + mapOf("stock" to 240.0)
        check("a new count after it is kept: 240 mL", MedicineLedger.stockOf(applyUpdates(recount, MedicineLedger.onFormSave(pack, recount, t0 + 7 * min, "a4"))) == 240.0)
        // taken, undone on the fast phone, taken again
        val undone = applyUpdates(counted, MedicineLedger.undo(counted, "20261218_0800", t0 + 18 * min, "b1")!!.updates)
        val again = applyUpdates(undone, MedicineLedger.take(undone, "20261218_0800", t0 + 6 * min, "b2")!!.updates)
        check("taken, undone, taken again across clocks is one dose: 9 tablets", MedicineLedger.stockOf(undone) == 10.0 && MedicineLedger.stockOf(again) == 9.0)
        // the unit is changed on a correct phone after a dose from the fast one: the old dose must not reach the new count
        val fast = applyUpdates(med, MedicineLedger.take(med, "20261218_0800", t0 + 30 * min, "c0")!!.updates)
        val form2 = fast + mapOf("unit" to "mL", "stock" to 200.0, "doseQty" to "1, 1")
        val changed2 = applyUpdates(form2, MedicineLedger.onFormSave(fast, form2, t0 + min, "c1"))
        check("an old dose with a later clock does not touch the new count: 200 mL", MedicineLedger.stockOf(changed2) == 200.0)
        // correct clocks: times are stored as they are
        val normal = MedicineLedger.take(counted, "20261218_2000", t0 + min, "d1")!!.updates["ledger.d1"] as Map<*, *>
        check("with correct clocks the time is not moved", normal["at"] == (t0 + min).toString())
    }

    // Retry safety: the same tap tried again, late, or after the app was killed.
    run {
        val d0 = mapOf<String, Any?>("stock" to 10.0, "unit" to "tablet", "times" to "08:00"); val s = "20261218_0800"
        val a = applyUpdates(d0, MedicineLedger.take(d0, s, Instant0, "tk-a")!!.updates)
        check("retry: a recorded tap is recognised", MedicineLedger.recorded(a, "tk-a") && !MedicineLedger.recorded(a, "tk-b") && !MedicineLedger.recorded(d0, "tk-a"))
        check("retry: the same take again changes nothing", MedicineLedger.take(a, s, Instant0, "tk-a") == null && MedicineLedger.stockOf(a) == 9.0)
        val u = applyUpdates(a, MedicineLedger.undo(a, s, Instant0 + 1000, "ud-a")!!.updates)
        check("retry: a late take does not bring back an undone dose", MedicineLedger.recorded(u, "tk-a") && MedicineLedger.stockOf(u) == 10.0)
        val b = applyUpdates(u, MedicineLedger.take(u, s, Instant0 + 2000, "tk-b")!!.updates)
        check("retry: a late undo is recognised after a newer take", MedicineLedger.recorded(b, "ud-a") && MedicineLedger.stockOf(b) == 9.0)
        check("resume: an older tap gives way to a later decision", MedicineLedger.decidedAfter(b, s, Instant0 + 500) && MedicineLedger.decidedAfter(u, s, Instant0 + 500))
        check("resume: a tap on an undecided dose goes ahead", !MedicineLedger.decidedAfter(d0, s, Instant0) && !MedicineLedger.decidedAfter(b, "20261219_0800", Instant0))
        check("resume: an undo made after the take goes ahead", !MedicineLedger.decidedAfter(a, s, Instant0 + 1000))
        val sk = applyUpdates(d0, MedicineLedger.skip(d0, s, Instant0 + 1000, "sk-a")!!.updates)
        // Skipped in the web app: only the mark is written (web/health-tools.mjs, medicine-skip), with or without a stock history.
        for ((kind, start) in listOf("no history" to d0, "with history" to u)) {
            val web = applyUpdates(start, mapOf("skipped.$s" to true))
            check("web skip, $kind: the count stays", MedicineLedger.stockOf(web) == MedicineLedger.stockOf(start))
            val back = applyUpdates(web, MedicineLedger.take(web, s, Instant0 + 5000, "tk-w")!!.updates)
            check("web skip, $kind: Taken on the phone later clears it and counts once", (back["skipped"] as Map<*, *>)[s] == false && MedicineLedger.stockOf(back) == MedicineLedger.stockOf(start)!! - 1.0)
        }
        check("resume: a lost Taken does not override a later Skip", MedicineLedger.decidedAfter(sk, s, Instant0))
    }
    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILURES: $fails")
    if (fails > 0) System.exit(1)
}
