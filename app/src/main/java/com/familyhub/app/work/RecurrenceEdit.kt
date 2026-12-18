package com.familyhub.app.work

import java.util.Locale

/**
 * Editing or deleting ONE occurrence, this and the following occurrences, or the whole series of a repeating reminder or
 * event (roadmap 2.7/A09), as pure rules without Android or Firestore so they are unit-tested.
 *
 * Stored shape (all fields are additive and optional, so existing records keep working unchanged):
 *  - `exceptions.<yyyyMMdd>`: a map of changed fields for that one day, or `{deleted: true}` to skip it.
 *  - `repeatUntil`: millis of the last day the series still occurs on (set when a series is cut short).
 *  - `seriesId`: the id of the series a split-off series came from.
 * The series keeps its id and its history (`lastDoneSlot`, `taken`, `done...`); "this and following" ends the old series the
 * day before and creates a new one whose id is derived from the old id and the day, so repeating the same edit (a retry)
 * writes the same record and never adds a second one. Nothing is ever hard-deleted: deleting a series is a soft delete.
 */
object RecurrenceEdit {
    enum class Scope { THIS, THIS_AND_FOLLOWING, SERIES }

    /** One write: [id] null means the series itself; [create] true means a new record under [newId]. */
    data class Write(val id: String, val create: Boolean, val fields: Map<String, Any?>)

    /** A day, resolved for display or scheduling: the series fields with that day's exception applied. */
    data class Day(val dayMillis: Long, val key: String, val fields: Map<String, Any?>, val deleted: Boolean)

    private const val EX = "exceptions"
    private fun s(m: Map<String, Any?>, k: String) = (m[k] as? String).orEmpty()
    private fun l(m: Map<String, Any?>, k: String) = (m[k] as? Number)?.toLong()

    @Suppress("UNCHECKED_CAST")
    private fun exceptions(series: Map<String, Any?>): Map<String, Map<String, Any?>> =
        ((series[EX] as? Map<String, Any?>).orEmpty()).mapNotNull { (k, v) -> (v as? Map<String, Any?>)?.let { k to it } }.toMap()

    /** Id of the series created by "this and following" from [seriesId] at [dayKey]: the same every time, so Retry cannot duplicate. */
    fun splitId(seriesId: String, dayKey: String): String = seriesId + "_f" + dayKey

    /** Series start day; the repeat days are counted from here by [ReminderRules.nextOccurrence]. */
    private fun start(series: Map<String, Any?>): Long? = l(series, "dateMillis") ?: l(series, "date")

    /**
     * The occurrence days of [series] between [from] and [to] (inclusive days), each with its exception applied, in order.
     * Days cut off by `repeatUntil` are not listed. Deleted days are listed with `deleted = true` so history can show them.
     */
    fun days(series: Map<String, Any?>, from: Long, to: Long, limit: Int = 400): List<Day> {
        val first = start(series) ?: return emptyList()
        if (series["isDeleted"] == true) return emptyList()
        val repeat = s(series, "recurrence").ifBlank { s(series, "repeat") }
        val every = (l(series, "everyDays") ?: 0L).toInt()
        val until = l(series, "repeatUntil")?.let { ReminderRules.startOfDay(it) }
        val ex = exceptions(series)
        val out = ArrayList<Day>()
        var cursor = ReminderRules.startOfDay(from)
        val end = ReminderRules.startOfDay(to)
        var guard = 0
        while (guard++ < limit * 4 && out.size < limit) {
            val d = ReminderRules.startOfDay(ReminderRules.nextOccurrence(first, repeat, cursor, every))
            if (d > end) break
            if (until != null && d > until) break
            if (d >= ReminderRules.startOfDay(first)) {
                val key = ReminderRules.dayKey(d)
                val e = ex[key]
                val deleted = e?.get("deleted") == true
                out.add(Day(d, key, if (e == null || deleted) series else series + e, deleted))
            }
            if (repeat.isBlank() || repeat.equals("none", true)) break
            // 30 h always lands on the next calendar day, even across a 23 h or 25 h clock-change day.
            cursor = ReminderRules.startOfDay(d + 30 * 60 * 60_000L)
        }
        return out
    }

