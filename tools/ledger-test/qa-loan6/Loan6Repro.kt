// QA LOAN-6 exact reproduction (synthetic). Build: kotlinc Ledger.kt EmiLink.kt LoanPayments.kt Loan6Repro.kt
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.LoanPayments
import java.util.Calendar
private fun at(y: Int, m: Int, d: Int) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis
fun main() {
    val now = at(2027, 6, 1)
    val loan = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "QA loan", "principal" to 100000.0, "interestRate" to 10.0,
        "tenureMonths" to 12.0, "startMillis" to at(2025, 1, 1), "isDeleted" to false)   // 12 instalments, last due about Jan 2026; none paid
    val base = Ledger.loanStatus(loan, emptyList(), now)
    println("last due: ${java.util.Date(base.schedule.last().dueMillis)}; outstanding without any payment: ${base.outstandingPrincipal}")
    for ((label, on) in listOf("on the last due date" to base.schedule.last().dueMillis, "60 days after the last due date" to base.schedule.last().dueMillis + 60 * 86_400_000L)) {
        val out = Math.round(base.outstandingPrincipal * 100)
        val sp = LoanPayments.split("FORECLOSE", out, out, 0)!!
        val ev = LoanPayments.eventRecord(loan, "FORECLOSE", "TENURE", out, sp, on, null, "u", "QA", now) + mapOf("id" to "fc", "isPaid" to true)
        val s = Ledger.loanStatus(loan, listOf(ev), now)
        println("closing payment of the full balance $label -> outstanding ${s.outstandingPrincipal}, overdue instalments ${s.schedule.count { it.status == "OVERDUE" }}")
    }
}
