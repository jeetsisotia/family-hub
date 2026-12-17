package com.familyhub.app.money

/**
 * Money 2.2: budget rollover and spending pace (pure, in paise, unit-tested).
 *
 * Rollover is chosen per category. When it is on, what was left unspent of last month's budget is added to this
 * month's. Only one month carries (no snowballing over many months) and overspending never carries, so a bad month
 * is not punished twice; the person sees exactly where the extra amount came from.
 *
 * Pace compares what has been spent with an even share of the budget for the days gone so far, and projects the
 * month end from the spending so far once enough of the month has passed to say anything (two days).
 */
object BudgetPace {
    private const val DAY = 86_400_000L

    enum class Status { ON_TRACK, FAST, OVER }

    data class Pace(
        /** This month's budget, rollover included. */
        val limitPaise: Long,
        val carriedPaise: Long,
        val spentPaise: Long,
        /** An even share of the budget for the days gone so far. */
        val expectedByNowPaise: Long,
        /** Month-end spending if it goes on like this; null in the first two days. */
        val projectedPaise: Long?,
        /** What can still be spent per day for the rest of the month (0 when nothing is left). */
        val perDayLeftPaise: Long,
        val daysLeft: Int,
        val status: Status
    )

    /** Unspent part of last month's budget, carried only when rollover is on; never negative. */
    fun carried(lastLimitPaise: Long, lastSpentPaise: Long, rolloverOn: Boolean): Long =
        if (!rolloverOn || lastLimitPaise <= 0) 0L else (lastLimitPaise - lastSpentPaise).coerceAtLeast(0L)

    /**
     * Pace for a budget period [start, end] (inclusive end, as the screens use) at [now].
     * Days are counted as whole calendar days of the period, today counted as gone.
     */
    fun pace(limitPaise: Long, carriedPaise: Long, spentPaise: Long, start: Long, end: Long, now: Long): Pace {
        val limit = limitPaise + carriedPaise
        val totalDays = (((end - start) / DAY) + 1).toInt().coerceAtLeast(1)
        val gone = (((now.coerceIn(start, end) - start) / DAY) + 1).toInt().coerceIn(1, totalDays)
        val daysLeft = totalDays - gone
        val expected = limit * gone / totalDays
        val projected = if (gone >= 2) spentPaise * totalDays / gone else null
        val left = (limit - spentPaise).coerceAtLeast(0L)
        val perDay = if (daysLeft > 0) left / daysLeft else left
        val status = when {
            spentPaise > limit -> Status.OVER
            // Faster than an even pace by more than 10 %, and headed over the budget.
            spentPaise * 10 > expected * 11 && (projected ?: 0L) > limit -> Status.FAST
            else -> Status.ON_TRACK
        }
        return Pace(limit, carriedPaise, spentPaise, expected, projected, perDay, daysLeft, status)
    }
}
