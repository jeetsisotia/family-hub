import com.familyhub.app.health.DoseRules
import com.familyhub.app.health.HealthMath
import com.familyhub.app.health.MedicineSupply
import java.io.File
import java.util.Calendar

// QA-owned Health 2.3 medicine regression matrix, part 1: behaviour of the REAL engines on current main (DoseRules, MedicineSupply, HealthMath.adherence)
// plus source-pinned schema rules. Synthetic medicines only; never recommends or infers a dose. FINDING lines are reproducible gaps against the owner's
// requirements (QA_STRICT_MED=1 makes them fail). Evidence level: logic/unit + source. Not device, not emulator.
var failures = 0; var findings = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun finding(id: String, name: String, ok: Boolean, detail: Any? = null) {
    if (ok) { println("PASS $id $name"); return }
    if (System.getenv("QA_STRICT_MED") == "1") { println("FAIL $id $name -> $detail"); failures++ } else { println("FINDING $id $name -> $detail"); findings++ }
}
fun med(stock: Double?, vararg taken: String, used: Map<String, Boolean> = emptyMap()): Map<String, Any?> =
    mapOf("type" to "medicine", "title" to "QA Syrup", "stock" to stock, "taken" to taken.associateWith { true }, "stockUsed" to used)
fun apply(doc: Map<String, Any?>, slot: String, take: Boolean): Map<String, Any?> {
    val c = DoseRules.change(doc, slot, take) ?: return doc
    // Apply exactly what the app writes (DoseRules.updates): dotted keys such as "taken.<slot>", "stockUsed.<slot>" and, since the H12 fix,
    // "stockShort.<slot>" become nested maps like a Firestore update does; "stock" is a plain field. Works with and without the H12 field.
    val m = HashMap(doc)
    for ((k, v) in DoseRules.updates(slot, c)) {
        val dot = k.indexOf('.')
        if (dot < 0) { m[k] = v; continue }
        val field = k.substring(0, dot); val sub = k.substring(dot + 1)
        val cur = HashMap((m[field] as? Map<*, *>)?.mapKeys { it.key.toString() } ?: emptyMap<String, Any?>()); cur[sub] = v
        m[field] = cur
    }
    return m
}
fun stockOf(d: Map<String, Any?>) = (d["stock"] as? Number)?.toDouble()

