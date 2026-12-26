package com.familyhub.app.health

import com.familyhub.app.health.inventory.Qty
import com.familyhub.app.health.schedule.CourseDay
import com.familyhub.app.health.schedule.LegacyMigration
import com.familyhub.app.health.schedule.Recurrence
import com.familyhub.app.health.schedule.RowVersion
import java.math.BigDecimal
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/**
 * The medicine as the person entered it, read from the saved record (pure Kotlin, no Android or database code).
 * Several times a day, each with its own quantity and before/after-food instruction; one unit; a repeat pattern; a status.
 * Nothing here infers, recommends or changes a dose: it only reads back what was entered, and anything it cannot read
 * is reported, never guessed. The older single "dose" text, "times" text and "food" choice keep working unchanged.
 *
 * Storage (all optional, old records have none of them):
 *  times      "08:00, 14:00, 20:00"   one text, the same field as before (canonical, sorted)
 *  doseQty    "1, 0.5, 2"             quantity for each time, in the same order as the sorted times
 *  doseFood   "Before food, , After food"  instruction per time ("" = none), same order
 *  unit       one of [UNITS] or a custom label; never converted to another unit
 *  frequency  one of [FREQUENCIES]; absent = Every day
 *  status     one of [STATUSES]; absent = Active
 */
object MedicineModel {
    val UNITS = listOf("tablet", "capsule", "mL", "L", "mg", "g", "drop", "puff", "injection", "application", "patch", "sachet", "dose")
    val FREQUENCIES = listOf("Every day", "Every other day", "Weekdays (Mon–Fri)", "Weekends", "Once a week", "As needed")
    val STATUSES = listOf("Active", "Paused", "Discontinued", "Archived")
    val FOODS = listOf("", "Before food", "After food", "With food")
    const val AS_NEEDED = "As needed"

    /** One scheduled time with what to take then. [qty] null = not entered (the app then assumes 1 and says so). */
    data class Row(val time: LocalTime, val qty: BigDecimal?, val food: String) {
        val rowId: String get() = LegacyMigration.rowIdFor(time)
        val effectiveQty: BigDecimal get() = qty ?: BigDecimal.ONE
    }

    /** True when changing between these two units needs no new count (same unit, or a fixed ratio such as L and mL, g and mg). */
    fun convertible(from: String, to: String) = com.familyhub.app.health.inventory.Units.compatible(from, to)

    /** An amount typed as text, expressed in another unit exactly ("0.5" L to "500" mL). Null when it is not a plain number or the units have no fixed ratio. */
    fun convertAmount(text: String, from: String, to: String): String? {
        val v = Qty.parse(text, allowZero = true) ?: return null
        return com.familyhub.app.health.inventory.Units.convert(v, from, to)?.let { Qty.text(it) }
    }

    /** A per-time quantity list ("10, 5, 10") converted unit to unit; blanks stay blank, anything unreadable stays as typed. Null when the units cannot be converted. */
    fun convertAmounts(list: String, from: String, to: String): String? {
        if (!convertible(from, to)) return null
        if (list.isBlank()) return list
        return list.split(",").joinToString(", ") { part -> part.trim().let { if (it.isEmpty()) "" else convertAmount(it, from, to) ?: it } }
    }

    fun unit(doc: Map<String, Any?>): String = (doc["unit"] as? String)?.trim()?.takeIf { it.isNotEmpty() } ?: LegacyMigration.UNIT

    fun status(doc: Map<String, Any?>): String =
        STATUSES.firstOrNull { it.equals((doc["status"] as? String)?.trim(), true) } ?: "Active"

    /** Paused, discontinued and archived medicines stop reminders and forecasts but keep every record. */
    fun isActive(doc: Map<String, Any?>) = status(doc) == "Active"

    fun frequency(doc: Map<String, Any?>): String =
        FREQUENCIES.firstOrNull { it.equals((doc["frequency"] as? String)?.trim(), true) } ?: "Every day"

    fun isAsNeeded(doc: Map<String, Any?>) = frequency(doc) == AS_NEEDED

    private fun list(text: Any?): List<String> = (text as? String).orEmpty().split(",").map { it.trim() }

    /** The scheduled rows, sorted by time. Quantities and food are matched to the sorted times only when the counts agree. */
    fun rows(doc: Map<String, Any?>): List<Row> {
        val times = TimeText.activeTimes((doc["times"] as? String).orEmpty()).distinct().sortedWith(compareBy({ it.first }, { it.second }))
        val qty = list(doc["doseQty"]).takeIf { (doc["doseQty"] as? String).orEmpty().isNotBlank() }
        val foods = (doc["doseFood"] as? String)?.split(",")?.map { it.trim() }
        val legacyFood = (doc["food"] as? String).orEmpty().trim().let { if (it.equals("Any time", true)) "" else it }
        val qtyOk = qty != null && qty.size == times.size
        val foodOk = foods != null && foods.size == times.size
        return times.mapIndexed { i, (h, m) ->
            Row(LocalTime.of(h, m), if (qtyOk) Qty.parse(qty!![i]) else null, if (foodOk) foods!![i] else legacyFood)
        }
    }

