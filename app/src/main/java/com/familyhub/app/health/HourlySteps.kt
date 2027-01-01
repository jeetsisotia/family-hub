package com.familyhub.app.health

/**
 * The steps of one day by hour, counted by this phone's own sensor. The sensor only gives a running total, so steps between two
 * readings belong to an hour for certain when both lie in it, or when they are only minutes apart. Anything else is kept as
 * "hour not known" and never guessed. Pure Kotlin, tested in tools/health-test/HourlyStepsTest.kt.
 */
internal object HourlySteps {
    const val HOURS = 24
    const val KEEP_DAYS = 31
    private const val CLOSE_MS = 10 * 60_000L

    /** [hours] has 24 entries; [unknown] are steps of that day whose hour is not known. */
    data class Day(val hours: List<Long>, val unknown: Long) {
        val known: Long get() = hours.sum()
        /** The hour with most steps, the earliest of equal ones. */
        val busiest: Int? get() = hours.indices.maxByOrNull { hours[it] }?.takeIf { hours[it] > 0 }
        val walked: Int get() = hours.count { it > 0 }
    }

    /** Hour the [delta] steps belong to, or null = not known. Both times are of the same calendar day and zone. */
    fun hourOf(previousHour: Int, hour: Int, apartMs: Long): Int? = hour.takeIf { previousHour == hour || apartMs in 0..CLOSE_MS }

    /** Saved as 25 numbers with commas: the 24 hours and "not known". Anything unreadable counts as nothing saved. */
    fun parse(text: String?): Day? {
        val n = text?.split(",")?.map { it.trim().toLongOrNull()?.takeIf { v -> v >= 0 } ?: return null } ?: return null
        return if (n.size == HOURS + 1) Day(n.take(HOURS), n.last()) else null
    }

    fun text(day: Day): String = (day.hours + day.unknown).joinToString(",")

    fun add(day: Day?, hour: Int?, delta: Long): Day {
        val d = day ?: Day(List(HOURS) { 0L }, 0L)
        if (delta <= 0) return d
        return if (hour == null || hour !in 0 until HOURS) d.copy(unknown = d.unknown + delta)
        else d.copy(hours = d.hours.mapIndexed { i, v -> if (i == hour) v + delta else v })
    }
}
