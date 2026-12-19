// QA-owned, independent of Primary's LoanPaymentsTest. Build 369 candidate (PR #287): a loan payment divides into principal, interest, fee, penalty,
// foreclosure charge, refundable excess and unallocated. Properties: parts conserve the cash, only the right parts count as spending, the account
// falls by the whole amount once, a refund of the excess lowers what is due back and nothing else.  Synthetic data only.
// Build: kotlinc Ledger.kt EmiLink.kt LoanPayments.kt QaLoanPartsPropertyTest.kt   (QA_STRICT_LOAN=1 makes findings fail)
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.LoanPayments
import java.util.Calendar

private var fails = 0; private var n = 0; private var findings = 0
private fun check(name: String, ok: Boolean, d: String = "") { n++; if (!ok) { fails++; println("FAIL $name $d") } }
private fun finding(name: String, d: String) { findings++; println("FINDING $name: $d"); if (System.getenv("QA_STRICT_LOAN") == "1") { fails++ } }
private fun at(y: Int, m: Int, d: Int) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis
private var seed = 20261220L
private fun rnd(b: Int): Int { seed = (seed * 6364136223846793005L + 1442695040888963407L); return ((seed ushr 33) % b).toInt() }

fun main() {
    val now = at(2027, 6, 1)
    val acct = mapOf<String, Any?>("id" to "A1", "type" to "account", "title" to "QA bank", "openingBalance" to 1_000_000.0, "openingDateMillis" to at(2024, 1, 1), "isDeleted" to false)
    var refundDouble = 0; var refundCases = 0
    for (iter in 1..600) {
        val loan = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "QA loan", "principal" to 500000.0, "interestRate" to 9.0, "tenureMonths" to 60.0, "startMillis" to at(2025, 1, 1), "isDeleted" to false)
        val outstanding = 50_000_00L + rnd(400_000_00)
        val amount = 10_000_00L + rnd(600_000_00)
        fun part() = if (rnd(3) == 0) rnd(maxOf(1, (amount / 6).toInt())).toLong() else 0L
        val parts = LoanPayments.Parts(part(), part(), part(), part(), part())
        val event = if (rnd(3) == 0) "FORECLOSE" else "PREPAY"
        val tag = "iter=$iter ev=$event amt=$amount out=$outstanding parts=$parts"
        val sp = LoanPayments.split(event, amount, outstanding, parts)
        if (parts.sum >= amount) { check("parts that leave nothing for the loan are refused $tag", sp == null); continue }
        check("split exists $tag", sp != null); if (sp == null) continue
        check("conservation: parts add up to the cash $tag", sp.total == amount)
        check("no negative part $tag", listOf(sp.principal, sp.interest, sp.fee, sp.penalty, sp.foreclosureCharge, sp.excess, sp.unallocated).all { it >= 0 })
        check("principal never above what is owed $tag", sp.principal <= outstanding)
        check("principal is the rest up to the balance $tag", sp.principal == minOf(amount - parts.sum, outstanding))
        check("stated parts kept exactly $tag", sp.interest == parts.interest && sp.fee == parts.fee && sp.penalty == parts.penalty && sp.foreclosureCharge == parts.foreclosureCharge && sp.excess == parts.excess)
        check("anything above the balance is unallocated, never guessed as interest $tag", sp.unallocated == (amount - parts.sum) - sp.principal)
        check("expense = everything except principal and refundable excess $tag", sp.expense == amount - sp.principal - sp.excess)
        val on = at(2026, 1 + rnd(11), 1 + rnd(28))
        val rec = LoanPayments.eventRecord(loan, event, "TENURE", amount, sp, on, "A1" to "QA bank", "u", "QA", now, "op-$iter") + mapOf("id" to LoanPayments.eventId("L1", event, "op-$iter"), "isPaid" to true)
        val bal = Ledger.accountBalance(acct, listOf(rec), emptyList())
        check("account falls by the whole amount once $tag", Math.round(bal.moneyOut * 100.0) == amount, "${bal.moneyOut}")
        check("spendAmount = expense $tag", Math.round(Ledger.spendAmount(rec) * 100.0) == sp.expense, "${Ledger.spendAmount(rec)} vs ${sp.expense}")
        check("excess due = declared excess $tag", Ledger.loanExcessDuePaise(listOf(rec)) == sp.excess)
        check("liability falls by principal only $tag", Ledger.loanLiabilityPaise(rec) == sp.principal)
        val sm = LoanPayments.summary("L1", listOf(rec), false)
        check("summary: cash $tag", sm.cashOut == amount)
        // a deleted / reversed payment owes nothing back
        check("reversed payment: no excess due $tag", Ledger.loanExcessDuePaise(listOf(rec + mapOf("reversed" to true))) == 0L)
        check("deleted payment: no excess due $tag", Ledger.loanExcessDuePaise(listOf(rec + mapOf("isDeleted" to true))) == 0L)
        // the lender refunds part of the excess: due falls, spending must not fall (the excess was never spending)
        if (sp.excess > 100) {
            refundCases++
            val back = sp.excess / 2
            val refunded = rec + mapOf("refundAmount" to Ledger.rupees(back))
            check("a refund of the excess lowers what is due back $tag", Ledger.loanExcessDuePaise(listOf(refunded)) == sp.excess - back)
            val spendAfter = Math.round(Ledger.spendAmount(refunded) * 100.0)
            if (spendAfter != sp.expense) refundDouble++
        }
    }
    if (refundDouble > 0) finding("EXCESS-1", "$refundDouble of $refundCases payments: when the lender refunds part of a declared excess (refundAmount on the payment), spending falls by the refund although the excess was never spending, so the refund is deducted twice (once from the excess due, once from spending). Spending is understated by the refund.")
    println(if (fails == 0) "ALL PASSED ($n checks, $findings finding(s))" else "FAILED $fails of $n")
    if (fails != 0) kotlin.system.exitProcess(1)
}
