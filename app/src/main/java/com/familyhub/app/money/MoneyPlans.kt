package com.familyhub.app.money

import java.util.Calendar
import kotlin.math.max

/**
 * Money Intelligence 2.2: reimbursements, personal lending, sinking funds and yearly / Indian financial-year
 * summaries — all read from the one ledger, in whole paise, with nothing estimated.
 *
 *  - A **reimbursement** is a spend marked `reimbursable` (optionally `reimburseFrom`, e.g. "Employer"). Money received
 *    for it is linked like a refund (`refundAmount` on the spend), so a reimbursed spend stops counting as your
 *    spending through the existing refund rules. Outstanding = amount − linked money back.
 *  - **Lending** entries are moves (TRANSFER: neither spending nor income) that carry `lendingWith` (a person) and
 *    `lendingFlow`: "lent", "repaid_to_me", "borrowed" or "repaid_by_me".
 *  - A **sinking fund** is a savings goal for a known future cost with a target date: what to set aside each month and
 *    whether the amount saved so far is on track.
 */
object MoneyPlans {
    private fun Map<String, Any?>.s(k: String) = (this[k] as? String).orEmpty()
    private fun Map<String, Any?>.n(k: String) = (this[k] as? Number)?.toDouble()
    private fun Map<String, Any?>.l(k: String) = (this[k] as? Number)?.toLong()

    // ---------- reimbursements ----------

    data class Reimbursement(val id: String, val title: String, val from: String, val atMillis: Long,
                             val amountPaise: Long, val receivedPaise: Long,
                             /** Insurance claims: the policy's scoped key, the insurer's claim number and its status. */
                             val policyKey: String = "", val claimNumber: String = "", val claimStatus: String = "") {
        val rejected get() = claimStatus == CLAIM_REJECTED
        /** A rejected claim is not money still to come; whatever was received stays linked. */
        val outstandingPaise get() = if (rejected) 0L else max(0L, amountPaise - receivedPaise)
        val settled get() = outstandingPaise == 0L
        val isInsurance get() = policyKey.isNotBlank()
    }

    const val CLAIM_FILED = "Filed"; const val CLAIM_APPROVED = "Approved"; const val CLAIM_PAID = "Paid"; const val CLAIM_REJECTED = "Rejected"
    val CLAIM_STATUSES = listOf(CLAIM_FILED, CLAIM_APPROVED, CLAIM_PAID, CLAIM_REJECTED)

    /** Fields that mark a spend as an insurance claim on [policy] (its scoped key and title). */
    fun insuranceClaim(policyKey: String, policyTitle: String, claimNumber: String, now: Long): Map<String, Any?> = mapOf(
        "reimbursable" to true, "reimburseFrom" to "Insurance: " + policyTitle.ifBlank { "policy" }, "claimPolicy" to policyKey,
        "claimNumber" to claimNumber.trim().take(40), "claimStatus" to CLAIM_FILED, "updatedAt" to now)

    fun reimbursements(ledger: List<Map<String, Any?>>): List<Reimbursement> = ledger
        .filter { it["reimbursable"] == true && Ledger.live(it) && Ledger.isPosted(it) && Ledger.type(it) in setOf("EXPENSE", "BILL") }
        .mapNotNull { r ->
            val amt = r.n("amountInr")?.takeIf { it.isFinite() && it > 0 } ?: return@mapNotNull null
            Reimbursement(r.s("id"), r.s("title"), r.s("reimburseFrom").ifBlank { "Not set" }, r.l("dateMillis") ?: 0L,
                Ledger.paise(amt), Ledger.paise(r.n("refundAmount")?.takeIf { it.isFinite() && it > 0 } ?: 0.0).coerceAtMost(Ledger.paise(amt)),
                r.s("claimPolicy"), r.s("claimNumber"), r.s("claimStatus").takeIf { it in CLAIM_STATUSES }.orEmpty())
        }.sortedBy { it.atMillis }

