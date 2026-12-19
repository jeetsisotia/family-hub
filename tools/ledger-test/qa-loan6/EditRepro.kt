// QA EDIT-1 reproduction (synthetic): a recorded loan payment is edited to a smaller amount in the ordinary edit form (amount changes, split fields stay).
// Build: kotlinc Ledger.kt EmiLink.kt LoanPayments.kt EditRepro.kt  (PR #287 head)
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.LoanPayments
import java.util.Calendar
private fun at(y: Int, m: Int, d: Int) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis
fun main() {
    val now = at(2027, 6, 1)
    val loan = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "QA loan", "principal" to 500000.0, "interestRate" to 9.0, "tenureMonths" to 60.0, "startMillis" to at(2025, 1, 1), "isDeleted" to false)
    val sp = LoanPayments.split("PREPAY", 100000_00L, 400000_00L, LoanPayments.Parts(interest = 30000_00L))!!   // 70,000 principal + 30,000 interest
    val rec = LoanPayments.eventRecord(loan, "PREPAY", "TENURE", 100000_00L, sp, at(2026, 3, 1), null, "u", "QA", now, "op1") + mapOf("id" to "ev1", "isPaid" to true)
    for (newAmount in listOf(100000.0, 80000.0, 60000.0, 120000.0)) {
        val edited = rec + mapOf("amountInr" to newAmount)
        val sm = LoanPayments.summary("L1", listOf(edited), false)
        println("amount edited to $newAmount: Ledger.spendAmount=${Ledger.spendAmount(edited)}  loan screen: cash=${Ledger.rupees(sm.cashOut)} principal=${Ledger.rupees(sm.principal)} interest=${Ledger.rupees(sm.interest)} 'counted as spending'=${Ledger.rupees(sm.expense)}  parts sum=${Ledger.rupees(sp.total)}")
    }
}
