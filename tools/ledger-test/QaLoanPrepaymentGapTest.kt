import com.familyhub.app.money.Ledger
import java.util.Calendar
// QA LOAN-1: a recorded prepayment / closing payment should reduce principal and close the loan. Report-only (FINDING) unless QA_STRICT_LOAN=1.
fun at(y: Int, m: Int, d: Int) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis
var fails = 0
fun check(n: String, ok: Boolean, d: String = "") { println((if (ok) "PASS " else "FINDING ") + n + (if (!ok && d.isNotEmpty()) " [$d]" else "")); if (!ok) fails++ }
fun main() {
    val loan = mapOf<String, Any?>("id" to "L1", "title" to "Home", "principal" to 1_000_000.0, "interestRate" to 9.0, "tenureMonths" to 120, "startMillis" to at(2026, 1, 5), "isDeleted" to false, "type" to "LOAN")
    val now = at(2026, 5, 20)
    fun pay(no: Int?, amt: Double, id: String) = mapOf<String, Any?>("id" to id, "type" to "EMI", "isPaid" to true, "loanId" to "L1", "amountInr" to amt, "installmentNo" to no, "dateMillis" to at(2026, 1 + (no ?: 1), 5), "isDeleted" to false, "title" to "emi")
    val emi = Ledger.loanStatus(loan, emptyList(), now).emi
    val four = (1..4).map { pay(it, emi, "p$it") }
    val base = Ledger.loanStatus(loan, four, now)
    check("4 EMIs paid: outstanding about 9,79,096", Math.abs(base.outstandingPrincipal - 979_095.99) < 1.0, "${base.outstandingPrincipal}")
    val lump = Ledger.loanStatus(loan, four + pay(null, 200_000.0, "lump"), now)
    check("a 2,00,000 prepayment lowers outstanding principal by about 2,00,000", base.outstandingPrincipal - lump.outstandingPrincipal > 190_000.0, "fell by ${base.outstandingPrincipal - lump.outstandingPrincipal}")
    val closing = Ledger.loanStatus(loan, four + pay(5, 800_000.0, "close"), now)
    check("a payment clearing the principal closes the loan (nothing outstanding)", closing.outstandingPrincipal < 1.0, "${closing.outstandingPrincipal} left, ${closing.remaining} instalments")
    val strict = System.getenv("QA_STRICT_LOAN") == "1"
    println(if (fails == 0) "ALL PASSED (0 findings)" else "FINDINGS: $fails" + if (strict) "" else " (report-only; QA_STRICT_LOAN=1 to fail)")
    if (fails > 0 && strict) kotlin.system.exitProcess(1)
}
