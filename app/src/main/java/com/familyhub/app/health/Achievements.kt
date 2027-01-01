package com.familyhub.app.health

import java.util.TimeZone

/**
 * What a person reached with the workouts they saved: how many, on how many days, hours and weight moved. Counted again from the saved
 * workouts each time, so a deleted workout also leaves here. No streak that can be lost and no "should". Pure Kotlin, tested by AchievementsTest.
 */
object Achievements {
    enum class Kind(val steps: List<Int>) {
        WORKOUTS(listOf(1, 5, 10, 25, 50, 100, 200, 365, 500, 1000)), DAYS(listOf(7, 30, 50, 100, 200, 365, 500, 1000)),
        HOURS(listOf(5, 10, 25, 50, 100, 250, 500, 1000)), TONNES(listOf(1, 5, 10, 25, 50, 100, 250, 500, 1000));

        fun words(n: Int): String = when (this) {
            WORKOUTS -> if (n == 1) "First workout" else "$n workouts"; DAYS -> "$n days with a workout"
            HOURS -> "$n hours active"; TONNES -> "${"%,d".format(java.util.Locale.US, n * 1000)} kg moved in the gym"
        }
    }
    data class Got(val kind: Kind, val step: Int, val atMillis: Long) { val text: String get() = kind.words(step) }
    /** [now] of [step]; for hours and tonnes rounded down to a tenth, so it never says more than was done. */
    data class Next(val kind: Kind, val now: Double, val step: Int) {
        val share: Float get() = (now / step).toFloat().coerceIn(0f, 1f)
        val text: String get() { val t = Math.floor(now * 10 + 1e-6) / 10; val n = if (t == Math.floor(t)) "${t.toLong()}" else "$t"
            return if (kind == Kind.TONNES) "${"%,d".format(java.util.Locale.US, Math.floor(now * 1000 + 1e-6).toLong())} of ${kind.words(step)}" else "$n of ${kind.words(step)}" }
    }
    /** [got] newest first. */
    data class Result(val got: List<Got>, val next: List<Next>)

    private fun number(v: Any?): Double? = (v as? Number)?.toDouble()?.takeIf { it.isFinite() && it > 0 }

    /** [records] are the person's own workouts. One in the future, or without a day, is not counted. */
    fun of(records: List<Map<String, Any?>>, now: Long, zone: TimeZone = TimeZone.getDefault()): Result {
        val today = WorkoutRecords.dayKey(now, zone); var none = 0
        val done = records.filter { it["type"] == "workout" }
            .groupBy { (it["id"] as? String).orEmpty().ifEmpty { "\u0000${none++}" } }
            .map { (_, copies) -> copies.maxByOrNull { (it["updatedAt"] as? Number)?.toLong() ?: 0L }!! }
            .filter { it["isDeleted"] != true }
            .mapNotNull { r -> (r["dateMillis"] as? Number)?.toLong()?.takeIf { it > 0 && WorkoutRecords.dayKey(it, zone) <= today }?.let { it to r } }
            .sortedBy { it.first }
        val got = ArrayList<Got>(); val sum = DoubleArray(Kind.entries.size); val days = HashSet<Int>()
        for ((at, r) in done) {
            val add = mapOf(Kind.WORKOUTS to 1.0, Kind.DAYS to if (days.add(WorkoutRecords.dayKey(at, zone))) 1.0 else 0.0,
                // More than a day in one workout is a typing mistake.
                Kind.HOURS to (number(r["minutes"])?.takeIf { it <= 1440 } ?: 0.0) / 60,
                Kind.TONNES to (r["gymSets"] as? List<*>).orEmpty().sumOf { s -> val m = s as? Map<*, *>; val w = number(m?.get("weight")); val n = number(m?.get("reps"))
                    if (w == null || n == null || w > 1000 || n > 1000) 0.0 else w * n } / 1000)
            for ((k, v) in add) { val i = k.ordinal; val before = sum[i]; sum[i] += v
                k.steps.filter { before + 1e-6 < it && sum[i] + 1e-6 >= it }.forEach { got += Got(k, it, at) } }
        }
        return Result(got.sortedWith(compareByDescending<Got> { it.atMillis }.thenByDescending { it.step }),
            Kind.entries.mapNotNull { k -> val s = sum[k.ordinal]; if (s <= 0) null else k.steps.firstOrNull { s + 1e-6 < it }?.let { Next(k, s, it) } })
    }
}
