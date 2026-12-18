import com.familyhub.app.health.inventory.*
import com.familyhub.app.health.schedule.*
import java.math.BigDecimal
import java.time.*

// Backward-compatibility regression for migrating CURRENT medicine documents to the new schedule/inventory model (specification + tests).
// Synthetic documents only. The current document stays authoritative; migration is a pure read.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun d(s: String) = BigDecimal(s)
val Z = ZoneId.of("Asia/Kolkata")
fun ms(date: String) = LocalDate.parse(date).atStartOfDay(Z).toInstant().toEpochMilli()

fun main() {
    val doc = mapOf("title" to "Metformin", "memberName" to "Asha", "dose" to "500 mg after food", "times" to "08:00, 2 pm; 20.30", "food" to "after food",
        "startMillis" to ms("2026-12-01"), "endMillis" to ms("2026-12-31"), "stock" to 12.0,
        "taken" to mapOf("20261217_0800" to true, "20261217_1400" to true, "20261217_2030" to false), "stockUsed" to mapOf("20261217_0800" to true, "20261217_1400" to false))
    val m = LegacyMigration.migrate(doc, Z)
    check("times are read exactly like the app (08:00, 2 pm -> 14:00, 20.30 -> 20:30)", m.rows.map { it.time.toString() } == listOf("08:00", "14:00", "20:30"), m.rows.map { it.time })
    check("one unit per dose is preserved; free-text dose is kept as text, never parsed into a quantity", m.rows.all { it.quantity.compareTo(BigDecimal.ONE) == 0 && it.unit == "dose" } && m.doseText == "500 mg after food")
    check("food text carried to every row", m.rows.all { it.meal == "after food" })
    check("slots are the same yyyyMMdd_HHmm keys, so existing taken markers still match", MedicineSchedule.occurrencesOn(m.rows, LocalDate.parse("2026-12-17")).map { it.slot } == listOf("20261217_0800", "20261217_1400", "20261217_2030"))
    check("taken map: only 'true' markers with valid slots are migrated", m.taken == setOf("20261217_0800", "20261217_1400"), m.taken)
    val inv = m.inventory!!
    check("stock stays exact and unchanged by migration (12)", inv.stock.compareTo(d("12")) == 0 && inv.unit == "dose")
    check("undo semantics kept: marker true -> restorable, marker false -> not restorable (as DoseRules)", inv.taken["20261217_0800"]!!.restorable && !inv.taken["20261217_1400"]!!.restorable)
    val undo = InventoryEngine.replay(inv, listOf(InvEvent.Undo("u", 1, "20261217_0800")))
    check("undo of a migrated take restores exactly 1 unit", undo.stock.compareTo(d("13")) == 0)
    check("course dates map to the local calendar days (inclusive end)", MedicineSchedule.occurrencesOn(m.rows, LocalDate.parse("2026-12-31")).size == 3 && MedicineSchedule.occurrencesOn(m.rows, LocalDate.parse("2027-01-01")).isEmpty() && MedicineSchedule.occurrencesOn(m.rows, LocalDate.parse("2026-11-30")).isEmpty())
    val twice = LegacyMigration.migrate(doc, Z)
    check("migrating twice gives the same result (pure, idempotent); the input map is not changed", twice == m && doc["stock"] == 12.0 && (doc["taken"] as Map<*, *>).size == 3)

    // edit after migration freezes history (H11 intended fix)
    val edit = m.rows + RowVersion("t0800", LocalDate.parse("2026-12-20"), LocalTime.of(9, 0), d("1"), "dose")
    check("after migration an edit from 20 Dec leaves 17 Dec untouched", MedicineSchedule.occurrencesOn(edit, LocalDate.parse("2026-12-17")).map { it.time.toString() } == listOf("08:00", "14:00", "20:30") && MedicineSchedule.occurrencesOn(edit, LocalDate.parse("2026-12-21")).first().time == LocalTime.of(9, 0))

    // old and malformed documents
    val bare = LegacyMigration.migrate(mapOf("title" to "Vitamin D", "times" to "09:00"), Z)
    check("minimal old document (no stock, no dates, no taken): row ongoing, inventory unknown (null), no warnings", bare.rows.size == 1 && bare.inventory == null && bare.warnings.isEmpty() && MedicineSchedule.occurrencesOn(bare.rows, LocalDate.parse("2030-01-01")).size == 1)
    check("duplicate times collapse to one row (as the app counts doses per day)", LegacyMigration.migrate(mapOf("times" to "08:00, 8:00 am, 08:00"), Z).rows.size == 1)
    check("unreadable times: no rows and a warning, never a crash", LegacyMigration.migrate(mapOf("times" to "morning"), Z).let { it.rows.isEmpty() && it.warnings.isNotEmpty() })
    check("missing times field: no rows", LegacyMigration.migrate(emptyMap(), Z).rows.isEmpty())
    for (bad in listOf<Any?>(-3.0, Double.NaN, Double.POSITIVE_INFINITY, "ten", true, mapOf("a" to 1), 1.0e20)) {
        val r = LegacyMigration.migrate(mapOf("times" to "08:00", "stock" to bad), Z)
        check("invalid stock $bad stays unknown (null), not 0", r.inventory == null && r.warnings.isNotEmpty(), r)
    }
    check("zero stock is a valid known zero", LegacyMigration.migrate(mapOf("times" to "08:00", "stock" to 0), Z).inventory!!.stock.signum() == 0)
    check("integer and fractional stock are exact (7, 2.5)", LegacyMigration.migrate(mapOf("times" to "08:00", "stock" to 7L), Z).inventory!!.stock.compareTo(d("7")) == 0 && LegacyMigration.migrate(mapOf("times" to "08:00", "stock" to 2.5), Z).inventory!!.stock.compareTo(d("2.5")) == 0)
    val junk = LegacyMigration.migrate(mapOf("times" to "08:00", "taken" to mapOf("x" to true, "20261217_0800" to true, 5 to true)), Z)
    check("non-slot taken keys are ignored with a warning", junk.taken == setOf("20261217_0800") && junk.warnings.isNotEmpty(), junk)
    check("end before start does not hide the medicine (treated as ongoing, warned)", LegacyMigration.migrate(mapOf("times" to "08:00", "startMillis" to ms("2026-12-10"), "endMillis" to ms("2026-12-01")), Z).let { it.warnings.isNotEmpty() && MedicineSchedule.occurrencesOn(it.rows, LocalDate.parse("2026-12-20")).size == 1 })
    check("a wrong field type (times as a number) is tolerated", LegacyMigration.migrate(mapOf("times" to 8), Z).rows.isEmpty())
    // validateAppend
    check("append rule: a backdated change is rejected, a same-day or later one allowed",
        MedicineSchedule.validateAppend(m.rows, m.rows[0].copy(effectiveFrom = LocalDate.parse("2026-12-10")), LocalDate.parse("2026-12-18")) != null &&
        MedicineSchedule.validateAppend(m.rows, m.rows[0].copy(effectiveFrom = LocalDate.parse("2026-12-18")), LocalDate.parse("2026-12-18")) == null)
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures"); if (failures > 0) System.exit(1)
}
