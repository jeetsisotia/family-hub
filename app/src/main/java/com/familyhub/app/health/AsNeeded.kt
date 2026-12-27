package com.familyhub.app.health

import com.familyhub.app.health.inventory.InvEvent
import com.familyhub.app.health.inventory.Qty
import com.familyhub.app.health.inventory.Units
import com.familyhub.app.health.schedule.LegacyMigration
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.Locale

/**
 * Doses of a medicine taken when needed (pure Kotlin). A dose is stored like every other dose (its minute is the slot, [MedicineLedger]
 * keeps the stock) plus the real moment in [TAKEN_AT], so "3 h ago" stays right after a journey or a clock change.
 * It repeats what was marked. It never says whether or when another dose may be taken.
 */
object AsNeeded {
    /** takenAt.<slot> = the moment in milliseconds. Only doses marked here have it. */
    const val TAKEN_AT = "takenAt"
    private const val DAY_MS = 24 * 3_600_000L

    /** [amount] is only what the person entered, with its unit; null = marked without an amount. */
    data class Dose(val slot: String, val at: Long, val amount: String?)

    fun slotAt(at: Long, zone: ZoneId): String = Instant.ofEpochMilli(at).atZone(zone).let {
        String.format(Locale.US, "%04d%02d%02d_%02d%02d", it.year, it.monthValue, it.dayOfMonth, it.hour, it.minute)
    }

    /** The amount entered for the dose at [slot]. */
    fun amount(doc: Map<String, Any?>, slot: String): String? {
        val id = (doc["markedBy"] as? Map<*, *>)?.get(slot) as? String ?: return null
        val take = MedicineLedger.events(doc).firstOrNull { it.id == id } as? InvEvent.Take ?: return null
        return take.taken?.let { "${Qty.text(it)} ${take.unit}" }
    }

    /** Every dose marked taken, newest first, also those from a time when this medicine had fixed times. */
    fun doses(doc: Map<String, Any?>, zone: ZoneId): List<Dose> {
        val moments = doc[TAKEN_AT] as? Map<*, *>
        return (doc["taken"] as? Map<*, *>).orEmpty().mapNotNull { (k, v) ->
            if (v != true || k !is String || LegacyMigration.slotToOccurrence(k) == null) return@mapNotNull null
            val at = (moments?.get(k) as? Number)?.toLong() ?: runCatching {
                LocalDateTime.of(k.take(4).toInt(), k.substring(4, 6).toInt(), k.substring(6, 8).toInt(), k.substring(9, 11).toInt(), k.substring(11, 13).toInt())
                    .atZone(zone).toInstant().toEpochMilli()
            }.getOrNull() ?: return@mapNotNull null
            Dose(k, at, amount(doc, k))
        }.sortedByDescending { it.at }
    }

    fun lastDay(doses: List<Dose>, now: Long): List<Dose> = doses.filter { it.at > now - DAY_MS }

    /** "3 h 10 min ago"; empty when the clock of another phone was ahead. Rounded down, so it never says more time than has passed. */
    fun ago(at: Long, now: Long): String {
        val min = (now - at) / 60_000L
        return when {
            now < at -> ""
            min < 1 -> "just now"
            min < 60 -> "$min min ago"
            min < 24 * 60 -> "${min / 60} h" + (if (min % 60 == 0L) "" else " ${min % 60} min") + " ago"
            min < 48 * 60 -> "1 day ago"
            else -> "${min / (24 * 60)} days ago"
        }
    }

    /** What to offer as the amount: the last one entered in this unit, or 1 where units are counted. Never a guess for mL or mg. */
    fun suggested(doc: Map<String, Any?>, zone: ZoneId): String {
        val unit = MedicineModel.unit(doc)
        val last = doses(doc, zone).firstNotNullOfOrNull { it.amount }
        if (last != null && Qty.sameUnit(last.substringAfter(' '), unit)) return last.substringBefore(' ')
        return if (Units.compatible(unit, "mL") || Units.compatible(unit, "mg")) "" else "1"
    }

    /**
     * Marks a dose at [at]. Null when that dose is already marked. [amount] is in [shownUnit]; it is refused when the medicine was
     * changed to another unit meanwhile. Null amount = not said, counted as one unit like any dose without an amount.
     */
    fun take(doc: Map<String, Any?>, slot: String, at: Long, amount: BigDecimal?, shownUnit: String?, nowMs: Long, eventId: String): MedicineLedger.Plan? {
        check(amount == null || Qty.sameUnit(shownUnit.orEmpty(), MedicineModel.unit(doc))) {
            "This medicine is now counted in ${MedicineModel.unit(doc)}. Open it again and check the amount."
        }
        val free = freeSlot(doc, slot, at) ?: return null
        val p = MedicineLedger.take(doc, free, nowMs, eventId, amount) ?: return null
        return MedicineLedger.Plan(p.updates + ("$TAKEN_AT.$free" to at), p.short, p.requiresOnline)
    }

    /**
     * [slot], or null when this dose is already marked. After a journey, or when the clocks go back, the same clock time comes twice in a
     * day: another real dose then gets the next free minute. The moment that is shown stays right, it is kept in [TAKEN_AT].
     */
    private fun freeSlot(doc: Map<String, Any?>, slot: String, at: Long): String? {
        val taken = doc["taken"] as? Map<*, *>; val moments = doc[TAKEN_AT] as? Map<*, *>
        var s = slot
        repeat(10) {
            if (taken?.get(s) != true) return s
            // Without a moment nobody can tell that it is another dose.
            val other = (moments?.get(s) as? Number)?.toLong() ?: return null
            if (kotlin.math.abs(other - at) < 60_000L) return null
            s = slotAt(LocalDateTime.of(s.take(4).toInt(), s.substring(4, 6).toInt(), s.substring(6, 8).toInt(), s.substring(9, 11).toInt(), s.substring(11, 13).toInt())
                .plusMinutes(1).toInstant(java.time.ZoneOffset.UTC).toEpochMilli(), java.time.ZoneOffset.UTC)
        }
        return null
    }
}
