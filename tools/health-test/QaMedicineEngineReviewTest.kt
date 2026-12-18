import com.familyhub.app.health.inventory.*
import com.familyhub.app.health.schedule.*
import java.math.BigDecimal
import java.time.*

// Regression tests for the independent review findings MEDENG-1..7 (ChatGPT source review of 74ddc009) plus the DST contract. Each block names its finding.
// Pure Kotlin, synthetic data. No finding is left open in this file: failures here are regressions.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun d(s: String) = BigDecimal(s)
fun eq(a: BigDecimal, b: String) = a.compareTo(d(b)) == 0
fun ld(s: String) = LocalDate.parse(s)
fun rep(s: InvState, vararg e: InvEvent) = InventoryEngine.replay(s, e.toList())
val O1 = "20261218/a"; val O2 = "20261218/b"
fun take(id: String, at: Long, occ: String = O1, q: String = "10", unit: String = "ml") = InvEvent.Take(id, at, occ, unit, d(q))

fun main() {
    val base = InventoryEngine.initial("ml", d("100"))
    // ---- MEDENG-1 undo references the unique take id, clock independent
    val skew = rep(base, take("t", 100), InvEvent.Undo("u", 90, "t"))
    check("MEDENG-1 undo stamped EARLIER than its take (clock behind): still reverses it (100 ml, occurrence untaken, nothing pending)", eq(skew.stock, "100") && O1 !in skew.taken && skew.pendingUndos.isEmpty(), skew)
    val skewRev = InventoryEngine.replay(base, listOf(InvEvent.Undo("u", 90, "t"), take("t", 100)))
    check("MEDENG-1 same result whatever the input order", skewRev.stock == skew.stock && skewRev.taken == skew.taken && skewRev.undone == skew.undone)
    val retake = rep(base, take("t1", 1), InvEvent.Undo("u1", 2, "t1"), take("t2", 3))
    check("MEDENG-1 newer retake: take, undo, retake leaves the occurrence taken once (90 ml)", eq(retake.stock, "90") && retake.taken[O1]!!.takeId == "t2")
    val stale = rep(retake, InvEvent.Undo("u-stale", 99, "t1"))
    check("MEDENG-1 a stale undo of the FIRST take can never reverse the newer retake (still taken, 90 ml)", eq(stale.stock, "90") && stale.taken[O1]!!.takeId == "t2" && stale.rejected["u-stale"] != null)
    val staleAgain = rep(retake, InvEvent.Undo("u1", 2, "t1"))
    check("MEDENG-1 replaying the historical undo on a snapshot is a no-op", staleAgain.stock == retake.stock && staleAgain.taken == retake.taken)
    val dupUndo = rep(rep(base, take("t", 1), InvEvent.Undo("u", 2, "t")), InvEvent.Undo("u-again", 3, "t"))
    check("MEDENG-1 a second undo of an already undone take (new id) does nothing", eq(dupUndo.stock, "100"))
    // ---- MEDENG-2 snapshot replay idempotent for every event kind
    val events = listOf(take("t1", 1), take("t2", 2, O2, "5"), InvEvent.Undo("u1", 3, "t2"), InvEvent.Skip("k1", 4, "20261218/c"), InvEvent.Refill("r1", 5, "ml", d("20")), InvEvent.Adjust("a1", 6, "ml", d("50")), take("t3", 7, "20261219/a"))
    val snap = InventoryEngine.replay(base, events)
    val again = InventoryEngine.replay(snap, events)
    check("MEDENG-2 replaying EVERY historical event (take, undo, skip, refill, adjust) on a stored snapshot changes nothing", again.stock == snap.stock && again.taken == snap.taken && again.skipped == snap.skipped && again.undone == snap.undone, listOf(snap.stock, again.stock))
    val more = InventoryEngine.replay(snap, events + take("t4", 8, "20261219/b", "5"))
    check("MEDENG-2 snapshot + old events + one new take deducts only the new one", more.stock.compareTo(snap.stock - d("5")) == 0)
    // ---- MEDENG-3 identity: same minute, same-day edits (schedule side), concurrent edits
    val a = RowVersion("a", ld("2026-12-01"), LocalTime.of(8, 0), d("10"), "ml")
    val b = RowVersion("b", ld("2026-12-01"), LocalTime.of(8, 0), d("5"), "ml")
    val ida = MedicineSchedule.occurrencesOn(listOf(a), ld("2026-12-10")).single().occurrenceId
    check("MEDENG-3 a row's occurrence id does not change when another row shares its minute (even backdated)", MedicineSchedule.occurrencesOn(listOf(a, b), ld("2026-12-10")).map { it.occurrenceId }.contains(ida) && ida == "20261210/a")
    val sameDayEdit = MedicineSchedule.occurrencesOn(listOf(a.copy(effectiveFrom = ld("2026-12-18")), a.copy(effectiveFrom = ld("2026-12-18"), time = LocalTime.of(9, 0), createdAt = 2)), ld("2026-12-18")).single()
    check("MEDENG-3 a same-day edit of the time keeps the identity (a recorded dose stays attached)", sameDayEdit.occurrenceId == "20261218/a" && sameDayEdit.time == LocalTime.of(9, 0))
    val rec1 = a.copy(effectiveFrom = ld("2026-12-20"), createdAt = 5, recurrence = Recurrence.EveryNDays(2, ld("2026-12-20")), courseEnd = ld("2026-12-30"))
    val rec2 = a.copy(effectiveFrom = ld("2026-12-20"), createdAt = 5, recurrence = Recurrence.Weekdays(setOf(DayOfWeek.MONDAY)), courseEnd = ld("2027-01-30"))
    val rec3 = a.copy(effectiveFrom = ld("2026-12-20"), createdAt = 5, recurrence = Recurrence.Daily, courseStart = ld("2026-12-25"))
    val perms = listOf(listOf(a, rec1, rec2, rec3), listOf(rec3, rec2, rec1, a), listOf(rec2, a, rec3, rec1), listOf(rec1, rec3, a, rec2))
    val results = perms.map { p -> (18..45).map { MedicineSchedule.occurrencesOn(p, ld("2026-12-01").plusDays(it.toLong())).map { o -> o.occurrenceId } } }
    check("MEDENG-3 concurrent edits with IDENTICAL effectiveFrom and createdAt but different recurrence/course fields resolve identically in every storage order", results.distinct().size == 1)
    check("MEDENG-3 versions are never equal in the tie-break (canonical key differs)", setOf(rec1.canonicalKey(), rec2.canonicalKey(), rec3.canonicalKey()).size == 3)
    // ---- MEDENG-4 dated forecast
    val t0 = ld("2026-12-18")
    check("MEDENG-4 alternate days / weekly / course end / future change / PRN are dated, not a repeating daily quantity (see QaMedicineScheduleTest forecast block)",
        MedicineSchedule.forecast(listOf(a.copy(recurrence = Recurrence.EveryNDays(3, t0))), d("20"), "ml", t0, emptySet()).firstShort!!.date == ld("2026-12-24"))
    check("MEDENG-4 a medicine with only PRN rows has no scheduled need", MedicineSchedule.forecast(listOf(a.copy(asNeeded = true)), d("5"), "ml", t0, emptySet()).let { it.hasAsNeeded && it.firstShort == null && it.neededInPeriod.signum() == 0 })
    // ---- MEDENG-5 validation
    check("MEDENG-5 events refuse invalid construction: negative/zero refill, negative adjust, zero take, bad ids, bad occurrence id, blank unit",
        listOf({ InvEvent.Refill("r", 1, "ml", d("-1")) }, { InvEvent.Refill("r", 1, "ml", d("0")) }, { InvEvent.Adjust("a", 1, "ml", d("-0.5")) }, { InvEvent.Take("t", 1, O1, "ml", d("0")) }, { InvEvent.Take("t", 1, O1, "ml", d("1"), d("0")) },
            { InvEvent.Take("", 1, O1, "ml", d("1")) }, { InvEvent.Take("a b", 1, O1, "ml", d("1")) }, { InvEvent.Take("t", 1, "badslot", "ml", d("1")) }, { InvEvent.Take("t", 1, O1, " ", d("1")) }, { InvEvent.Take("t", -1, O1, "ml", d("1")) }, { InvEvent.Undo("u", 1, "") }).all { runCatching { it() }.isFailure })
    check("MEDENG-5 malformed stored records never throw and are dropped by the reader", listOf(mapOf<String, Any?>(), mapOf("k" to 5), mapOf("k" to "take", "id" to 1), mapOf("k" to "refill", "id" to "r", "at" to "1", "u" to "ml", "qty" to "-5"),
        mapOf("k" to "refill", "id" to "r", "at" to "1", "qty" to "5"), mapOf("k" to "adjust", "id" to "a", "at" to "1", "u" to "ml", "qty" to "-1"), mapOf("k" to "take", "id" to "t", "at" to "x", "occ" to O1, "u" to "ml", "sch" to "1"),
        mapOf("k" to "take", "id" to "t", "at" to "1", "occ" to "bad", "u" to "ml", "sch" to "1")).all { InvEvent.fromMap(it) == null })
    val unitMix = rep(base, take("t", 1, unit = "tablet"), InvEvent.Refill("r", 2, "tablet", d("5")), InvEvent.Adjust("a", 3, "mg", d("1")))
    check("MEDENG-5 incompatible units are rejected on replay, never converted: stock unchanged, reasons listed", eq(unitMix.stock, "100") && unitMix.rejected.keys == setOf("t", "r", "a"), unitMix.rejected)
    check("MEDENG-5 same unit with different case/spacing is compatible", eq(rep(base, take("t", 1, unit = " ML ")).stock, "90"))
    val conflictBatch = InventoryEngine.replay(base, listOf(take("x", 1, O1, "10"), take("x", 2, O2, "5"), take("ok", 3, "20261219/a", "1")))
    check("MEDENG-5 two DIFFERENT events with the same id in one batch: both quarantined, reported, neither applied (order independent)", eq(conflictBatch.stock, "99") && "x" in conflictBatch.conflicts && InventoryEngine.replay(base, listOf(take("ok", 3, "20261219/a", "1"), take("x", 2, O2, "5"), take("x", 1, O1, "10"))).stock == conflictBatch.stock)
    val conflictLater = rep(rep(base, take("x", 1, O1, "10")), take("x", 2, O2, "5"))
    check("MEDENG-5 an id reused with a different payload after a snapshot is reported and not applied", eq(conflictLater.stock, "90") && "x" in conflictLater.conflicts)
    // ---- MEDENG-6 undo corrects adherence without stock effects
    val adj = rep(base, take("t", 1), InvEvent.Adjust("c", 2, "ml", d("40")), InvEvent.Undo("u", 3, "t"))
    check("MEDENG-6 undo after a stock adjustment corrects the dose record and does NOT add to the new count (40)", eq(adj.stock, "40") && O1 !in adj.taken)
    check("MEDENG-6 no stock was deducted (stock 0 / untracked): undo still corrects the record", rep(InventoryEngine.initial("ml", d("0")), take("t", 1), InvEvent.Undo("u", 2, "t")).taken.isEmpty() && rep(InventoryEngine.initial("ml", null), take("t", 1), InvEvent.Undo("u", 2, "t")).taken.isEmpty())
    // ---- MEDENG-7 legacy course dates
    val z = ZoneId.of("Asia/Kolkata")
    val held = LegacyMigration.migrate(mapOf("times" to "08:00", "endMillis" to "soon"), z)
    check("MEDENG-7 an invalid end date never extends the course or activates reminders: rows held, review item", held.rows.isEmpty() && held.held.isNotEmpty() && held.needsReview)
    val rev = LegacyMigration.migrate(mapOf("times" to "08:00", "startMillis" to ld("2026-12-10").atStartOfDay(z).toInstant().toEpochMilli(), "endMillis" to ld("2026-12-01").atStartOfDay(z).toInstant().toEpochMilli()), z)
    check("MEDENG-7 end before start: zero scheduled doses (as today), flagged for review", rev.needsReview && (0..60).all { MedicineSchedule.occurrencesOn(rev.rows, ld("2026-11-25").plusDays(it.toLong())).isEmpty() })
    // ---- DST contract
    val ny = ZoneId.of("America/New_York")
    val gap = MedicineSchedule.instant(Occurrence("x/y", "y", ld("2027-03-14"), LocalTime.of(2, 30), d("1"), "ml", ""), ny)
    check("DST documented contract (gap -> end of gap) matches behaviour: 02:30 on spring-forward day = 07:00Z", gap == Instant.parse("2027-03-14T07:00:00Z"), gap)
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures"); if (failures > 0) System.exit(1)
}
