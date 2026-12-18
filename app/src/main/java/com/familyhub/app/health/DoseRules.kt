package com.familyhub.app.health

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
            // A dose ticked before this rule existed has no marker; the old code always took one off for it.
            val marker = (doc["stockUsed"] as? Map<*, *>)?.get(slot)
            val restore = stock != null && (marker == true || marker == null)
            Change(false, false, if (restore) stock!! + 1 else null)
        }
    }

    /** Field updates for [change], as dotted paths for a single document update. */
    fun updates(slot: String, c: Change): Map<String, Any?> = buildMap {
        put("taken.$slot", c.taken)
        put("stockUsed.$slot", c.stockUsed)
        put("stockShort.$slot", c.short)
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
