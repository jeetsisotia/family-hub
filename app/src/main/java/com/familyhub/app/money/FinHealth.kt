package com.familyhub.app.money

import com.familyhub.app.family.Subscriptions
import kotlin.math.max
import kotlin.math.min

/**
 * Financial health from your own entries only: net worth, emergency fund, savings rate, debt load, budget,
 * card use and subscriptions, plus a debt payoff planner and "what if" savings. Nothing leaves the phone and
 * there is no AI. A part with too little data is shown as "Not enough data" and left out of the score (never guessed).
 * Money is added in paise ([Ledger]); results are rupees.
 */
object FinHealth {
    data class Part(val name: String, val points: Int, val max: Int, val detail: String, val known: Boolean)

    data class Result(
        val score: Int?,                 // 0..100, null when nothing is known yet
        val parts: List<Part>,
        val netWorth: Double,
        val assets: Double,              // bank + cash + savings goals
        val debts: Double,               // card outstanding + loan principal
        val usualSpend: Double,          // a usual month (median of the last 3 complete months)
        val usualIncome: Double,
        val liquid: Double,              // bank + cash
        val emergencyTarget: Double,     // 6 usual months of spending
        val emergencyMonths: Double,     // how many months the money in the bank would last
        val monthlyToTarget12: Double,   // to reach the target in 12 months
        val subscriptionsMonthly: Double,
        val unusedSubscriptions: List<String>, // active, but no payment seen in two cycles
        val tips: List<String>,
        val pendingCredits: Double
    )

    private const val DAY = 86_400_000L

    private fun median(xs: List<Long>): Long {
        if (xs.isEmpty()) return 0
        val s = xs.sorted()
        return if (s.size % 2 == 1) s[s.size / 2] else (s[s.size / 2 - 1] + s[s.size / 2]) / 2
    }

