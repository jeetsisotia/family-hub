import com.familyhub.app.health.inventory.*
import com.familyhub.app.health.schedule.*
import java.math.BigDecimal
import java.time.*

// INDEPENDENT REVIEW of the inventory / schedule engines (ordering, event identity, concurrent edits, snapshots, malformed input, historical integrity).
// Findings are against the engines as designed; QA_STRICT_MEDENG=1 makes the open ones fail. Pure Kotlin, synthetic data.
var failures = 0; var findings = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun finding(id: String, ok: Boolean, text: String) { if (ok) println("PASS $id") else { println("FINDING $id $text"); findings++; if (System.getenv("QA_STRICT_MEDENG") == "1") failures++ } }
fun d(s: String) = BigDecimal(s)
fun eq(a: BigDecimal, b: String) = a.compareTo(d(b)) == 0
fun ld(s: String) = LocalDate.parse(s)
val S = "20261218_0800"

fun main() {
    val base = InventoryEngine.initial("ml", d("100"))
    // identity
    val e1 = InvEvent.Take("same", 1, S, d("10")); val e2 = InvEvent.Take("same", 2, "20261218_1400", d("5"))
    val r = InventoryEngine.replay(base, listOf(e1, e2))
    check("event identity: two different events with the same id -> only the first is applied, the clash is counted (ids must be globally unique, e.g. UUID)", eq(r.stock, "90") && r.ignored == 1, r)
    check("ordering is a total order: same timestamp is broken by id, input order irrelevant", InventoryEngine.replay(base, listOf(InvEvent.Take("b", 1, S, d("10")), InvEvent.Take("a", 1, S, d("3")))).taken[S]!!.deducted.compareTo(d("3")) == 0)
    // concurrent phones competing for the last stock
    val low = InventoryEngine.initial("ml", d("12"))
    val phoneA = InvEvent.Take("A1", 10, S, d("10")); val phoneB = InvEvent.Take("B1", 11, "20261218_1400", d("5"))
    val ab = InventoryEngine.replay(low, listOf(phoneA, phoneB)); val ba = InventoryEngine.replay(low, listOf(phoneB, phoneA))
    check("two phones log different doses against the last stock: both converge to the same state, shortage is recorded (12 ml: 10 + 2 of 5), never negative", ab.stock.signum() == 0 && ab.stock == ba.stock && ab.taken == ba.taken && ab.taken["20261218_1400"]!!.short, ab)
    // adjust vs offline take
    val adj = InventoryEngine.replay(base, listOf(InvEvent.Take("t", 5, S, d("10")), InvEvent.Adjust("c", 6, d("40"))))
    check("a physical count after a take wins (40), and that take can no longer be undone into it", eq(adj.stock, "40") && !adj.taken[S]!!.restorable)
    val late = InventoryEngine.replay(base, listOf(InvEvent.Adjust("c", 6, d("40")), InvEvent.Take("t", 7, S, d("10"))))
    check("a take logged after the count is deducted from the count (30)", eq(late.stock, "30"))
    // snapshot replay (compaction)
    val snap = InventoryEngine.replay(base, listOf(InvEvent.Refill("rf", 1, d("20")), InvEvent.Take("t", 2, S, d("10"))))
    val again = InventoryEngine.replay(snap, listOf(InvEvent.Refill("rf", 1, d("20")), InvEvent.Take("t", 2, S, d("10")), InvEvent.Take("t2", 3, "20261218_1400", d("5"))))
    check("a stored snapshot replayed with its own old refill/take plus a new take does not double count (110 - 5 = 105)", eq(again.stock, "105"), again.stock)
    check("an adjust already inside a snapshot is not applied twice", InventoryEngine.replay(InventoryEngine.replay(base, listOf(InvEvent.Adjust("a", 1, d("7")))), listOf(InvEvent.Adjust("a", 1, d("7")), InvEvent.Take("t", 2, S, d("1")))).stock.compareTo(d("6")) == 0)
    // skip / take interplay
    val st = InventoryEngine.replay(base, listOf(InvEvent.Take("t", 1, S, d("10")), InvEvent.Skip("k", 2, S)))
    check("skipping an already-taken dose is ignored (history is not rewritten)", eq(st.stock, "90") && S !in st.skipped)
    val ts = InventoryEngine.replay(base, listOf(InvEvent.Skip("k", 1, S), InvEvent.Take("t", 2, S, d("10")), InvEvent.Undo("u", 3, S)))
    check("skip, take, undo: stock restored, slot ends untaken and NOT skipped (the person undid the take, the earlier skip is not silently resurrected)", eq(ts.stock, "100") && S !in ts.taken && S !in ts.skipped, ts)
    // clock skew
    val skew = InventoryEngine.replay(base, listOf(InvEvent.Take("t", 100, S, d("10")), InvEvent.Undo("u", 90, S)))
    finding("MEDENG-1", eq(skew.stock, "100"), "an Undo stamped EARLIER than its Take (phone clock behind) is ignored, so the dose stays deducted (stock ${skew.stock} instead of 100); `at` must come from a trusted/server or hybrid logical clock, or Undo must carry the id of the Take it reverses")
    // malformed
    check("malformed stored event maps never throw", listOf(mapOf<String, Any?>(), mapOf("k" to 5), mapOf("k" to "take", "id" to 1), mapOf("k" to "take", "id" to "a", "at" to "x"), mapOf("k" to "adjust", "id" to "a", "at" to "1", "qty" to "-1"), mapOf("k" to "take", "id" to "a", "at" to "1", "slot" to "s", "sch" to "1", "qty" to "0")).all { InvEvent.fromMap(it) == null })
    check("a stored Long/Int timestamp is accepted as well as a string", InvEvent.fromMap(mapOf("k" to "undo", "id" to "u", "at" to 5L, "slot" to S)) != null)

    // schedule: concurrent edits, ordering independence, retroactive clash
    val a = RowVersion("a", ld("2026-12-01"), LocalTime.of(8, 0), d("10"), "ml")
    val e1v = RowVersion("a", ld("2026-12-20"), LocalTime.of(9, 0), d("7"), "ml", createdAt = 1)
    val e2v = RowVersion("a", ld("2026-12-20"), LocalTime.of(10, 0), d("6"), "ml", createdAt = 2)
    val fwd = MedicineSchedule.occurrencesOn(listOf(a, e1v, e2v), ld("2026-12-21")); val rev = MedicineSchedule.occurrencesOn(listOf(e2v, a, e1v), ld("2026-12-21"))
    check("two edits starting the same day: the later one wins, whatever the storage order", fwd == rev && fwd.single().time == LocalTime.of(10, 0), listOf(fwd, rev))
    check("occurrence listing is independent of version storage order", MedicineSchedule.occurrencesOn(listOf(a, e1v), ld("2026-12-05")) == MedicineSchedule.occurrencesOn(listOf(e1v, a), ld("2026-12-05")))
    val b = RowVersion("b", ld("2026-12-01"), LocalTime.of(8, 0), d("5"), "ml")
    val before = MedicineSchedule.occurrencesOn(listOf(a), ld("2026-12-10")).single().slot
    val backdated = MedicineSchedule.occurrencesOn(listOf(a, b), ld("2026-12-10")).map { it.slot }
    check("DEMONSTRATION: an unvalidated backdated row at the same minute changes the old row's slot (" + before + " -> " + backdated.first() + "), so recorded takes would detach", before !in backdated)
    check("guard: validateAppend refuses that backdating", MedicineSchedule.validateAppend(listOf(a), b.copy(effectiveFrom = ld("2026-12-01")), ld("2026-12-18")) != null)
    check("a row added today at the same minute does not touch past slots", MedicineSchedule.occurrencesOn(listOf(a, b.copy(effectiveFrom = ld("2026-12-18"))), ld("2026-12-10")).single().slot == before)
    // invalid construction
    check("invalid rows are rejected at construction (zero quantity, blank unit, bad every-N, empty weekdays)", listOf({ RowVersion("x", ld("2026-12-01"), LocalTime.NOON, d("0"), "ml") }, { RowVersion("x", ld("2026-12-01"), LocalTime.NOON, d("1"), " ") }, { Recurrence.EveryNDays(0, ld("2026-12-01")) }, { Recurrence.Weekdays(emptySet()) }).all { runCatching { it() }.isFailure })
    check("a huge date range is bounded (no runaway loop)", MedicineSchedule.occurrencesBetween(listOf(a), ld("2000-01-01"), ld("2999-12-31")).size <= 3700)
    check("seconds in a time of day are dropped so the slot and the alarm agree", MedicineSchedule.occurrencesOn(listOf(a.copy(time = LocalTime.of(8, 0, 45))), ld("2026-12-10")).single().let { it.time == LocalTime.of(8, 0) && it.slot == "20261210_0800" })
    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures"); if (failures > 0) System.exit(1)
}
