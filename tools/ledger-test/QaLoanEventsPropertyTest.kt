// QA-owned, independent of Primary's LoanLedgerTest. Property checks of Ledger.loanStatus with PREPAY / FORECLOSE events
// (candidate med-redesign data model: loanEvent, prepayMode "EMI" = lower EMI keep months, other = keep EMI shorten).
// Synthetic loans only. Build: kotlinc Ledger.kt QaLoanEventsPropertyTest.kt  (Ledger.kt from the candidate under test)
import com.familyhub.app.money.Ledger
import java.util.Calendar

// Each instalment is rounded to the paisa, so a sum of n parts can differ from the running balance by up to 0.005*n rupees.
private const val ROUND = 0.005
private var fails = 0; private var n = 0
private var gapMax = 0.0; private var gapCases = 0
private fun check(name: String, ok: Boolean, d: String = "") { n++; if (!ok) { fails++; println("FAIL $name $d") } }
private fun at(y: Int, m: Int, d: Int) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis
private var seed = 20261218L
private fun rnd(b: Int): Int { seed = (seed * 6364136223846793005L + 1442695040888963407L); return ((seed ushr 33) % b).toInt() }

private fun loan(p: Double, rate: Double, months: Int, start: Long) = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "QA", "principal" to p,
    "interestRate" to rate, "tenureMonths" to months.toDouble(), "startMillis" to start, "isDeleted" to false)
private fun emiPay(no: Int, amt: Double) = mapOf<String, Any?>("id" to "e$no", "type" to "EMI", "loanId" to "L1", "installmentNo" to no.toDouble(), "amountInr" to amt, "isPaid" to true, "isDeleted" to false)
private fun ev(id: String, kind: String, amt: Double, on: Long, mode: String = "TENURE") = mapOf<String, Any?>("id" to id, "type" to "EMI", "loanId" to "L1",
    "loanEvent" to kind, "prepayMode" to mode, "amountInr" to amt, "isPaid" to true, "isDeleted" to false, "dateMillis" to on)