    data class ReimbursementTotals(val outstandingPaise: Long, val openCount: Int, val oldestOpenMillis: Long?, val byPayer: List<Pair<String, Long>>)

    fun reimbursementTotals(items: List<Reimbursement>): ReimbursementTotals {
        val open = items.filter { !it.settled }
        return ReimbursementTotals(open.sumOf { it.outstandingPaise }, open.size, open.minOfOrNull { it.atMillis },
            open.groupBy { it.from }.map { (k, v) -> k to v.sumOf { it.outstandingPaise } }.sortedByDescending { it.second })
    }

    // ---------- lending ----------

    const val LENT = "lent"; const val REPAID_TO_ME = "repaid_to_me"; const val BORROWED = "borrowed"; const val REPAID_BY_ME = "repaid_by_me"
    private val FLOWS = setOf(LENT, REPAID_TO_ME, BORROWED, REPAID_BY_ME)

    /** Per person: positive = they owe you, negative = you owe them. Paise. Settled people (zero) are left out. */
    data class LendingBalance(val person: String, val owedToMePaise: Long, val lastMillis: Long, val entries: Int)

    fun lendingBalances(ledger: List<Map<String, Any?>>): List<LendingBalance> = ledger
        .filter { Ledger.live(it) && Ledger.isPosted(it) && it.s("lendingFlow") in FLOWS && it.s("lendingWith").isNotBlank() }
        .groupBy { it.s("lendingWith").trim().lowercase() }
        .mapNotNull { (_, rows) ->
            val bal = rows.sumOf { r ->
                val p = Ledger.paise(r.n("amountInr")?.takeIf { it.isFinite() && it > 0 } ?: 0.0)
                when (r.s("lendingFlow")) { LENT -> p; REPAID_TO_ME -> -p; BORROWED -> -p; else -> p }
            }
            if (bal == 0L) null
            else LendingBalance(rows.first().s("lendingWith").trim(), bal, rows.maxOf { it.l("dateMillis") ?: 0L }, rows.size)
        }.sortedByDescending { kotlin.math.abs(it.owedToMePaise) }

    /** A new lending entry: a move between people (TRANSFER), so it is neither spending nor income. */
    fun lendingEntry(person: String, flow: String, amount: Double, atMillis: Long, uid: String, name: String, now: Long): Map<String, Any?> {
        require(flow in FLOWS) { "Unknown lending flow" }
        val title = when (flow) { LENT -> "Lent to $person"; REPAID_TO_ME -> "$person paid back"; BORROWED -> "Borrowed from $person"; else -> "Paid back $person" }
        return mapOf("type" to "TRANSFER", "title" to title, "amountInr" to amount, "dateMillis" to atMillis, "category" to "Lending",
            "lendingWith" to person.trim(), "lendingFlow" to flow, "isPaid" to true, "isDeleted" to false,
            "memberUid" to uid, "memberName" to name, "createdAt" to now, "updatedAt" to now)
    }

    // ---------- sinking funds ----------

    data class Sinking(val targetPaise: Long, val savedPaise: Long, val monthsLeft: Int, val monthlyPaise: Long,
                       val expectedByNowPaise: Long?, val onTrack: Boolean?, val reached: Boolean, val overdue: Boolean)

    private fun monthsBetween(from: Long, to: Long): Int {
        val a = Calendar.getInstance().apply { timeInMillis = from }; val b = Calendar.getInstance().apply { timeInMillis = to }
        var m = (b.get(Calendar.YEAR) - a.get(Calendar.YEAR)) * 12 + (b.get(Calendar.MONTH) - a.get(Calendar.MONTH))
        if (b.get(Calendar.DAY_OF_MONTH) < a.get(Calendar.DAY_OF_MONTH)) m -= 1
        return max(0, m)
    }

