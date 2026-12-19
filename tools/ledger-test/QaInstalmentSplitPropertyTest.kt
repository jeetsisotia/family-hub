// QA-owned. Build 369 candidate (PR #287): the split of one scheduled EMI payment (LoanPayments.instalmentSplit / instalmentFields).
// Properties: parts conserve the cash; a full EMI = scheduled principal + interest; a part payment is wholly unallocated and still counts as spending
// (never as a lower balance, never guessed); an overpayment keeps the extra unallocated; the tolerance (one rupee or 2%) is the only softness.
// Synthetic data only. Build: kotlinc Ledger.kt EmiLink.kt LoanPayments.kt QaInstalmentSplitPropertyTest.kt
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.LoanPayments
import java.util.Calendar

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean, d: String = "") { n++; if (!ok) { fails++; println("FAIL $name $d") } }
private fun at(y: Int, m: Int, d: Int) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis
private var seed = 20261220L
private fun rnd(b: Int): Int { seed = (seed * 6364136223846793005L + 1442695040888963407L); return ((seed ushr 33) % b).toInt() }

fun main() {
    val now = at(2027, 6, 1)
    for (iter in 1..400) {
        val p = (50_000 + rnd(2_000_000)).toDouble(); val rate = 6.0 + rnd(900) / 100.0; val months = 12 + rnd(228)
        val loan = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "QA", "principal" to p, "interestRate" to rate, "tenureMonths" to months.toDouble(), "startMillis" to at(2025, 1, 1), "isDeleted" to false)
        val st = Ledger.loanStatus(loan, emptyList(), now)
        val no = 1 + rnd(minOf(months, 24)); val inst = st.schedule[no - 1]; val emi = Ledger.paise(inst.emi)
        val kind = rnd(6)
        val paid = when (kind) { 0 -> emi; 1 -> emi - rnd(50); 2 -> (emi * 0.5).toLong(); 3 -> emi + 1 + rnd(500_00); 4 -> maxOf(1L, emi - 100 - rnd(1000)); else -> 1L + rnd(emi.toInt() * 2) }
        val tag = "iter=$iter no=$no emi=$emi paid=$paid kind=$kind"
        val sp = LoanPayments.instalmentSplit(inst, paid)
        check("split exists for a positive payment $tag", sp != null); if (sp == null) continue
        check("conservation $tag", sp.total == paid, "$sp")
        check("no negative part $tag", listOf(sp.principal, sp.interest, sp.fee, sp.penalty, sp.foreclosureCharge, sp.excess, sp.unallocated).all { it >= 0 })
        check("principal never above the scheduled principal $tag", sp.principal <= Ledger.paise(inst.principal))
        val tol = maxOf(100L, Math.round(emi * 0.02))
        if (paid + tol < emi) {
            check("a part payment is wholly unallocated $tag", sp.principal == 0L && sp.unallocated == paid && sp.interest == 0L)
        } else {
            check("a full (or within-tolerance) payment carries the scheduled principal $tag", sp.principal == minOf(Ledger.paise(inst.principal), paid))
            if (paid > emi) check("the part above the EMI stays unallocated, not interest $tag", sp.unallocated == paid - emi, "$sp")
            if (paid == emi) check("a payment of exactly the EMI has no unallocated part $tag", sp.unallocated == 0L && sp.interest == emi - sp.principal)
        }
        // saved record: spending counts everything except principal; the loan schedule still sees the whole payment by instalment number
        val f = LoanPayments.instalmentFields(loan, emptyList(), no, paid, now)
        val rec = mapOf<String, Any?>("id" to "e$no", "type" to "EMI", "loanId" to "L1", "installmentNo" to no.toDouble(), "amountInr" to Ledger.rupees(paid), "isPaid" to true, "isDeleted" to false, "dateMillis" to inst.dueMillis) + f
        check("fields written $tag", f.isNotEmpty() && f[LoanPayments.PRINCIPAL] == sp.principal)
        check("spending = paid - principal $tag", Math.round(Ledger.spendAmount(rec) * 100.0) == paid - sp.principal, "${Ledger.spendAmount(rec)}")
        val s2 = Ledger.loanStatus(loan, listOf(rec), now)
        val s0 = Ledger.loanStatus(loan, listOf(rec - LoanPayments.PRINCIPAL - LoanPayments.INTEREST - LoanPayments.FEE - LoanPayments.PENALTY - LoanPayments.FORECLOSURE_CHARGE - LoanPayments.EXCESS - LoanPayments.UNALLOCATED), now)
        check("the split does not change how the schedule marks the instalment $tag", s2.schedule[no - 1].status == s0.schedule[no - 1].status && s2.paidCount == s0.paidCount && Math.abs(s2.outstandingPrincipal - s0.outstandingPrincipal) < 0.011)
    }
    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILED $fails of $n")
    if (fails != 0) kotlin.system.exitProcess(1)
}
