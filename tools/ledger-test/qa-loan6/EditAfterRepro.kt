// QA EDIT-1 verification (PR #287 f97776df): the edit form writes LoanPayments.afterAmountEdit with the new amount. Parts must add up to the cash, nothing guessed as interest.
// Build: kotlinc Ledger.kt EmiLink.kt LoanPayments.kt EditAfterRepro.kt
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.LoanPayments
import java.util.Calendar
private fun at(y: Int, m: Int, d: Int) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis
private var seed = 7L
private fun rnd(b: Int): Int { seed = (seed * 6364136223846793005L + 1442695040888963407L); return ((seed ushr 33) % b).toInt() }
fun main() {
    val now = at(2027, 6, 1); var n = 0; var bad = 0
    val loan = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "x", "principal" to 500000.0, "interestRate" to 9.0, "tenureMonths" to 60.0, "startMillis" to at(2025, 1, 1), "isDeleted" to false)
    repeat(500) {
        val amt = 10_000_00L + rnd(500_000_00)
        val parts = LoanPayments.Parts(interest = rnd((amt / 5).toInt()).toLong(), fee = rnd(1000_00).toLong(), penalty = rnd(500_00).toLong(), excess = rnd((amt / 5).toInt()).toLong())
        val sp = LoanPayments.split("PREPAY", amt, 400_000_00L, parts) ?: return@repeat
        val rec = LoanPayments.eventRecord(loan, "PREPAY", "TENURE", amt, sp, at(2026, 3, 1), null, "u", "QA", now, "op") + mapOf("id" to "e", "isPaid" to true)
        val newAmt = 1_00L + rnd((amt * 2).toInt())
        val f = LoanPayments.afterAmountEdit(rec, newAmt); val edited = rec + f + mapOf("amountInr" to Ledger.rupees(newAmt))
        val s = LoanPayments.splitOf(edited)!!; n++
        val ok = s.total == newAmt && s.principal <= newAmt && listOf(s.principal, s.interest, s.fee, s.penalty, s.foreclosureCharge, s.excess, s.unallocated).all { it >= 0 } &&
            Math.round(Ledger.spendAmount(edited) * 100) == s.expense && LoanPayments.summary("L1", listOf(edited), false).let { it.cashOut == newAmt && it.expense == s.expense }
        if (!ok) { bad++; println("FAIL amt=$amt new=$newAmt $s") }
    }
    println(if (bad == 0) "EDIT-1 OK: $n random edits, parts add up to the cash, loan screen = ledger spending" else "EDIT-1 FAILED $bad of $n")
}
