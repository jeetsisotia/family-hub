package com.familyhub.app.health

import com.familyhub.app.health.inventory.InvEvent
import com.familyhub.app.health.inventory.InvState
import com.familyhub.app.health.inventory.InventoryEngine
import com.familyhub.app.health.inventory.Units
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

    /** This exact event is already in the record, whatever happened to the dose since. */
    fun recorded(doc: Map<String, Any?>, eventId: String): Boolean = (doc["ledger"] as? Map<*, *>)?.containsKey(eventId) == true

    /** Someone marked, unmarked or skipped the dose at [slot] after [at], so an older unfinished tap must not change it. */
    fun decidedAfter(doc: Map<String, Any?>, slot: String, at: Long): Boolean {
        val by = (doc["markedBy"] as? Map<*, *>)?.get(slot) ?: return false
        return events(doc).any { it.id == by && it.at > at }
    }

    /** Events saved on the record that can be read (anything malformed is ignored, never throws). */
    fun events(doc: Map<String, Any?>): List<InvEvent> {
        val ep = epoch(doc)
        return (doc["ledger"] as? Map<*, *>).orEmpty().values.mapNotNull { (it as? Map<*, *>)?.let { m -> InvEvent.fromMap(m) } }.filter { it.at >= ep }
    }

    /** The stock count the ledger starts from: the saved base, else (before any event) the old stock number. */
    private fun base(doc: Map<String, Any?>): BigDecimal? = if (doc.containsKey("ledgerBase")) big(doc["ledgerBase"]) else big(doc["stock"])

    /** The unit the count is kept in (set when the count starts; changes only when the person starts a new count in an unrelated unit). */
    fun ledgerUnit(doc: Map<String, Any?>): String = (doc["ledgerUnit"] as? String)?.trim()?.takeIf { it.isNotEmpty() } ?: MedicineModel.unit(doc)
    /** [v] (kept in the ledger unit) as shown in the unit on the record. The two are always convertible; if not, the count is shown unconverted never guessed. */
    private fun shown(doc: Map<String, Any?>, v: BigDecimal): BigDecimal = Units.convert(v, ledgerUnit(doc), MedicineModel.unit(doc)) ?: v

    fun state(doc: Map<String, Any?>): InvState {
        val stored = events(doc)
        return InventoryEngine.replay(InventoryEngine.initial(ledgerUnit(doc), base(doc)), stored + external(doc, stored))
    }

    private fun slotDay(slot: String): Long? = slot.take(8).toLongOrNull()
    /** The slot's wall-clock time as a fixed number (not a real instant): the same on every phone, so ids and times agree. */
    private fun slotStamp(slot: String): Long = (java.time.LocalDateTime.of(slot.take(4).toInt(), slot.substring(4, 6).toInt(), slot.substring(6, 8).toInt(),
        slot.substring(9, 11).toInt(), slot.substring(11, 13).toInt()).toEpochSecond(java.time.ZoneOffset.UTC)) * 1000L
    private fun idPart(x: Double) = x.toString().replace('.', 'p').replace('-', 'm').replace('+', 'q').lowercase()

    /**
     * Changes made by an older writer (the browser, or a phone on an older build) that wrote the dose markers or the stock number
     * but no event: the ledger is made to agree instead of drifting. Deterministic ids and times, so every phone derives the same
     * events and they can be stored once ([withExternal]). Only for records that already have a ledger.
     *  - a dose marked taken with no stock marker, on a day after the ledger started: a take
     *  - a dose unmarked while the ledger holds its take, or while its old deduction stands: the take is undone / one unit restored
     *  - a stock number that no longer matches what this app last wrote: a counted adjustment
     */
    private fun external(doc: Map<String, Any?>, stored: List<InvEvent>): List<InvEvent> {
        if (!hasLedger(doc)) return emptyList()
        val have = stored.map { it.id }.toSet()
        val unit = MedicineModel.unit(doc)
        val out = ArrayList<InvEvent>()
        val taken = (doc["taken"] as? Map<*, *>).orEmpty(); val used = (doc["stockUsed"] as? Map<*, *>).orEmpty()
        val markedBy = (doc["markedBy"] as? Map<*, *>).orEmpty(); val deductedBy = (doc["stockDeducted"] as? Map<*, *>).orEmpty()
        val since = (doc["ledgerSince"] as? Number)?.toLong()
        val sinceDay = since?.let { java.time.Instant.ofEpochMilli(it).atZone(java.time.ZoneOffset.UTC).toLocalDate().let { d -> d.year * 10000L + d.monthValue * 100 + d.dayOfMonth } }
        val before = InventoryEngine.replay(InventoryEngine.initial(ledgerUnit(doc), base(doc)), stored)
        var oldWebDelta = 0.0   // an older browser build moves the number by exactly one per dose, whatever was really deducted
        var webDelta = 0.0     // what the browser itself added to or took off the stock number alongside its dose markers
        for ((k, v) in taken) {
            val slot = k as? String ?: continue
            if (slot.length != 13 || slot[8] != '_') continue
            val occ = LegacyMigration.slotToOccurrence(slot) ?: continue
            val stamp = runCatching { slotStamp(slot) }.getOrNull() ?: continue
            val takes = stored.filterIsInstance<InvEvent.Take>().filter { it.occurrenceId == occ }
            val takeIds = takes.map { it.id }.toSet()
            val ownIds = takeIds + stored.filterIsInstance<InvEvent.Undo>().filter { it.takeId in takeIds && !it.id.startsWith("web-") }.map { it.id } +
                stored.filterIsInstance<InvEvent.Skip>().filter { it.occurrenceId == occ }.map { it.id }
            val latestOwn = stored.filter { it.id in ownIds && !it.id.startsWith("web-") }.maxWithOrNull(compareBy({ it.at }, { it.id }))?.id
            val by = markedBy[slot] as? String
            // A marker this phone wrote names the event that wrote it. If the newest event of this phone is not that one, the marker is a
            // late or replayed phone write and the ledger is right; if it is, the marker was changed afterwards by the browser.
            val phoneWrote = by != null && by != latestOwn
            if (phoneWrote) continue
            val active = before.taken[occ]
            if (v == true && active == null && takes.all { it.id in before.undone } && sinceDay != null && ((slotDay(slot) ?: 0L) > sinceDay || (deductedBy.containsKey(slot) && (slotDay(slot) ?: 0L) >= sinceDay)) &&
                (takes.isNotEmpty() || by == null)) {
                val id = "web-tk-$slot-${takes.size}"
                if (id !in have) {
                    val qty = MedicineModel.rows(doc).firstOrNull { it.time.hour == slot.substring(9, 11).toInt() && it.time.minute == slot.substring(11, 13).toInt() }?.effectiveQty ?: BigDecimal.ONE
                    out.add(InvEvent.Take(id, stamp + takes.size, occ, unit, qty, null)); webDelta -= qty.toDouble(); oldWebDelta -= 1.0
                }
            } else if (v == false && active != null && by != null) {
                val id = "web-ud-${active.takeId}"
                if (id !in have) { out.add(InvEvent.Undo(id, stamp + 60_000L + takes.size, active.takeId)); webDelta += shown(doc, active.deducted).toDouble(); oldWebDelta += 1.0 }
            } else if (v == false && active == null && by == null && used[slot] == true && before.tracked && occ !in before.skipped && takes.isEmpty() && "web-lu-$slot" !in have) {
                out.add(InvEvent.Refill("web-lu-$slot", stamp + 60_000L, unit, BigDecimal.ONE)); webDelta += 1.0
            }
        }
        val shown = (doc["stock"] as? Number)?.toDouble()?.takeIf { it.isFinite() && it >= 0 }
        val mirror = (doc["ledgerMirror"] as? Number)?.toDouble()
        // The number is only a deliberate count when it moved by more than the dose markers explain (a web stock edit).
        if (shown != null && mirror != null && Math.abs(shown - maxOf(0.0, mirror + webDelta)) > 1e-9 && Math.abs(shown - maxOf(0.0, mirror + oldWebDelta)) > 1e-9 && Math.abs(shown - mirror) > 1e-9) {
            val id = "web-adj-" + idPart(shown) + "-" + idPart(mirror)
            // Applied after every other event: the typed number already includes any dose the browser marked in the same write.
            val at = (stored.map { it.at } + out.map { it.at } + listOfNotNull(since)).max() + 1
            if (id !in have) out.add(InvEvent.Adjust(id, at, unit, BigDecimal(shown.toString())))
        }
        return out
    }

    /** Fields that store the events [external] derived, so they are applied once and survive the next change. */
    private fun withExternal(doc: Map<String, Any?>): Map<String, Any?> =
        if (!hasLedger(doc)) emptyMap() else external(doc, events(doc)).associate { "ledger.${it.id}" to it.toMap() }

    /** Stock now: the ledger's count when there is a ledger, else the old stock field. Null = no count (unknown, never 0). */
    fun stockOf(doc: Map<String, Any?>): Double? {
        val raw = (doc["stock"] as? Number)?.toDouble()?.takeIf { it.isFinite() && it >= 0 }
        if (!hasLedger(doc)) return raw
        val s = state(doc)
        return if (s.tracked) shown(doc, s.stock).toDouble() else null
    }

    /** A copy of the record for an edit form: the stock field shows the real count. */
    fun forEdit(doc: Map<String, Any?>): Map<String, Any?> {
        if (!hasLedger(doc)) return doc
        val s = stockOf(doc)
        return HashMap(doc).also { if (s != null) it["stock"] = s else it.remove("stock") }
    }

    /** Fields to write, and what happened. */
    class Plan(val updates: Map<String, Any?>, val short: Boolean = false, val requiresOnline: Boolean = false)

    private fun mirror(doc: Map<String, Any?>, s: InvState): Map<String, Any?> = if (s.tracked) shown(doc, s.stock).toDouble().let { mapOf("stock" to it, "ledgerMirror" to it) } else emptyMap()

    private fun starting(doc: Map<String, Any?>, nowMs: Long): Map<String, Any?> =
        if (hasLedger(doc)) emptyMap() else mapOf("ledgerBase" to big(doc["stock"])?.toDouble(), "ledgerSince" to nowMs, "ledgerUnit" to MedicineModel.unit(doc))   // null base = no stock count

    /**
     * The time anything new is stored with: this phone's time, or just after everything already known here when another phone's
     * clock ran ahead. The replay follows these times, so a dose, undo, pack, count or change of unit recorded now must never sort
     * before what it was made from: it would be dropped, or undone by an older event. With correct clocks nothing moves.
     */
    private fun orderedAt(doc: Map<String, Any?>, nowMs: Long): Long {
        if (!hasLedger(doc)) return nowMs
        val stored = events(doc)
        val last = (stored + external(doc, stored)).maxOfOrNull { it.at }
        return maxOf(nowMs, epoch(doc), if (last == null) nowMs else Math.addExact(last, 1L))
    }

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
        val ev = InvEvent.Take(eventId, orderedAt(doc, nowMs), occ, MedicineModel.unit(doc), row?.effectiveQty ?: BigDecimal.ONE, taken)
        val after = apply(doc, ev)
        val rec = after.taken[occ]?.takeIf { it.takeId == eventId } ?: return null
        val u = LinkedHashMap<String, Any?>(starting(doc, nowMs) + withExternal(doc))
        u["ledger.$eventId"] = ev.toMap()
        u["taken.$slot"] = true; u["markedBy.$slot"] = eventId
        if ((doc["skipped"] as? Map<*, *>)?.get(slot) == true) u["skipped.$slot"] = false
        u["stockUsed.$slot"] = rec.deducted.signum() > 0
        u["stockShort.$slot"] = after.tracked && rec.short
        // What this dose really took from the stock (a short dose takes less than planned), in the unit the person sees, so a browser's
        // undo gives back exactly this and never a full dose (QA WEB-2b).
        u["stockDeducted.$slot"] = shown(doc, rec.deducted).toDouble()
        u.putAll(mirror(doc, after))
        return Plan(u, short = after.tracked && rec.short)
    }

    /** The dose at [slot] was marked not taken. Reverses exactly the take that was recorded for it. */
    fun undo(doc: Map<String, Any?>, slot: String, nowMs: Long, eventId: String): Plan? {
        val occ = LegacyMigration.slotToOccurrence(slot) ?: throw IllegalArgumentException("Not a dose slot: $slot")
        if ((doc["taken"] as? Map<*, *>)?.get(slot) != true) return null
        val active = if (hasLedger(doc)) state(doc).taken[occ] else null
        if (active != null) {
            val ev = InvEvent.Undo(eventId, orderedAt(doc, nowMs), active.takeId)
            val after = apply(doc, ev)
            return Plan(withExternal(doc) + mapOf("ledger.$eventId" to ev.toMap(), "taken.$slot" to false, "markedBy.$slot" to eventId, "stockUsed.$slot" to false, "stockShort.$slot" to false, "stockDeducted.$slot" to 0.0) + mirror(doc, after))
        }
        // A historical marker without a surviving take event. Use the recorded deduction, not the old one-unit assumption
        // or the difference between two mirror values. Do not add an old quantity to a new/incompatible stock count.
        val c = DoseRules.change(doc, slot, false) ?: return null
        if (!hasLedger(doc)) return Plan(DoseRules.updates(slot, c))
        val stored = events(doc)
        val derived = external(doc, stored)
        val all = stored + derived
        val before = InventoryEngine.replay(InventoryEngine.initial(ledgerUnit(doc), base(doc)), all)
        val back = DoseRules.legacyRestoreAmount(doc, slot)
        val u = LinkedHashMap<String, Any?>(derived.associate { "ledger.${it.id}" to it.toMap() } + DoseRules.updates(slot, c))
        u.remove("stock")
        // An absolute count supersedes historical deductions (InventoryEngine C6). A marker whose take was
        // already undone/rejected must also not manufacture a new refill.
        val superseded = all.any { it is InvEvent.Adjust && it.id !in before.rejected } ||
            all.any { it is InvEvent.Take && it.occurrenceId == occ }
        if (before.tracked && back.signum() > 0 && !superseded) {
            check(epoch(doc) == 0L && Qty.sameUnit(ledgerUnit(doc), MedicineModel.unit(doc))) {
                "This historical dose's stock unit cannot be verified after a unit change. No changes were saved."
            }
            check(Qty.parse(Qty.text(back)) != null) {
                "This historical stock amount cannot be restored exactly. No changes were saved."
            }
            // Match full persisted replay: this online restoration follows all events in the fresh snapshot even if
            // this phone's clock is behind an existing or synthetic adjustment.
            val lastAt = all.maxOfOrNull { it.at }
            val at = maxOf(nowMs, if (lastAt == null) nowMs else Math.addExact(lastAt, 1L))
            val ev = InvEvent.Refill("lu-$eventId", at, MedicineModel.unit(doc), back)
            val after = InventoryEngine.replay(before, listOf(ev))
            u["ledger.${ev.id}"] = ev.toMap()
            u.putAll(mirror(doc, after))
        } else {
            u.putAll(mirror(doc, before))
        }
        // Unlike an ordinary Undo, this historical marker has no surviving active take id. Require a fresh online
        // transaction even for a history-only correction, so a queued stale write cannot clear a newer marker.
        return Plan(u, requiresOnline = true)
    }

    /** The dose was skipped on purpose (no stock change). Null when it was already taken or skipped. */
    fun skip(doc: Map<String, Any?>, slot: String, nowMs: Long, eventId: String): Plan? {
        val occ = LegacyMigration.slotToOccurrence(slot) ?: throw IllegalArgumentException("Not a dose slot: $slot")
        if ((doc["taken"] as? Map<*, *>)?.get(slot) == true) return null
        if (hasLedger(doc) && occ in state(doc).skipped) return null
        val ev = InvEvent.Skip(eventId, orderedAt(doc, nowMs), occ)
        return Plan(starting(doc, nowMs) + withExternal(doc) + mapOf("ledger.$eventId" to ev.toMap(), "skipped.$slot" to true, "markedBy.$slot" to eventId))
    }

    /** Medicine bought or received: adds to the count. Needs a count to exist (set it first). */
    fun refill(doc: Map<String, Any?>, quantity: BigDecimal, nowMs: Long, eventId: String): Plan? {
        val ev = InvEvent.Refill(eventId, orderedAt(doc, nowMs), MedicineModel.unit(doc), quantity)
        val after = apply(doc, ev)
        if (!after.tracked || eventId in after.rejected) return null
        return Plan(starting(doc, nowMs) + withExternal(doc) + mapOf("ledger.$eventId" to ev.toMap()) + mirror(doc, after))
    }

    /**
     * The person typed a different stock number in the edit form (a physical count). Returns the fields to add to the save,
     * or empty when the count did not change. A changed unit starts a new count in the new unit; history is kept.
     */
    fun onFormSave(existing: Map<String, Any?>?, saved: Map<String, Any?>, nowMs: Long, eventId: String): Map<String, Any?> {
        if (existing == null) return emptyMap()
        val newStock = (saved["stock"] as? Number)?.toDouble()?.takeIf { it.isFinite() && it >= 0 }
        val oldUnit = MedicineModel.unit(existing); val newUnit = MedicineModel.unit(saved)
        if (hasLedger(existing) && !Units.compatible(ledgerUnit(existing), newUnit)) {
            // Unrelated units (tablet to mL, drops to mL, mg to mL): never converted. The caller has asked the person to confirm a new count.
            // The old events stay on the record, still replayed in their own unit when the person returns to a compatible one.
            return mapOf("ledgerEpoch" to orderedAt(existing, nowMs), "ledgerBase" to newStock, "ledgerMirror" to newStock, "ledgerUnit" to newUnit)
        }
        if (!hasLedger(existing)) return emptyMap()
        if (newStock == null) return emptyMap()
        // The count is compared in the new unit: changing only the display unit keeps the real remaining quantity.
        val now = stockOf(existing)?.let { Units.convert(BigDecimal(it.toString()), oldUnit, newUnit)?.toDouble() }
        if (now != null && Math.abs(now - newStock) < 1e-9) return if (Qty.sameUnit(oldUnit, newUnit)) emptyMap() else mapOf("ledgerMirror" to newStock)
        val ev = InvEvent.Adjust(eventId, orderedAt(existing, nowMs), newUnit, BigDecimal(newStock.toString()))
        return mapOf("ledger" to mapOf(eventId to ev.toMap()), "stock" to newStock, "ledgerMirror" to newStock)
    }
}
