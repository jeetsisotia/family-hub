package com.familyhub.app.money

import kotlin.math.abs
import kotlin.math.pow

/**
 * Annualised return of dated money in and out (XIRR), for manual investments (2.2): SIPs, lump sums, withdrawals and
 * a current value the person enters. Only real dated amounts are used — nothing is estimated or fetched. Amounts are
 * paid in (negative, e.g. a SIP instalment) or received / current value (positive), in paise.
 *
 * Solved by bisection on the net present value, which always converges when a root exists in the bracket; returns
 * null when the flows cannot have a return (all one sign, under a day of history, or no root between −99.99 % and
 * +10,000 % a year), so a figure is never invented.
 */
object Xirr {
    data class Flow(val atMillis: Long, val paise: Long)

    private const val DAY = 86_400_000.0

    fun npv(rate: Double, flows: List<Flow>, t0: Long): Double =
        flows.sumOf { f -> f.paise / (1 + rate).pow((f.atMillis - t0) / DAY / 365.0) }

    /** Yearly rate as a fraction (0.12 = 12 % a year), or null when no meaningful return exists. */
    fun xirr(flows: List<Flow>): Double? {
        val fs = flows.filter { it.paise != 0L }.sortedBy { it.atMillis }
        if (fs.size < 2 || fs.none { it.paise < 0 } || fs.none { it.paise > 0 }) return null
        val t0 = fs.first().atMillis
        if (fs.last().atMillis - t0 < DAY) return null
        var lo = -0.9999; var hi = 100.0
        var fLo = npv(lo, fs, t0); val fHi = npv(hi, fs, t0)
        if (!fLo.isFinite() || !fHi.isFinite() || fLo * fHi > 0) return null
        repeat(200) {
            val mid = (lo + hi) / 2
            val fMid = npv(mid, fs, t0)
            if (abs(fMid) < 0.5 || hi - lo < 1e-10) return mid      // within half a paisa of zero
            if (fLo * fMid < 0) hi = mid else { lo = mid; fLo = fMid }
        }
        return (lo + hi) / 2
    }

    /** Money put in, money taken out and the gain, in paise (gain = taken out + current value − put in). */
    data class Summary(val investedPaise: Long, val receivedPaise: Long, val gainPaise: Long, val xirr: Double?)

    fun summary(flows: List<Flow>): Summary {
        val invested = flows.filter { it.paise < 0 }.sumOf { -it.paise }
        val received = flows.filter { it.paise > 0 }.sumOf { it.paise }
        return Summary(invested, received, received - invested, xirr(flows))
    }
}