    /**
     * The notifications a series needs between [now] and [horizon], like [ReminderRules.occurrences] but honouring
     * `repeatUntil` and per-day exceptions (a changed time, a skipped day). [doneSlot] is an occurrence already marked done.
     * This is the one function the scheduler needs to call to support edit scopes; it changes no other behaviour.
     */
    fun upcoming(series: Map<String, Any?>, early: Int, doneSlot: String, now: Long, horizon: Long, limit: Int = 8): List<ReminderRules.Occurrence> {
        val out = ArrayList<ReminderRules.Occurrence>()
        val dayList = days(series, ReminderRules.startOfDay(now), ReminderRules.startOfDay(horizon) + 24 * 60 * 60_000L, 400)
        for (d in dayList) {
            if (d.deleted) continue
            val time = (d.fields["time"] as? String).orEmpty()
            val (h, m) = ReminderRules.parseTime(time) ?: (ReminderRules.ALL_DAY_HOUR to 0)
            val at = ReminderRules.atTime(d.dayMillis, h, m)
            val slot = d.key + "_" + String.format(Locale.US, "%02d%02d", h, m)
            if (slot == doneSlot) continue
            if (at in (now + 1)..horizon) out.add(ReminderRules.Occurrence(at, slot, false))
            if (early > 0) {
                val e = at - early * 60_000L
                if (e in (now + 1)..horizon) out.add(ReminderRules.Occurrence(e, slot, true))
            }
            if (out.size >= limit) break
        }
        return out.sortedBy { it.at }
    }

    /** Does the series actually occur on [day] (not cut off, not skipped)? */
    fun occursOn(series: Map<String, Any?>, day: Long): Boolean =
        days(series, day, day, 2).any { it.key == ReminderRules.dayKey(day) && !it.deleted }

    /**
     * What to write. [changes] are the fields the person edited (empty with [delete] = true for a deletion); [day] is the
     * occurrence they opened. A day on which the series does not occur is refused so a stale screen cannot invent one.
     */
    fun plan(series: Map<String, Any?>, id: String, day: Long, scope: Scope, changes: Map<String, Any?>, delete: Boolean, now: Long): List<Write> {
        require(id.isNotBlank()) { "The series has no id." }
        val d0 = ReminderRules.startOfDay(day)
        val key = ReminderRules.dayKey(d0)
        val repeating = (s(series, "recurrence").ifBlank { s(series, "repeat") }).let { it.isNotBlank() && !it.equals("none", true) }
        // A one-time item has only one occurrence: every scope means the whole item.
        val scopeNow = if (!repeating) Scope.SERIES else scope
        if (repeating && !occursOn(series, d0)) throw IllegalStateException("This repeat is not on that day any more.")
        return when (scopeNow) {
            Scope.SERIES ->
                listOf(Write(id, false, if (delete) mapOf("isDeleted" to true, "updatedAt" to now) else changes + ("updatedAt" to now)))
            Scope.THIS ->
                listOf(Write(id, false, mapOf("$EX.$key" to (if (delete) mapOf("deleted" to true) else changes), "updatedAt" to now)))
            Scope.THIS_AND_FOLLOWING -> {
                val oldEnd = mapOf("repeatUntil" to ReminderRules.startOfDay(d0 - 12 * 60 * 60_000L), "updatedAt" to now)
                if (delete) listOf(Write(id, false, oldEnd))
                else {
                    // History (done/taken markers) stays on the old series; later exceptions move to the new one.
                    val carried = exceptions(series).filterKeys { it >= key }
                    val base = series.filterKeys { it !in setOf("id", EX, "repeatUntil", "lastDoneSlot", "done", "doneAtMillis", "taken", "stockUsed", "isDeleted") }
                    val fresh = base + changes + mapOf("dateMillis" to d0, "seriesId" to (s(series, "seriesId").ifBlank { id }), "updatedAt" to now, "createdAt" to now) +
                        (if (carried.isEmpty()) emptyMap() else mapOf(EX to carried))
                    listOf(Write(id, false, oldEnd), Write(splitId(id, key), true, fresh))
                }
            }
        }
    }

    /** Applies [writes] to an in-memory list of records (dotted `exceptions.<day>` paths included): the same effect as the database, for tests and previews. */
    fun apply(records: Map<String, Map<String, Any?>>, writes: List<Write>): Map<String, Map<String, Any?>> {
        val out = records.toMutableMap()
        for (w in writes) {
            val cur = if (w.create) out[w.id].orEmpty() else out[w.id] ?: continue
            val m = cur.toMutableMap()
            for ((k, v) in w.fields) {
                if (k.startsWith("$EX.")) {
                    @Suppress("UNCHECKED_CAST") val ex = ((m[EX] as? Map<String, Any?>).orEmpty()).toMutableMap()
                    ex[k.removePrefix("$EX.")] = v
                    m[EX] = ex
                } else m[k] = v
            }
            out[w.id] = m
        }
        return out
    }
}
