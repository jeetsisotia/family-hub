package com.familyhub.app.health.inventory

import java.math.BigDecimal

// Quantity-aware medicine inventory engine (QA-developed package, isolated: pure Kotlin, NO Android/Firebase/network dependency, no health data leaves the phone).
// It only does the arithmetic of what the user entered. It never infers, recommends or changes a dose. Not yet wired into any screen or store: integration
// (storage field names, DoseRules/MedicineDoses call sites, Web parity, mandatory CI) is owned by the release owner.
//
// Model: an append-only set of EVENTS with unique ids; the state is a deterministic replay in (at, id) order. Consequences:
//  - idempotent: the same event id applied twice (retry, duplicate delivery) changes nothing;
//  - merge-safe: two phones that logged while offline just union their events; the replay is the same whichever arrived first (fixes the H4 class);
//  - exact: BigDecimal only, never Double; quantities are kept as plain decimal strings in storage.
object Qty {
    private val RE = Regex("^\\d{1,12}(\\.\\d{1,6})?$")
    /** Parses a user quantity: digits with an optional '.' fraction (max 6 digits). Rejects empty, signs, exponents, commas and non-numbers. */
    fun parse(text: String?, allowZero: Boolean = false): BigDecimal? {
        val t = text?.trim() ?: return null
        if (!RE.matches(t)) return null
        val v = BigDecimal(t)
        return if (v.signum() > 0 || (allowZero && v.signum() == 0)) v else null
    }
    /** Canonical storage / display text without exponent or trailing zeros ("2.50" -> "2.5", "3.0" -> "3"). */
    fun text(v: BigDecimal): String = v.stripTrailingZeros().let { if (it.signum() == 0) "0" else it.toPlainString() }
    fun sameUnit(a: String, b: String) = a.trim().lowercase() == b.trim().lowercase() && a.isNotBlank()
}

/** One scheduled dose of a medicine: local wall-clock time "HH:mm" and the quantity of that dose in the medicine's unit. */
data class Dose(val time: String, val quantity: BigDecimal) {
    init { require(Regex("^([01]\\d|2[0-3]):[0-5]\\d$").matches(time)) { "time" }; require(quantity.signum() > 0) { "quantity" } }
}

sealed class InvEvent {
    abstract val id: String
    abstract val at: Long
    /** A dose was taken. [scheduled] is what the schedule says; [taken] is what the person says they took (partial dose) or null for the scheduled amount. */
    data class Take(override val id: String, override val at: Long, val slot: String, val scheduled: BigDecimal, val taken: BigDecimal? = null) : InvEvent()
    data class Undo(override val id: String, override val at: Long, val slot: String) : InvEvent()
    data class Skip(override val id: String, override val at: Long, val slot: String) : InvEvent()
    data class Refill(override val id: String, override val at: Long, val quantity: BigDecimal) : InvEvent()
    /** Manual correction to an absolute stock (a physical count). Earlier takes stay recorded but can no longer be "undone" into the new count. */
    data class Adjust(override val id: String, override val at: Long, val newStock: BigDecimal) : InvEvent()

    fun toMap(): Map<String, String> = when (this) {
        is Take -> mapOf("k" to "take", "id" to id, "at" to at.toString(), "slot" to slot, "sch" to Qty.text(scheduled)) + (taken?.let { mapOf("qty" to Qty.text(it)) } ?: emptyMap())
        is Undo -> mapOf("k" to "undo", "id" to id, "at" to at.toString(), "slot" to slot)
        is Skip -> mapOf("k" to "skip", "id" to id, "at" to at.toString(), "slot" to slot)
        is Refill -> mapOf("k" to "refill", "id" to id, "at" to at.toString(), "qty" to Qty.text(quantity))
        is Adjust -> mapOf("k" to "adjust", "id" to id, "at" to at.toString(), "qty" to Qty.text(newStock))
    }

    companion object {
        /** Tolerant reader: returns null for anything malformed (never throws), so one bad stored record cannot break the screen. */
        fun fromMap(m: Map<*, *>): InvEvent? = runCatching {
            val id = m["id"] as? String ?: return null; val at = (m["at"] as? String)?.toLongOrNull() ?: (m["at"] as? Number)?.toLong() ?: return null
            val slot = m["slot"] as? String
            when (m["k"]) {
                "take" -> Take(id, at, slot ?: return null, Qty.parse(m["sch"] as? String) ?: return null, (m["qty"] as? String)?.let { Qty.parse(it) ?: return null })
                "undo" -> Undo(id, at, slot ?: return null)
                "skip" -> Skip(id, at, slot ?: return null)
                "refill" -> Refill(id, at, Qty.parse(m["qty"] as? String) ?: return null)
                "adjust" -> Adjust(id, at, Qty.parse(m["qty"] as? String, allowZero = true) ?: return null)
                else -> null
            }
        }.getOrNull()
    }
}

