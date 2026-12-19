import com.familyhub.app.money.Forecast
import java.util.Calendar

/** Month-end forecast checks with made-up data. Called from AccuracyTest's main. */
fun forecastChecks(check: (String, Boolean) -> Unit) {
    fun at(y: Int, m: Int, d: Int, h: Int = 12): Long = Calendar.getInstance().apply { clear(); set(y, m - 1, d, h, 0, 0) }.timeInMillis
    fun tx(type: String, amt: Double, at: Long, extra: Map<String, Any?> = emptyMap()) =
        mapOf<String, Any?>("id" to "t$at$amt", "type" to type, "amountInr" to amt, "dateMillis" to at, "category" to "Other") + extra
    val now = at(2026, 11, 10)
    val hist = ArrayList<Map<String, Any?>>()
    for (m in 8..10) { hist += tx("EXPENSE", 30000.0, at(2026, m, 1, 10)); hist += tx("INCOME", 50000.0, at(2026, m, 2)) }
    val thisMonth = listOf(tx("EXPENSE", 15000.0, at(2026, 11, 3)), tx("CARD_PAYMENT", 9000.0, at(2026, 11, 5)))
    val r = Forecast.compute(mapOf("expenses" to hist + thisMonth), now, 33000.0)
    check("forecast: 3 months of history", r.historyMonths == 3)
    check("forecast: November has 30 days, 20 left after the 10th", r.daysInMonth == 30 && r.daysLeft == 20)
    check("forecast: card bill payment is not spending", r.spentSoFar == 1_500_000L)
    check("forecast: usual month spend 30,000", r.usualMonthSpend == 3_000_000L)
    check("forecast: spending to come = 30,000 x 20/30", r.spendToCome == 2_000_000L)
    check("forecast: month-end spend 35,000", r.projectedSpend == 3_500_000L)
    check("forecast: income to come 50,000", r.incomeToCome == 5_000_000L)
    check("forecast: kept 15,000", r.projectedKept == 1_500_000L)
    check("forecast: over a 33,000 budget by 2,000", r.overBudget == 200_000L)
    check("forecast: pace says more than usual", r.pace == "Spending more than usual")
    // Income already received is not expected again.
    val r2 = Forecast.compute(mapOf("expenses" to hist + thisMonth + tx("INCOME", 52000.0, at(2026, 11, 1))), now)
    check("forecast: salary already in, nothing more expected", r2.incomeToCome == 0L && r2.projectedIncome == 5_200_000L)
    // No history: this month's own pace.
    val r3 = Forecast.compute(mapOf("expenses" to listOf(tx("EXPENSE", 1000.0, at(2026, 11, 2)))), now)
    check("forecast: no history uses this month's pace (1,000 in 10 days -> 3,000)", r3.historyMonths == 0 && r3.projectedSpend == 300_000L)
    // FC-1: one big payment on 1 December with no history is not multiplied out to the month.
    val r3b = Forecast.compute(mapOf("expenses" to listOf(tx("EXPENSE", 10000.0, at(2026, 12, 1)))), at(2026, 12, 2))
    check("forecast FC-1: day 2, no history -> no projection, flagged", r3b.thinHistory && r3b.spendToCome == 0L && r3b.projectedSpend == 1_000_000L && r3b.pace.startsWith("Not enough history"))
    val r3c = Forecast.compute(mapOf("expenses" to listOf(tx("EXPENSE", 10000.0, at(2026, 12, 1)))), at(2026, 12, 6, 23))
    check("forecast FC-1: still thin on day 6", r3c.thinHistory)
    val r3d = Forecast.compute(mapOf("expenses" to listOf(tx("EXPENSE", 7000.0, at(2026, 12, 1)))), at(2026, 12, 7, 9))
    check("forecast FC-1: from day 7 the month's own pace is used", !r3d.thinHistory && r3d.spendToCome > 0)
    check("forecast FC-1: with a complete earlier month it is never thin", !r.thinHistory && !Forecast.compute(mapOf("expenses" to hist), at(2026, 12, 1, 0)).thinHistory)
    // A month whose records start mid-month (imported later) is not used as history.
    val partial = listOf(tx("EXPENSE", 500.0, at(2026, 10, 20)), tx("EXPENSE", 2000.0, at(2026, 11, 2)))
    val r4 = Forecast.compute(mapOf("expenses" to partial), now)
    check("forecast: half-covered month is skipped", r4.historyMonths == 0)
    // Day 1 of a month and the last day.
    val r5 = Forecast.compute(mapOf("expenses" to hist), at(2026, 11, 30, 23))
    check("forecast: last day has 0 days left", r5.daysLeft == 0 && r5.spendToCome == 0L)
    val r6 = Forecast.compute(mapOf("expenses" to hist), at(2026, 12, 1, 0))
    check("forecast: 1 December has 30 days left of 31", r6.daysInMonth == 31 && r6.daysLeft == 30)
    // Deleted entries never count.
    val r7 = Forecast.compute(mapOf("expenses" to hist + tx("EXPENSE", 99999.0, at(2026, 11, 4), mapOf("isDeleted" to true))), now)
    check("forecast: deleted entries ignored", r7.spentSoFar == 0L)
}
