import com.familyhub.app.money.Ledger
import com.familyhub.app.money.LoanPayments

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean) { n++; if (ok) println("PASS $name") else { fails++; println("FAIL $name") } }
private fun at(y: Int, m: Int, d: Int) = java.util.Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis
private const val DAY = 86_400_000L

/** LOAN-6 (QA reproduction kept as a strict regression): payments dated on or after the last scheduled due date. */
fun main() {
    val now = at(2027, 6, 1)
    val loan = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "QA loan", "principal" to 100000.0, "interestRate" to 10.0,
        "tenureMonths" to 12.0, "startMillis" to at(2025, 1, 1), "isDeleted" to false)
    val acct = mapOf<String, Any?>("id" to "A1", "type" to "account", "title" to "Bank", "openingBalance" to 500000.0, "openingDateMillis" to at(2024, 12, 1))
    val base = Ledger.loanStatus(loan, emptyList(), now)
    val last = base.schedule.last().dueMillis
    val out0 = base.outstandingPrincipal
    check("no payment, nothing paid: the whole principal is outstanding and every instalment is overdue", Math.abs(out0 - 100000.0) < 1.0 && base.schedule.count { it.status == "OVERDUE" } == 12)

    fun closing(on: Long, amountPaise: Long = Math.round(out0 * 100), id: String = "fc", reversed: Boolean = false, accountId: String? = "A1"): Map<String, Any?> {
        val sp = LoanPayments.split("FORECLOSE", amountPaise, Math.round(out0 * 100), 0)!!
        return LoanPayments.eventRecord(loan, "FORECLOSE", "TENURE", amountPaise, sp, on, accountId?.let { it to "Bank" }, "u", "QA", now) + mapOf("id" to id, "isPaid" to true, "reversed" to reversed)
    }
    // before, on, and 1, 30, 60, 365 days after the last due date
    for ((label, on) in listOf("30 days before" to last - 30 * DAY, "on the last due date" to last, "1 day after" to last + DAY, "30 days after" to last + 30 * DAY,
        "60 days after (QA repro)" to last + 60 * DAY, "365 days after" to last + 365 * DAY)) {
        val s = Ledger.loanStatus(loan, listOf(closing(on)), now)
        check("closing payment $label: loan closed, outstanding 0, nothing overdue, all instalments paid", s.closed && s.outstandingPrincipal == 0.0 && s.schedule.none { it.status == "OVERDUE" } && s.schedule.all { it.status == "PAID" } && s.remaining == 0)
        check("closing payment $label: closed on the payment date", s.closedMillis == on)
    }
    // a closing payment below the balance (lender waives some) still closes; one above (overpayment) closes and the excess is interest
    val below = Ledger.loanStatus(loan, listOf(closing(last + 60 * DAY, Math.round(out0 * 100) - 500_000L)), now)
    check("a closing payment of less than the balance still closes the loan after maturity", below.closed && below.outstandingPrincipal == 0.0)
    val over = closing(last + 60 * DAY, Math.round(out0 * 100) + 1_250_000L)
    check("overpayment: the excess over the principal is unallocated (not assumed to be interest), never negative principal", over["principalPaise"] == Math.round(out0 * 100) && over["interestPaise"] == 0L && over["unallocatedPaise"] == 1_250_000L)
    check("overpayment closes the loan with nothing outstanding", Ledger.loanStatus(loan, listOf(over), now).let { it.closed && it.outstandingPrincipal == 0.0 })

    // part payments after maturity lower the balance, do not mark overdue instalments paid, and a later closing payment finishes it
    fun prepay(on: Long, paise: Long, id: String): Map<String, Any?> {
        val sp = LoanPayments.split("PREPAY", paise, Math.round(out0 * 100), 0)!!
        return LoanPayments.eventRecord(loan, "PREPAY", "TENURE", paise, sp, on, "A1" to "Bank", "u", "QA", now) + mapOf("id" to id, "isPaid" to true)
    }
    val part = Ledger.loanStatus(loan, listOf(prepay(last + 60 * DAY, 3_000_000L, "p1")), now)
    check("part payment after maturity: balance falls by exactly the principal paid (100000 - 30000)", Math.abs(part.outstandingPrincipal - 70000.0) < 0.01 && !part.closed)
    check("part payment after maturity: the overdue instalments are not marked paid", part.schedule.count { it.status == "OVERDUE" } == 12 && part.prepaid == 30000.0)
    val twoParts = Ledger.loanStatus(loan, listOf(prepay(last + 60 * DAY, 3_000_000L, "p1"), prepay(last + 90 * DAY, 2_000_000L, "p2")), now)
    check("two part payments after maturity add up (100000 - 30000 - 20000)", Math.abs(twoParts.outstandingPrincipal - 50000.0) < 0.01)
    val partThenClose = Ledger.loanStatus(loan, listOf(prepay(last + 60 * DAY, 3_000_000L, "p1"), closing(last + 120 * DAY, 7_000_000L, "fc2")), now)
    check("part payment then closing payment after maturity closes the loan", partThenClose.closed && partThenClose.outstandingPrincipal == 0.0 && partThenClose.schedule.all { it.status == "PAID" })
    val cover = Ledger.loanStatus(loan, listOf(prepay(last + 60 * DAY, Math.round(out0 * 100) + 100L, "p3")), now)
    check("a part payment that covers everything left closes the loan", cover.closed && cover.outstandingPrincipal == 0.0)
    // unpaid instalments: some instalments paid on time, the rest still due at maturity
    val pays = (1..4).map { no -> mapOf<String, Any?>("id" to "m$no", "type" to "EMI", "loanId" to "L1", "installmentNo" to no.toDouble(), "amountInr" to base.schedule[no - 1].emi, "isPaid" to true, "dateMillis" to base.schedule[no - 1].dueMillis) }
    val st = Ledger.loanStatus(loan, pays, now)
    val unpaidPrincipal = st.outstandingPrincipal
    check("4 instalments paid: the other 8 remain and carry the rest of the principal", st.paidCount == 4 && unpaidPrincipal > 0 && unpaidPrincipal < out0)
    val sp2 = LoanPayments.split("FORECLOSE", Math.round(unpaidPrincipal * 100), Math.round(unpaidPrincipal * 100), 0)!!
    val fcAfter = LoanPayments.eventRecord(loan, "FORECLOSE", "TENURE", Math.round(unpaidPrincipal * 100), sp2, last + 60 * DAY, null, "u", "QA", now) + mapOf("id" to "fc3", "isPaid" to true)
    val settled = Ledger.loanStatus(loan, pays + fcAfter, now)
    check("closing after maturity with 4 instalments already paid settles the other 8", settled.closed && settled.outstandingPrincipal == 0.0 && settled.paidCount == 12 && settled.schedule.none { it.status == "OVERDUE" })
    val partAfter = Ledger.loanStatus(loan, pays + prepay(last + 60 * DAY, 1_000_000L, "p4"), now)
    check("a part payment after maturity lowers the unpaid principal by exactly its principal", Math.abs((unpaidPrincipal - partAfter.outstandingPrincipal) - 10000.0) < 0.01)

    // reversal and reopening
    check("a reversed closing payment reopens the loan: outstanding as without it", Ledger.loanStatus(loan, listOf(closing(last + 60 * DAY, reversed = true)), now).let { !it.closed && Math.abs(it.outstandingPrincipal - out0) < 0.01 && it.schedule.count { r -> r.status == "OVERDUE" } == 12 })
    check("a deleted closing payment reopens the loan", Ledger.loanStatus(loan, listOf(closing(last + 60 * DAY) + ("isDeleted" to true)), now).let { !it.closed && Math.abs(it.outstandingPrincipal - out0) < 0.01 })
    check("a pending (not posted) closing payment does not close it", Ledger.loanStatus(loan, listOf(closing(last + 60 * DAY) + ("isPaid" to false)), now).closed.not())
    check("a closing payment merged into a bank debit is counted once", Ledger.loanStatus(loan, listOf(closing(last + 60 * DAY) + ("mergedInto" to "d1")), now).closed.not())

    // the QA exact reproduction, strictly
    val repro = Ledger.loanStatus(loan, listOf(closing(last + 60 * DAY)), now)
    check("QA LOAN-6 reproduction: 60 days after the last due date the loan closes (was: outstanding 100000.0, 12 overdue)", repro.outstandingPrincipal == 0.0 && repro.schedule.count { it.status == "OVERDUE" } == 0)

    // net worth reconciles: cash out of the account minus the liability reduction is only the interest/charge part
    val ev = closing(last + 60 * DAY, Math.round(out0 * 100) + 1_250_000L)
    val nwBefore = Ledger.accountBalance(acct, emptyList(), emptyList(), now).balance - base.outstandingPrincipal
    val nwAfter = Ledger.accountBalance(acct, listOf(ev), emptyList(), now).balance - Ledger.loanStatus(loan, listOf(ev), now).outstandingPrincipal
    check("net worth after a late closing payment falls only by the 12,500 above the principal", Math.abs((nwBefore - nwAfter) - 12500.0) < 0.01)
    check("that 12,500 is the only part counted as spending", Math.abs(Ledger.spendAmount(ev) - 12500.0) < 0.01)
    check("the account loses the full 1,12,500 once", Ledger.accountBalance(acct, listOf(ev), emptyList(), now).moneyOut == 112500.0)

    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILURES: $fails")
    if (fails > 0) System.exit(1)
}