/** What really happened for one slot. [deducted] may be less than [wanted] when stock ran out (insufficient stock is recorded, never hidden). */
data class TakenRec(val wanted: BigDecimal, val deducted: BigDecimal, val restorable: Boolean) { val short get() = deducted < wanted }

/** [balanceIds] = ids of refill/adjust events already folded into [stock]; keeps them idempotent when a stored snapshot is replayed with later events. */
data class InvState(val unit: String, val stock: BigDecimal, val taken: Map<String, TakenRec>, val skipped: Set<String>, val applied: Int, val ignored: Int, val balanceIds: Set<String> = emptySet())

data class Forecast(
    /** Full days of the current schedule that stock covers AFTER the doses still pending today. null when there is no schedule. */
    val fullDaysAfterToday: Int?,
    /** First dose that cannot be fully covered: dayOffset 0 = today, 1 = tomorrow ... null if there is no schedule. */
    val firstShortDose: Pair<Int, String>?,
    val dailyTotal: BigDecimal,
)

object InventoryEngine {
    fun initial(unit: String, startingStock: BigDecimal): InvState {
        require(unit.isNotBlank()); require(startingStock.signum() >= 0)
        return InvState(unit.trim(), startingStock, emptyMap(), emptySet(), 0, 0)
    }

    /** Deterministic replay. Duplicate ids are ignored (idempotent); order of the input list does not matter. */
    fun replay(start: InvState, events: Collection<InvEvent>): InvState {
        var stock = start.stock; val taken = LinkedHashMap(start.taken); val skipped = LinkedHashSet(start.skipped)
        var applied = 0; var ignored = 0
        val seen = HashSet<String>(); val balanceIds = LinkedHashSet(start.balanceIds)
        for (e in events.sortedWith(compareBy<InvEvent>({ it.at }, { it.id }))) {
            if (!seen.add(e.id)) { ignored++; continue }
            when (e) {
                is InvEvent.Take -> {
                    if (e.slot in taken) { ignored++; continue }
                    val want = e.taken ?: e.scheduled
                    if (want.signum() <= 0) { ignored++; continue }
                    val used = want.min(stock); stock -= used; taken[e.slot] = TakenRec(want, used, true); skipped.remove(e.slot); applied++
                }
                is InvEvent.Undo -> { val r = taken[e.slot]; if (r == null || !r.restorable) { ignored++; continue }; stock += r.deducted; taken.remove(e.slot); applied++ }
                is InvEvent.Skip -> { if (e.slot in taken) { ignored++; continue }; if (skipped.add(e.slot)) applied++ else ignored++ }
                is InvEvent.Refill -> { if (!balanceIds.add(e.id)) { ignored++; continue }; stock += e.quantity; applied++ }
                is InvEvent.Adjust -> {
                    if (!balanceIds.add(e.id)) { ignored++; continue }
                    stock = e.newStock
                    for ((k, v) in taken.entries.toList()) taken[k] = v.copy(restorable = false)
                    applied++
                }
            }
        }
        return InvState(start.unit, stock, taken, skipped, start.applied + applied, start.ignored + ignored, balanceIds)
    }

    fun dailyTotal(daily: List<Dose>): BigDecimal = daily.fold(BigDecimal.ZERO) { a, d -> a + d.quantity }

    /** Whole days the CURRENT stock covers if every dose of each day is taken from the start of a day. */
    fun completeDays(stock: BigDecimal, daily: List<Dose>): Int {
        val t = dailyTotal(daily); if (t.signum() == 0) return 0
        return stock.divideToIntegralValue(t).min(BigDecimal(Int.MAX_VALUE)).toInt()
    }

    /** Supply forecast from now: [pendingToday] are today's doses neither taken nor skipped. Exact; uses the schedule as it is NOW (history is not re-judged). */
    fun forecast(stock: BigDecimal, pendingToday: List<Dose>, daily: List<Dose>): Forecast {
        val total = dailyTotal(daily)
        if (daily.isEmpty() || total.signum() == 0) return Forecast(null, null, total)
        var s = stock
        for (d in pendingToday.sortedBy { it.time }) { if (s < d.quantity) return Forecast(0, 0 to d.time, total); s -= d.quantity }
        val n = s.divideToIntegralValue(total).min(BigDecimal(Int.MAX_VALUE)).toInt()
        s -= total * BigDecimal(n)
        for (d in daily.sortedBy { it.time }) { if (s < d.quantity) return Forecast(n, (n + 1) to d.time, total); s -= d.quantity }
        return Forecast(n, null, total)   // unreachable for n computed exactly, kept for safety
    }
}
