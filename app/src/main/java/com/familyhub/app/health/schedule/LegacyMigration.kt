package com.familyhub.app.health.schedule

import com.familyhub.app.health.inventory.InvState
import com.familyhub.app.health.inventory.InventoryEngine
import com.familyhub.app.health.inventory.Qty
import com.familyhub.app.health.inventory.TakenRec
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.util.Locale

// Backward-compatible read of the CURRENT medicine document (fields: title, memberName, dose, times, food, startMillis, endMillis, stock, notes, taken.<slot>,
// stockUsed.<slot>) into the new schedule rows + inventory state. PURE: it reads a map and returns data; it never writes, so running it twice is harmless and
// the old document stays authoritative until the release owner decides on a write-back. Old fields are never deleted or rewritten.
//
// SOURCE CONTRACT (revision 2)
//  M1  Legacy semantics preserved: times read exactly as the app's parseTimes; one unit per dose (the free-text dose is kept as text, NEVER parsed into a quantity
//      or unit); a missing/invalid stock stays UNKNOWN (untracked), never 0.
//  M2  EXPLICIT marker mapping: legacy `taken.<yyyyMMdd_HHmm>` -> occurrence id "yyyyMMdd/tHHmm" (row id = "t"+HHmm, derived from the time). Each migrated take gets the
//      stable take id "legacy:<slot>", so a later Undo can reference it. `stockUsed.<slot> == false` -> not restorable (as DoseRules). [slotToOccurrence] is public.
//  M3  Course dates mirror what the app does today and NEVER widen it: the current scheduler plans a day only when start <= day <= end. So end < start migrates to a
//      row with those dates (no occurrences, exactly as today) plus a REVIEW item. A start/end that is present but not a usable date (not a number, outside
//      2000-01-01..2100-12-31) HOLDS the rows: they are returned in [held], [rows] stays empty, no reminder is activated until the person confirms, and a REVIEW item
//      explains. Nothing is ever extended or defaulted to "ongoing" silently.
//  M4  Anything not understood is reported in [review] and never silently dropped: unreadable fragments of the times text, taken markers that are not dose slots,
//      invalid stock.
data class ReviewItem(val field: String, val reason: String)
data class Migrated(
    val rows: List<RowVersion>,                 // active rows (reminders may be planned from these)
    val held: List<RowVersion>,                 // rows withheld until the person confirms (M3)
    val inventory: InvState?,                   // null only when there is no readable time of day at all
    val taken: Set<String>,                     // occurrence ids
    val doseText: String,
    val review: List<ReviewItem>,
) { val needsReview: Boolean get() = review.isNotEmpty() }

object LegacyMigration {
    const val UNIT = "dose"
    private val SLOT = Regex("^(\\d{8})_(\\d{2})(\\d{2})$")
    private val MIN_DATE = LocalDate.of(2000, 1, 1); private val MAX_DATE = LocalDate.of(2100, 12, 31)

    fun rowIdFor(t: LocalTime) = "t%02d%02d".format(t.hour, t.minute)
    /** M2: explicit, total mapping of a legacy dose slot to the stable occurrence id; null if the text is not a dose slot. */
    fun slotToOccurrence(slot: String): String? {
        val m = SLOT.matchEntire(slot) ?: return null
        val h = m.groupValues[2].toInt(); val mi = m.groupValues[3].toInt()
        if (h !in 0..23 || mi !in 0..59) return null
        return runCatching { LocalDate.parse(m.groupValues[1].let { "${it.substring(0, 4)}-${it.substring(4, 6)}-${it.substring(6, 8)}" }) }.getOrNull()?.let { "${m.groupValues[1]}/t${m.groupValues[2]}${m.groupValues[3]}" }
    }

    /** Same reading as ui/common/parseTimes; [unread] collects fragments that were not understood. */
    fun parseTimes(text: String, unread: MutableList<String>? = null): List<LocalTime> {
        val out = ArrayList<LocalTime>()
        for (raw in text.split(",", ";", "/", "\n")) {
            val t = raw.trim().lowercase(Locale.US)
            if (t.isEmpty()) continue
            val pm = t.endsWith("pm") || t.endsWith("p.m.")
            val am = t.endsWith("am") || t.endsWith("a.m.")
            val digits = t.replace(Regex("[^0-9:.]"), "").replace('.', ':')
            val parts = digits.split(":").filter { it.isNotEmpty() }
            val h0 = parts.getOrNull(0)?.toIntOrNull()
            val m = parts.getOrNull(1)?.toIntOrNull() ?: 0
            if (h0 == null) { unread?.add(raw.trim()); continue }
            var h = h0
            if (pm && h < 12) h += 12
            if (am && h == 12) h = 0
            if (h in 0..23 && m in 0..59) out.add(LocalTime.of(h, m)) else unread?.add(raw.trim())
        }
        return out.distinct()
    }

