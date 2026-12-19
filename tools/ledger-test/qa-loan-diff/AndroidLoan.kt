// QA-owned: Android Ledger.loanStatus for the corpus. Build: kotlinc Ledger.kt AndroidLoan.kt ; run: java -jar x.jar corpus.txt
import com.familyhub.app.money.Ledger
import java.io.File
import java.util.Calendar
private fun ms(ymd: String): Long { val (y, m, d) = ymd.split("-").map { it.toInt() }; return Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis }
fun main(a: Array<String>) {
    val now = ms("2027-06-01")
    for (line in File(a[0]).readLines().filter { it.isNotBlank() && !it.startsWith("#") }) {
        val f = line.split("|")
        val loan = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "QA", "principal" to f[1].toDouble(), "interestRate" to f[2].toDouble(), "tenureMonths" to f[3].toDouble(), "startMillis" to ms(f[4]), "isDeleted" to false)
        val base = Ledger.loanStatus(loan, emptyList(), now)
        val recs = ArrayList<Map<String, Any?>>()
        for (i in 1..f[5].toInt()) recs.add(mapOf("id" to "p$i", "type" to "EMI", "loanId" to "L1", "installmentNo" to i.toDouble(), "amountInr" to base.emi, "isPaid" to true, "isDeleted" to false, "dateMillis" to base.schedule[i - 1].dueMillis))
        if (f[6] != "NONE") {
            val st0 = Ledger.loanStatus(loan, recs, now)
            val on = ms(f[4]) + f[8].toLong() * 86_400_000L
            val amt = Math.max(1.0, Math.round(st0.outstandingPrincipal * f[7].toDouble() * 100.0) / 100.0)
            val e = mutableMapOf<String, Any?>("id" to "ev", "type" to "EMI", "loanId" to "L1", "loanEvent" to f[6], "prepayMode" to f[9], "amountInr" to amt, "isPaid" to true, "isDeleted" to false, "dateMillis" to on, "principalPaise" to Math.round(amt * 100))
            if (f[10] == "reversed") e["reversed"] = true
            recs.add(e)
        }
        val s = Ledger.loanStatus(loan, recs, now)
        println("${f[0]}\t${Math.round(s.outstandingPrincipal * 100)}\t${s.paidCount}\t${s.schedule.count { it.status == "OVERDUE" }}\t${s.schedule.size}")
    }
}
