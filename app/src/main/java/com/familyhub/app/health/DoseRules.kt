package com.familyhub.app.health

import java.math.BigDecimal

/**
 * One canonical rule for marking a medicine dose taken or not taken (A02): the dose identity is the medicine record plus
 * its slot "yyyyMMdd_HHmm", the same in Health, notifications and SARAH. Stock is taken off once per dose, only when a
 * stock count exists, never below zero, and the deduction is remembered per dose (`stockUsed.<slot>`) so Undo restores
 * exactly what that dose took off. Pure: no Android or database code, so it is unit-tested.
 */
object DoseRules {
    fun slot(dayKey: String, hour: Int, minute: Int): String = dayKey + "_" + "%02d%02d".format(hour, minute)

    /** What to write: [stock] is the new absolute stock (null = leave stock alone). */
    data class Change(val taken: Boolean, val stockUsed: Boolean, val stock: Double?,
                      /** True when a stock count exists but a whole unit was not available: the dose is recorded, stock is not changed. */
                      val short: Boolean = false)

    private fun flag(doc: Map<String, Any?>, map: String, slot: String): Boolean = (doc[map] as? Map<*, *>)?.get(slot) == true

    fun isTaken(doc: Map<String, Any?>, slot: String) = flag(doc, "taken", slot)

    /** Null when the dose is already in the wanted state: a repeated tap or a replayed notification changes nothing. */
    fun change(doc: Map<String, Any?>, slot: String, take: Boolean): Change? {
        require(Regex("\\d{8}_\\d{4}").matches(slot)) { "Not a dose slot: $slot" }
        if (isTaken(doc, slot) == take) return null
        val stock = (doc["stock"] as? Number)?.toDouble()?.takeIf { it.isFinite() }
        return if (take) {
            // One unit per dose (until quantity-aware doses): with less than a whole unit left nothing is deducted, so stock never goes below zero.
            val deduct = stock != null && stock >= 1.0
            Change(true, deduct, if (deduct) stock!! - 1 else null, short = stock != null && !deduct)
        } else {
            // Give back exactly what this dose took. A recorded amount (written by this app or the browser, in the shown unit) wins; a dose
            // flagged short with no recorded amount gives back nothing rather than a guessed whole unit; a dose ticked before any marker
            // existed keeps the old one-unit rule.
            val back = legacyRestoreAmount(doc, slot).toDouble()
            Change(false, false, if (stock != null && back > 0.0) stock + back else null)
        }
    }

    /** Historical deduction, independent of a possibly missing or stale stock mirror. */
    fun legacyRestoreAmount(doc: Map<String, Any?>, slot: String): BigDecimal {
        val deductions = (doc["stockDeducted"] as? Map<*, *>).orEmpty()
        val recorded = (deductions[slot] as? Number)
            ?.let { runCatching { BigDecimal(it.toString()) }.getOrNull() }
            ?.takeIf { it.signum() >= 0 }
        val short = flag(doc, "stockShort", slot)
        val marker = (doc["stockUsed"] as? Map<*, *>)?.get(slot)
        return when {
            recorded != null -> recorded
            deductions.containsKey(slot) -> BigDecimal.ZERO // corrupt explicit amount is not a legacy missing marker
            short -> BigDecimal.ZERO
            marker == true || marker == null -> BigDecimal.ONE
            else -> BigDecimal.ZERO
        }
    }

    /** Field updates for [change], as dotted paths for a single document update. */
    fun updates(slot: String, c: Change): Map<String, Any?> = buildMap {
        put("taken.$slot", c.taken)
        put("stockUsed.$slot", c.stockUsed)
        put("stockShort.$slot", c.short)
        // What this dose took from the stock (one unit, or nothing when short), so an undo from any client gives back exactly that.
        put("stockDeducted.$slot", if (c.taken && c.stockUsed) 1.0 else 0.0)
        c.stock?.let { put("stock", it) }
    }

    /**
     * The dose SARAH means: the one medicine of that name that belongs to this person (or is the only one), and its
     * scheduled time nearest to now. Null when the name matches several medicines, so SARAH asks instead of guessing.
     */
    fun pickMedicine(meds: List<Map<String, Any?>>, title: String, myName: String): Map<String, Any?>? {
        val same = meds.filter { (it["title"] as? String).orEmpty().trim().equals(title.trim(), true) && it["isDeleted"] != true }
        if (same.size <= 1) return same.firstOrNull()
        val mine = same.filter { (it["memberName"] as? String).orEmpty().equals(myName, true) || it["_private"] == true }
        return mine.singleOrNull()
    }
}