    private fun stockOf(v: Any?): BigDecimal? {
        val d = when (v) {
            is Int, is Long -> BigDecimal(v.toString())
            is Double -> if (v.isFinite()) BigDecimal(v.toString()) else return null
            is Float -> if (v.isFinite()) BigDecimal(v.toString()) else return null
            is String -> Qty.parse(v, allowZero = true) ?: return null
            else -> return null
        }
        if (d.signum() < 0) return null
        val r = d.setScale(6, java.math.RoundingMode.HALF_UP).stripTrailingZeros()
        return if (r.precision() - r.scale() > 12) null else r
    }

    /** null = field absent; Pair(date,null) = usable; Pair(null,reason) = present but not usable. */
    private fun dateOf(doc: Map<String, Any?>, key: String, zone: ZoneId): Pair<LocalDate?, String?>? {
        if (!doc.containsKey(key) || doc[key] == null) return null
        val n = doc[key] as? Number ?: return null to "$key is not a number"
        val d = n.toDouble()
        if (!d.isFinite()) return null to "$key is not a finite number"
        val date = runCatching { Instant.ofEpochMilli(n.toLong()).atZone(zone).toLocalDate() }.getOrNull() ?: return null to "$key is out of range"
        if (date.isBefore(MIN_DATE) || date.isAfter(MAX_DATE)) return null to "$key ($date) is outside 2000..2100"
        return date to null
    }

    fun migrate(doc: Map<String, Any?>, zone: ZoneId): Migrated {
        val review = ArrayList<ReviewItem>()
        val unread = ArrayList<String>()
        val times = parseTimes((doc["times"] as? String).orEmpty(), unread)
        if (doc["times"] != null && doc["times"] !is String) review.add(ReviewItem("times", "times is not text: no reminders can be planned"))
        if (unread.isNotEmpty()) review.add(ReviewItem("times", "not understood and not scheduled: " + unread.joinToString(", ")))
        if (times.isEmpty()) review.add(ReviewItem("times", "no readable time of day: the medicine stays listed but nothing is scheduled"))

        val s = dateOf(doc, "startMillis", zone); val e = dateOf(doc, "endMillis", zone)
        var hold = false
        s?.second?.let { review.add(ReviewItem("startMillis", "$it: rows are held, no reminder is activated until you confirm the course dates")); hold = true }
        e?.second?.let { review.add(ReviewItem("endMillis", "$it: rows are held, no reminder is activated until you confirm the course dates")); hold = true }
        val start = s?.first; val end = e?.first
        if (start != null && end != null && end.isBefore(start)) review.add(ReviewItem("endMillis", "course end ($end) is before course start ($start): no doses are scheduled, as in the current app; please correct the dates"))

        val food = (doc["food"] as? String).orEmpty()
        val built = times.map { t -> RowVersion(rowIdFor(t), LocalDate.of(1970, 1, 1), t, BigDecimal.ONE, UNIT, food, Recurrence.Daily, start, end) }.sortedBy { it.time }

        val takenMap = (doc["taken"] as? Map<*, *>).orEmpty()
        val taken = LinkedHashMap<String, String>()          // occurrence -> legacy slot
        var bad = 0
        for ((k, v) in takenMap) { val occ = (k as? String)?.let { slotToOccurrence(it) }; if (occ == null) bad++ else if (v == true) taken[occ] = k as String }
        if (bad > 0) review.add(ReviewItem("taken", "$bad marker(s) are not dose slots and were left untouched in the document"))

        val stockRaw = doc["stock"]; val stock = stockOf(stockRaw)
        if (stockRaw != null && stock == null) review.add(ReviewItem("stock", "not a valid non-negative number: kept as unknown (not 0)"))
        val used = (doc["stockUsed"] as? Map<*, *>).orEmpty()
        val inv = if (times.isEmpty() && taken.isEmpty()) null else run {
            val base = InventoryEngine.initial(UNIT, stock)
            val recs = taken.mapValues { (occ, slot) -> TakenRec("legacy:$slot", occ, BigDecimal.ONE, if (stock != null) BigDecimal.ONE else BigDecimal.ZERO, restorable = stock != null && used[slot] != false) }
            base.copy(taken = recs)
        }
        return Migrated(if (hold) emptyList() else built, if (hold) built else emptyList(), inv, taken.keys, (doc["dose"] as? String).orEmpty(), review)
    }
}
