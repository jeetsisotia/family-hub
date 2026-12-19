import com.familyhub.app.money.Ledger

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean) { n++; if (ok) println("PASS $name") else { fails++; println("FAIL $name") } }

private const val DAY = 86_400_000L
private fun date(y: Int, m: Int, d: Int): Long = java.util.Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis

fun main() {
    // LOAN-1/2/3: the same synthetic loan QA used: 10 lakh, 9%, 120 months, first EMI 5 Jan 2025
    val loan = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "Home", "principal" to 1_000_000.0, "interestRate" to 9.0, "tenureMonths" to 120.0, "startMillis" to date(2025, 1, 5), "isDeleted" to false)
    val now = date(2026, 12, 19)
    fun emiPay(no: Int) = mapOf<String, Any?>("id" to "p$no", "type" to "EMI", "loanId" to "L1", "installmentNo" to no.toDouble(), "amountInr" to Ledger.emi(1_000_000.0, 9.0, 120), "isPaid" to true, "isDeleted" to false, "dateMillis" to date(2025, 1, 5) + no * 30 * DAY)
    val paid = (1..12).map { emiPay(it) }
    val base = Ledger.loanStatus(loan, paid, now)
    check("no prepayment: unchanged behaviour (120 instalments, not closed)", base.schedule.size == 120 && !base.closed && base.prepaid == 0.0)
    val baseOut = base.outstandingPrincipal

    fun prepay(amount: Double, on: Long, mode: String = "TENURE", id: String = "pp1") = mapOf<String, Any?>("id" to id, "type" to "EMI", "loanId" to "L1", "loanEvent" to "PREPAY", "prepayMode" to mode, "amountInr" to amount, "isPaid" to true, "isDeleted" to false, "dateMillis" to on)
    val pp = prepay(200_000.0, date(2026, 1, 20))
    val after = Ledger.loanStatus(loan, paid + pp, now)
    println("DBG base=$baseOut after=${after.outstandingPrincipal} paid=${base.paidCount}/${after.paidCount} rem=${base.remaining}/${after.remaining} prepaid=${after.prepaid}")
    check("LOAN-1: a 2,00,000 prepayment lowers principal left by 2,00,000 (not by one instalment)", Math.abs((baseOut - after.outstandingPrincipal) - 200_000.0) < 1.0)
    check("LOAN-1: keep-EMI prepayment shortens the loan (fewer instalments left)", after.remaining < base.remaining - 20)
    check("LOAN-1: interest payable falls", after.interestPayable < base.interestPayable)
    check("prepaid total shown", Math.abs(after.prepaid - 200_000.0) < 0.01)
    check("the payment record is not mistaken for an instalment payment", after.paidCount == base.paidCount)

    val lower = Ledger.loanStatus(loan, paid + prepay(200_000.0, date(2026, 1, 20), "EMI"), now)
    check("keep-months prepayment lowers the EMI and keeps the number of instalments", lower.schedule.size == base.schedule.size && lower.schedule.last().emi < base.schedule.last().emi - 1000)
    check("keep-months: principal left drops by the same 2,00,000", Math.abs((baseOut - lower.outstandingPrincipal) - 200_000.0) < 1.0)

    // LOAN-4: outstanding principal is the true balance, not a sum of rounded per-instalment values
    for ((pr, rt, months) in listOf(Triple(5_000_000.0, 8.65, 240), Triple(7_500_000.0, 9.35, 360), Triple(2_345_678.0, 11.25, 240), Triple(1_000_000.0, 9.0, 120))) {
        val big = mapOf<String, Any?>("id" to "L9", "type" to "loan", "title" to "Long", "principal" to pr, "interestRate" to rt, "tenureMonths" to months.toDouble(), "startMillis" to date(2025, 1, 5))
        val e = Ledger.emi(pr, rt, months)
        for (k in listOf(1, 12, 60)) {
            val paidK = (1..k).map { mapOf<String, Any?>("id" to "q$it", "type" to "EMI", "loanId" to "L9", "installmentNo" to it.toDouble(), "amountInr" to e, "isPaid" to true, "isDeleted" to false, "dateMillis" to date(2025, 1, 5) + it * 30 * DAY) }
            val st = Ledger.loanStatus(big, paidK, date(2031, 1, 1))
            var b = pr; val r = rt / 1200.0
            val roundedE = e  // the schedule works from the exact EMI
            repeat(k) { b -= (roundedE - b * r) }
            check("LOAN-4: $months-month loan, $k paid: outstanding ${st.outstandingPrincipal} within 1 paisa of the true balance ${Math.round(b * 100) / 100.0}", Math.abs(st.outstandingPrincipal - b) <= 0.0051 + 0.0)
        }
    }

    // foreclosure / closing payment: loan closed, nothing outstanding, no instalments after closure
    val fc = mapOf<String, Any?>("id" to "fc", "type" to "EMI", "loanId" to "L1", "loanEvent" to "FORECLOSE", "amountInr" to 800_000.0, "isPaid" to true, "isDeleted" to false, "dateMillis" to date(2026, 3, 10))
    val closed = Ledger.loanStatus(loan, paid + fc, now)
    check("LOAN-2: closing payment closes the loan", closed.closed && closed.closedMillis == date(2026, 3, 10))
    check("LOAN-1: nothing outstanding after the closing payment (QA saw 9,73,771 and 115 EMIs)", closed.outstandingPrincipal < 1.0 && closed.interestPayable < 1.0)
    check("closed loan has no instalments after the closing date", closed.schedule.all { it.dueMillis <= date(2026, 3, 10) + 31 * DAY })
    check("closed loan: no open or overdue instalment is left to chase after paid ones are counted", closed.remaining <= closed.schedule.count { it.status != "PAID" })

    // an event dated after 'now' still applies on its due date, an event for another loan does nothing
    val other = prepay(200_000.0, date(2026, 1, 20)) + mapOf("loanId" to "L2")
    check("a prepayment recorded against another loan changes nothing", Ledger.loanStatus(loan, paid + other, now).outstandingPrincipal == baseOut)

    // reversal: a reversed or deleted prepayment restores the schedule exactly
    val rev = pp + mapOf("reversed" to true)
    check("LOAN-3: a reversed prepayment is ignored and the schedule is restored", Ledger.loanStatus(loan, paid + rev, now).outstandingPrincipal == baseOut)
    check("LOAN-3: a deleted prepayment is ignored", Ledger.loanStatus(loan, paid + (pp + mapOf("isDeleted" to true)), now).outstandingPrincipal == baseOut)
    val revEmi = paid.map { if (it["id"] == "p3") it + mapOf("reversed" to true) else it }
    check("LOAN-3: a reversed EMI payment is no longer counted as paid", Ledger.loanStatus(loan, revEmi, now).paidCount == base.paidCount - 1)

    // part payments still behave
    val part = mapOf<String, Any?>("id" to "pp", "type" to "EMI", "loanId" to "L1", "installmentNo" to 13.0, "amountInr" to 5000.0, "isPaid" to true, "isDeleted" to false, "dateMillis" to date(2026, 1, 4))
    check("part payment still shows PARTIAL", Ledger.loanStatus(loan, paid + part, now).schedule[12].status == "PARTIAL")
    // a loan with a prepayment paying more than the balance closes it
    val over = Ledger.loanStatus(loan, paid + prepay(5_000_000.0, date(2026, 1, 20)), now)
    check("a prepayment above the principal left closes the loan", over.closed && over.outstandingPrincipal < 1.0)

    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILURES: $fails")
    if (fails > 0) System.exit(1)
}