    /**
     * What to set aside each month to reach the target by its date (rounded up to the paisa), and — when the goal has a
     * start date — whether the amount saved is at least the even share expected by now.
     */
    fun sinking(target: Double, saved: Double, startMillis: Long?, targetMillis: Long, now: Long): Sinking {
        val t = Ledger.paise(target.coerceAtLeast(0.0)); val s = Ledger.paise(saved.coerceAtLeast(0.0))
        val left = max(0L, t - s)
        val months = monthsBetween(now, targetMillis)
        val overdue = targetMillis < now && left > 0
        val monthly = when { left == 0L -> 0L; months == 0 -> left; else -> (left + months - 1) / months }
        val expected = startMillis?.takeIf { it < targetMillis }?.let { st ->
            val total = max(1, monthsBetween(st, targetMillis)); val done = monthsBetween(st, now).coerceIn(0, total)
            t * done / total
        }
        return Sinking(t, s, months, monthly, expected, expected?.let { s >= it }, left == 0L, overdue)
    }

    // ---------- yearly and financial-year summaries ----------

    data class Period(val from: Long, val to: Long, val label: String)

    /** Indian financial year that starts on 1 April of [startYear]: "FY 2026-27". */
    fun financialYear(startYear: Int): Period {
        val a = Calendar.getInstance().apply { clear(); set(startYear, Calendar.APRIL, 1, 0, 0, 0) }.timeInMillis
        val b = Calendar.getInstance().apply { clear(); set(startYear + 1, Calendar.APRIL, 1, 0, 0, 0) }.timeInMillis - 1
        return Period(a, b, "FY $startYear-${(startYear + 1) % 100}".replace(Regex("-(\\d)$"), "-0$1"))
    }

    fun financialYearOf(at: Long): Period {
        val c = Calendar.getInstance().apply { timeInMillis = at }
        return financialYear(if (c.get(Calendar.MONTH) >= Calendar.APRIL) c.get(Calendar.YEAR) else c.get(Calendar.YEAR) - 1)
    }

    fun calendarYear(year: Int): Period {
        val a = Calendar.getInstance().apply { clear(); set(year, Calendar.JANUARY, 1, 0, 0, 0) }.timeInMillis
        val b = Calendar.getInstance().apply { clear(); set(year + 1, Calendar.JANUARY, 1, 0, 0, 0) }.timeInMillis - 1
        return Period(a, b, "$year")
    }

    data class Summary(
        val period: Period,
        val incomePaise: Long, val spentPaise: Long, val refundsPaise: Long, val savedPaise: Long,
        val investedPaise: Long, val withdrawnPaise: Long,
        val byCategory: List<Pair<String, Long>>,
        /** Spending per calendar month inside the period, in order. */
        val byMonth: List<Pair<Long, Long>>,
        val biggest: Map<String, Any?>?,
        /** Totals of categories people usually keep records of at tax time (the person decides what applies). */
        val records: List<Pair<String, Long>>,
        val entries: Int
    )

    private val RECORD_CATEGORIES = listOf("Insurance", "Investments", "Health", "Education", "Rent", "Donations", "EMI")

    fun summary(ledger: List<Map<String, Any?>>, period: Period, include: (Map<String, Any?>) -> Boolean = { true }): Summary {
        val t = Ledger.totals(ledger, period.from, period.to, include)
        val inPeriod = ledger.filter { r -> (r.l("dateMillis") ?: -1L) in period.from..period.to && include(r) && Ledger.live(r) && Ledger.isPosted(r) }
        val inv = inPeriod.filter { it.s(Investments.FLOW_KEY) in setOf(Investments.CONTRIBUTION, Investments.WITHDRAWAL) }
        val months = ArrayList<Pair<Long, Long>>()
        val c = Calendar.getInstance().apply { timeInMillis = period.from }
        while (c.timeInMillis <= period.to) {
            val a = c.timeInMillis; c.add(Calendar.MONTH, 1); val b = minOf(c.timeInMillis - 1, period.to)
            months += a to Ledger.totals(ledger, a, b, include).spent
        }
        val cats = inPeriod.filter { Ledger.isSpend(it) || it.s(Investments.FLOW_KEY) == Investments.CONTRIBUTION }
            .groupBy { it.s("category").ifBlank { "Other" } }.mapValues { (_, v) -> v.sumOf { Ledger.paise(Ledger.spendAmount(it)) } }
        return Summary(period, t.income, t.spent, t.refunds, t.saved,
            inv.filter { it.s(Investments.FLOW_KEY) == Investments.CONTRIBUTION }.sumOf { Ledger.paiseOf(it) },
            inv.filter { it.s(Investments.FLOW_KEY) == Investments.WITHDRAWAL }.sumOf { Ledger.paiseOf(it) },
            t.byCategory.filter { it.second > 0 }, months,
            t.spends.maxByOrNull { Ledger.paise(Ledger.spendAmount(it)) },
            RECORD_CATEGORIES.mapNotNull { k -> cats.entries.filter { it.key.equals(k, true) }.sumOf { it.value }.takeIf { it > 0 }?.let { k to it } },
            inPeriod.size)
    }