    /** Text for the stored fields from rows (sorted by time, same length). */
    fun write(rows: List<Row>): Map<String, String> {
        val s = rows.sortedBy { it.time }
        val anyQty = s.any { it.qty != null }
        return mapOf(
            "times" to s.joinToString(", ") { TimeText.format(it.time.hour, it.time.minute) },
            "doseQty" to if (anyQty) s.joinToString(", ") { it.qty?.let { q -> Qty.text(q) } ?: "1" } else "",
            "doseFood" to if (s.any { it.food.isNotBlank() }) s.joinToString(", ") { it.food } else ""
        )
    }

    /** What is wrong with the entered rows, or null. Used by the form before saving. */
    fun problem(times: String, qty: String, food: String, frequency: String, startMillis: Long?): String? {
        val parsed = TimeText.parse(times)
        val asNeeded = frequency == AS_NEEDED
        if (parsed.times.isEmpty() && !asNeeded) return "Add at least one time of day, or choose \"As needed\"."
        if (qty.isNotBlank()) {
            val q = qty.split(",").map { it.trim() }
            if (q.size != parsed.times.size) return "Each time needs its own quantity."
            val bad = q.indexOfFirst { Qty.parse(it) == null }
            if (bad >= 0) return "The quantity for ${TimeText.format(parsed.times[bad].first, parsed.times[bad].second)} must be a number above zero (up to 6 decimals)."
        }
        if (food.isNotBlank() && food.split(",").size != parsed.times.size) return "Each time needs its own food instruction."
        if ((frequency == "Every other day" || frequency == "Once a week") && startMillis == null) return "Pick the start date: \"$frequency\" counts from it."
        return null
    }

    private fun recurrence(doc: Map<String, Any?>, zone: ZoneId): Recurrence {
        val start = (doc["startMillis"] as? Number)?.toLong()?.let { CourseDay.of(it, zone) }
        return when (frequency(doc)) {
            "Every other day" -> Recurrence.EveryNDays(2, start ?: LocalDate.of(1970, 1, 5))
            "Weekdays (Mon–Fri)" -> Recurrence.Weekdays(setOf(DayOfWeek.MONDAY, DayOfWeek.TUESDAY, DayOfWeek.WEDNESDAY, DayOfWeek.THURSDAY, DayOfWeek.FRIDAY))
            "Weekends" -> Recurrence.Weekdays(setOf(DayOfWeek.SATURDAY, DayOfWeek.SUNDAY))
            "Once a week" -> Recurrence.Weekdays(setOf((start ?: LocalDate.of(1970, 1, 5)).dayOfWeek))
            else -> Recurrence.Daily
        }
    }

    /**
     * The schedule as the schedule engine reads it. A non-active medicine, or one with no readable time, has no rows:
     * no reminders and no forecast. As-needed medicines have no scheduled rows either (they are never forecast).
     */
    fun versions(doc: Map<String, Any?>, zone: ZoneId): List<RowVersion> {
        if (!isActive(doc) || isAsNeeded(doc)) return emptyList()
        val start = (doc["startMillis"] as? Number)?.toLong()?.let { CourseDay.of(it, zone) }
        val end = (doc["endMillis"] as? Number)?.toLong()?.let { CourseDay.of(it, zone) }
        if (start != null && end != null && end.isBefore(start)) return emptyList()
        val rec = recurrence(doc, zone); val unit = unit(doc)
        return rows(doc).map { RowVersion(it.rowId, LocalDate.of(1970, 1, 1), it.time, it.effectiveQty, unit, it.food, rec, start, end) }
    }

    // ---- schedule history (H11b/H11c): earlier days are judged by the schedule that was in force on them ----

    /** Map of "yyyy-MM-dd" (effective from that day) to a full snapshot of the schedule fields; "0000-00-00" holds the schedule before the first recorded change. */
    const val HISTORY = "scheduleHistory"
    private const val BASE_KEY = "0000-00-00"

