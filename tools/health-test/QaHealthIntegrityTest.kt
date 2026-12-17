import com.familyhub.app.health.DoseRules
import com.familyhub.app.health.PeriodRules

// QA-owned adversarial acceptance tests (synthetic data) for medicine-dose identity/stock and period editing.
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
const val DAY = 86_400_000L
fun main() {
    val s1 = DoseRules.slot("20261217", 8, 0); val s2 = DoseRules.slot("20261217", 20, 0); val s3 = DoseRules.slot("20261218", 8, 0)
    var d: Map<String, Any?> = mapOf("title" to "Synthetic Med", "stock" to 3.0)
    // Three entry points (Health, notification, SARAH) all go through the same call: replay storm.
    repeat(5) { d = apply(d, s1, true) }
    check("5 replays of one dose deduct exactly once", d["stock"] == 2.0, d["stock"])
    d = apply(d, s2, true); d = apply(d, s3, true)
    check("three different slots deduct three times", d["stock"] == 0.0, d["stock"])
    val zero = apply(d, DoseRules.slot("20261219", 8, 0), true)
    check("stock never goes below zero and the dose is still recorded", zero["stock"] == 0.0 && DoseRules.isTaken(zero, DoseRules.slot("20261219", 8, 0)))
    check("undo of a no-stock dose does not invent stock", apply(zero, DoseRules.slot("20261219", 8, 0), false)["stock"] == 0.0)
    val back = apply(apply(d, s1, false), s1, false)
    check("undo (twice) restores exactly one", back["stock"] == 1.0, back["stock"])
    check("no stock tracking: taking a dose never writes stock", DoseRules.change(mapOf("title" to "x"), s1, true)!!.stock == null)
    check("NaN/Infinity stock is ignored", DoseRules.change(mapOf("stock" to Double.NaN), s1, true)!!.stock == null)
    val legacy = mapOf<String, Any?>("stock" to 5.0, "taken" to mapOf(s1 to true))
    check("legacy dose without marker restores one on undo", DoseRules.change(legacy, s1, false)!!.stock == 6.0)
    check("slot is validated (no malformed slot reaches the database)", runCatching { DoseRules.change(mapOf<String, Any?>(), "bad", true) }.isFailure && runCatching { DoseRules.change(mapOf<String, Any?>(), "2026121_0800", true) }.isFailure)
    check("slot ids are zero-padded and unique across 24h", (0..23).map { DoseRules.slot("20261217", it, 5) }.toSet().size == 24 && DoseRules.slot("20261217", 0, 5) == "20261217_0005")
    val meds = listOf(mapOf<String, Any?>("id" to "1", "title" to "Metformin", "memberName" to "Asha"), mapOf<String, Any?>("id" to "2", "title" to "metformin ", "memberName" to "Ravi"),
        mapOf<String, Any?>("id" to "3", "title" to "Vitamin D"), mapOf<String, Any?>("id" to "4", "title" to "Vitamin D", "isDeleted" to true))
    check("SARAH picks the caller's own medicine among similar names", DoseRules.pickMedicine(meds, "Metformin", "Ravi")?.get("id") == "2")
    check("SARAH asks (null) when the name is ambiguous", DoseRules.pickMedicine(meds, "Metformin", "Someone") == null)
    check("deleted duplicate is ignored", DoseRules.pickMedicine(meds, "Vitamin D", "x")?.get("id") == "3")
    check("unknown medicine returns null", DoseRules.pickMedicine(meds, "Nothing", "x") == null)

    // Period editing
    val utc = { t: Long -> Math.floorDiv(t, DAY) * DAY }
    val now = 100 * DAY
    val spans = listOf(PeriodRules.Span("p1", 10 * DAY, 15 * DAY), PeriodRules.Span("p2", 40 * DAY, null))
    check("future start rejected", PeriodRules.problem(spans, now + 2 * DAY, null, now, null, utc) != null)
    check("end before start rejected", PeriodRules.problem(spans, 60 * DAY, 59 * DAY, now, null, utc) != null)
    check("overlap with an existing period rejected", PeriodRules.problem(spans, 14 * DAY, 20 * DAY, now, null, utc) != null)
    check("touching the last day of another period counts as overlap", PeriodRules.problem(spans, 15 * DAY, 16 * DAY, now, null, utc) != null)
    check("day after another period is allowed", PeriodRules.problem(spans, 16 * DAY, 18 * DAY, now, null, utc) == null)
    check("editing a period does not clash with itself", PeriodRules.problem(spans, 10 * DAY, 16 * DAY - 1, now, "p1", utc) == null)
    check("an old forgotten ongoing period only covers its start day", PeriodRules.problem(spans, 60 * DAY, null, now, null, utc) == null)
    check("same date at noon and midnight is the same day", PeriodRules.problem(spans, 15 * DAY + DAY / 2, null, now, null, utc) != null)
    check("start today is allowed", PeriodRules.problem(spans, now, null, now, null, utc) == null)

    println(if (failed == 0) "ALL PASSED" else "FAILURES: $failed")
    if (failed != 0) kotlin.system.exitProcess(1)
}
