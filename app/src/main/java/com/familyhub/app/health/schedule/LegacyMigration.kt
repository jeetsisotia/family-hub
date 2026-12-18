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
// stockUsed.<slot>) into the new schedule rows + inventory state. PURE: it reads a map and returns data; it never writes, so running it twice (or on every
// start) is harmless and the old document stays authoritative until the release owner decides on a write-back. The old fields are never deleted or rewritten.
//
// Legacy semantics preserved on purpose:
//  - one unit per dose (the current app does not read the free-text dose), so every row gets quantity 1 and unit "dose"; the text stays in [Migrated.doseText];
//    it is NEVER parsed into a quantity or unit (no dose is inferred);
//  - the times text is read exactly as the app's parseTimes does (separators , ; / newline; am/pm; '.' as ':'), duplicates removed;
//  - slots are the same "yyyyMMdd_HHmm" keys, so every existing `taken.<slot>` and `stockUsed.<slot>` entry stays valid;
//  - the legacy app judged past days with the CURRENT times; the migrated rows start at the course start (or the epoch if unknown) so past days read the same
//    until the person edits the schedule, after which history is frozen by versions (the intended fix of H11);
//  - stock stays a decimal; a missing/invalid stock stays UNKNOWN (null), never 0.
data class Migrated(
    val rows: List<RowVersion>, val inventory: InvState?, val taken: Set<String>, val doseText: String, val warnings: List<String>,
)

object LegacyMigration {
    const val UNIT = "dose"
    private val SLOT = Regex("^\\d{8}_\\d{4}$")

    /** Same reading as ui/common/parseTimes. */
    fun parseTimes(text: String): List<LocalTime> {
        val out = ArrayList<LocalTime>()
        for (raw in text.split(",", ";", "/", "\n")) {
            val t = raw.trim().lowercase(Locale.US)
            if (t.isEmpty()) continue
            val pm = t.endsWith("pm") || t.endsWith("p.m.")
            val am = t.endsWith("am") || t.endsWith("a.m.")
            val digits = t.replace(Regex("[^0-9:.]"), "").replace('.', ':')
            val parts = digits.split(":").filter { it.isNotEmpty() }
            val h0 = parts.getOrNull(0)?.toIntOrNull() ?: continue
            val m = parts.getOrNull(1)?.toIntOrNull() ?: 0
            var h = h0
            if (pm && h < 12) h += 12
            if (am && h == 12) h = 0
            if (h in 0..23 && m in 0..59) out.add(LocalTime.of(h, m))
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

    fun migrate(doc: Map<String, Any?>, zone: ZoneId): Migrated {
        val warnings = ArrayList<String>()
        val times = parseTimes((doc["times"] as? String).orEmpty())
        if (times.isEmpty()) warnings.add("no readable time of day: no schedule rows (the medicine stays listed, never scheduled)")
        val start = (doc["startMillis"] as? Number)?.toLong()?.let { Instant.ofEpochMilli(it).atZone(zone).toLocalDate() }
        val end = (doc["endMillis"] as? Number)?.toLong()?.let { Instant.ofEpochMilli(it).atZone(zone).toLocalDate() }
        if (start != null && end != null && end.isBefore(start)) warnings.add("course end is before course start: treated as ongoing from the start, please review")
        val food = (doc["food"] as? String).orEmpty()
        val rows = times.map { t ->
            RowVersion("t%02d%02d".format(t.hour, t.minute), LocalDate.of(1970, 1, 1), t, BigDecimal.ONE, UNIT, food, Recurrence.Daily, start,
                end?.takeUnless { start != null && it.isBefore(start) })
        }.sortedBy { it.time }
        val takenMap = (doc["taken"] as? Map<*, *>).orEmpty()
        val taken = takenMap.filter { it.value == true }.keys.filterIsInstance<String>().filter { SLOT.matches(it) }.toSet()
        val bad = takenMap.keys.count { it !is String || !SLOT.matches(it) }
        if (bad > 0) warnings.add("$bad taken marker(s) are not dose slots and were ignored (left untouched in the document)")
        val stockRaw = doc["stock"]
        val stock = stockOf(stockRaw)
        if (stockRaw != null && stock == null) warnings.add("stock is not a valid non-negative number: kept as unknown, not 0")
        val used = (doc["stockUsed"] as? Map<*, *>).orEmpty()
        val inv = stock?.let { s ->
            val recs = taken.associateWith { slot -> TakenRec(BigDecimal.ONE, BigDecimal.ONE, restorable = used[slot] != false) }
            InventoryEngine.initial(UNIT, s).copy(taken = recs)
        }
        return Migrated(rows, inv, taken, (doc["dose"] as? String).orEmpty(), warnings)
    }
}
