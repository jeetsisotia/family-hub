package com.familyhub.app.health

/**
 * The last days of one daily goal (pure Kotlin). [days] runs from the oldest day to today; null = nothing was recorded, which is not the
 * same as a goal that was missed. Every day is compared with the goal as it is now, because earlier goals are not kept.
 */
data class GoalWeek(val goal: Long, val days: List<Long?>) {
    enum class Mark { REACHED, BELOW, TODAY_OPEN, NONE }

    val marks: List<Mark> = days.mapIndexed { i, v ->
        when {
            v == null -> if (i == days.lastIndex) Mark.TODAY_OPEN else Mark.NONE
            goal > 0 && v >= goal -> Mark.REACHED
            i == days.lastIndex -> Mark.TODAY_OPEN
            else -> Mark.BELOW
        }
    }
    val reached: Int = marks.count { it == Mark.REACHED }
    /** Earlier days without any record. Today is still open and never counts as missing. */
    val missing: Int = marks.count { it == Mark.NONE }

    /** Days in a row up to today. Today counts once it is reached and does not end the row before that; a day without a record does. */
    val inARow: Int = marks.dropLastWhile { it == Mark.TODAY_OPEN }.takeLastWhile { it == Mark.REACHED }.size

    fun text(): String = "$reached of ${days.size} days" +
        (if (inARow >= 2) ", $inARow in a row" else "") +
        (if (missing > 0) ". Nothing recorded on $missing " + if (missing == 1) "day" else "days" else "")

    companion object {
        /** Minutes slept on one day: Health Connect first, as on the Sleep tile, otherwise the hours the person wrote down. Null = nothing known. */
        fun sleepMinutes(connected: Int?, loggedHours: Double?): Long? =
            connected?.takeIf { it > 0 }?.toLong() ?: loggedHours?.takeIf { it > 0.0 && it <= 24.0 }?.let { Math.round(it * 60) }
    }
}
