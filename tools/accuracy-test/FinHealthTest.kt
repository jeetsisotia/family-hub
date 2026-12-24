import com.familyhub.app.money.FinHealth
import java.util.Calendar

/** Financial health, debt planner and what-if checks with made-up data. Called from AccuracyTest's main. */
fun finHealthChecks(check: (String, Boolean) -> Unit) {
    fun at(y: Int, m: Int, d: Int, h: Int = 12): Long = Calendar.getInstance().apply { clear(); set(y, m - 1, d, h, 0, 0) }.timeInMillis
    fun tx(type: String, amt: Double, at: Long, extra: Map<String, Any?> = emptyMap()) =
        mapOf<String, Any?>("id" to "t$at$amt$type", "type" to type, "amountInr" to amt, "dateMillis" to at, "category" to "Groceries") + extra
    val now = at(2026, 11, 10)
    val ex = ArrayList<Map<String, Any?>>()
    for (m in 8..10) { ex += tx("EXPENSE", 40000.0, at(2026, m, 1, 10)); ex += tx("INCOME", 100000.0, at(2026, m, 2)) }
    val items = listOf(
        mapOf<String, Any?>("id" to "a1", "type" to "account", "title" to "Savings", "category" to "Savings", "openingBalance" to 120000.0, "openingDateMillis" to at(2026, 11, 1)),
        mapOf<String, Any?>("id" to "g1", "type" to "goal", "title" to "Car", "savedInr" to 30000.0),
        mapOf<String, Any?>("id" to "s1", "type" to "subscription", "title" to "Netflix", "provider" to "Netflix", "amountInr" to 649.0, "cycle" to "Monthly", "createdAt" to at(2026, 5, 1)),
        mapOf<String, Any?>("id" to "s2", "type" to "subscription", "title" to "Spotify", "provider" to "Spotify", "amountInr" to 119.0, "cycle" to "Monthly", "createdAt" to at(2026, 5, 1))
    )
    val withSpotify = ex + tx("EXPENSE", 119.0, at(2026, 11, 3), mapOf("title" to "Spotify India"))
    val r = FinHealth.compute(mapOf("expenses" to withSpotify, "items" to items), now, 50000.0)
    check("health: usual month 40,000 spend, 1,00,000 income", r.usualSpend == 40000.0 && r.usualIncome == 100000.0)
    check("health: a spend not tagged to the account leaves its balance alone", r.liquid == 120000.0)
    check("health: net worth = bank + goals", r.netWorth == 150000.0)
    val excessPay = tx("EMI", 100000.0, at(2026, 11, 5), mapOf("loanId" to "L9", "loanEvent" to "PREPAY", "principalPaise" to 9_500_000L, "excessPaise" to 400_000L, "isPaid" to true))
    val rx = FinHealth.compute(mapOf("expenses" to withSpotify + excessPay, "items" to items), now, 50000.0)
    check("health: a refundable excess paid to a lender is an asset (+4,000), not spending", rx.assets - r.assets == 4000.0 && rx.usualSpend == r.usualSpend)
    val payment = excessPay + ("accountId" to "a1")
    val credit = tx("INCOME", 2000.0, now, mapOf("accountId" to "a1"))
    val linked = com.familyhub.app.money.Ledger.refundChange(payment, credit, false)!!
    val unlink = com.familyhub.app.money.Ledger.refundChange(payment + linked.purchase, credit + linked.credit, true)!!
    fun healthFor(p: Map<String, Any?>, c: Map<String, Any?>) =
        FinHealth.compute(mapOf("expenses" to listOf(p, c), "items" to items), now)
    val before = healthFor(payment + linked.purchase, credit + linked.credit)
    val after = healthFor(payment + unlink.purchase, credit + unlink.credit)
    check("health: unlink preserves cash and net worth while restoring excess", after.liquid == 22000.0 && before.netWorth == after.netWorth && after.pendingCredits == 2000.0 && after.assets == before.assets + 2000.0)
    // A credit above the declared excess: unlinking holds back the whole credit until it is allocated, so net worth drops by the part above.
    val excessDue = com.familyhub.app.money.Ledger.loanExcessPaise(payment) / 100.0
    val big = credit + ("amountInr" to excessDue + 800.0)
    val bigLink = com.familyhub.app.money.Ledger.refundChange(payment, big, false)!!
    val bigUndo = com.familyhub.app.money.Ledger.refundChange(payment + bigLink.purchase, big + bigLink.credit, true)!!
    val bigBefore = healthFor(payment + bigLink.purchase, big + bigLink.credit); val bigAfter = healthFor(payment + bigUndo.purchase, big + bigUndo.credit)
    check("health: a credit above the excess is held provisionally, lower by exactly the part above", kotlin.math.abs(bigBefore.netWorth - bigAfter.netWorth - 800.0) < 0.01)
    for (row in listOf(credit - "accountId", credit + ("dateMillis" to now + 86_400_000L))) {
        val l = com.familyhub.app.money.Ledger.refundChange(payment, row, false)!!
        val u = com.familyhub.app.money.Ledger.refundChange(payment + l.purchase, row + l.credit, true)!!
        check("health: provisional offset preserves partial-excess net worth for unassigned/future posted credit", healthFor(payment + l.purchase, row + l.credit).netWorth == healthFor(payment + u.purchase, row + u.credit).netWorth)
    }
    check("health: emergency target 6 months = 2,40,000", r.emergencyTarget == 240000.0)
    check("health: about 3 months covered", r.emergencyMonths in 2.99..3.0)
    check("health: savings rate 60% gives full 30", r.parts.first { it.name == "Savings rate" }.points == 30)
    check("health: emergency 3/6 months gives 12 of 25", r.parts.first { it.name == "Emergency fund" }.points == 12)
    check("health: no EMIs gives full debt marks", r.parts.first { it.name == "Debt load" }.points == 20)
    check("health: card part unknown without limits", !r.parts.first { it.name == "Card use" }.known)
    check("health: score from known parts only (77/90 -> 86)", r.score == 86)
    check("health: Netflix with no payment flagged, Spotify not", r.unusedSubscriptions == listOf("Netflix"))
    check("health: subscriptions monthly 768", r.subscriptionsMonthly == 768.0)
    check("health: tip to build the fund", r.tips.any { it.contains("6 months") })
    val empty = FinHealth.compute(emptyMap(), now)
    check("health: no data, no score, nothing guessed", empty.score == null && empty.parts.none { it.known })
    // Debt planner
    val debts = listOf(FinHealth.Debt("Card", 50000.0, 42.0, 2500.0), FinHealth.Debt("Car loan", 200000.0, 9.0, 6000.0))
    val min = FinHealth.plan(debts, 0.0, "Minimums only")
    val av = FinHealth.plan(debts, 5000.0, "Avalanche")
    val sn = FinHealth.plan(debts, 5000.0, "Snowball")
    check("debt: extra payment finishes sooner", av.finished && av.months < min.months)
    check("debt: avalanche pays the 42% card first", av.order.first() == "Card")
    check("debt: avalanche never costs more interest than snowball", av.interest <= sn.interest + 0.01)
    check("debt: a payment below the interest stops at 600 months", !FinHealth.plan(listOf(FinHealth.Debt("X", 100000.0, 36.0, 100.0)), 0.0, "Minimums only").finished)
    check("debt: zero-rate loan of 12,000 at 1,000 a month takes 12 months", FinHealth.plan(listOf(FinHealth.Debt("Z", 12000.0, 0.0, 1000.0)), 0.0, "Avalanche").let { it.months == 12 && it.interest == 0.0 })
    // What if and goals
    val wi = FinHealth.whatIf(mapOf("expenses" to ex), now, 10)
    check("what if: 10% less groceries saves 48,000 a year", wi.first().let { it.first == "Groceries" && it.second == 48000.0 })
    check("goal: 60,000 at 5,000 a month = 12 months", FinHealth.monthsToGoal(60000.0, 5000.0) == 12)
    check("goal: 1,20,000 at 5,000 takes 24 months, 22 with 12% growth", FinHealth.monthsToGoal(120000.0, 5000.0) == 24 && FinHealth.monthsToGoal(120000.0, 5000.0, 12.0) == 22)
    check("goal: nothing saved, never", FinHealth.monthsToGoal(1000.0, 0.0) == null)
}
