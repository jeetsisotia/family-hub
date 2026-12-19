package com.familyhub.app.health.inventory

import java.math.BigDecimal

// Quantity-aware medicine inventory engine (QA-developed package, isolated: pure Kotlin, NO Android/Firebase/network dependency, no health data leaves the phone).
// It only does the arithmetic of what the user entered. It never infers, recommends or changes a dose. Not wired into any screen or store: integration
// (storage field names, DoseRules/MedicineDoses call sites, Web parity, mandatory CI) is owned by the release owner. Supply forecasting lives in the schedule
// package (it needs dated occurrences, not a repeating daily quantity).
//
// SOURCE CONTRACT (revision 2, after independent review of 74ddc009)
//  C1  State = deterministic replay of an append-only set of EVENTS in (at, id) order. Exact BigDecimal; quantities stored as plain decimal strings.
//  C2  Identity. Every event has a globally unique id (UUID recommended). A Take is about one OCCURRENCE (see the schedule package, id "yyyyMMdd/rowId").
//      An Undo references the unique id of the Take it reverses, never "the slot": a stale undo can only ever reverse that one take, never a newer retake.
//  C3  Clock independence for Undo: an Undo reverses its Take even when its timestamp is earlier than the Take's (wrong device clock). If the Undo is replayed
//      before its Take it is kept pending and applied the moment the Take is applied. Stock timestamps still order Refill/Adjust against each other.
//  C4  Idempotency: the state remembers the id and payload of EVERY processed event (`processed`), so replaying any historical event on top of a stored
//      snapshot is a no-op. Same id + same payload = duplicate (ignored). Same id + different payload = CONFLICT: the id is quarantined, nothing from it is
//      applied, and it is reported in `conflicts` (within one replay batch this is independent of input order; against a snapshot the first processed wins and the
//      conflicting later copy is reported).
//  C5  Validation: events validate on construction (positive quantities, non-negative adjust, well-formed ids, unit present, non-negative time) and again on
//      replay (unit must match the medicine's unit, case/space-insensitive, never converted). Rejected events are listed in `rejected` with a reason.
//  C6  An undo always corrects the dose record (the occurrence becomes untaken) and restores stock ONLY if stock was really deducted and no later stock Adjust
//      replaced the count; otherwise stock is left alone. An untracked medicine (no stock count) still records takes and undos; it never deducts.
//  C7  Insufficient stock deducts what exists, records wanted vs deducted (shortage visible), never negative.
object Ids {
    val ID = Regex("^[A-Za-z0-9_.:-]{1,80}$")
    val OCCURRENCE = Regex("^\\d{8}/[A-Za-z0-9_-]{1,40}$")
}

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
    fun sameUnit(a: String, b: String) = a.isNotBlank() && b.isNotBlank() && a.trim().lowercase() == b.trim().lowercase()
}

/**
 * Exact conversion between units that are defined by a fixed ratio: volume (mL, L) and mass (mcg, mg, g). Everything else
 * (tablets, capsules, drops, puffs, patches, doses ...) has no defined relationship to a volume or a mass and is never converted:
 * mg to mL, drops to mL and tablet to mL need a validated product-specific relationship that this app does not guess.
 * Factors are powers of ten, so BigDecimal arithmetic is exact.
 */
object Units {
    private val FACTOR: Map<String, Pair<String, BigDecimal>> = mapOf(
        "ml" to ("volume" to BigDecimal.ONE), "l" to ("volume" to BigDecimal(1000)),
        "mcg" to ("mass" to BigDecimal("0.001")), "mg" to ("mass" to BigDecimal.ONE), "g" to ("mass" to BigDecimal(1000)),
    )
    private fun f(u: String) = FACTOR[u.trim().lowercase()]
    fun compatible(a: String, b: String) = Qty.sameUnit(a, b) || (f(a) != null && f(a)?.first == f(b)?.first)
    /** [value] in [from] expressed in [to]; null when the two units have no defined fixed ratio. */
    fun convert(value: BigDecimal, from: String, to: String): BigDecimal? {
        if (Qty.sameUnit(from, to)) return value
        val a = f(from) ?: return null; val b = f(to) ?: return null
        if (a.first != b.first) return null
        return value.multiply(a.second).divide(b.second)
    }
}

sealed class InvEvent {
    abstract val id: String
    abstract val at: Long
    protected fun base() { require(Ids.ID.matches(id)) { "event id" }; require(at >= 0) { "event time" } }

