package com.familyhub.app.money

import kotlin.math.pow
import kotlin.math.roundToLong

/**
 * "What if I prepay?" for a loan (2.2): the effect of a part-prepayment or of closing the loan now, from the outstanding
 * principal, the yearly rate and the EMI. Month by month in whole paise, so the last, smaller EMI and the interest are
 * exact for the person's own figures. Bank prepayment or foreclosure charges are not known here and are not included;
 * the screen says so. Nothing is changed or recorded by this calculation.
 */
object LoanPrepay {
    /** Months left and interest still to pay when the balance is repaid with a fixed EMI. Null if the EMI never repays it. */
    data class Payoff(val months: Int, val interestPaise: Long)

    fun payoff(balancePaise: Long, annualRatePct: Double, emiPaise: Long, maxMonths: Int = 1200): Payoff? {
        if (balancePaise <= 0) return Payoff(0, 0)
        if (emiPaise <= 0 || !annualRatePct.isFinite() || annualRatePct < 0) return null
        val r = annualRatePct / 1200.0
        var bal = balancePaise
        var months = 0
        var interest = 0L
        while (bal > 0) {
            val i = (bal * r).roundToLong()
            if (emiPaise <= i) return null          // the EMI does not even cover the interest
            val pay = minOf(emiPaise, bal + i)
            bal = bal + i - pay
            interest += i
            if (++months > maxMonths) return null
        }
        return Payoff(months, interest)
    }

    /** EMI that repays [balancePaise] in [months] at the yearly rate, in paise (rounded up so the loan is repaid in time). */
    fun emiFor(balancePaise: Long, annualRatePct: Double, months: Int): Long {
        if (months <= 0 || balancePaise <= 0) return 0
        val r = annualRatePct / 1200.0
        val e = if (r == 0.0) balancePaise.toDouble() / months else balancePaise * r * (1 + r).pow(months) / ((1 + r).pow(months) - 1)
        return kotlin.math.ceil(e).toLong()
    }

    enum class Mode { REDUCE_TENURE, REDUCE_EMI }

    data class Effect(
        val prepayPaise: Long,
        val before: Payoff,
        val after: Payoff,
        /** EMI after the prepayment: unchanged when the tenure is reduced. */
        val emiAfterPaise: Long,
        val interestSavedPaise: Long,
        val monthsSaved: Int,
        /** True when the prepayment repays everything that is outstanding (closing the loan). */
        val closes: Boolean
    )

    /**
     * Effect of prepaying [prepayPaise] now. Reduce tenure keeps the EMI and ends the loan sooner; reduce EMI keeps the
     * months left and lowers the EMI. A prepayment at or above the outstanding principal closes the loan. Null when the
     * inputs cannot describe a loan that is being repaid (no balance, or an EMI that does not cover the interest).
     */
    fun effect(balancePaise: Long, annualRatePct: Double, emiPaise: Long, prepayPaise: Long, mode: Mode): Effect? {
        if (balancePaise <= 0 || prepayPaise <= 0) return null
        val before = payoff(balancePaise, annualRatePct, emiPaise) ?: return null
        val left = balancePaise - minOf(prepayPaise, balancePaise)
        if (left == 0L) return Effect(balancePaise, before, Payoff(0, 0), 0, before.interestPaise, before.months, closes = true)
        val emiAfter = if (mode == Mode.REDUCE_TENURE) emiPaise else emiFor(left, annualRatePct, before.months)
        val after = payoff(left, annualRatePct, emiAfter) ?: return null
        return Effect(prepayPaise, before, after, emiAfter, before.interestPaise - after.interestPaise, before.months - after.months, closes = false)
    }
}
