package com.familyhub.app.health

import com.familyhub.app.health.inventory.ExpiryState
import com.familyhub.app.health.inventory.MedicineExpiry
import com.familyhub.app.health.inventory.Qty
import java.math.BigDecimal
import java.time.LocalDate

/**
 * Packs bought but not opened yet, each with the expiry date the person copied from it (pure Kotlin).
 *
 * Buying a pack is a refill event in [MedicineLedger], so the count is right even when another phone marks a dose at the same moment.
 * The app does not work out which pack a dose came from or how much each pack still holds: it cannot know, and a wrong answer about an
 * expired pack is worse than none. The person says which pack is open and when one is gone. Neither changes the count.
 *
 * Storage on the medicine record (optional; older records have none):
 *   expiry              the date on the pack in use ([MedicineExpiry.FIELD])
 *   packs.<eventId>     { exp "08/2027" or "", qty "10" or "", u unit, at ms text, s "spare" | "open" | "gone" }
 */
object MedicinePacks {
    const val FIELD = "packs"
    const val SPARE = "spare"
    const val OPEN = "open"
    const val GONE = "gone"

    /** Written only by doses, packs, counts and reminders, never typed in the medicine form. */
    private val DOSE_FIELDS = listOf(
        "taken", "skipped", "markedBy", "stockUsed", "stockShort", "stockDeducted", AsNeeded.TAKEN_AT, "snoozedUntilMillis",
        "ledger", "ledgerSince", "ledgerBase", "ledgerEpoch", "ledgerUnit"
    )

    data class Pack(val id: String, val expiry: String, val quantity: String, val unit: String, val at: Long)

    /** Unopened packs, the one to use first at the top: earliest date, then packs without a date. Unreadable entries are left out. */
    fun spare(doc: Map<String, Any?>): List<Pack> = (doc[FIELD] as? Map<*, *>).orEmpty().mapNotNull { (k, v) ->
        val m = v as? Map<*, *> ?: return@mapNotNull null
        if (k !is String || m["s"] != SPARE) null
        else Pack(k, (m["exp"] as? String).orEmpty(), (m["qty"] as? String).orEmpty(), (m["u"] as? String).orEmpty(), (m["at"] as? String)?.toLongOrNull() ?: 0L)
    }.sortedWith(compareBy({ MedicineExpiry.parse(it.expiry) ?: LocalDate.MAX }, { it.at }, { it.id }))

    /** True when the medicine has a stock count, so a new pack adds to it. */
    fun counted(doc: Map<String, Any?>) = MedicineLedger.stockOf(doc) != null

    /**
     * What to correct before adding a pack, or null. [shownUnit] is the unit the person saw beside the amount: when the medicine was
     * changed to another unit meanwhile, the amount is refused, never added as if it were in the new unit.
     */
    fun problem(doc: Map<String, Any?>, quantity: String, expiry: String, shownUnit: String): String? = when {
        !Qty.sameUnit(shownUnit, MedicineModel.unit(doc)) -> "This medicine is now counted in ${MedicineModel.unit(doc)}. Open \"Bought more\" again and check the amount."
        counted(doc) && quantity.isBlank() -> "This medicine has a stock count. Open \"Bought more\" and enter how much you bought."
        counted(doc) && Qty.parse(quantity) == null -> "Enter how much you bought, for example 10"
        !counted(doc) && expiry.isBlank() -> "Enter the expiry date on the pack"
        else -> MedicineExpiry.problem(expiry)
    }

    /**
     * Fields that record a bought pack, or null when this [id] is already recorded (a repeated tap or retry adds nothing).
     * With a stock count the quantity is added to it; without one only the date is kept and no count is started.
     */
    fun bought(doc: Map<String, Any?>, quantity: String, expiry: String, shownUnit: String, nowMs: Long, id: String): Map<String, Any?>? {
        if ((doc[FIELD] as? Map<*, *>)?.containsKey(id) == true || (doc["ledger"] as? Map<*, *>)?.containsKey(id) == true) return null
        problem(doc, quantity, expiry, shownUnit)?.let { throw IllegalStateException(it) }
        val counted = counted(doc)
        val qty: BigDecimal? = if (counted) Qty.parse(quantity) else null
        val stock = if (qty == null) emptyMap() else checkNotNull(MedicineLedger.refill(doc, qty, nowMs, id)) { "This pack could not be added to the count." }.updates
        return stock + ("$FIELD.$id" to mapOf("exp" to expiry.trim(), "qty" to qty?.let { Qty.text(it) }.orEmpty(), "u" to MedicineModel.unit(doc), "at" to nowMs.toString(), "s" to SPARE))
    }

    /** The person opened this spare pack: its date becomes the date of the pack in use. Null when it is no longer a spare pack. */
    fun open(doc: Map<String, Any?>, id: String): Map<String, Any?>? =
        spare(doc).firstOrNull { it.id == id }?.let { mapOf(MedicineExpiry.FIELD to it.expiry, "$FIELD.$id.s" to OPEN) }

    /** The person no longer has this spare pack. The count is not changed here. Null when it is no longer a spare pack. */
    fun gone(doc: Map<String, Any?>, id: String): Map<String, Any?>? =
        spare(doc).firstOrNull { it.id == id }?.let { mapOf("$FIELD.$id.s" to GONE) }

    /**
     * What the medicine form may write for an existing record. Packs are changed only from Health, and the date of the pack in use is
     * written only when the person changed it in this form: a form opened earlier must not bring back a removed pack or an old pack's date.
     * The same holds for the count: left as it was, it is not written, so a dose or pack recorded while the form was open stays counted.
     * And for every dose mark: the form has no field for them, so its older copy must never turn a dose taken meanwhile back into an
     * open one, or an undone dose back into a taken one.
     */
    fun formFields(opened: Map<String, Any?>, saved: Map<String, Any?>): Map<String, Any?> {
        fun date(m: Map<String, Any?>) = (m[MedicineExpiry.FIELD] as? String).orEmpty().trim()
        fun count(m: Map<String, Any?>) = (m["stock"] as? Number)?.toDouble()
        // The count the form showed, never the raw stored number: two phones can leave that one behind the real count.
        val sameCount = count(MedicineLedger.forEdit(opened)) == count(saved) && Qty.sameUnit(MedicineModel.unit(opened), MedicineModel.unit(saved))
        val untouched = DOSE_FIELDS.filterTo(HashSet()) { saved[it] == opened[it] }
        val fields = (if (date(opened) == date(saved)) saved - FIELD - MedicineExpiry.FIELD else saved - FIELD) - untouched
        return if (sameCount) fields - "stock" - "ledgerMirror" else fields
    }

    data class Warning(val expiry: String, val on: LocalDate, val state: ExpiryState, val spare: Boolean) {
        val text: String get() = (if (spare) "Spare pack: " else "") + MedicineExpiry.message(state).orEmpty()
    }

    /** Packs past or near their date, soonest first: the pack in use and every spare pack. */
    fun warnings(doc: Map<String, Any?>, today: LocalDate): List<Warning> =
        (listOf((doc[MedicineExpiry.FIELD] as? String).orEmpty() to false) + spare(doc).map { it.expiry to true }).mapNotNull { (text, spare) ->
            val on = MedicineExpiry.parse(text) ?: return@mapNotNull null
            val state = MedicineExpiry.state(on, today)
            if (state == ExpiryState.EXPIRED || state == ExpiryState.EXPIRES_SOON) Warning(text, on, state, spare) else null
        }.sortedBy { it.on }
}