    fun compute(data: Map<String, List<Map<String, Any?>>>, now: Long, monthlyBudget: Double = 0.0): Result {
        val expenses = data["expenses"].orEmpty()
        val items = data["items"].orEmpty().filter { Ledger.live(it) }
        val start = Forecast.monthStart(now, 0)
        val sum = Ledger.summary(data, start, now, now)
        // Usual month: the same complete months the forecast uses.
        val dates = expenses.mapNotNull { (it["dateMillis"] as? Number)?.toLong() }
        val first = dates.minOrNull()
        val months = if (first == null) emptyList() else (1..3).map { k -> Forecast.monthStart(now, -k) to Forecast.monthStart(now, -k + 1) - 1 }
            .filter { (s, _) -> first <= s + 7 * DAY && dates.any { it >= s && it < s + 40 * DAY } }
        val totals = months.map { (s, e) -> Ledger.totals(expenses, s, e) }
        val usualSpend = Ledger.rupees(median(totals.map { it.spent }))
        val usualIncome = Ledger.rupees(median(totals.map { it.income }))
        val savedIn3 = totals.sumOf { it.income - it.spent }
        val incomeIn3 = totals.sumOf { it.income }

        val liquid = sum.bank + sum.cash
        val goals = items.filter { it["type"] == "goal" && it["archived"] != true }.sumOf { (it["savedInr"] as? Number)?.toDouble() ?: 0.0 }
        // A refundable excess paid to a lender is money owed to the person: an asset, not spending and not a lower loan.
        val assets = liquid + goals + Ledger.rupees(Ledger.loanExcessDuePaise(expenses.filter { Ledger.live(it) }))
        val debts = sum.cardOutstanding + sum.loanOutstanding
        // Hold unresolved credits against the restored receivable until allocated, even if the
        // bank account is not assigned. This yields a conservative provisional net worth.
        // Use the same posted-record universe as balances and excess receivables above.
        val pendingCredits = Ledger.rupees(expenses.sumOf(Ledger::pendingLoanCreditPaise))
        val hasAccounts = sum.accounts.isNotEmpty()

        val parts = ArrayList<Part>()
        // 1. Savings rate (30): 20% or more of income kept is full marks.
        if (incomeIn3 > 0) {
            val rate = savedIn3.toDouble() / incomeIn3
            parts += Part("Savings rate", (min(1.0, max(0.0, rate / 0.20)) * 30).toInt(), 30, "${(rate * 100).toInt()}% of income kept (last ${months.size} months)", true)
        } else parts += Part("Savings rate", 0, 30, "Not enough data: no income in the last complete months", false)
        // 2. Emergency fund (25): 6 months of spending in the bank is full marks.
        val emMonths = if (usualSpend > 0) liquid / usualSpend else 0.0
        if (hasAccounts && usualSpend > 0) parts += Part("Emergency fund", (min(1.0, max(0.0, emMonths / 6.0)) * 25).toInt(), 25, "%.1f months of spending in the bank".format(emMonths), true)
        else parts += Part("Emergency fund", 0, 25, "Not enough data: add bank accounts with their balance", false)
        // 3. Debt load (20): EMIs up to 10% of income is full marks, 50% or more is none.
        val emis = sum.loans.filter { it.remaining > 0 }.sumOf { it.emi }
        if (usualIncome > 0) {
            val load = emis / usualIncome
            val pts = when { load <= 0.10 -> 20; load >= 0.50 -> 0; else -> ((0.50 - load) / 0.40 * 20).toInt() }
            parts += Part("Debt load", pts, 20, if (emis > 0) "EMIs are ${(load * 100).toInt()}% of income" else "No EMIs", true)
        } else parts += Part("Debt load", 0, 20, "Not enough data: no regular income yet", false)
        // 4. Budget (15): last complete month within the family budget.
        val last = totals.firstOrNull()
        if (monthlyBudget > 0 && last != null) {
            val used = Ledger.rupees(last.spent) / monthlyBudget
            val pts = if (used <= 1.0) 15 else max(0, (15 - (used - 1.0) * 30).toInt())
            parts += Part("Budget", pts, 15, "Last month used ${(used * 100).toInt()}% of the budget", true)
        } else parts += Part("Budget", 0, 15, if (monthlyBudget <= 0) "Not enough data: no monthly budget set" else "Not enough data: no complete month yet", false)
        // 5. Credit card use (10): owing 30% of limits or less is full marks.
        val limits = sum.cards.mapNotNull { it.limit }.sum()
        if (limits > 0) {
            val use = sum.cardOutstanding / limits
            val pts = when { use <= 0.30 -> 10; use >= 0.90 -> 0; else -> ((0.90 - use) / 0.60 * 10).toInt() }
            parts += Part("Card use", pts, 10, "${(use * 100).toInt()}% of card limits used", true)
        } else parts += Part("Card use", 0, 10, "Not enough data: no card limits saved", false)

        val known = parts.filter { it.known }
        val score = if (known.isEmpty()) null else Math.round(known.sumOf { it.points } * 100.0 / known.sumOf { it.max }).toInt()

        val subs = items.filter { it["type"] == "subscription" }
        val subsMonthly = Subscriptions.totals(subs).monthly
        val unused = subs.filter { Subscriptions.isLive(it) }.filter { s ->
            val cycleDays = (Subscriptions.monthsPerCycle((s["cycle"] as? String).orEmpty()) * 30.5).toLong()
            val pays = Subscriptions.payments(s, expenses)
            val added = (s["createdAt"] as? Number)?.toLong() ?: 0L
            // Only once two cycles have passed since it was added, so a new one is never flagged.
            now - added > 2 * cycleDays * DAY && pays.none { ((it["dateMillis"] as? Number)?.toLong() ?: 0L) > now - 2 * cycleDays * DAY }
        }.map { (it["title"] as? String).orEmpty() }

        val target = usualSpend * 6
        val tips = ArrayList<String>()
        if (usualSpend > 0 && hasAccounts && liquid < target) tips += "Keep ${inr((target - liquid) / 12)} a month aside to have 6 months of spending in about a year."
        if (unused.isNotEmpty()) tips += "No payment seen lately for ${unused.joinToString()}. Cancel what you no longer use."
        if (sum.cards.any { it.limit != null && it.limit > 0 && it.outstanding / it.limit > 0.5 }) tips += "A card is over half its limit. Paying it down helps your credit score."
        if (incomeIn3 > 0 && savedIn3 < 0) tips += "You spent more than you earned in the last months. Money → Month-end forecast shows where this month is heading."
        return Result(score, parts, assets - debts - pendingCredits, assets, debts, usualSpend, usualIncome, liquid, target, emMonths,
            max(0.0, (target - liquid) / 12), subsMonthly, unused, tips, pendingCredits)
    }

    private fun inr(v: Double) = "₹" + java.text.NumberFormat.getIntegerInstance(java.util.Locale("en", "IN")).format(Math.round(v))

    // ---------- debt payoff planner ----------

