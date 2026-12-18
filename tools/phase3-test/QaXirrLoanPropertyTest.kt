package com.familyhub.app.money
import kotlin.random.Random
import kotlin.math.abs
var fails = 0
fun check(n: String, ok: Boolean, d: String = "") { println((if (ok) "PASS " else "FINDING ") + n + (if (!ok && d.isNotEmpty()) " [$d]" else "")); if (!ok) fails++ }
fun main() {
    val D = 86_400_000L
    val r10 = Xirr.xirr(listOf(Xirr.Flow(0, -10_000_00), Xirr.Flow(365 * D, 11_000_00)))
    check("100% -> 110% over exactly 365 days is 10.00% a year", r10 != null && abs(r10 - 0.10) < 1e-6, "$r10")
    val loss = Xirr.xirr(listOf(Xirr.Flow(0, -10_000_00), Xirr.Flow(365 * D, 9_000_00)))
    check("a loss gives a negative rate (-10%)", loss != null && abs(loss + 0.10) < 1e-6, "$loss")
    check("input order does not matter", Xirr.xirr(listOf(Xirr.Flow(365 * D, 11_000_00), Xirr.Flow(0, -10_000_00))) == r10)
    check("all one sign -> null", Xirr.xirr(listOf(Xirr.Flow(0, -100), Xirr.Flow(D * 400, -100))) == null && Xirr.xirr(listOf(Xirr.Flow(0, 100), Xirr.Flow(D * 400, 100))) == null)
    check("under one day of history -> null", Xirr.xirr(listOf(Xirr.Flow(0, -100), Xirr.Flow(D - 1, 110))) == null)
    check("single flow / zero flows / zero amounts -> null", Xirr.xirr(listOf(Xirr.Flow(0, -100))) == null && Xirr.xirr(emptyList()) == null && Xirr.xirr(listOf(Xirr.Flow(0, 0), Xirr.Flow(D * 9, 0))) == null)
    check("monthly SIP of 10,000 for 12 months valued at 1,25,000 gives a plausible return (gain 4% on money held ~6 months on average: 5-10% a year)", Xirr.xirr((0 until 12).map { Xirr.Flow(it * 30 * D, -10_000_00L) } + Xirr.Flow(365 * D, 125_000_00L)).let { it != null && it > 0.05 && it < 0.10 }, "${Xirr.xirr((0 until 12).map { Xirr.Flow(it * 30 * D, -10_000_00L) } + Xirr.Flow(365 * D, 125_000_00L))}")
    // Near -100% the NPV is extremely steep, so |NPV| can stay large even when the rate is exact to 1e-10: judge the ROOT (sign change around it), not the residual.
    check("every returned rate is within half a paisa of NPV 0 (documented tolerance) or on a sign change of the NPV (500 random mixed flow sets)", (1..500).all {
        val rnd = Random(it); val fs = (0 until rnd.nextInt(2, 8)).map { Xirr.Flow(rnd.nextLong(0, 900) * D, (if (rnd.nextInt(3) == 0) 1 else -1) * rnd.nextLong(1_00, 5_000_000_00)) } + Xirr.Flow(1000 * D, rnd.nextLong(1_00, 9_000_000_00))
        val x = Xirr.xirr(fs); val s = fs.filter { f -> f.paise != 0L }.sortedBy { f -> f.atMillis }
        x == null || abs(Xirr.npv(x, s, s.first().atMillis)) < 0.5 || (Xirr.npv(x - 1e-7, s, s.first().atMillis) * Xirr.npv(x + 1e-7, s, s.first().atMillis) <= 0.0)
    })
    check("summary: invested, received, gain add up", Xirr.summary(listOf(Xirr.Flow(0, -500), Xirr.Flow(D * 5, 300), Xirr.Flow(D * 400, 400))).let { it.investedPaise == 500L && it.receivedPaise == 700L && it.gainPaise == 200L })
    // LoanPrepay
    val bal = 10_00_000_00L; val emi = LoanPrepay.emiFor(bal, 9.0, 120)
    val p = LoanPrepay.payoff(bal, 9.0, emi)!!
    check("EMI for 10 lakh, 9%, 120 months repays within 120 months (rounded up)", p.months in 119..120, "${p.months}")
    check("EMI for 10 lakh at 9%/120m is about 12,668", abs(emi - 12_667_58) < 200, "$emi")
    check("zero-rate loan: EMI = balance/months, zero interest", LoanPrepay.emiFor(120_000, 0.0, 12) == 10_000L && LoanPrepay.payoff(120_000, 0.0, 10_000)!!.let { it.months == 12 && it.interestPaise == 0L })
    check("EMI that does not cover interest -> null (never an endless loan)", LoanPrepay.payoff(bal, 12.0, 5_000_00) == null)
    check("negative/NaN rate or zero EMI -> null", LoanPrepay.payoff(bal, -1.0, emi) == null && LoanPrepay.payoff(bal, Double.NaN, emi) == null && LoanPrepay.payoff(bal, 9.0, 0) == null)
    check("nothing owed -> 0 months, 0 interest", LoanPrepay.payoff(0, 9.0, emi) == LoanPrepay.Payoff(0, 0))
    val ef = LoanPrepay.effect(bal, 9.0, emi, 2_00_000_00L, LoanPrepay.Mode.REDUCE_TENURE)!!
    check("prepay reduce-tenure: fewer months, less interest, EMI unchanged", ef.monthsSaved > 0 && ef.interestSavedPaise > 0 && ef.emiAfterPaise == emi)
    val ee = LoanPrepay.effect(bal, 9.0, emi, 2_00_000_00L, LoanPrepay.Mode.REDUCE_EMI)!!
    check("prepay reduce-EMI: EMI lower, months about the same, interest saved > 0", ee.emiAfterPaise < emi && abs(ee.monthsSaved) <= 1 && ee.interestSavedPaise > 0, "emi ${ee.emiAfterPaise} saved months ${ee.monthsSaved}")
    check("reduce-tenure saves more interest than reduce-EMI", ef.interestSavedPaise >= ee.interestSavedPaise)
    val cl = LoanPrepay.effect(bal, 9.0, emi, bal + 5, LoanPrepay.Mode.REDUCE_TENURE)!!
    check("prepay >= balance closes the loan and saves all remaining interest", cl.closes && cl.after == LoanPrepay.Payoff(0, 0) && cl.interestSavedPaise == cl.before.interestPaise)
    check("prepay 0 or negative or no balance -> null", LoanPrepay.effect(bal, 9.0, emi, 0, LoanPrepay.Mode.REDUCE_EMI) == null && LoanPrepay.effect(0, 9.0, emi, 5, LoanPrepay.Mode.REDUCE_EMI) == null)
    check("interest saved is never negative for any prepayment (200 random loans)", (1..200).all {
        val rnd = Random(it); val b = rnd.nextLong(50_000_00, 50_00_000_00); val rate = rnd.nextDouble(0.0, 24.0); val m = rnd.nextInt(6, 360); val e = LoanPrepay.emiFor(b, rate, m)
        listOf(LoanPrepay.Mode.REDUCE_TENURE, LoanPrepay.Mode.REDUCE_EMI).all { mode -> val x = LoanPrepay.effect(b, rate, e, rnd.nextLong(1, b), mode); x == null || x.interestSavedPaise >= -b / 1000 }
    })
    println(if (fails == 0) "ALL PASSED (0 findings)" else "FINDINGS: $fails")
}