    /** The fields that make up a schedule, always all present (so a later snapshot can never inherit a stale key through a merge save). */
    fun snapshot(doc: Map<String, Any?>): Map<String, Any?> = mapOf(
        "times" to ((doc["times"] as? String).orEmpty()),
        "doseQty" to ((doc["doseQty"] as? String).orEmpty()),
        "doseFood" to ((doc["doseFood"] as? String).orEmpty()),
        "food" to ((doc["food"] as? String).orEmpty()),
        "frequency" to frequency(doc),
        "status" to status(doc),
        "startMillis" to ((doc["startMillis"] as? Number)?.toLong() ?: -1L),
        "endMillis" to ((doc["endMillis"] as? Number)?.toLong() ?: -1L),
        "unit" to unit(doc)
    )

    fun scheduleChanged(old: Map<String, Any?>, new: Map<String, Any?>): Boolean =
        rows(old) != rows(new) || frequency(old) != frequency(new) || status(old) != status(new) ||
            unit(old) != unit(new) ||
            (old["startMillis"] as? Number)?.toLong() != (new["startMillis"] as? Number)?.toLong() ||
            (old["endMillis"] as? Number)?.toLong() != (new["endMillis"] as? Number)?.toLong()

    /**
     * The history to save when a schedule changes on [today]: everything already recorded, the schedule as it was (once, when nothing
     * is recorded yet and no older cut-off exists), and the new schedule effective from today. Earlier days keep their own entry.
     */
    fun historyAfterChange(old: Map<String, Any?>, new: Map<String, Any?>, today: LocalDate): Map<String, Any?> {
        val out = LinkedHashMap<String, Any?>()
        (old[HISTORY] as? Map<*, *>)?.forEach { (k, v) ->
            if (k is String && v is Map<*, *>) {
                // Earlier app versions omitted end and unit. Keep the interpretation as it was immediately
                // before this edit; the original historical values cannot be reconstructed from that data.
                val prior = v.entries.filter { it.key is String }.associate { it.key as String to it.value }.toMutableMap()
                if (!prior.containsKey("endMillis")) prior["endMillis"] = (old["endMillis"] as? Number)?.toLong() ?: -1L
                if (!prior.containsKey("unit")) prior["unit"] = unit(old)
                out[k] = prior
            }
        }
        if (out.isEmpty() && old["scheduleFrom"] == null) out[BASE_KEY] = snapshot(old)
        out[today.toString()] = snapshot(new)
        return out
    }

    /**
     * The medicine as it was scheduled on [date]: the latest history entry on or before it. No history at all = the saved schedule
     * (older records, unchanged behaviour, except days before an old "scheduleFrom" cut-off). Null = the schedule on that day is unknown
     * (before the first recorded change of an older record), so no dose is counted for it: never guessed.
     */
    fun scheduleOn(doc: Map<String, Any?>, date: LocalDate, zone: ZoneId): Map<String, Any?>? {
        val h = (doc[HISTORY] as? Map<*, *>)?.entries?.mapNotNull { (k, v) -> if (k is String && v is Map<*, *>) k to v else null }.orEmpty()
        if (h.isEmpty()) {
            val from = (doc["scheduleFrom"] as? Number)?.toLong()?.let { Instant.ofEpochMilli(it).atZone(zone).toLocalDate() }
            return if (from != null && date.isBefore(from)) null else doc
        }
        val pick = h.filter { it.first <= date.toString() }.maxByOrNull { it.first }?.second ?: return null
        val out = HashMap<String, Any?>(doc)
        for ((k, v) in pick) if (k is String) out[k] = if ((k == "startMillis" || k == "endMillis") && (v as? Number)?.toLong() == -1L) null else v
        return out
    }

    /** The rows due on [date] by the schedule that was in force then. */
    fun dueOnThen(doc: Map<String, Any?>, zone: ZoneId, date: LocalDate): List<Row> = scheduleOn(doc, date, zone)?.let { dueOn(it, zone, date) }.orEmpty()

    /** Adherence uses the date-specific course, never the current course's bounds on every historical day.
     * Preserve the old no-start fallback: start at creation if known, otherwise count only from today.
     * The fallback is for reporting only; reminders still use [dueOn].
     */
    fun adherenceTimesOn(doc: Map<String, Any?>, zone: ZoneId, date: LocalDate, nowMs: Long): List<Pair<Int, Int>> {
        val then = scheduleOn(doc, date, zone) ?: return emptyList()
        // A picked start day is a calendar day; the time a record was made (or now) is a real moment.
        val start = (then["startMillis"] as? Number)?.toLong()?.let { CourseDay.of(it, zone) }
            ?: Instant.ofEpochMilli((doc["createdAtMillis"] as? Number)?.toLong() ?: nowMs).atZone(zone).toLocalDate()
        if (date.isBefore(start)) return emptyList()
        return dueOn(then, zone, date).map { it.time.hour to it.time.minute }
    }