fun main() {
    val s8 = "20261218_0800"; val s14 = "20261218_1400"; val s20 = "20261218_2000"
    // ---- 1. several schedules of one medicine
    var d = med(100.0)
    d = apply(d, s8, true)
    check("each time of day is its own dose: taking 08:00 does not mark 14:00 or 20:00", DoseRules.isTaken(d, s8) && !DoseRules.isTaken(d, s14) && !DoseRules.isTaken(d, s20))
    check("a repeated or replayed Taken changes nothing (no second deduction)", apply(d, s8, true) == d && stockOf(d) == 99.0)
    d = apply(d, s14, true); d = apply(d, s20, true)
    check("three doses, three separate deductions", stockOf(d) == 97.0)
    val u = apply(d, s14, false)
    check("undo restores exactly what THAT dose took off and nothing else", stockOf(u) == 98.0 && DoseRules.isTaken(u, s8) && DoseRules.isTaken(u, s20) && !DoseRules.isTaken(u, s14))
    check("undo of a dose that was never taken changes nothing", apply(med(5.0), s8, false).let { stockOf(it) == 5.0 })
    check("slot identity is strict: 'yyyyMMdd_HHmm' only", runCatching { DoseRules.change(med(1.0), "2026-12-18 08:00", true) }.isFailure && runCatching { DoseRules.change(med(1.0), "", true) }.isFailure)

    // ---- 2. stock edge cases
    check("no stock figure: dose is recorded, stock stays unknown", apply(med(null), s8, true).let { DoseRules.isTaken(it, s8) && stockOf(it) == null })
    check("stock 0: dose recorded, stock stays 0 (never negative) and undo does not invent a unit", apply(med(0.0), s8, true).let { stockOf(it) == 0.0 && stockOf(apply(it, s8, false)) == 0.0 })
    check("NaN or infinite stock is ignored, not propagated", listOf(Double.NaN, Double.POSITIVE_INFINITY).all { v -> apply(med(v), s8, true).let { DoseRules.isTaken(it, s8) && (stockOf(it) == null || stockOf(it) == v || stockOf(it)!!.isNaN()) } })
    val frac = apply(med(0.5), s8, true)
    finding("H7", "fractional stock 0.5 and one dose: stock never goes below zero", (stockOf(frac) ?: 0.0) >= 0.0, "stock became ${stockOf(frac)}")
    val short = apply(med(0.0), s8, true)
    finding("H12", "taking a dose with NO stock left is visible as 'not counted' (a record that the dose could not be deducted), not a silent normal dose", short["stockShort"] != null, "taken=true, stockUsed=${(short["stockUsed"] as Map<*, *>)[s8]}: indistinguishable from a medicine without a stock count")

    // ---- 3. quantity-aware inventory (owner requirement): scheduled 10 ml, 5 ml, 10 ml with 100 ml in stock
    val q = apply(apply(apply(med(100.0), s8, true), s14, true), s20, true)
    finding("H8", "stock follows the ACTUAL quantity (10 + 5 + 10 ml taken from 100 ml leaves 75 ml)", stockOf(q) == 75.0, "stock is ${stockOf(q)} (the app deducts 1 per reminder slot)")
    val sup = MedicineSupply.supply(100.0, 3, null, 0L)
    finding("H8b", "supply forecast uses the day's total quantity (25 ml a day, 100 ml = 4 complete days at the start)", sup.daysLeft == 4, "daysLeft=${sup.daysLeft} (stock / number of reminder times)")
    val src = File(listOf("app/src/main/java/com/familyhub/app", "../../app/src/main/java/com/familyhub/app").first { File(it).isDirectory })
    val defs = File(src, "ui/modules/ModuleDefs.kt").readText().substringAfter("val MedicinesModule").substringBefore("val RemindersModule")
    finding("H8c", "the medicine schema has a quantity and a unit per schedule (today: one free-text 'dose', one 'times' text, one 'food' for ALL times)", Regex("""FieldDef\("(unit|quantity|doseQty|schedules)""").containsMatchIn(defs), "fields: " + Regex("""FieldDef\("(\w+)"""").findAll(defs).map { it.groupValues[1] }.toList())
    finding("H9", "schedule kinds beyond 'every day' (alternate days, weekdays, weekly, interval, as-needed)", Regex("""(?i)frequency|weekday|interval|asNeeded|prn""").containsMatchIn(defs), "no such field; 'times' is required: an as-needed medicine cannot be saved without reminders")
    val alarm = File(src, "work/AlarmScheduler.kt").readText()
    finding("H10", "dose states beyond taken / not taken (skipped, partial, late) can be recorded", Regex("""(?i)skipped|partial""").containsMatchIn(File(src, "health/DoseRules.kt").readText()), "taken is a yes/no map per slot")
    finding("H13", "a paused, discontinued or archived medicine stops reminders without deleting history", Regex("""(?i)paused|discontinued|archived""").containsMatchIn(alarm.substringAfter("for (m in items.filter { it.str(\"type\") == \"medicine\"").substringBefore("for (r in items.filter")), "the scheduler checks only start and end dates (isDeleted for removal)")

    // ---- 4. schedule edits must not rewrite history
    val cal = Calendar.getInstance().apply { set(2026, Calendar.DECEMBER, 18, 22, 0, 0); set(Calendar.MILLISECOND, 0) }
    val now = cal.timeInMillis
    fun slotOf(daysAgo: Int, h: Int, m: Int): String { val c = Calendar.getInstance().apply { timeInMillis = now; add(Calendar.DAY_OF_MONTH, -daysAgo) }; return HealthMath.slot(c.timeInMillis, h, m) }
    val takenAt8 = (1..3).map { slotOf(it, 8, 0) }.toSet()
    val before = HealthMath.adherence(listOf(HealthMath.MedPlan(listOf(8 to 0), null, null, takenAt8)), now, 4)
    val after = HealthMath.adherence(listOf(HealthMath.MedPlan(listOf(9 to 0), null, null, takenAt8)), now, 4)
    check("baseline: 3 past days all taken at 08:00", before.taken == 3 && before.missed == 1 /* today 08:00 not taken */, before)
    finding("H11", "moving a medicine from 08:00 to 09:00 keeps past adherence unchanged (history of what was due then)", after.taken == before.taken && after.scheduled == before.scheduled, "taken ${before.taken}/${before.scheduled} -> ${after.taken}/${after.scheduled}: past days are re-judged with the NEW times, so 3 taken doses become missed")

    // ---- 5. two phones offline (H4): each decides from its own copy and queues an increment
    val shared = med(10.0)
    val a = DoseRules.change(shared, s8, true)!!; val b = DoseRules.change(shared, s8, true)!!
    val merged = 10.0 + (a.stock!! - 10.0) + (b.stock!! - 10.0)   // Firestore increments add
    finding("H4", "two phones offline marking the SAME dose deduct once", merged == 9.0, "server stock after both queued increments = $merged (documented limit in MedicineDoses)")

    // ---- 6. same-name medicines and ownership
    val strength500 = mapOf("title" to "Paracetamol", "dose" to "500 mg", "memberName" to "Asha", "_private" to true)
    val strength650 = mapOf("title" to "Paracetamol", "dose" to "650 mg", "memberName" to "Asha", "_private" to true)
    check("two same-name medicines of one person: SARAH asks instead of guessing", DoseRules.pickMedicine(listOf(strength500, strength650), "paracetamol", "Asha") == null)
    check("same name for two people: the person's own is chosen", DoseRules.pickMedicine(listOf(strength500, mapOf("title" to "Paracetamol", "memberName" to "Ravi")), "Paracetamol", "Asha") === strength500)
    check("a deleted medicine is never picked", DoseRules.pickMedicine(listOf(strength500 + ("isDeleted" to true)), "Paracetamol", "Asha") == null)

    // ---- 7. Android / Web parity (source)
    val web = File(listOf("web/app.js", "../../web/app.js").first { File(it).exists() }).readText()
    val webMed = web.substringAfter("function renderHealth()").substringBefore("const vit = itemsOf")
    finding("H14", "Web can mark a dose taken, update stock and show out-of-stock (parity with Android)", webMed.contains("taken") || webMed.contains("stock -"), "Web only lists medicines (read-only)")
    finding("H15", "Web shows 'Out of stock' for stock 0 (today `num(m.stock) ? ... : \"\"` hides a stock of 0)", !webMed.contains("num(m.stock) ? num(m.stock)"), "a medicine with 0 left shows no stock text on Web")

    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures")
    if (failures > 0) System.exit(1)
}
