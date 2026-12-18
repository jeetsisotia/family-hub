package com.familyhub.app.health
import kotlin.random.Random
var fails = 0
fun check(n: String, ok: Boolean, d: String = "") { println((if (ok) "PASS " else "FINDING ") + n + (if (!ok && d.isNotEmpty()) " [$d]" else "")); if (!ok) fails++ }
/** Apply DoseRules the way a Firestore dotted-path update would. */
fun apply(doc: Map<String, Any?>, slot: String, take: Boolean): Map<String, Any?> {
    val c = DoseRules.change(doc, slot, take) ?: return doc
    val m = doc.toMutableMap()
    for ((k, v) in DoseRules.updates(slot, c)) {
        val i = k.indexOf('.')
        if (i < 0) m[k] = v else { val top = k.substring(0, i); @Suppress("UNCHECKED_CAST") val inner = ((m[top] as? Map<String, Any?>) ?: emptyMap()).toMutableMap(); inner[k.substring(i + 1)] = v; m[top] = inner }
    }
    return m
}
fun main() {
    val rnd = Random(42)
    val slots = listOf("20261218_0800", "20261218_1400", "20261218_2000")
    var neg = 0; var drift = 0; var idem = 0
    repeat(2000) {
        val start = listOf(null, 0.0, 0.5, 1.0, 2.0, 3.0, 10.0, Double.NaN).random(rnd)
        var d: Map<String, Any?> = if (start == null) emptyMap() else mapOf("stock" to start)
        repeat(30) {
            val s = slots.random(rnd); val t = rnd.nextBoolean()
            val after = apply(d, s, t)
            if (apply(after, s, t) != after) idem++
            d = after
            val st = (d["stock"] as? Number)?.toDouble(); if (st != null && st.isFinite() && st < 0) neg++
        }
        // take every dose then undo every dose: stock must return to its start when a count existed (finite)
        if (start != null && start.isFinite()) {
            var e: Map<String, Any?> = mapOf("stock" to start)
            for (s in slots) e = apply(e, s, true)
            for (s in slots) e = apply(e, s, false)
            if ((e["stock"] as Number).toDouble() != start) drift++
        }
    }
    check("stock never goes below zero over 60,000 random take/undo steps", neg == 0, "$neg negatives")
    check("repeating the same state change is a no-op (idempotent)", idem == 0, "$idem")
    check("take all then undo all returns stock exactly to the start", drift == 0, "$drift drifts")
    check("no stock count: nothing deducted, nothing invented", apply(emptyMap(), slots[0], true).let { !it.containsKey("stock") && DoseRules.isTaken(it, slots[0]) })
    check("less than one unit: dose recorded, stock unchanged, short flagged", DoseRules.change(mapOf("stock" to 0.5), slots[0], true)!!.let { it.taken && it.short && it.stock == null })
    check("undo of a short dose restores nothing", apply(apply(mapOf("stock" to 0.5), slots[0], true), slots[0], false)["stock"] == 0.5)
    check("legacy taken dose without marker restores one unit on undo", DoseRules.change(mapOf("taken" to mapOf(slots[0] to true), "stock" to 4.0), slots[0], false)!!.stock == 5.0)
    check("NaN/Infinity stock is treated as no count", DoseRules.change(mapOf("stock" to Double.POSITIVE_INFINITY), slots[0], true)!!.let { it.stock == null && !it.short })
    check("bad slot is rejected", runCatching { DoseRules.change(emptyMap(), "2026-12-18", true) }.isFailure && runCatching { DoseRules.change(emptyMap(), "20261218_08:00", true) }.isFailure)
    check("slot formatting pads", DoseRules.slot("20261218", 8, 5) == "20261218_0805")
    val meds = listOf(mapOf("title" to "Metformin", "memberName" to "Asha"), mapOf("title" to " metformin ", "memberName" to "Ravi"), mapOf("title" to "Metformin", "isDeleted" to true))
    check("two same-name medicines for two people: SARAH asks (null) unless one is mine", DoseRules.pickMedicine(meds, "METFORMIN", "Asha")?.get("memberName") == "Asha" && DoseRules.pickMedicine(meds, "metformin", "Nobody") == null)
    check("deleted medicine never picked", DoseRules.pickMedicine(listOf(mapOf("title" to "X", "isDeleted" to true)), "x", "a") == null)
    // PeriodRules
    val day = { ms: Long -> Math.floorDiv(ms, 86_400_000L) }; val D = 86_400_000L; val now = 100 * D + 5
    val sp = listOf(PeriodRules.Span("a", 10 * D, 15 * D), PeriodRules.Span("b", 30 * D, null))
    val p = { s: Long, e: Long?, id: String? -> PeriodRules.problem(sp, s, e, now, id, day) }
    check("PeriodRules: future start refused", p(101 * D, null, null) != null)
    check("end before start refused", p(50 * D, 49 * D, null) != null)
    check("overlap with a closed period refused, touching day counts as overlap", p(15 * D, 20 * D, null) != null && p(16 * D, 20 * D, null) == null)
    check("ongoing period covers only its start day", p(31 * D, 33 * D, null) == null && p(30 * D, null, null) != null)
    check("editing a period does not clash with itself", p(10 * D, 14 * D, "a") == null)
    check("a new period spanning an existing one is refused", p(5 * D, 20 * D, null) != null)
    check("same-day noon and midnight are the same day", p(50 * D + 43_200_000, 50 * D, null) == null)
    println(if (fails == 0) "ALL PASSED (0 findings)" else "FINDINGS: $fails")
}
