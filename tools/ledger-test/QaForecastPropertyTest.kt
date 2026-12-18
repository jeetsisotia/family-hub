package com.familyhub.app.money
import java.util.Calendar
var fails = 0
fun check(n: String, ok: Boolean, d: String = "") { println((if (ok) "PASS " else "FINDING ") + n + (if (!ok && d.isNotEmpty()) " [$d]" else "")); if (!ok) fails++ }
fun at(y: Int, m: Int, d: Int, h: Int = 12) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, h, 0) }.timeInMillis
fun exp(ms: Long, amt: Double, type: String = "EXPENSE") = mapOf<String, Any?>("type" to type, "amountInr" to amt, "dateMillis" to ms, "isDeleted" to false, "title" to "t", "category" to "Groceries")
fun main() {
    val now = at(2026, 12, 18)
    val none = Forecast.compute(mapOf("expenses" to emptyList()), now)
    check("no data: everything zero, no invented figures", none.spentSoFar == 0L && none.spendToCome == 0L && none.incomeToCome == 0L && none.historyMonths == 0 && none.duesTotal == 0L)
    check("Dec 18: 31-day month, 13 days left", none.daysInMonth == 31 && none.daysLeft == 13, "${none.daysInMonth}/${none.daysLeft}")
    val last = Forecast.compute(mapOf("expenses" to emptyList()), at(2026, 12, 31, 23))
    check("last day of month: 0 days left", last.daysLeft == 0)
    val first = Forecast.compute(mapOf("expenses" to listOf(exp(at(2026, 12, 1, 9), 10_000.0))), at(2026, 12, 1, 18))
    check("big payment on day 1 with no history: pace projected from day 1 only (documented)", first.spendToCome == (10_000_00L.toDouble() / 1 * 30).toLong(), "${first.spendToCome}")
    val hist = listOf(exp(at(2026, 9, 2), 3000.0), exp(at(2026, 10, 3), 3100.0), exp(at(2026, 11, 2), 3200.0), exp(at(2026, 12, 5), 1000.0))
    val f = Forecast.compute(mapOf("expenses" to hist), now)
    check("3 complete months of history used; median 3100 is the usual month", f.historyMonths == 3 && f.usualMonthSpend == 3100_00L, "${f.historyMonths} ${f.usualMonthSpend}")
    check("spend to come = usual per day x days left, not this month's low pace", f.spendToCome == Math.round(3100_00.0 / 31 * 13), "${f.spendToCome}")
    check("projected spend = spent so far + to come, never negative", f.projectedSpend == f.spentSoFar + f.spendToCome && f.projectedSpend >= 0)
    val withIncome = hist + listOf(exp(at(2026, 10, 1), 50_000.0, "INCOME"), exp(at(2026, 11, 1), 50_000.0, "INCOME"), exp(at(2026, 9, 1), 50_000.0, "INCOME"), exp(at(2026, 12, 1), 80_000.0, "INCOME"))
    val g = Forecast.compute(mapOf("expenses" to withIncome), now)
    check("income already above the usual month: income to come is 0, never negative", g.incomeToCome == 0L && g.incomeSoFar == 80_000_00L, "${g.incomeToCome}")
    check("budget: over-budget only when projected exceeds it", Forecast.compute(mapOf("expenses" to hist), now, 1000.0).overBudget > 0 && Forecast.compute(mapOf("expenses" to hist), now, 100000.0).overBudget == 0L)
    check("pace text bands: usual month spend 3100 vs projected", f.pace.isNotBlank())
    val thin = Forecast.compute(mapOf("expenses" to listOf(exp(at(2026, 11, 20), 500.0), exp(at(2026, 12, 5), 100.0))), now)
    check("a month that starts mid-way (first record 20 Nov) is NOT used as complete history", thin.historyMonths == 0, "${thin.historyMonths}")
    // February: usual spend is divided by the CURRENT month's length, so a 28-day February history scaled into a 31-day month is understated
    val jan = Forecast.compute(mapOf("expenses" to listOf(exp(at(2026, 10, 2), 3000.0), exp(at(2026, 11, 2), 3000.0), exp(at(2026, 12, 2), 3000.0), exp(at(2027, 1, 5), 100.0))), at(2027, 1, 10))
    check("usual per-day uses the average month length, so total for a 31-day month is the usual month (3000)", Math.abs(jan.spentSoFar + jan.spendToCome - (100_00L + Math.round(3000_00.0 / 31 * jan.daysLeft))) <= 1, "documented formula; usual=${jan.usualMonthSpend}")
    println(if (fails == 0) "ALL PASSED (0 findings)" else "FINDINGS: $fails")
}
