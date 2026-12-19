package com.familyhub.app.health

import java.util.Calendar
import java.util.TimeZone

/**
 * Personal records and progression from gym sets a person logged (`gymSets` on a workout record: exercise, weight, reps).
 * Pure Kotlin: no Android, no Firebase, no UI. Entered numbers only: it never suggests a weight, a target or a programme.
 *
 * Per exercise it reports:
 *  - heaviest set (greatest weight, ties by more reps, then the older one: the day the record was first set),
 *  - best set volume (weight x reps of one set),
 *  - best session volume (sum of weight x reps of that exercise in one workout),
 *  - best estimated one-rep max (Epley: weight x (1 + reps / 30); a single rep is the weight itself),
 *  - progression: one point per workout day (top weight, session volume), oldest first.
 *
 * A workout record is counted once however many copies of it are passed (same `id`: the copy with the latest `updatedAt`
 * wins). Deleted records, and sets that are not real numbers, are dropped; dropped sets are counted, never hidden.
 */
object WorkoutRecords {
    data class SetRef(val weight: Double, val reps: Int, val atMillis: Long, val recordId: String)

    data class Progress(val dayKey: Int, val atMillis: Long, val topWeight: Double, val volume: Double, val sets: Int)

    data class Exercise(
        val name: String,
        val heaviest: SetRef,
        val bestSetVolume: SetRef,
        val bestSessionVolume: Double,
        val bestSessionRecordId: String,
        val bestOneRepMax: Double,
        val progression: List<Progress>,
        val totalSets: Int,
        /** True when the newest workout containing this exercise set the heaviest weight (and it beat an earlier one). */
        val newHeaviestInLatestWorkout: Boolean
    )

    data class Result(val exercises: List<Exercise>, val workouts: Int, val skippedSets: Int)

    fun oneRepMax(weight: Double, reps: Int): Double = if (reps <= 1) weight else weight * (1 + reps / 30.0)

    fun dayKey(millis: Long, zone: TimeZone): Int {
        val c = Calendar.getInstance(zone).apply { timeInMillis = millis }
        return c.get(Calendar.YEAR) * 10000 + (c.get(Calendar.MONTH) + 1) * 100 + c.get(Calendar.DAY_OF_MONTH)
    }

    private fun sameRecordWins(a: Map<String, Any?>, b: Map<String, Any?>): Map<String, Any?> =
        if (((b["updatedAt"] as? Number)?.toLong() ?: 0L) > ((a["updatedAt"] as? Number)?.toLong() ?: 0L)) b else a

    private data class RawSet(val exercise: String, val weight: Double, val reps: Int)

    private fun rawSets(list: List<*>, bad: IntArray): List<RawSet> = list.mapNotNull { item ->
        val m = item as? Map<*, *>
        // "Bench Press" and "Bench  Press" are one exercise (WK-1): outer spaces trimmed, inner runs of spaces collapsed.
        val ex = (m?.get("exercise") as? String)?.trim().orEmpty().replace(Regex("\\s+"), " ")
        val w = (m?.get("weight") as? Number)?.toDouble()
        val repsD = (m?.get("reps") as? Number)?.toDouble()
        // Weight 0 is a bodyweight set and is kept; negative, infinite, NaN, fractional or zero reps are not real sets.
        if (m == null || ex.isEmpty() || w == null || repsD == null || !w.isFinite() || w < 0.0 || !repsD.isFinite() ||
            repsD < 1.0 || repsD != Math.floor(repsD) || repsD > 1000.0 || w > 100_000.0) { bad[0]++; null }
        else RawSet(ex, w, repsD.toInt())
    }

    fun compute(records: List<Map<String, Any?>>, zone: TimeZone = TimeZone.getDefault(),
                include: (Map<String, Any?>) -> Boolean = { true }): Result {
        val bad = IntArray(1)
        // One copy per workout id; records without an id are kept apart (they cannot be matched, so they are never merged).
        val byId = LinkedHashMap<String, Map<String, Any?>>(); var anon = 0
        for (r in records) {
            // The newest copy is chosen first and only then filtered (WK-3): a workout moved to someone else must not still count
            // for the previous person because an older copy passed the filter.
            if (r["type"] != "workout" || r["gymSets"] !is List<*>) continue
            val id = (r["id"] as? String).orEmpty().ifEmpty { "\u0000anon${anon++}" }
            byId[id] = byId[id]?.let { sameRecordWins(it, r) } ?: r
        }
        class Row(val ex: String, val set: SetRef, val dayKey: Int, val session: String)
        val rows = ArrayList<Row>(); var workouts = 0
        for ((id, r) in byId) {
            if (r["isDeleted"] == true || !include(r)) continue
            val at = (r["dateMillis"] as? Number)?.toLong()?.takeIf { it > 0 } ?: (r["updatedAt"] as? Number)?.toLong()?.takeIf { it > 0 }
            val sets = rawSets(r["gymSets"] as List<*>, bad)
            if (at == null) { bad[0] += sets.size; continue }
            if (sets.isNotEmpty()) workouts++
            val rid = if (id.startsWith("\u0000")) "" else id
            sets.forEach { rows += Row(it.exercise, SetRef(it.weight, it.reps, at, rid), dayKey(at, zone), id) }
        }
        val names = LinkedHashMap<String, String>()                      // lower-case key -> first spelling seen, in time order
        rows.sortedBy { it.set.atMillis }.forEach { names.getOrPut(it.ex.lowercase()) { it.ex } }
        val out = names.map { (key, name) ->
            val mine = rows.filter { it.ex.lowercase() == key }
            // Deterministic order: weight high, reps high, then the earliest, then record id.
            val heaviest = mine.map { it.set }.sortedWith(compareByDescending<SetRef> { it.weight }.thenByDescending { it.reps }
                .thenBy { it.atMillis }.thenBy { it.recordId }).first()
            val bestSet = mine.map { it.set }.sortedWith(compareByDescending<SetRef> { it.weight * it.reps }.thenByDescending { it.weight }
                .thenBy { it.atMillis }.thenBy { it.recordId }).first()
            // Workouts without an id are never merged, even in the same millisecond (WK-2): the session is the id, or a private counter.
            val perWorkout = mine.groupBy { it.session to it.set.atMillis }
            val bestSession = perWorkout.entries.sortedWith(compareByDescending<Map.Entry<Pair<String, Long>, List<Row>>> { e -> e.value.sumOf { it.set.weight * it.set.reps } }
                .thenBy { it.key.second }.thenBy { it.key.first }).first()
            val progression = mine.groupBy { it.dayKey }.map { (dk, l) ->
                Progress(dk, l.minOf { it.set.atMillis }, l.maxOf { it.set.weight }, l.sumOf { it.set.weight * it.set.reps }, l.size)
            }.sortedBy { it.atMillis }
            val lastDay = progression.last()
            val earlier = progression.dropLast(1).maxOfOrNull { it.topWeight }
            Exercise(name, heaviest, bestSet, bestSession.value.sumOf { it.set.weight * it.set.reps }, bestSession.key.first.takeUnless { it.startsWith("\u0000") }.orEmpty(),
                mine.maxOf { oneRepMax(it.set.weight, it.set.reps) }, progression, mine.size,
                earlier != null && lastDay.topWeight > earlier)
        }.sortedBy { it.name.lowercase() }
        return Result(out, workouts, bad[0])
    }
}
