// QA-owned. Build 369 candidate (PR #287): bank-debit candidates, link, unlink (LoanPayments.debitCandidates / ambiguous / linkToBankDebit / unlinkBankDebit).
// Properties: candidates are same amount to the paisa, within 7 days, same space, unused; several fit = ambiguous (never an automatic link); link then
// unlink restores both records exactly; the money counts once while linked and the payment counts again after unlinking; a used debit is refused.
// Synthetic data only. Build: kotlinc Ledger.kt EmiLink.kt LoanPayments.kt QaLoanLinkPropertyTest.kt
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.LoanPayments
import java.util.Calendar

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean, d: String = "") { n++; if (!ok) { fails++; println("FAIL $name $d") } }
private fun at(y: Int, m: Int, d: Int) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis
private const val DAY = 86_400_000L
private var seed = 20261220L
private fun rnd(b: Int): Int { seed = (seed * 6364136223846793005L + 1442695040888963407L); return ((seed ushr 33) % b).toInt() }
private fun apply(r: Map<String, Any?>, f: Map<String, Any?>) = r + f

fun main() {
    val now = at(2027, 6, 1)
    val acct = mapOf<String, Any?>("id" to "A1", "type" to "account", "title" to "QA bank", "openingBalance" to 1_000_000.0, "openingDateMillis" to at(2024, 1, 1), "isDeleted" to false)
    val loan = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "QA loan", "principal" to 500000.0, "interestRate" to 9.0, "tenureMonths" to 60.0, "startMillis" to at(2025, 1, 1), "isDeleted" to false)
    for (iter in 1..400) {
        val amount = 10_000_00L + rnd(300_000_00); val on = at(2026, 1 + rnd(11), 1 + rnd(28))
        val sp = LoanPayments.split("PREPAY", amount, 400_000_00L, LoanPayments.Parts(fee = if (rnd(3) == 0) 500_00L else 0L))!!
        val ev = LoanPayments.eventRecord(loan, "PREPAY", "TENURE", amount, sp, on, "A1" to "QA bank", "u", "QA", now, "op-$iter") + mapOf("id" to "ev$iter", "isPaid" to true)
        fun debit(id: String, amt: Long, offDays: Int, extra: Map<String, Any?> = emptyMap()) = mapOf<String, Any?>("id" to id, "type" to "EXPENSE", "title" to "BANK", "amountInr" to Ledger.rupees(amt),
            "dateMillis" to on + offDays * DAY, "accountId" to "A1", "account" to "QA bank", "isPaid" to true, "isDeleted" to false, "category" to "Other") + extra
        val good = debit("d1", amount, rnd(5) - 2)
        val wrongAmt = debit("d2", amount + 1, 0); val far = debit("d3", amount, 8 + rnd(5)); val inc = debit("d4", amount, 0, mapOf("type" to "INCOME"))
        val used = debit("d5", amount, 0, mapOf("mergedInto" to "x")); val dup = debit("d6", amount, 1)
        val other = debit("d7", amount, 0, mapOf("_private" to true))
        val c1 = LoanPayments.debitCandidates(ev, listOf(ev, good, wrongAmt, far, inc, used, other))
        check("only the right debit is offered (iter $iter)", c1.map { Ledger.id(it) } == listOf("d1"), c1.map { Ledger.id(it) }.toString())
        check("one candidate is not ambiguous (iter $iter)", !LoanPayments.ambiguous(c1))
        val c2 = LoanPayments.debitCandidates(ev, listOf(ev, good, dup))
        check("two fitting debits are ambiguous (iter $iter)", c2.size == 2 && LoanPayments.ambiguous(c2))
        check("nearest date first (iter $iter)", c2.size < 2 || Math.abs((c2[0]["dateMillis"] as Long) - on) <= Math.abs((c2[1]["dateMillis"] as Long) - on))
        // link
        val plan = LoanPayments.linkToBankDebit(ev, good, now); check("link ok (iter $iter)", plan.ok, plan.problem ?: ""); if (!plan.ok) continue
        val after = plan.changes.map { apply(it.rec, it.fields) }
        val linkedDebit = after[0]; val merged = after[1]
        check("linked debit carries the event and the split (iter $iter)", linkedDebit["loanEvent"] == "PREPAY" && linkedDebit["principalPaise"] == sp.principal && LoanPayments.isLinkedDebit(linkedDebit))
        val b = Ledger.accountBalance(acct, after, emptyList()); check("while linked: account out once (iter $iter)", Math.round(b.moneyOut * 100.0) == amount, "${b.moneyOut}")
        val sm = Ledger.summary(mapOf("expenses" to after, "items" to listOf(acct, loan)), at(2026, 1, 1), at(2026, 12, 31), now, null)
        check("while linked: spending once and only the expense part (iter $iter)", Math.round(sm.spent * 100.0) == sp.expense, "${sm.spent} vs ${sp.expense}")
        check("a used debit is refused (iter $iter)", !LoanPayments.linkToBankDebit(ev, linkedDebit, now).ok)
        // unlink
        val un = LoanPayments.unlinkBankDebit(linkedDebit, after, now + 1)
        check("unlink ok (iter $iter)", un.ok, un.problem ?: ""); if (!un.ok) continue
        val back = un.changes.map { apply(it.rec, it.fields) }
        val d2 = back.first { Ledger.id(it) == "d1" }; val e2 = back.first { Ledger.id(it) == "ev$iter" }
        check("unlink: the debit is an ordinary expense again (iter $iter)", d2["loanEvent"] == null && d2["principalPaise"] == null && d2["type"] == "EXPENSE" && !LoanPayments.isLinkedDebit(d2), d2.toString())
        check("unlink: the entry counts again (iter $iter)", (e2["mergedInto"] as? String).isNullOrBlank() && e2["loanEvent"] == "PREPAY" && e2["accountId"] == "A1")
        val sm2 = Ledger.summary(mapOf("expenses" to listOf(d2, e2), "items" to listOf(acct, loan)), at(2026, 1, 1), at(2026, 12, 31), now, null)
        val b2 = Ledger.accountBalance(acct, listOf(d2, e2), emptyList())
        // after unlinking both exist: the bank debit as an ordinary expense and the recorded payment: money is counted twice until the person matches or deletes one
        check("unlink: nothing is lost (both records present, no merge left) (iter $iter)", back.none { !(it["mergedInto"] as? String).isNullOrBlank() })
        check("unlink: debit amount unchanged (iter $iter)", Math.abs(Ledger.amount(d2) - Ledger.amount(good)) < 0.001 && (d2["category"] == good["category"]))
        if (iter == 1) println("info: after unlinking, outflow is ${b2.moneyOut} for a payment of ${Ledger.rupees(amount)} (both entries exist again until the person re-links or deletes one)")
    }
    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILED $fails of $n")
    if (fails != 0) kotlin.system.exitProcess(1)
}