    data class Debt(val name: String, val balance: Double, val ratePctYear: Double, val minPayment: Double)
    data class Plan(val method: String, val months: Int, val interest: Double, val order: List<String>, val finished: Boolean)

    /**
     * Pays every debt its minimum each month and puts [extra] (plus minimums freed by paid-off debts) on one debt at a
     * time: highest rate first ("Avalanche", least interest) or smallest balance first ("Snowball", quick wins).
     * "Minimums only" pays just the minimums. Stops at 600 months (finished = false) so a payment below the interest
     * never loops forever.
     */
    fun plan(debts: List<Debt>, extra: Double, method: String): Plan {
        val bal = debts.map { it.balance }.toMutableList()
        val order = when (method) {
            "Avalanche" -> debts.indices.sortedWith(compareByDescending<Int> { debts[it].ratePctYear }.thenBy { debts[it].balance })
            "Snowball" -> debts.indices.sortedWith(compareBy<Int> { debts[it].balance }.thenByDescending { debts[it].ratePctYear })
            else -> debts.indices.toList()
        }
        var interest = 0.0
        var month = 0
        val paidOrder = ArrayList<String>()
        while (bal.any { it > 0.005 } && month < 600) {
            month++
            for (i in debts.indices) if (bal[i] > 0) { val add = bal[i] * debts[i].ratePctYear / 1200.0; interest += add; bal[i] += add }
            var pool = if (method == "Minimums only") 0.0 else extra
            for (i in debts.indices) {
                if (bal[i] <= 0) { if (method != "Minimums only") pool += debts[i].minPayment; continue }
                val pay = min(debts[i].minPayment, bal[i]); bal[i] -= pay
                if (method != "Minimums only") pool += debts[i].minPayment - pay
            }
            for (i in order) {
                if (pool <= 0) break
                if (bal[i] <= 0) continue
                val pay = min(pool, bal[i]); bal[i] -= pay; pool -= pay
            }
            for (i in debts.indices) if (bal[i] <= 0.005 && debts[i].name !in paidOrder) { bal[i] = 0.0; paidOrder += debts[i].name }
        }
        return Plan(method, month, Math.round(interest * 100) / 100.0, paidOrder, bal.all { it <= 0.005 })
    }

    /** Debts from saved loans (outstanding principal, rate, EMI) and cards (outstanding; the card's rate if saved). */
    fun debtsFrom(data: Map<String, List<Map<String, Any?>>>, now: Long, cardRatePctYear: Double): List<Debt> {
        val sum = Ledger.summary(data, Forecast.monthStart(now, 0), now, now)
        val loans = sum.loans.filter { it.outstandingPrincipal > 0.5 }.map { Debt(it.title, it.outstandingPrincipal, it.rate, max(it.emi, 1.0)) }
        val items = data["items"].orEmpty()
        val cards = sum.cards.filter { it.outstanding > 0.5 }.map { c ->
            val rate = items.firstOrNull { it["id"] == c.id }?.let { (it["interestRate"] as? Number)?.toDouble() } ?: cardRatePctYear
            // Minimum due is usually 5% of the outstanding (at least ₹200).
            Debt(c.title, c.outstanding, rate, max(200.0, c.outstanding * 0.05))
        }
        return loans + cards
    }

    // ---------- what if ----------

    /** Yearly saving if each of your top categories were cut by [cutPct]% (based on a usual month). */
    fun whatIf(data: Map<String, List<Map<String, Any?>>>, now: Long, cutPct: Int): List<Pair<String, Double>> {
        val expenses = data["expenses"].orEmpty()
        val from = Forecast.monthStart(now, -3); val to = Forecast.monthStart(now, 0) - 1
        val t = Ledger.totals(expenses, from, to)
        return t.byCategory.take(6).map { (c, p) -> c to Ledger.rupees(p) / 3.0 * 12 * cutPct / 100.0 }
    }

    /** Months to save [goal] putting aside [monthly] with [ratePctYear] growth (0 = plain saving). */
    fun monthsToGoal(goal: Double, monthly: Double, ratePctYear: Double = 0.0): Int? {
        if (goal <= 0) return 0
        if (monthly <= 0) return null
        val r = ratePctYear / 1200.0
        if (r == 0.0) return kotlin.math.ceil(goal / monthly).toInt()
        // FV of an annuity: m·((1+r)^n − 1)/r ≥ goal.
        return kotlin.math.ceil(kotlin.math.ln(goal * r / monthly + 1) / kotlin.math.ln(1 + r)).toInt()
    }

}