    /** Is this row due on [date]? (Reminders, today's list and adherence all use this one answer.) */
    fun dueOn(doc: Map<String, Any?>, zone: ZoneId, date: LocalDate): List<Row> {
        val v = versions(doc, zone)
        if (v.isEmpty()) return emptyList()
        val due = com.familyhub.app.health.schedule.MedicineSchedule.occurrencesOn(v, date).map { it.rowId }.toSet()
        return rows(doc).filter { it.rowId in due }
    }

    /** True when the quantities were never entered, so the app is assuming one unit per dose. */
    fun assumesOneUnit(doc: Map<String, Any?>) = rows(doc).any { it.qty == null }

    /** What to tell the person about how long the stock lasts. [label] null = nothing worth saying. [urgent] = out of stock. */
    data class Supply(val label: String?, val urgent: Boolean)

    /**
     * Refill warning from the real schedule: each day's total quantity (H8b), the repeat pattern, the course end and today's
     * doses already taken or skipped. With no readable schedule it only says so when a plain count is nearly gone.
     * Estimates only ("about"), never a medical instruction.
     */
    fun supply(doc: Map<String, Any?>, zone: ZoneId, nowMs: Long): Supply {
        val stock = MedicineLedger.stockOf(doc) ?: return Supply(null, false)
        val end = (doc["endMillis"] as? Number)?.toLong()
        val today = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
        if (end != null && CourseDay.of(end, zone).isBefore(today)) return Supply(null, false)
        if (status(doc) != "Active") return Supply(null, false)
        val v = versions(doc, zone)
        if (v.isEmpty()) return if (stock <= 0.0) Supply("Out of stock", true) else if (stock <= 5 && !isAsNeeded(doc)) Supply("${stock.toInt()} left", false) else Supply(null, false)
        val resolved = HashSet<String>()
        for (key in listOf("taken", "skipped")) (doc[key] as? Map<*, *>)?.forEach { (k, d) ->
            if (d == true && k is String) LegacyMigration.slotToOccurrence(k)?.takeIf { it.startsWith(today.toString().replace("-", "")) }?.let { resolved.add(it) }
        }
        val f = com.familyhub.app.health.schedule.MedicineSchedule.forecast(v, BigDecimal(stock.toString()), unit(doc), today, resolved)
        return when {
            f.stockEnoughToFinish == true -> Supply(null, false)
            stock <= 0.0 -> Supply("Out of stock", true)
            f.firstShort == null -> Supply(null, false)
            f.fullyCoveredDays <= 0 -> Supply("Less than a day left", false)
            f.fullyCoveredDays <= 3 -> Supply(if (f.fullyCoveredDays == 1) "About 1 day left" else "About ${f.fullyCoveredDays} days left", false)
            else -> Supply(null, false)
        }
    }

    // ---- form helpers: the per-time quantity and food lists stay lined up with the times as they are added and removed ----

    private fun sortedTimes(text: String) = TimeText.parse(text).times.distinct().sortedWith(compareBy({ it.first }, { it.second }))
    private fun joinList(l: List<String>) = if (l.all { it.isBlank() }) "" else l.joinToString(", ")

    /** The quantity and food text for each time (blank where none was entered). Lists that do not match the times count as empty. */
    fun lineUp(times: String, qty: String, food: String): List<Pair<String, String>> {
        val n = sortedTimes(times).size
        val q = qty.split(",").map { it.trim() }.takeIf { qty.isNotBlank() && it.size == n } ?: List(n) { "" }
        val f = food.split(",").map { it.trim() }.takeIf { food.isNotBlank() && it.size == n } ?: List(n) { "" }
        return q.zip(f)
    }

    /** The three stored texts after the times change (a time added or removed): each time keeps its own quantity and food. */
    fun withTimes(oldTimes: String, qty: String, food: String, newTimes: String): Triple<String, String, String> {
        val old = sortedTimes(oldTimes).zip(lineUp(oldTimes, qty, food)).toMap()
        val now = sortedTimes(newTimes)
        val canon = TimeText.canonical(now)
        val keep = now.map { old[it] ?: ("" to "") }
        return Triple(canon, joinList(keep.map { it.first }), joinList(keep.map { it.second }))
    }

    /** Change one time's quantity or food (index in the sorted times). Returns the new quantity and food texts. */
    fun withRow(times: String, qty: String, food: String, index: Int, newQty: String? = null, newFood: String? = null): Pair<String, String> {
        val rows = lineUp(times, qty, food).toMutableList()
        if (index !in rows.indices) return qty to food
        rows[index] = (newQty ?: rows[index].first) to (newFood ?: rows[index].second)
        return joinList(rows.map { it.first }) to joinList(rows.map { it.second })
    }
}