    // ---------- salary ----------

    data class SalaryMonth(val year: Int, val month: Int, val paise: Long, val credits: Int, val lastDay: Int, val mainDay: Int = lastDay)
    data class Salary(
        val months: List<SalaryMonth>,
        /** Usual day of the month the salary arrives (the median of recent months); null before two months. */
        val usualDay: Int?,
        /** Change of the latest full month against the one before, in paise; null before two months. */
        val changePaise: Long?,
        /** True when this month has no salary yet and the usual day (plus 3 days' grace) has passed. */
        val lateThisMonth: Boolean
    )

    /** "Salary advance repaid to a friend", a refund or a loan is not pay, even if the word salary appears. */
    private val notSalaryWords = Regex("""\b(advance|repaid|repayment|returned|refund|reversal|loan|borrow\w*|lent|owed)\b""", RegexOption.IGNORE_CASE)
    private val salaryWords = Regex("""\b(salary|payroll|sal\s*cr|stipend)\b""", RegexOption.IGNORE_CASE)

    /** Income entries that are salary: category "Salary", or salary words in the title or merchant. */
    fun isSalary(r: Map<String, Any?>): Boolean = Ledger.live(r) && Ledger.isIncome(r) &&
        (r.s("category").equals("Salary", true) ||
            (salaryWords.containsMatchIn(r.s("title") + " " + r.s("merchant")) && !notSalaryWords.containsMatchIn(r.s("title") + " " + r.s("merchant"))))

    /** Salary per calendar month, newest first, from the ledger; nothing is estimated. */
    fun salary(ledger: List<Map<String, Any?>>, now: Long): Salary {
        val cal = Calendar.getInstance()
        val byMonth = ledger.filter(::isSalary).mapNotNull { r ->
            val at = r.l("dateMillis") ?: return@mapNotNull null
            cal.timeInMillis = at
            Triple(cal.get(Calendar.YEAR) * 12 + cal.get(Calendar.MONTH), cal.get(Calendar.DAY_OF_MONTH), Ledger.paise(r.n("amountInr") ?: 0.0))
        }.groupBy { it.first }
        val months = byMonth.map { (ym, l) -> SalaryMonth(ym / 12, ym % 12, l.sumOf { it.third }, l.size, l.maxOf { it.second }, l.maxByOrNull { it.third }!!.second) }
            .sortedByDescending { it.year * 12 + it.month }
        cal.timeInMillis = now
        val thisYm = cal.get(Calendar.YEAR) * 12 + cal.get(Calendar.MONTH)
        val today = cal.get(Calendar.DAY_OF_MONTH)
        val past = months.filter { it.year * 12 + it.month < thisYm }
        val usual = past.take(6).map { it.mainDay }.sorted().takeIf { it.size >= 2 }?.let { it[it.size / 2] }
        val change = if (past.size >= 2) past[0].paise - past[1].paise else null
        val hasThis = months.any { it.year * 12 + it.month == thisYm }
        val late = usual != null && !hasThis && today > (usual + 3).coerceAtMost(cal.getActualMaximum(Calendar.DAY_OF_MONTH))
        return Salary(months, usual, change, late)
    }
}
