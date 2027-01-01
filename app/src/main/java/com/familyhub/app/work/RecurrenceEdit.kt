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
 * writes the same record and never adds a second one. Phones with an older app version do not know these fields: they still ring on a
 * skipped day. Nothing is ever hard-deleted: deleting a series is a soft delete.
 */
object RecurrenceEdit {
    enum class Scope { THIS, THIS_AND_FOLLOWING, SERIES }

    /** One write: [id] null means the series itself; [create] true means a new record under [newId]. */
    data class Write(val id: String, val create: Boolean, val fields: Map<String, Any?>)

    /** A day, resolved for display or scheduling: the series fields with that day's exception applied. */
    data class Day(val dayMillis: Long, val key: String, val fields: Map<String, Any?>, val deleted: Boolean)

    private const val EX = "exceptions"
    /** What belongs to the old series alone: its history, its end and its bookkeeping. */
    private val NOT_CARRIED = setOf("id", EX, "repeatUntil", "lastDoneSlot", "done", "doneAtMillis", "completedAt", "completedByUid", "completedByName",
        "taken", "stockUsed", "isDeleted", "deletedAt", "deletedByUid", "archived", "snoozedUntil", "snoozedUntilMillis")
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
        val out = ArrayList<Day>()
        val end = ReminderRules.startOfDay(to)
        walk(series, from) { if (it.dayMillis > end || out.size >= limit) false else { out.add(it); true } }
        return out
    }

    private fun rule(series: Map<String, Any?>) = s(series, "recurrence").ifBlank { s(series, "repeat") }.trim()

    /** Only a repeat the date rules know. "Once" (written by older assistants) and unknown words are one-time. */
    fun repeats(series: Map<String, Any?>): Boolean = rule(series).uppercase(Locale.US) in
        setOf("DAILY", "WEEKLY", "MONTHLY", "QUARTERLY", "YEARLY", "EVERY FEW DAYS", "CUSTOM")

    /** Occurrence days from the day of [from] on, in order, until [use] says stop or the series ends. */
    private fun walk(series: Map<String, Any?>, from: Long, use: (Day) -> Boolean) {
        val first = start(series) ?: return
        if (series["isDeleted"] == true) return
        val again = repeats(series)
        val every = (l(series, "everyDays") ?: 0L).toInt()
        val until = l(series, "repeatUntil")?.let { ReminderRules.startOfDay(it) }
        val ex = exceptions(series)
        var cursor = ReminderRules.startOfDay(from)
        for (guard in 0 until 2_000) {
            val d = ReminderRules.startOfDay(ReminderRules.nextOccurrence(first, if (again) rule(series) else "", cursor, every))
            if (d < cursor || until != null && again && d > until) return
            val key = ReminderRules.dayKey(d)
            val e = ex[key]
            val deleted = e?.get("deleted") == true
            if (!use(Day(d, key, if (e == null || deleted) series else series + e, deleted)) || !again) return
            // 30 h always lands on the next calendar day, even across a 23 h or 25 h clock-change day.
            cursor = ReminderRules.startOfDay(d + 30 * 60 * 60_000L)
        }
    }

    /**
     * The day that lists show and a tick finishes: the first one from today on that is neither skipped nor already done. A one-time
     * item is its own day, also when it has passed. Null when a repeating series has no day left.
     */
    fun next(series: Map<String, Any?>, now: Long): Day? {
        if (!repeats(series)) return start(series)?.let { t -> ReminderRules.startOfDay(t).let { Day(it, ReminderRules.dayKey(it), series, false) } }
        val doneKey = s(series, "lastDoneSlot").take(8)
        var found: Day? = null
        walk(series, now) { day -> if (!day.deleted && day.key > doneKey) { found = day; false } else true }
        return found
    }

    /** What marks one day of a series as done, the same as "Done" on its notification. */
    fun doneSlot(day: Day): String {
        val (h, m) = ReminderRules.parseTime((day.fields["time"] as? String).orEmpty()) ?: (ReminderRules.ALL_DAY_HOUR to 0)
        return day.key + "_" + String.format(Locale.US, "%02d%02d", h, m)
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
            val (h, m) = ReminderRules.parseTime((d.fields["time"] as? String).orEmpty()) ?: (ReminderRules.ALL_DAY_HOUR to 0)
            val at = ReminderRules.atTime(d.dayMillis, h, m)
            val slot = doneSlot(d)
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
        val repeating = repeats(series)
        // A one-time item has only one occurrence: every scope means the whole item. So does "from the first day on".
        val first = start(series)?.let { ReminderRules.startOfDay(it) }
        val scopeNow = if (!repeating || scope == Scope.THIS_AND_FOLLOWING && first != null && d0 <= first) Scope.SERIES else scope
        if (repeating && !occursOn(series, d0)) throw IllegalStateException("This repeat is not on that day any more.")
        // A day that had its own change takes the newer one: what is changed now no longer counts as that day's exception.
        val own = exceptions(series)[key]?.minus(changes.keys)
        return when (scopeNow) {
            Scope.SERIES ->
                listOf(Write(id, false, if (delete) mapOf("isDeleted" to true, "updatedAt" to now)
                    else changes + ("updatedAt" to now) + (if (own == null || scope == Scope.SERIES) emptyMap() else mapOf("$EX.$key" to own))))
            Scope.THIS ->
                listOf(Write(id, false, mapOf("$EX.$key" to (if (delete) mapOf("deleted" to true) else changes), "updatedAt" to now)))
            Scope.THIS_AND_FOLLOWING -> {
                val oldEnd = mapOf("repeatUntil" to ReminderRules.startOfDay(d0 - 12 * 60 * 60_000L), "updatedAt" to now)
                if (delete) listOf(Write(id, false, oldEnd))
                else {
                    // History (done/taken markers) stays on the old series; later exceptions move to the new one.
                    val carried = exceptions(series).filterKeys { it >= key }.mapValues { (k, v) -> if (k == key) own.orEmpty() else v }
                    val base = series.filterKeys { it !in NOT_CARRIED && !it.startsWith("_") }
                    val fresh = base + changes + mapOf("dateMillis" to d0, "seriesId" to (s(series, "seriesId").ifBlank { id }), "updatedAt" to now, "createdAt" to now) +
                        (if (carried.isEmpty()) emptyMap() else mapOf(EX to carried))
                    listOf(Write(id, false, oldEnd), Write(splitId(id, key), true, fresh))
                }
            }
        }
    }

    /** Takes back a skip or a change of one day: that day is an ordinary day of the series again. */
    fun restore(id: String, dayKey: String, now: Long): Write = Write(id, false, mapOf("$EX.$dayKey" to emptyMap<String, Any?>(), "updatedAt" to now))

    /** The fields of one day: the series with that day's own time or text. */
    fun on(series: Map<String, Any?>, dayKey: String): Map<String, Any?> = series + exceptions(series)[dayKey].orEmpty()

    /** Was this day given its own time or text? */
    fun changed(series: Map<String, Any?>, dayKey: String): Boolean = exceptions(series)[dayKey].orEmpty().any { (k, v) -> k != "deleted" && v != series[k] }

    /** The day a repeating item was ticked for, when that is today or later ("" = none): only then its box is ticked and can be cleared. */
    fun doneFor(series: Map<String, Any?>, now: Long): String = s(series, "lastDoneSlot").take(8).takeIf { it >= ReminderRules.dayKey(now) }.orEmpty()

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
