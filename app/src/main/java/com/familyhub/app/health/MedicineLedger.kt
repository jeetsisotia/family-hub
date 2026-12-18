package com.familyhub.app.health

import com.familyhub.app.health.inventory.InvEvent
import com.familyhub.app.health.inventory.InvState
import com.familyhub.app.health.inventory.InventoryEngine
import com.familyhub.app.health.inventory.Qty
import com.familyhub.app.health.schedule.LegacyMigration
import java.math.BigDecimal

/**
 * Stock and dose history for one medicine record, kept as an append-only set of events (MEDENG-1, H4). Pure Kotlin: it only
 * reads a saved record and says which fields to write; MedicineDoses sends them.
 *
 * Storage on the medicine record (all optional; a record without them behaves exactly as before):
 *   ledger.<eventId>  one event each (take, undo, skip, refill, adjust) as written by [InvEvent.toMap]
 *   ledgerBase        the stock when the ledger started (a number); absent = no stock count
 *   ledgerEpoch       events older than this are ignored (set when the unit changes, so counts in two units never mix)
 * Every event has its own id and is written under its own field, so two phones writing at the same time (even offline)
 * add up exactly once: the stock and the dose list are always the replay of all events, never a number one phone overwrote.
 * The old fields (taken.<slot>, stockUsed.<slot>, stockShort.<slot>, stock) are still written as a mirror so older phones
 * and the existing screens keep working; where a ledger exists, [stockOf] is the truth, not the mirror.
 */
object MedicineLedger {
    private fun big(v: Any?): BigDecimal? = when (v) {
        is Number -> runCatching { BigDecimal(v.toString()) }.getOrNull()?.takeIf { it.signum() >= 0 }
        else -> null
    }

    fun hasLedger(doc: Map<String, Any?>): Boolean = (doc["ledger"] as? Map<*, *>)?.isNotEmpty() == true || doc["ledgerBase"] != null

    private fun epoch(doc: Map<String, Any?>): Long = (doc["ledgerEpoch"] as? Number)?.toLong() ?: 0L

    /** Events saved on the record that can be read (anything malformed is ignored, never throws). */
    fun events(doc: Map<String, Any?>): List<InvEvent> {
        val ep = epoch(doc)
        return (doc["ledger"] as? Map<*, *>).orEmpty().values.mapNotNull { (it as? Map<*, *>)?.let { m -> InvEvent.fromMap(m) } }.filter { it.at >= ep }
    }

    /** The stock count the ledger starts from: the saved base, else (before any event) the old stock number. */
    private fun base(doc: Map<String, Any?>): BigDecimal? = if (doc.containsKey("ledgerBase")) big(doc["ledgerBase"]) else big(doc["stock"])

    fun state(doc: Map<String, Any?>): InvState = InventoryEngine.replay(InventoryEngine.initial(MedicineModel.unit(doc), base(doc)), events(doc))

    /** Stock now: the ledger's count when there is a ledger, else the old stock field. Null = no count (unknown, never 0). */
    fun stockOf(doc: Map<String, Any?>): Double? {
        val raw = (doc["stock"] as? Number)?.toDouble()?.takeIf { it.isFinite() && it >= 0 }
        if (!hasLedger(doc)) return raw
        val s = state(doc)
        return if (s.tracked) s.stock.toDouble() else null
    }

    /** A copy of the record for an edit form: the stock field shows the real count. */
    fun forEdit(doc: Map<String, Any?>): Map<String, Any?> {
        if (!hasLedger(doc)) return doc
        val s = stockOf(doc)
        return HashMap(doc).also { if (s != null) it["stock"] = s else it.remove("stock") }
    }

    /** Fields to write, and what happened. */
    class Plan(val updates: Map<String, Any?>, val short: Boolean = false)

    private fun mirror(s: InvState): Map<String, Any?> = if (s.tracked) mapOf("stock" to s.stock.toDouble()) else emptyMap()

    private fun starting(doc: Map<String, Any?>): Map<String, Any?> =
        if (hasLedger(doc)) emptyMap() else mapOf("ledgerBase" to big(doc["stock"])?.toDouble())   // null = no stock count

    private fun apply(doc: Map<String, Any?>, ev: InvEvent): InvState {
        val start = if (hasLedger(doc)) state(doc) else InventoryEngine.initial(MedicineModel.unit(doc), base(doc))
        return InventoryEngine.replay(start, listOf(ev))
    }

