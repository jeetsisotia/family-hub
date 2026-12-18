package com.familyhub.app.money

import java.util.Calendar
import kotlin.math.max
import kotlin.math.roundToLong

/**
 * Month-end forecast from your own entries only (no AI, nothing leaves the phone).
 *
 * - Spending to come = your usual spending per day in the last 3 complete months, for the days left. With no
 *   history yet, this month's own pace is used, but only from the 7th day of the month: before that there is
 *   no projection ("not enough history yet"), so one early payment is never multiplied out to the whole month.
 * - Income to come = your usual monthly income (median of the last 3 complete months) minus what has already
 *   arrived, never below zero.
 * - Dues before month end (card bills, EMIs, bills, subscriptions, insurance) are listed with their total, the
 *   cash you need. Card bill payments are moves, not spending, so they are never added to spending.
 * All sums are in paise (Long), as in [Ledger].
 */
object Forecast {
    data class Result(
        val monthStart: Long,
        val monthEnd: Long,
        val daysInMonth: Int,
        val daysLeft: Int,
        val spentSoFar: Long,
        val spendToCome: Long,
        val incomeSoFar: Long,
        val incomeToCome: Long,
        /** Median spending of the last complete months (0 with no history). */
        val usualMonthSpend: Long,
        val usualMonthIncome: Long,
        /** How many complete months of history were used (0 to 3). */
        val historyMonths: Int,
        val dues: List<Ledger.Due>,
        val duesTotal: Long,
        /** Your monthly budget, if set (0 = none). */
        val budget: Long,
        /**
         * True when there is no complete earlier month and fewer than [MIN_PACE_DAYS] days of this one have passed: a pace
         * from so few days would multiply one early payment out to the whole month (FC-1), so no projection is made.
         */
        val thinHistory: Boolean = false
    ) {
        val projectedSpend get() = spentSoFar + spendToCome
        val projectedIncome get() = incomeSoFar + incomeToCome
        /** What is left this month if the forecast holds (negative = short). */
        val projectedKept get() = projectedIncome - projectedSpend
        /** Over the budget by this much at month end (0 when under or no budget). */
        val overBudget get() = if (budget > 0) max(0L, projectedSpend - budget) else 0L
        /** "On track", "Spending more than usual" or "Spending less than usual". */
        val pace: String get() = when {
            thinHistory -> "Not enough history yet to forecast the month"
            usualMonthSpend <= 0 -> "First month: forecast from this month's pace"
            projectedSpend > usualMonthSpend * 11 / 10 -> "Spending more than usual"
            projectedSpend < usualMonthSpend * 9 / 10 -> "Spending less than usual"
            else -> "On track with a usual month"
        }
    }

    private const val DAY = 86_400_000L

    /** Days of this month needed before its own pace is used when there is no earlier month. */
    const val MIN_PACE_DAYS = 7

    fun monthStart(now: Long, offset: Int): Long {
        val c = Calendar.getInstance().apply { timeInMillis = now }
        c.set(Calendar.DAY_OF_MONTH, 1); c.set(Calendar.HOUR_OF_DAY, 0); c.set(Calendar.MINUTE, 0)
        c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0); c.add(Calendar.MONTH, offset)
        return c.timeInMillis
    }

    private fun median(xs: List<Long>): Long {
        if (xs.isEmpty()) return 0
        val s = xs.sorted()
        return if (s.size % 2 == 1) s[s.size / 2] else (s[s.size / 2 - 1] + s[s.size / 2]) / 2
    }

    /** Complete months before this one that have at least one entry (oldest data may not cover a full month). */
    private fun historyMonths(expenses: List<Map<String, Any?>>, now: Long): List<Pair<Long, Long>> {
        val dates = expenses.mapNotNull { (it["dateMillis"] as? Number)?.toLong() }
        val first = dates.minOrNull() ?: return emptyList()
        return (1..3).map { k -> monthStart(now, -k) to monthStart(now, -k + 1) - 1 }
            // A month counts only if records start on or before its first week (so a half-imported month is skipped).
            .filter { (s, _) -> first <= s + 7 * DAY && dates.any { it >= s && it < s + 40 * DAY } }
    }

    fun compute(data: Map<String, List<Map<String, Any?>>>, now: Long, budgetRupees: Double = 0.0): Result {
        val expenses = data["expenses"].orEmpty()
        val start = monthStart(now, 0)
        val end = monthStart(now, 1) - 1
        val daysInMonth = Math.round((end + 1 - start).toDouble() / DAY).toInt()
        val todayIndex = ((Ledger.startOfDay(now) - start) / DAY).toInt() + 1 // 1-based, today counts as gone
        val daysLeft = max(0, daysInMonth - todayIndex)
        val t = Ledger.totals(expenses, start, now)
        val hist = historyMonths(expenses, now)
        val histTotals = hist.map { (s, e) -> Ledger.totals(expenses, s, e) }
        val usualSpend = median(histTotals.map { it.spent })
        val usualIncome = median(histTotals.map { it.income })
        val spendToCome = if (hist.isNotEmpty()) {
            // Usual per-day spending, scaled to the days left.
            (usualSpend.toDouble() / daysInMonth * daysLeft).roundToLong()
        } else if (todayIndex >= MIN_PACE_DAYS) {
            (t.spent.toDouble() / todayIndex * daysLeft).roundToLong()
        } else 0L
        val incomeToCome = max(0L, usualIncome - t.income)
        val dues = EmiLink.open(Ledger.dues(data, start, end, now), data, now).filter { it.status != "PAID" }.sortedBy { it.dueMillis }
        val duesTotal = dues.sumOf { Ledger.paise(it.amount) }
        return Result(start, end, daysInMonth, daysLeft, t.spent, spendToCome, t.income, incomeToCome, usualSpend, usualIncome,
            hist.size, dues, duesTotal, Ledger.paise(budgetRupees), thinHistory = hist.isEmpty() && todayIndex < MIN_PACE_DAYS)
    }
}
