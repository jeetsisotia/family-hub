import com.familyhub.app.health.inventory.*
import com.familyhub.app.health.schedule.*
import java.math.BigDecimal
import java.time.*

// Backward-compatibility regression for migrating CURRENT medicine documents (source contract M1..M4 in LegacyMigration.kt). Synthetic documents only.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun d(s: String) = BigDecimal(s)
val Z = ZoneId.of("Asia/Kolkata")
fun ms(date: String) = LocalDate.parse(date).atStartOfDay(Z).toInstant().toEpochMilli()
fun mig(vararg kv: Pair<String, Any?>) = LegacyMigration.migrate(mapOf(*kv), Z)

fun main() {
    val doc = mapOf("title" to "Metformin", "dose" to "500 mg after food", "times" to "08:00, 2 pm; 20.30", "food" to "after food",
        "startMillis" to ms("2026-12-01"), "endMillis" to ms("2026-12-31"), "stock" to 12.0,
        "taken" to mapOf("20261217_0800" to true, "20261217_1400" to true, "20261217_2030" to false), "stockUsed" to mapOf("20261217_0800" to true, "20261217_1400" to false))
    val m = LegacyMigration.migrate(doc, Z)
    check("times read exactly like the app (08:00, 2 pm -> 14:00, 20.30 -> 20:30)", m.rows.map { it.time.toString() } == listOf("08:00", "14:00", "20:30") && !m.needsReview, m.review)
    check("one unit per dose preserved; free-text dose kept as text, never parsed", m.rows.all { it.quantity.compareTo(BigDecimal.ONE) == 0 && it.unit == "dose" } && m.doseText == "500 mg after food")
    check("explicit marker mapping legacy slot -> occurrence id (20261217_0800 -> 20261217/t0800); non-slots map to null", LegacyMigration.slotToOccurrence("20261217_0800") == "20261217/t0800" && listOf("x", "20261217_2460", "20261317_0800", "2026121_0800", "20261217-0800").all { LegacyMigration.slotToOccurrence(it) == null })
    check("migrated rows expand to the same occurrence ids the markers map to", MedicineSchedule.occurrencesOn(m.rows, LocalDate.parse("2026-12-17")).map { it.occurrenceId } == listOf("20261217/t0800", "20261217/t1400", "20261217/t2030"))
    check("legacy slot derived from an occurrence equals the old key", MedicineSchedule.occurrencesOn(m.rows, LocalDate.parse("2026-12-17")).map { it.legacySlot } == listOf("20261217_0800", "20261217_1400", "20261217_2030"))
    check("taken markers with value true are migrated (occurrence ids)", m.taken == setOf("20261217/t0800", "20261217/t1400"), m.taken)
    val inv = m.inventory!!
    check("stock exact (12), unit dose, tracked", inv.tracked && inv.stock.compareTo(d("12")) == 0 && inv.unit == "dose")
    check("migrated takes get stable ids legacy:<slot>; restorable follows stockUsed (true -> yes, false -> no)", inv.taken["20261217/t0800"]!!.let { it.takeId == "legacy:20261217_0800" && it.restorable } && !inv.taken["20261217/t1400"]!!.restorable)
    val undo = InventoryEngine.replay(inv, listOf(InvEvent.Undo("u", 1, "legacy:20261217_0800")))
    check("undo of a migrated take restores exactly 1 unit; undo of a non-restorable one corrects the record without touching stock", undo.stock.compareTo(d("13")) == 0 && InventoryEngine.replay(inv, listOf(InvEvent.Undo("u2", 1, "legacy:20261217_1400"))).let { it.stock.compareTo(d("12")) == 0 && "20261217/t1400" !in it.taken })
    check("course dates map to local days (inclusive end)", MedicineSchedule.occurrencesOn(m.rows, LocalDate.parse("2026-12-31")).size == 3 && MedicineSchedule.occurrencesOn(m.rows, LocalDate.parse("2027-01-01")).isEmpty() && MedicineSchedule.occurrencesOn(m.rows, LocalDate.parse("2026-11-30")).isEmpty())
    check("migrating twice gives the same result (pure); the input map is untouched", LegacyMigration.migrate(doc, Z) == m && doc["stock"] == 12.0 && (doc["taken"] as Map<*, *>).size == 3)
    val edit = m.rows + RowVersion("t0800", LocalDate.parse("2026-12-20"), LocalTime.of(9, 0), d("1"), "dose")
    check("after migration an edit from 20 Dec leaves 17 Dec untouched", MedicineSchedule.occurrencesOn(edit, LocalDate.parse("2026-12-17")).map { it.time.toString() } == listOf("08:00", "14:00", "20:30"))
    check("a same-day time edit keeps the recorded dose attached (identity is date/row, not time)", MedicineSchedule.occurrencesOn(m.rows + RowVersion("t0800", LocalDate.parse("2026-12-18"), LocalTime.of(9, 0), d("1"), "dose", createdAt = 5), LocalDate.parse("2026-12-18")).first().occurrenceId == "20261218/t0800")

    // MEDENG-7: course dates
    val swapped = mig("times" to "08:00", "startMillis" to ms("2026-12-10"), "endMillis" to ms("2026-12-01"))
    check("end before start: no doses are scheduled (as the app today), review item raised, nothing extended", swapped.review.any { it.field == "endMillis" } && swapped.rows.isNotEmpty() && (0..40).all { MedicineSchedule.occurrencesOn(swapped.rows, LocalDate.parse("2026-12-01").plusDays(it.toLong())).isEmpty() })
    for (bad in listOf<Any?>("2026-12-31", true, Double.NaN, Double.POSITIVE_INFINITY, 0L, -5L, ms("2150-01-01"), 1.0e20)) {
        val r = mig("times" to "08:00, 20:00", "endMillis" to bad)
        check("unusable end date $bad: rows HELD (no reminders activated), review item explains", r.rows.isEmpty() && r.held.size == 2 && r.review.any { it.field == "endMillis" } && r.needsReview, r)
    }
    check("unusable start date holds the rows too", mig("times" to "08:00", "startMillis" to "yesterday").let { it.rows.isEmpty() && it.held.size == 1 && it.review.any { x -> x.field == "startMillis" } })
    check("absent dates are fine: ongoing, no review", mig("times" to "09:00").let { it.rows.size == 1 && !it.needsReview && MedicineSchedule.occurrencesOn(it.rows, LocalDate.parse("2030-01-01")).size == 1 })
    check("a null date is the same as absent", mig("times" to "09:00", "endMillis" to null).let { it.rows.size == 1 && !it.needsReview })

    // M4 and other malformed input
    check("unreadable fragment in times is reported and not scheduled; the readable time still is (same as the app)", mig("times" to "morning, 08:00").let { it.rows.size == 1 && it.review.any { x -> x.reason.contains("morning") } })
    check("unreadable times: no rows, review item, no crash; missing/wrong-type times too", mig("times" to "morning").let { it.rows.isEmpty() && it.needsReview } && mig().rows.isEmpty() && mig("times" to 8).let { it.rows.isEmpty() && it.needsReview })
    check("duplicate times collapse to one row", mig("times" to "08:00, 8:00 am, 08:00").rows.size == 1)
    for (bad in listOf<Any?>(-3.0, Double.NaN, Double.POSITIVE_INFINITY, "ten", true, mapOf("a" to 1), 1.0e20)) {
        val r = mig("times" to "08:00", "stock" to bad)
        check("invalid stock $bad stays unknown (untracked, never 0) with a review item", r.inventory != null && !r.inventory!!.tracked && r.review.any { it.field == "stock" }, r)
    }
    check("zero stock is a known zero; integer and fractional stock are exact", mig("times" to "08:00", "stock" to 0).inventory!!.let { it.tracked && it.stock.signum() == 0 } && mig("times" to "08:00", "stock" to 7L).inventory!!.stock.compareTo(d("7")) == 0 && mig("times" to "08:00", "stock" to 2.5).inventory!!.stock.compareTo(d("2.5")) == 0)
    val junk = mig("times" to "08:00", "taken" to mapOf("x" to true, "20261217_0800" to true, 5 to true))
    check("non-slot taken keys are ignored and reported", junk.taken == setOf("20261217/t0800") && junk.review.any { it.field == "taken" }, junk)
    check("untracked migrated take: nothing deducted, not restorable, undo still corrects the record", mig("times" to "08:00", "taken" to mapOf("20261217_0800" to true)).inventory!!.let { i -> !i.tracked && InventoryEngine.replay(i, listOf(InvEvent.Undo("u", 1, "legacy:20261217_0800"))).taken.isEmpty() })
    check("append rule: a backdated change is refused, same-day or later allowed", MedicineSchedule.validateAppend(m.rows, m.rows[0].copy(effectiveFrom = LocalDate.parse("2026-12-10")), LocalDate.parse("2026-12-18")) != null && MedicineSchedule.validateAppend(m.rows, m.rows[0].copy(effectiveFrom = LocalDate.parse("2026-12-18")), LocalDate.parse("2026-12-18")) == null)
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures"); if (failures > 0) System.exit(1)
}