    /** A dose was taken. [scheduled] is what the schedule says; [taken] is what the person says they took (partial dose) or null for the scheduled amount. */
    data class Take(override val id: String, override val at: Long, val occurrenceId: String, val unit: String, val scheduled: BigDecimal, val taken: BigDecimal? = null) : InvEvent() {
        init { base(); require(Ids.OCCURRENCE.matches(occurrenceId)) { "occurrence id" }; require(unit.isNotBlank()) { "unit" }; require(scheduled.signum() > 0) { "scheduled quantity" }; require(taken == null || taken.signum() > 0) { "taken quantity" } }
    }
    /** Reverses the Take with id [takeId] (and only that one). */
    data class Undo(override val id: String, override val at: Long, val takeId: String) : InvEvent() { init { base(); require(Ids.ID.matches(takeId)) { "take id" } } }
    data class Skip(override val id: String, override val at: Long, val occurrenceId: String) : InvEvent() { init { base(); require(Ids.OCCURRENCE.matches(occurrenceId)) { "occurrence id" } } }
    data class Refill(override val id: String, override val at: Long, val unit: String, val quantity: BigDecimal) : InvEvent() { init { base(); require(unit.isNotBlank()) { "unit" }; require(quantity.signum() > 0) { "refill quantity" } } }
    /** Manual correction to an absolute stock (a physical count). Earlier takes stay recorded but can no longer restore stock when undone. */
    data class Adjust(override val id: String, override val at: Long, val unit: String, val newStock: BigDecimal) : InvEvent() { init { base(); require(unit.isNotBlank()) { "unit" }; require(newStock.signum() >= 0) { "stock" } } }

    fun toMap(): Map<String, String> = when (this) {
        is Take -> mapOf("k" to "take", "id" to id, "at" to at.toString(), "occ" to occurrenceId, "u" to unit.trim(), "sch" to Qty.text(scheduled)) + (taken?.let { mapOf("qty" to Qty.text(it)) } ?: emptyMap())
        is Undo -> mapOf("k" to "undo", "id" to id, "at" to at.toString(), "take" to takeId)
        is Skip -> mapOf("k" to "skip", "id" to id, "at" to at.toString(), "occ" to occurrenceId)
        is Refill -> mapOf("k" to "refill", "id" to id, "at" to at.toString(), "u" to unit.trim(), "qty" to Qty.text(quantity))
        is Adjust -> mapOf("k" to "adjust", "id" to id, "at" to at.toString(), "u" to unit.trim(), "qty" to Qty.text(newStock))
    }
    /** Canonical payload text used to tell a duplicate from a conflicting reuse of an id. */
    fun payload(): String = toMap().toSortedMap().entries.joinToString("|") { it.key + "=" + it.value }

    companion object {
        /** Tolerant reader: returns null for anything malformed or invalid (never throws), so one bad stored record cannot break the screen. */
        fun fromMap(m: Map<*, *>): InvEvent? = runCatching {
            val id = m["id"] as? String ?: return null
            val at = (m["at"] as? String)?.toLongOrNull() ?: (m["at"] as? Number)?.toLong() ?: return null
            val u = m["u"] as? String
            when (m["k"]) {
                "take" -> Take(id, at, m["occ"] as? String ?: return null, u ?: return null, Qty.parse(m["sch"] as? String) ?: return null, (m["qty"] as? String)?.let { Qty.parse(it) ?: return null })
                "undo" -> Undo(id, at, m["take"] as? String ?: return null)
                "skip" -> Skip(id, at, m["occ"] as? String ?: return null)
                "refill" -> Refill(id, at, u ?: return null, Qty.parse(m["qty"] as? String) ?: return null)
                "adjust" -> Adjust(id, at, u ?: return null, Qty.parse(m["qty"] as? String, allowZero = true) ?: return null)
                else -> null
            }
        }.getOrNull()
    }
}

/** What really happened for one occurrence. [deducted] may be less than [wanted] (insufficient stock) or 0 (stock untracked / already empty). */
data class TakenRec(val takeId: String, val occurrenceId: String, val wanted: BigDecimal, val deducted: BigDecimal, val restorable: Boolean) { val short get() = deducted < wanted }

data class InvState(
    val unit: String,
    val tracked: Boolean,                    // false = no stock count: takes are recorded, nothing is deducted
    val stock: BigDecimal,                   // meaningful only when tracked
    val taken: Map<String, TakenRec>,        // occurrenceId -> the ACTIVE take
    val skipped: Set<String>,
    val undone: Set<String>,                 // ids of takes that were reversed
    val pendingUndos: Set<String>,           // undo seen before its take (or take never arrived): kept, never dropped silently
    val processed: Map<String, String>,      // every processed event id -> payload (C4)
    val conflicts: Set<String>,              // ids reused with a different payload
    val rejected: Map<String, String>,       // id -> reason (invalid, unit mismatch, duplicate take, untracked refill, ...)
)