    /**
     * The dose at [slot] ("yyyyMMdd_HHmm") was taken. Null when it already is (a repeated tap or replayed notification).
     * [taken] is a partial amount; null = the scheduled quantity for that time.
     */
    fun take(doc: Map<String, Any?>, slot: String, nowMs: Long, eventId: String, taken: BigDecimal? = null): Plan? {
        val occ = LegacyMigration.slotToOccurrence(slot) ?: throw IllegalArgumentException("Not a dose slot: $slot")
        if ((doc["taken"] as? Map<*, *>)?.get(slot) == true) return null
        val hhmm = slot.takeLast(4)
        val row = MedicineModel.rows(doc).firstOrNull { it.time.hour == hhmm.take(2).toInt() && it.time.minute == hhmm.takeLast(2).toInt() }
        val ev = InvEvent.Take(eventId, nowMs, occ, MedicineModel.unit(doc), row?.effectiveQty ?: BigDecimal.ONE, taken)
        val after = apply(doc, ev)
        val rec = after.taken[occ]?.takeIf { it.takeId == eventId } ?: return null
        val u = LinkedHashMap<String, Any?>(starting(doc))
        u["ledger.$eventId"] = ev.toMap()
        u["taken.$slot"] = true
        if ((doc["skipped"] as? Map<*, *>)?.get(slot) == true) u["skipped.$slot"] = false
        u["stockUsed.$slot"] = rec.deducted.signum() > 0
        u["stockShort.$slot"] = after.tracked && rec.short
        u.putAll(mirror(after))
        return Plan(u, short = after.tracked && rec.short)
    }

    /** The dose at [slot] was marked not taken. Reverses exactly the take that was recorded for it. */
    fun undo(doc: Map<String, Any?>, slot: String, nowMs: Long, eventId: String): Plan? {
        val occ = LegacyMigration.slotToOccurrence(slot) ?: throw IllegalArgumentException("Not a dose slot: $slot")
        if ((doc["taken"] as? Map<*, *>)?.get(slot) != true) return null
        val active = if (hasLedger(doc)) state(doc).taken[occ] else null
        if (active != null) {
            val after = apply(doc, InvEvent.Undo(eventId, nowMs, active.takeId))
            return Plan(mapOf("ledger.$eventId" to InvEvent.Undo(eventId, nowMs, active.takeId).toMap(), "taken.$slot" to false, "stockUsed.$slot" to false, "stockShort.$slot" to false) + mirror(after))
        }
        // A dose ticked before the ledger existed: the old rule restores what it took off, and the ledger records that as a refill.
        val c = DoseRules.change(doc, slot, false) ?: return null
        val u = LinkedHashMap<String, Any?>(DoseRules.updates(slot, c))
        if (hasLedger(doc) && c.stock != null) {
            val before = stockOf(doc)
            val restored = (before != null && state(doc).tracked)
            if (restored) {
                val ev = InvEvent.Refill("lu-$eventId", nowMs, MedicineModel.unit(doc), BigDecimal.ONE)
                val after = apply(doc, ev)
                u["ledger.${ev.id}"] = ev.toMap(); u.remove("stock"); u.putAll(mirror(after))
            }
        }
        return Plan(u)
    }

    /** The dose was skipped on purpose (no stock change). Null when it was already taken or skipped. */
    fun skip(doc: Map<String, Any?>, slot: String, nowMs: Long, eventId: String): Plan? {
        val occ = LegacyMigration.slotToOccurrence(slot) ?: throw IllegalArgumentException("Not a dose slot: $slot")
        if ((doc["taken"] as? Map<*, *>)?.get(slot) == true) return null
        if (hasLedger(doc) && occ in state(doc).skipped) return null
        val ev = InvEvent.Skip(eventId, nowMs, occ)
        return Plan(starting(doc) + mapOf("ledger.$eventId" to ev.toMap(), "skipped.$slot" to true))
    }

    /** Medicine bought or received: adds to the count. Needs a count to exist (set it first). */
    fun refill(doc: Map<String, Any?>, quantity: BigDecimal, nowMs: Long, eventId: String): Plan? {
        val ev = InvEvent.Refill(eventId, nowMs, MedicineModel.unit(doc), quantity)
        val after = apply(doc, ev)
        if (!after.tracked || eventId in after.rejected) return null
        return Plan(starting(doc) + mapOf("ledger.$eventId" to ev.toMap()) + mirror(after))
    }

    /**
     * The person typed a different stock number in the edit form (a physical count). Returns the fields to add to the save,
     * or empty when the count did not change. A changed unit starts a new count in the new unit; history is kept.
     */
    fun onFormSave(existing: Map<String, Any?>?, saved: Map<String, Any?>, nowMs: Long, eventId: String): Map<String, Any?> {
        if (existing == null) return emptyMap()
        val newStock = (saved["stock"] as? Number)?.toDouble()?.takeIf { it.isFinite() && it >= 0 }
        val oldUnit = MedicineModel.unit(existing); val newUnit = MedicineModel.unit(saved)
        if (!Qty.sameUnit(oldUnit, newUnit) && hasLedger(existing)) {
            // A null base means "no stock count"; the old events stay on the record but are no longer replayed.
            return mapOf("ledgerEpoch" to nowMs, "ledgerBase" to newStock)
        }
        if (!hasLedger(existing)) return emptyMap()
        if (newStock == null) return emptyMap()
        val now = stockOf(existing)
        if (now != null && Math.abs(now - newStock) < 1e-9) return emptyMap()
        val ev = InvEvent.Adjust(eventId, nowMs, newUnit, BigDecimal(newStock.toString()))
        return mapOf("ledger" to mapOf(eventId to ev.toMap()), "stock" to newStock)
    }
}
