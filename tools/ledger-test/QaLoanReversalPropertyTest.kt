// QA-owned. Build 369 candidate (PR #287 c43b5b83, REV-1): a reversed loan payment is not posted anywhere (balance, spending, cash flow, loan, excess due,
// loan screen summary); Restore brings everything back; the same holds for a bank debit that carries a linked payment. Synthetic data only.
// Build: kotlinc Ledger.kt EmiLink.kt LoanPayments.kt QaLoanReversalPropertyTest.kt
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.LoanPayments
import java.util.Calendar

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean, d: String = "") { n++; if (!ok) { fails++; println("FAIL $name $d") } }
private fun at(y: Int, m: Int, d: Int) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis
private var seed = 20261221L
private fun rnd(b: Int): Int { seed = (seed * 6364136223846793005L + 1442695040888963407L); return ((seed ushr 33) % b).toInt() }

fun main() {
    val now = at(2027, 6, 1)
    val acct = mapOf<String, Any?>("id" to "A1", "type" to "account", "title" to "QA bank", "openingBalance" to 1_000_000.0, "openingDateMillis" to at(2024, 1, 1), "isDeleted" to false)
    val loan = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "QA loan", "principal" to 500000.0, "interestRate" to 9.0, "tenureMonths" to 60.0, "startMillis" to at(2025, 1, 1), "isDeleted" to false)
    val from = at(2026, 1, 1); val to = at(2026, 12, 31)
    fun sum(r: List<Map<String, Any?>>) = Ledger.summary(mapOf("expenses" to r, "items" to listOf(acct, loan)), from, to, now, null)
    val none = sum(emptyList()); val balNone = Ledger.accountBalance(acct, emptyList(), emptyList())
    val statNone = Ledger.loanStatus(loan, emptyList(), now)
    for (iter in 1..300) {
        val amount = 10_000_00L + rnd(300_000_00)
        val sp = LoanPayments.split("PREPAY", amount, 400_000_00L, LoanPayments.Parts(interest = rnd((amount / 5).toInt()).toLong(), excess = if (rnd(2) == 0) rnd((amount / 5).toInt()).toLong() else 0L))!!
        val ev = LoanPayments.eventRecord(loan, "PREPAY", "TENURE", amount, sp, at(2026, 1 + rnd(11), 1 + rnd(28)), "A1" to "QA bank", "u", "QA", now, "op-$iter") + mapOf("id" to "ev", "isPaid" to true)
        val rev = ev + mapOf("reversed" to true)
        val tag = "iter $iter amt=$amount"
        check("reversed: account as without it ($tag)", Ledger.accountBalance(acct, listOf(rev), emptyList()).let { it.moneyOut == balNone.moneyOut && it.balance == balNone.balance })
        val s = sum(listOf(rev))
        check("reversed: spending, income and bank as without it ($tag)", s.spent == none.spent && s.income == none.income && s.bank == none.bank, "${s.spent} ${s.bank}")
        check("reversed: loan as without it ($tag)", Math.abs(Ledger.loanStatus(loan, listOf(rev), now).outstandingPrincipal - statNone.outstandingPrincipal) < 0.011)
        check("reversed: no excess due ($tag)", Ledger.loanExcessDuePaise(listOf(rev)) == 0L)
        check("reversed: loan screen summary empty ($tag)", LoanPayments.summary("L1", listOf(rev), false).cashOut == 0L)
        check("reversed: isPosted false ($tag)", !Ledger.isPosted(rev) && !Ledger.isSpend(rev))
        // restore
        val back = rev + mapOf("reversed" to false)
        check("restored: account out ($tag)", Math.round(Ledger.accountBalance(acct, listOf(back), emptyList()).moneyOut * 100.0) == amount)
        check("restored: spending ($tag)", Math.round(sum(listOf(back)).spent * 100.0) == sp.expense)
        check("restored: excess due ($tag)", Ledger.loanExcessDuePaise(listOf(back)) == sp.excess)
        check("restored: loan screen ($tag)", LoanPayments.summary("L1", listOf(back), false).cashOut == amount)
        // linked bank debit carrying the payment
        val debit = mapOf<String, Any?>("id" to "d1", "type" to "EXPENSE", "title" to "BANK", "amountInr" to Ledger.rupees(amount), "dateMillis" to ev["dateMillis"], "accountId" to "A1", "account" to "QA bank", "isPaid" to true, "isDeleted" to false)
        val plan = LoanPayments.linkToBankDebit(ev, debit, now); if (!plan.ok) { check("link ok ($tag)", false, plan.problem ?: ""); continue }
        val linked = plan.changes.map { it.rec + it.fields }
        val ld = linked.first { it["id"] == "d1" }; val others = linked.filter { it["id"] != "d1" }
        val rl = listOf(ld + mapOf("reversed" to true)) + others
        val sr = sum(rl)
        check("reversed linked debit: nothing counts ($tag)", sr.spent == none.spent && sr.bank == none.bank && Ledger.accountBalance(acct, rl, emptyList()).moneyOut == 0.0, "${sr.spent}")
        check("reversed linked debit: loan as without it ($tag)", Math.abs(Ledger.loanStatus(loan, rl, now).outstandingPrincipal - statNone.outstandingPrincipal) < 0.011)
        val rr = listOf(ld + mapOf("reversed" to false)) + others
        check("restored linked debit: once ($tag)", Math.round(Ledger.accountBalance(acct, rr, emptyList()).moneyOut * 100.0) == amount && Math.round(sum(rr).spent * 100.0) == sp.expense)
    }
    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILED $fails of $n")
    if (fails != 0) kotlin.system.exitProcess(1)
}
