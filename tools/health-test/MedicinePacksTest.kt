import com.familyhub.app.health.*
import com.familyhub.app.health.inventory.*
import java.time.Instant
import java.time.LocalDate

// Bought packs: one refill per purchase, dates per pack, nothing guessed. Synthetic data only. Run line: see unit-tests.yml.
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; println("FAIL $what") } }

/** Applies dotted field paths the way a database update does. */
@Suppress("UNCHECKED_CAST")
private fun apply(doc: Map<String, Any?>, updates: Map<String, Any?>): Map<String, Any?> {
    fun put(m: Map<String, Any?>, path: List<String>, v: Any?): Map<String, Any?> =
        if (path.size == 1) m + (path[0] to v) else m + (path[0] to put((m[path[0]] as? Map<String, Any?>).orEmpty(), path.drop(1), v))
    return updates.entries.fold(doc) { d, (k, v) -> put(d, k.split("."), v) }
}
private fun at(s: String) = Instant.parse(s).toEpochMilli()

fun main() {
    val today = LocalDate.parse("2026-12-25"); val t = at("2026-12-25T06:00:00Z")
    val med = mapOf<String, Any?>("type" to "medicine", "title" to "Syrup", "unit" to "mL", "times" to "08:00", "doseQty" to "5", "stock" to 20.0)

    // Older records
    check(MedicinePacks.spare(med).isEmpty() && MedicinePacks.warnings(med, today).isEmpty(), "older medicine: no packs, no warnings")

    // Buying
    check(MedicinePacks.problem(med, "", "08/2027", "mL") != null && MedicinePacks.problem(med, "0", "", "mL") != null, "a counted medicine needs a quantity")
    check(MedicinePacks.problem(med, "100", "", "mL") == null, "the date is optional when counted")
    check(MedicinePacks.problem(med, "100", "08/27", "mL")!!.contains("month/year"), "unreadable date refused")
    val one = apply(med, MedicinePacks.bought(med, "100", "08/2027", "mL", t, "pk-1")!!)
    check(MedicineLedger.stockOf(one) == 120.0 && one["stock"] == 120.0, "20 + 100 = 120")
    check(MedicinePacks.bought(one, "100", "08/2027", "mL", t + 5, "pk-1") == null, "the same purchase is never added twice")
    check((one["expiry"] as? String).isNullOrEmpty(), "buying does not change the pack in use")
    check(MedicinePacks.spare(one).single().let { it.quantity == "100" && it.unit == "mL" && it.expiry == "08/2027" }, "pack kept with its date")

    // Two phones: a purchase on one and a dose on the other, both from the same copy, in either order
    val slot = "20261225_0800"
    val counted = apply(med, MedicinePacks.bought(med, "10", "", "mL", t - 1000, "pk-0")!!)
    val buy = MedicinePacks.bought(counted, "100", "08/2027", "mL", t, "pk-1")!!; val dose = MedicineLedger.take(counted, slot, t + 1, "tk-1")!!.updates
    for ((name, d) in listOf("dose first" to apply(apply(counted, dose), buy), "purchase first" to apply(apply(counted, buy), dose))) {
        // Each phone also writes its own idea of the number; the events decide.
        check(MedicineLedger.stockOf(d) == 125.0, "two phones, $name: 30 + 100 - 5 = 125, got ${MedicineLedger.stockOf(d)}")
    }

    // No stock count: only the date is kept
    val uncounted = med - "stock"
    check(MedicinePacks.problem(uncounted, "", "", "mL") != null && MedicinePacks.problem(uncounted, "", "08/2027", "mL") == null, "uncounted needs only the date")
    val u = apply(uncounted, MedicinePacks.bought(uncounted, "50", "08/2027", "mL", t, "pk-9")!!)
    check(MedicineLedger.stockOf(u) == null && MedicinePacks.spare(u).single().quantity == "", "no count is invented")

    // Order, opening, removing
    var many = one
    many = apply(many, MedicinePacks.bought(many, "10", "", "mL", t + 1, "pk-2")!!)
    many = apply(many, MedicinePacks.bought(many, "10", "01/2027", "mL", t + 2, "pk-3")!!)
    check(MedicinePacks.spare(many).map { it.id } == listOf("pk-3", "pk-1", "pk-2"), "earliest date first, undated last")
    val before = MedicineLedger.stockOf(many)
    val opened = apply(many, MedicinePacks.open(many, "pk-3")!!)
    check(opened["expiry"] == "01/2027" && MedicinePacks.spare(opened).none { it.id == "pk-3" } && MedicineLedger.stockOf(opened) == before, "opening moves the date and keeps the count")
    check(MedicinePacks.open(opened, "pk-3") == null && MedicinePacks.gone(opened, "pk-3") == null, "a repeated tap does nothing")
    val openUndated = apply(opened, MedicinePacks.open(opened, "pk-2")!!)
    check(openUndated["expiry"] == "", "opening an undated pack clears the old pack's date")
    val gone = apply(many, MedicinePacks.gone(many, "pk-1")!!)
    check(MedicinePacks.spare(gone).map { it.id } == listOf("pk-3", "pk-2") && MedicineLedger.stockOf(gone) == before, "removing keeps the count")
    check(MedicinePacks.open(many, "nope") == null, "unknown pack")

    // Warnings: pack in use and spare packs, soonest first
    val w = MedicinePacks.warnings(apply(many, mapOf("expiry" to "11/2026")), today)
    check(w.map { it.expiry to it.spare } == listOf("11/2026" to false), "a spare pack to 31 January is beyond 30 days")
    val later = MedicinePacks.warnings(apply(many, mapOf("expiry" to "11/2026")), LocalDate.parse("2027-01-10"))
    check(later.map { it.expiry to it.spare } == listOf("11/2026" to false, "01/2027" to true), "spare pack warned in its month")
    check(later[1].text.startsWith("Spare pack: ") && later.all { !Regex("(?i)safe|take it|you can use").containsMatchIn(it.text) }, "wording never says a pack is safe")
    check(MedicinePacks.warnings(apply(gone, emptyMap()), LocalDate.parse("2028-01-01")).none { it.expiry == "08/2027" }, "a removed pack never warns")

    // Damaged data never breaks the screen
    val bad = med + ("packs" to mapOf("a" to "x", "b" to mapOf("s" to "spare", "exp" to 5), 7 to mapOf("s" to "spare")))
    check(MedicinePacks.spare(bad).map { it.id } == listOf("b") && MedicinePacks.warnings(bad, today).isEmpty(), "damaged entries")

    // The record changed while the dialog was open
    fun refusal(doc: Map<String, Any?>, qty: String, unit: String) = runCatching { MedicinePacks.bought(doc, qty, "08/2027", unit, t, "pk-x") }.exceptionOrNull()?.message.orEmpty()
    val tablets = med + mapOf("unit" to "tablet", "stock" to 10.0)
    check(refusal(tablets, "100", "mL").contains("now counted in tablet"), "100 mL is never added as 100 tablets")
    check(refusal(med + ("unit" to "L"), "100", "mL").contains("now counted in L"), "100 mL is never added as 100 L")
    check(refusal(med, "", "mL").contains("has a stock count"), "a count started meanwhile is explained")
    check(MedicinePacks.bought(one, "100", "08/2027", "tablet", t, "pk-1") == null, "a retry of a saved purchase is still nothing to do, even after a unit change")

    // A form opened earlier
    val openedForm = many + ("expiry" to "11/2026")
    check(MedicinePacks.formFields(openedForm, openedForm + ("title" to "New name")).let { "packs" !in it && "expiry" !in it && it["title"] == "New name" }, "untouched date and packs are not written back")
    check(MedicinePacks.formFields(openedForm, openedForm + ("expiry" to "05/2027"))["expiry"] == "05/2027", "a date typed in the form is saved")
    check(MedicinePacks.formFields(openedForm, openedForm + ("expiry" to ""))["expiry"] == "", "a date cleared in the form is cleared")
    check("expiry" !in MedicinePacks.formFields(med, med + ("expiry" to "")), "an older medicine gains no empty field")
    val form = listOf("app/src/main", "../../app/src/main").map { java.io.File(it, "java/com/familyhub/app/ui/modules/ModuleScreen.kt") }.first { it.isFile }.readText()
    check(form.contains("MedicinePacks.formFields(existing, data)"), "the form uses this rule")

    // A pack or a dose recorded by someone else while the form is open, on a medicine without any recorded history yet
    // The database joins maps when a form is saved, it does not replace them.
    fun join(a: Map<*, *>, b: Map<*, *>): Map<String, Any?> = (a.keys + b.keys).associate { k ->
        val x = a[k]; val y = b[k]; k.toString() to if (x is Map<*, *> && y is Map<*, *>) join(x, y) else if (b.containsKey(k)) y else x
    }
    fun saveForm(opened: Map<String, Any?>, typed: Map<String, Any?>, server: Map<String, Any?>): Double? {
        val data = MedicinePacks.formFields(opened, opened + typed)
        return MedicineLedger.stockOf(join(join(server, data), MedicineLedger.onFormSave(opened, data, t + 60_000, "adj-1")))
    }
    val fresh = med + mapOf("unit" to "tablet", "doseQty" to "1", "stock" to 10.0)
    val withPack = apply(fresh, checkNotNull(MedicinePacks.bought(fresh, "30", "08/2027", "tablet", t, "pk-9")))
    val withDose = apply(fresh, checkNotNull(MedicineLedger.take(fresh, "20261225_0800", t, "tk-9")).updates)
    check(saveForm(fresh, mapOf("notes" to "after food"), withPack) == 40.0, "a pack added while the form was open stays counted")
    check(saveForm(fresh, mapOf("notes" to "after food"), withDose) == 9.0, "a dose taken while the form was open stays counted")
    val history = apply(withPack, checkNotNull(MedicineLedger.refill(withPack, java.math.BigDecimal("5"), t + 1, "rf-9")).updates)
    check(saveForm(withPack, mapOf("notes" to "after food"), history) == 45.0, "the same with a recorded history")
    check(saveForm(withPack, mapOf("stock" to 12.0), withPack) == 12.0, "a count typed in the form is still saved")
    check(saveForm(fresh, mapOf("stock" to 12.0), fresh) == 12.0, "a count typed on a medicine without history is still saved")
    check("stock" in MedicinePacks.formFields(fresh, fresh + mapOf("unit" to "mL")), "a changed unit keeps its count")
    check(MedicinePacks.formFields(fresh, fresh + mapOf("stock" to null)).let { "stock" in it && it["stock"] == null }, "a cleared count is cleared")

    // Dose marks: a form opened earlier never writes its older copy of them
    val at8 = "20261225_0800"
    val takenDoc = apply(fresh, checkNotNull(MedicineLedger.take(fresh, at8, t, "d1")).updates)
    val undoneDoc = apply(takenDoc, checkNotNull(MedicineLedger.undo(takenDoc, at8, t + 1, "d2")).updates)
    val againDoc = apply(undoneDoc, checkNotNull(MedicineLedger.take(undoneDoc, at8, t + 2, "d3")).updates)
    fun mark(doc: Map<String, Any?>) = (doc["taken"] as? Map<*, *>)?.get(at8)
    fun saved(opened: Map<String, Any?>, server: Map<String, Any?>): Map<String, Any?> {
        val form = MedicineLedger.forEdit(opened)
        val data = MedicinePacks.formFields(opened, form + ("notes" to "after food"))
        return join(join(server, data), MedicineLedger.onFormSave(opened, data, t + 60_000, "adj-2"))
    }
    check(mark(undoneDoc) == false && mark(saved(undoneDoc, againDoc)) == true, "a dose taken while the form was open is not shown as open again")
    check(MedicineLedger.stockOf(saved(undoneDoc, againDoc)) == 9.0, "and it stays counted")
    check(mark(saved(takenDoc, undoneDoc)) == false && MedicineLedger.stockOf(saved(takenDoc, undoneDoc)) == 10.0, "a dose undone while the form was open stays undone")
    check(saved(takenDoc, againDoc).let { it["notes"] == "after food" && mark(it) == true && MedicineLedger.stockOf(it) == 9.0 }, "the note is still saved")
    val oldApp = takenDoc + ("stock" to 7.0)   // an older app version changed the count without the ledger
    check(MedicineLedger.stockOf(saved(oldApp, oldApp)) == MedicineLedger.stockOf(oldApp), "a count shown by the form and left alone is not a new count")
    // Two phones took different doses at once: each wrote its own stock, so the stored number is 9 and the real count is 8
    val one8 = checkNotNull(MedicineLedger.take(fresh, "20261225_0800", t, "p1")).updates; val other = checkNotNull(MedicineLedger.take(fresh, "20261224_0800", t, "p2")).updates
    val both = apply(apply(fresh, one8), other)
    fun typed(n: Double): Double? { val d = MedicinePacks.formFields(both, MedicineLedger.forEdit(both) + ("stock" to n)); return MedicineLedger.stockOf(join(join(both, d), MedicineLedger.onFormSave(both, d, t + 60_000, "adj-4"))) }
    check(both["stock"] == 9.0 && MedicineLedger.stockOf(both) == 8.0, "two phones leave the stored number behind")
    check(listOf(9.0, 7.0, 12.0, 8.0).all { typed(it) == it }, "every typed count is saved, also one equal to the stored number")
    val newUnit = MedicinePacks.formFields(takenDoc, MedicineLedger.forEdit(takenDoc) + mapOf("unit" to "mL", "stock" to 200.0))
    check(MedicineLedger.stockOf(join(join(takenDoc, newUnit), MedicineLedger.onFormSave(takenDoc, newUnit, t + 60_000, "adj-3"))) == 200.0, "a new unit still starts a new count")

    // General reminder: private things by kind only
    val line = com.familyhub.app.work.ReminderText::line
    check(line("medicines", "Metformin", "About 2 days left") == "A medicine: About 2 days left", "medicine not named")
    check(line("health", "HIV test", "Due") == "A health record: Due", "test not named")
    check(line("documents", "Passport 123", "Expires") == "A document: expires soon", "documents unchanged")
    check(line("vehicles", "Honda", "PUC expires") == "Honda: PUC expires", "others unchanged")

    println("MedicinePacks: $checks checks, $fails failures")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
