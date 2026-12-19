import com.familyhub.app.health.DoseRules

var failed = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failed++ }

fun apply(doc: Map<String, Any?>, slot: String, take: Boolean): Map<String, Any?> {
    val c = DoseRules.change(doc, slot, take) ?: return doc
    val m = doc.toMutableMap()
    m["taken"] = ((doc["taken"] as? Map<*, *>).orEmpty() + (slot to c.taken))
    m["stockUsed"] = ((doc["stockUsed"] as? Map<*, *>).orEmpty() + (slot to c.stockUsed))
    c.stock?.let { m["stock"] = it }
    return m
}

fun main() {
    val s = DoseRules.slot("20261217", 8, 0)
    check("slot format matches Health and notifications", s == "20261217_0800")
    val med = mapOf<String, Any?>("title" to "Metformin", "stock" to 10.0)
    val once = apply(med, s, true)
    check("taking a dose takes one off the stock", once["stock"] == 9.0 && DoseRules.isTaken(once, s))
    val twice = apply(once, s, true)
    check("a repeated tap or replayed notification changes nothing (still 9)", DoseRules.change(once, s, true) == null && twice["stock"] == 9.0)
    val undone = apply(once, s, false)
    check("Undo restores exactly one (back to 10)", undone["stock"] == 10.0 && !DoseRules.isTaken(undone, s))
    check("Undo twice restores nothing more", apply(undone, s, false)["stock"] == 10.0)
    val zero = apply(med + ("stock" to 0.0), s, true)
    check("stock never goes below zero, and nothing is marked deducted", zero["stock"] == 0.0 && DoseRules.isTaken(zero, s) &&
        (zero["stockUsed"] as Map<*, *>)[s] == false)
    check("Undo of a dose that took nothing off restores nothing", apply(zero, s, false)["stock"] == 0.0)
    val noStock = apply(mapOf("title" to "Vitamin D"), s, true)
    check("a medicine without a stock count is marked taken and gets no stock", DoseRules.isTaken(noStock, s) && noStock["stock"] == null)
    val s2 = DoseRules.slot("20261217", 20, 0)
    val both = apply(apply(med, s, true), s2, true)
    check("two doses on the same day are counted separately (10 -> 8)", both["stock"] == 8.0)
    check("undoing the morning dose leaves the evening dose taken", apply(both, s, false).let { it["stock"] == 9.0 && DoseRules.isTaken(it, s2) })
    val restocked = apply(once + ("stock" to 30.0), s, false)
    check("after a refill, Undo restores one dose onto the new count (30 -> 31)", restocked["stock"] == 31.0)
    val legacy = mapOf<String, Any?>("title" to "Metformin", "stock" to 9.0, "taken" to mapOf(s to true))
    check("Undo of a dose ticked before this change (no marker) restores the one the old code took off", apply(legacy, s, false)["stock"] == 10.0)
    check("an invalid slot is refused", runCatching { DoseRules.change(med, "today", true) }.isFailure)
    val meds = listOf(mapOf("title" to "Metformin", "memberName" to "Asha"), mapOf("title" to "metformin ", "memberName" to "Ravi"))
    check("SARAH picks my medicine when two people take one of the same name", DoseRules.pickMedicine(meds, "Metformin", "Ravi")?.get("memberName") == "Ravi")
    check("SARAH asks instead of guessing when the name matches several and none is mine", DoseRules.pickMedicine(meds, "Metformin", "Neha") == null)
    check("SARAH does not match a similar but different name", DoseRules.pickMedicine(listOf(mapOf("title" to "Metformin XR")), "Metformin", "Ravi") == null)
    // H7 / H12: less than one whole unit left never makes stock negative, and the dose is marked "not counted".
    val slotH = "20261218_0800"
    val half = DoseRules.change(mapOf("stock" to 0.5), slotH, true)!!
    check("H7 stock 0.5 and one dose: stock is not changed and never negative", half.stock == null && !half.stockUsed && half.short)
    val none = DoseRules.change(mapOf("stock" to 0.0), slotH, true)!!
    check("H12 no stock left: the dose is recorded and marked not counted", none.taken && none.short && DoseRules.updates(slotH, none)["stockShort.$slotH"] == true)
    val plain = DoseRules.change(mapOf("stock" to 5.0), slotH, true)!!
    check("a normal dose is counted and not marked short", plain.stock == 4.0 && plain.stockUsed && !plain.short)
    check("a medicine without a stock count is never marked short", DoseRules.change(mapOf("title" to "x"), slotH, true)!!.short.not())
    check("undoing a short dose does not invent a unit", DoseRules.change(mapOf("stock" to 0.0, "taken" to mapOf(slotH to true), "stockUsed" to mapOf(slotH to false)), slotH, false)!!.stock == null)
    // Legacy record (no ledger): undo gives back exactly what the dose took (QA follow-up 1)
    val shortWeb = mapOf("stock" to 0.0, "taken" to mapOf(slotH to true), "stockUsed" to mapOf(slotH to true), "stockShort" to mapOf(slotH to true), "stockDeducted" to mapOf(slotH to 0.5))
    check("undo of a short dose that took 0.5 gives back 0.5, not 1.0", DoseRules.change(shortWeb, slotH, false)!!.stock == 0.5)
    val shortNoAmount = mapOf("stock" to 0.0, "taken" to mapOf(slotH to true), "stockUsed" to mapOf(slotH to true), "stockShort" to mapOf(slotH to true))
    check("undo of a short dose with no recorded amount gives back nothing (no guess)", DoseRules.change(shortNoAmount, slotH, false)!!.stock == null)
    val full = DoseRules.change(mapOf("stock" to 5.0), slotH, true)!!
    check("a whole-unit take records that it took 1", DoseRules.updates(slotH, full)["stockDeducted.$slotH"] == 1.0)
    val shortTake = DoseRules.change(mapOf("stock" to 0.5), slotH, true)!!
    check("a short take records that it took nothing", DoseRules.updates(slotH, shortTake)["stockDeducted.$slotH"] == 0.0 && shortTake.short)
    check("an old dose with a stock-used flag and no amount still gives back one unit", DoseRules.change(mapOf("stock" to 3.0, "taken" to mapOf(slotH to true), "stockUsed" to mapOf(slotH to true)), slotH, false)!!.stock == 4.0)
    check("an undo clears the recorded amount", DoseRules.updates(slotH, DoseRules.change(shortWeb, slotH, false)!!)["stockDeducted.$slotH"] == 0.0)
    if (failed > 0) { println("FAILED $failed"); System.exit(1) }
    println("ALL PASSED (medicine doses)")
}