object InventoryEngine {
    fun initial(unit: String, startingStock: BigDecimal?): InvState {
        require(unit.isNotBlank()); require(startingStock == null || startingStock.signum() >= 0)
        return InvState(unit.trim(), startingStock != null, startingStock ?: BigDecimal.ZERO, emptyMap(), emptySet(), emptySet(), emptySet(), emptyMap(), emptySet(), emptyMap())
    }

    /** Deterministic replay. Input order is irrelevant; see the source contract above. */
    fun replay(start: InvState, events: Collection<InvEvent>): InvState {
        var stock = start.stock; var tracked = start.tracked
        val taken = LinkedHashMap(start.taken); val skipped = LinkedHashSet(start.skipped); val undone = LinkedHashSet(start.undone)
        val pending = LinkedHashSet(start.pendingUndos); val processed = LinkedHashMap(start.processed)
        val conflicts = LinkedHashSet(start.conflicts); val rejected = LinkedHashMap(start.rejected)

        fun reverse(rec: TakenRec) {
            if (rec.restorable && rec.deducted.signum() > 0) stock += rec.deducted
            taken.remove(rec.occurrenceId); undone.add(rec.takeId)
        }

        // C4: conflicts inside the batch (same id, different payload) are quarantined in full, whatever the order.
        val byId = events.groupBy { it.id }
        val quarantine = byId.filterValues { g -> g.map { it.payload() }.distinct().size > 1 }.keys
        for (id in quarantine) { conflicts.add(id); rejected[id] = "conflicting events share this id"; processed[id] = "CONFLICT" }
        val fresh = byId.filterKeys { it !in quarantine }.mapValues { it.value.first() }.values.sortedWith(compareBy<InvEvent>({ it.at }, { it.id }))

        for (e in fresh) {
            val seen = processed[e.id]
            if (seen != null) { if (seen != e.payload() && seen != "CONFLICT") { conflicts.add(e.id); rejected[e.id] = "id already used with a different payload" }; continue }
            val unitOf = when (e) { is InvEvent.Take -> e.unit; is InvEvent.Refill -> e.unit; is InvEvent.Adjust -> e.unit; else -> null }
            if (unitOf != null && !Units.compatible(unitOf, start.unit)) { rejected[e.id] = "unit '${unitOf.trim()}' cannot be converted to the medicine's unit '${start.unit}' (no defined ratio)"; processed[e.id] = e.payload(); continue }
            processed[e.id] = e.payload()
            val orig = e
            val e: InvEvent = if (unitOf == null || Qty.sameUnit(unitOf, start.unit)) orig else when (orig) {
                is InvEvent.Take -> orig.copy(unit = start.unit, scheduled = Units.convert(orig.scheduled, unitOf, start.unit)!!, taken = orig.taken?.let { Units.convert(it, unitOf, start.unit)!! })
                is InvEvent.Refill -> orig.copy(unit = start.unit, quantity = Units.convert(orig.quantity, unitOf, start.unit)!!)
                is InvEvent.Adjust -> orig.copy(unit = start.unit, newStock = Units.convert(orig.newStock, unitOf, start.unit)!!)
                else -> orig
            }
            when (e) {
                is InvEvent.Take -> {
                    if (e.occurrenceId in taken) { rejected[e.id] = "this dose is already recorded as taken"; pending.remove(e.id); continue }
                    val want = e.taken ?: e.scheduled
                    val used = if (tracked) want.min(stock) else BigDecimal.ZERO
                    stock -= used
                    val rec = TakenRec(e.id, e.occurrenceId, want, used, restorable = tracked)
                    taken[e.occurrenceId] = rec; skipped.remove(e.occurrenceId)
                    if (pending.remove(e.id)) reverse(rec)          // C3: its undo was replayed first
                }
                is InvEvent.Undo -> {
                    val active = taken.values.firstOrNull { it.takeId == e.takeId }
                    when {
                        e.takeId in undone -> rejected[e.id] = "that take was already undone"
                        active != null -> reverse(active)
                        e.takeId in processed -> rejected[e.id] = "that take was never applied (duplicate or rejected)"
                        else -> pending.add(e.takeId)
                    }
                }
                is InvEvent.Skip -> { if (e.occurrenceId in taken) rejected[e.id] = "cannot skip a dose that was taken" else skipped.add(e.occurrenceId) }
                is InvEvent.Refill -> { if (!tracked) rejected[e.id] = "no stock count yet: set the count first" else stock += e.quantity }
                is InvEvent.Adjust -> {
                    stock = e.newStock; tracked = true
                    for ((k, v) in taken.entries.toList()) taken[k] = v.copy(restorable = false)     // C6
                }
            }
        }
        return InvState(start.unit, tracked, stock, taken, skipped, undone, pending, processed, conflicts, rejected)
    }
}
