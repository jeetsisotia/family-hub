package com.familyhub.app.health

/**
 * The glasses of water of the last days, oldest first, up to yesterday; null = nothing noted, which is not zero. It only counts what was
 * noted: no advice and no "should". Averages are over the days with a note. Pure Kotlin, tested by WaterHistoryTest.
 */
data class WaterHistory(val goal: Int, val days: List<Long?>) {
    private val noted = days.filterNotNull()
    val reached: Int = noted.count { goal > 0 && it >= goal }

    fun text(): String = if (noted.isEmpty()) "No water noted in these ${days.size} days."
        else "Noted on ${noted.size} of ${days.size} days, on average ${average(noted)} on those days. Your goal of $goal was reached on ${count(reached)}."

    /** The last 7 days beside the ones before; null when either part has fewer than [ENOUGH] days noted. */
    fun compare(): String? {
        val last = days.takeLast(7).filterNotNull(); val before = days.dropLast(7).filterNotNull()
        if (last.size < ENOUGH || before.size < ENOUGH) return null
        return "Last 7 days: ${average(last)} a day (${count(last.size)} noted). The ${days.size - 7} days before: ${average(before)} (${count(before.size)} noted)."
    }

    companion object {
        const val DAYS = 30
        const val ENOUGH = 3
        private fun count(n: Int) = "$n ${if (n == 1) "day" else "days"}"
        private fun average(v: List<Long>): String {
            val tenths = Math.round(v.sum() * 10.0 / v.size)
            return (if (tenths % 10 == 0L) "${tenths / 10}" else "${tenths / 10}.${tenths % 10}") + if (tenths == 10L) " glass" else " glasses"
        }
    }
}