fun main() {
    val now = at(2027, 6, 1)
    for (iter in 1..400) {
        val p = (50_000 + rnd(2_000_000)).toDouble(); val rate = if (rnd(8) == 0) 0.0 else 6.0 + rnd(900) / 100.0
        val months = 6 + rnd(240); val start = at(2025, 1 + rnd(12), 1 + rnd(28))
        val l = loan(p, rate, months, start)
        val base = Ledger.loanStatus(l, emptyList(), now)
        val k = rnd(minOf(12, months - 1))
        val paid = (1..k).map { emiPay(it, base.emi) }
        val b0 = Ledger.loanStatus(l, paid, now)
        val due = b0.schedule.map { it.dueMillis }
        // event placed after instalment k has fallen due and before instalment k+1
        val on = if (k == 0) due[0] - 86_400_000L * (1 + rnd(20)) else due[k - 1] + 86_400_000L * (1 + rnd(20))
        val dayBeforeNext = on < due[k]
        val x = (1000 + rnd(maxOf(1, (b0.outstandingPrincipal * 0.8).toInt()))).toDouble()
        val mode = if (rnd(2) == 0) "EMI" else "TENURE"
        run { val lastPaid = b0.schedule.lastOrNull { it.status == "PAID" }; val runBal = lastPaid?.balanceAfter ?: p
              val g = Math.abs(b0.outstandingPrincipal - runBal); if (g > 0.005) gapCases++; if (g > gapMax) gapMax = g
              check("outstanding within rounding of the running balance (n=$months k=$k)", g <= ROUND * b0.schedule.size + 0.02) }
        val pre = ev("pp", "PREPAY", x, on, mode)
        val s = Ledger.loanStatus(l, paid + pre, now)
        val tag = "p=$p r=$rate n=$months k=$k x=$x $mode"
        // conservation: principal repaid by instalments + prepaid == principal
        check("conservation $tag", Math.abs(s.schedule.sumOf { it.principal } + s.prepaid - p) < 0.01 * s.schedule.size + 0.02, "sum=${s.schedule.sumOf { it.principal }} prepaid=${s.prepaid}")
        check("final balance zero $tag", s.schedule.isEmpty() || s.schedule.last().balanceAfter < 0.02)
        check("balance never negative $tag", s.schedule.all { it.balanceAfter > -0.005 })
        check("prepaid equals event amount when below balance $tag", Math.abs(s.prepaid - x) < 0.011)
        // exact drop in principal outstanding when the event sits between instalments k and k+1
        if (dayBeforeNext) check("outstanding falls by exactly the prepayment $tag", Math.abs((b0.outstandingPrincipal - s.outstandingPrincipal) - x) <= ROUND * (s.schedule.size + b0.schedule.size) + 0.02, "drop=${b0.outstandingPrincipal - s.outstandingPrincipal}")
        check("paid count unchanged by a prepayment record $tag", s.paidCount >= b0.paidCount - 0 && (s.schedule.take(k).all { it.status == "PAID" }))
        check("prepayment never raises total interest $tag", s.totalInterest <= b0.totalInterest + 0.05)
        if (mode == "EMI") check("keep-months keeps the instalment count $tag", s.schedule.size == b0.schedule.size, "${s.schedule.size} vs ${b0.schedule.size}")
        else if (rate > 0) check("keep-EMI never lengthens the loan $tag", s.schedule.size <= b0.schedule.size)
        // a bigger prepayment never leaves more interest
        val bigger = Ledger.loanStatus(l, paid + ev("pp", "PREPAY", minOf(x * 1.5, b0.outstandingPrincipal * 0.95), on, mode), now)
        check("bigger prepayment, no more interest $tag", bigger.totalInterest <= s.totalInterest + 0.05)
        // reversal / deletion / other loan / order of records
        check("reversed event = no event $tag", Ledger.loanStatus(l, paid + (pre + mapOf("reversed" to true)), now).let { it.outstandingPrincipal == b0.outstandingPrincipal && it.totalInterest == b0.totalInterest && it.schedule.size == b0.schedule.size })
        check("deleted event = no event $tag", Ledger.loanStatus(l, paid + (pre + mapOf("isDeleted" to true)), now).outstandingPrincipal == b0.outstandingPrincipal)
        check("event of another loan changes nothing $tag", Ledger.loanStatus(l, paid + (pre + mapOf("loanId" to "L9")), now).outstandingPrincipal == b0.outstandingPrincipal)
        val two = paid + pre + ev("pp2", "PREPAY", 500.0, on + 86_400_000L, mode)
        val a = Ledger.loanStatus(l, two, now); val b = Ledger.loanStatus(l, two.reversed(), now)
        check("record order does not matter $tag", a.outstandingPrincipal == b.outstandingPrincipal && a.totalInterest == b.totalInterest && a.schedule.size == b.schedule.size)
        // closing payment
        val fc = Ledger.loanStatus(l, paid + ev("fc", "FORECLOSE", b0.outstandingPrincipal, on), now)
        check("foreclosure closes: nothing outstanding $tag", fc.closed && fc.outstandingPrincipal < 0.02 && fc.interestPayable < 0.02 && fc.remaining == 0, "out=${fc.outstandingPrincipal} rem=${fc.remaining}")
        check("foreclosure caps prepaid at the balance $tag", Math.abs(fc.prepaid - b0.outstandingPrincipal) <= ROUND * b0.schedule.size + 0.02, "prepaid=${fc.prepaid} bal=${b0.outstandingPrincipal}")
        val over = Ledger.loanStatus(l, paid + ev("big", "PREPAY", p * 3, on), now)
        check("over-payment closes and counts only the balance $tag", over.closed && over.prepaid <= p + 0.01 && Math.abs(over.prepaid - b0.outstandingPrincipal) <= ROUND * b0.schedule.size + 0.02, "prepaid=${over.prepaid}")
        // an event before the first instalment lowers the first interest
        if (k == 0) {
            val early = Ledger.loanStatus(l, listOf(ev("e0", "PREPAY", x, start - 5 * 86_400_000L, "TENURE")), now)
            check("event before first instalment still applies $tag", early.prepaid > 0 && early.schedule.first().balanceAfter < base.schedule.first().balanceAfter + 0.01)
        }
    }
    println("INFO outstanding vs running balance: $gapCases of 400 loans differ by more than half a paisa, max gap ${"%.3f".format(gapMax)} rupees")
    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILED $fails of $n")
    if (fails > 0) System.exit(1)
}
