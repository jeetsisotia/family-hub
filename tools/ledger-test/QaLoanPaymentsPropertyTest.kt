// QA-owned, independent of Primary's LoanPaymentsTest. Property checks of LoanPayments (Build 368 candidate): one record per payment,
// cash conservation, principal is not spending, interest and fees are, loan liability falls by principal, stable id, bank-debit link counts once.
// Synthetic data only. Build: kotlinc Ledger.kt EmiLink.kt LoanPayments.kt QaLoanPaymentsPropertyTest.kt  (all from the candidate under test)
import com.familyhub.app.money.EmiLink
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.LoanPayments
import java.util.Calendar

private var afterEnd = 0; private var fails = 0; private var n = 0; private var findings = 0
private fun check(name: String, ok: Boolean, d: String = "") { n++; if (!ok) { fails++; println("FAIL $name $d") } }
private fun finding(name: String, d: String) { findings++; println("FINDING $name: $d") }
private fun at(y: Int, m: Int, d: Int) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis
private var seed = 20261219L
private fun rnd(b: Int): Int { seed = (seed * 6364136223846793005L + 1442695040888963407L); return ((seed ushr 33) % b).toInt() }
private fun apply(r: Map<String, Any?>, f: Map<String, Any?>) = r + f

fun main() {
    val now = at(2027, 6, 1)
    val acct = mapOf<String, Any?>("id" to "A1", "type" to "account", "title" to "QA bank", "openingBalance" to 1_000_000.0, "openingDateMillis" to at(2024, 1, 1), "isDeleted" to false)
    for (iter in 1..400) {
        val p = (50_000 + rnd(2_000_000)).toDouble(); val rate = 6.0 + rnd(900) / 100.0; val months = 12 + rnd(240)
        val loan = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "QA loan", "principal" to p, "interestRate" to rate,
            "tenureMonths" to months.toDouble(), "startMillis" to at(2025, 1, 1), "isDeleted" to false)
        val s0 = Ledger.loanStatus(loan, emptyList(), now)
        val out = Math.round(s0.outstandingPrincipal * 100.0)
        val event = if (rnd(4) == 0) "FORECLOSE" else "PREPAY"
        val amount = 1_000_00L + rnd(maxOf(1, (out * 0.8).toInt()))
        val fee = if (rnd(3) == 0) minOf(amount - 1, rnd(5_000_00).toLong()) else 0L
        val tag = "ev=$event amt=$amount fee=$fee out=$out"
        val sp = LoanPayments.split(event, amount, out, fee)
        check("split exists $tag", sp != null); if (sp == null) continue
        check("parts add up $tag", sp.total == amount)
        check("no negative part $tag", sp.principal >= 0 && sp.interest >= 0 && sp.fee >= 0)
        check("principal never above what is owed $tag", sp.principal <= out)
        check("fee as entered $tag", sp.fee == fee)
        if (event == "PREPAY") check("part prepayment has no interest unless over the balance $tag", sp.interest == 0L || amount - fee > out)
        val on = at(2026, 1 + rnd(11), 1 + rnd(28))
        check("valid payment has no problem $tag", LoanPayments.problem(loan, event, amount, sp, on, now, acct) == null, LoanPayments.problem(loan, event, amount, sp, on, now, acct) ?: "")
        val rec = LoanPayments.eventRecord(loan, event, "TENURE", amount, sp, on, "A1" to "QA bank", "u1", "QA", now) + mapOf("id" to LoanPayments.eventId("L1", event, "op-$iter"), "isPaid" to true)
        // stable id: same payment saved twice is the same record; a different account or amount is not
        check("id stable for one operation (retry) $tag", LoanPayments.eventId("L1", event, "op-$iter") == LoanPayments.eventId("L1", event, "op-$iter"))
        check("a new operation gets a new id $tag", LoanPayments.eventId("L1", event, "op-$iter") != LoanPayments.eventId("L1", event, LoanPayments.newOperationId()))
        // cash conservation: the account loses exactly the amount once
        val bal = Ledger.accountBalance(acct, listOf(rec), emptyList())
        check("account out == amount $tag", Math.round(bal.moneyOut * 100.0) == amount, "${bal.moneyOut}")
        // spending is interest + fees only (never principal); month containing `on`
        val from = at(2026, 1, 1); val to = at(2026, 12, 31)
        val sum = Ledger.summary(mapOf("expenses" to listOf(rec), "items" to listOf(acct, loan)), from, to, now, null)
        check("spent == interest+fee $tag", Math.round(sum.spent * 100.0) == sp.expense, "spent=${sum.spent} expected=${sp.expense}")
        check("expenseOf matches $tag", LoanPayments.expenseOf(rec) == sp.expense)
        // liability falls by principal (compare with and without the record; the legacy form falls by the whole amount)
        val s1 = Ledger.loanStatus(loan, listOf(rec), now)
        val drop = Math.round((s0.outstandingPrincipal - s1.outstandingPrincipal) * 100.0)
        if (event == "PREPAY" && on < s0.schedule.firstOrNull()?.dueMillis ?: Long.MAX_VALUE) {
            check("outstanding falls by principal (within rounding) $tag", Math.abs(drop - sp.principal) <= months, "drop=$drop principal=${sp.principal}")
        }
        if (event == "FORECLOSE") { val lastDue = s0.schedule.lastOrNull()?.dueMillis ?: 0L
            check("closing payment closes the loan, even after the last due date (LOAN-6) $tag", s1.outstandingPrincipal < 0.01, "left=${s1.outstandingPrincipal} afterEnd=${on > lastDue}"); if (on > lastDue && s1.outstandingPrincipal >= 0.01) afterEnd++ }
        // legacy record (no split) keeps the old meaning: whole amount counts as liability and as spending
        val legacy = rec - "principalPaise" - "interestPaise" - "feePaise"
        check("legacy liability == amount $tag", Ledger.loanLiabilityPaise(legacy) == amount)
        check("legacy still counts fully as spending $tag", Ledger.spendAmount(legacy) == Ledger.rupees(amount))
        // bank-debit link: the debit takes over the event, the entry becomes a merged shell; the money counts once
        val debit = mapOf<String, Any?>("id" to "D1", "type" to "EXPENSE", "title" to "BANK DEBIT", "amountInr" to Ledger.rupees(amount), "dateMillis" to on,
            "accountId" to "A1", "account" to "QA bank", "isPaid" to true, "isDeleted" to false, "category" to "Other")
        val plan = LoanPayments.linkToBankDebit(rec, debit, now)
        check("link ok $tag", plan.ok, plan.problem ?: "")
        if (plan.ok) {
            val after = listOf(apply(plan.changes[0].rec, plan.changes[0].fields), apply(plan.changes[1].rec, plan.changes[1].fields))
            val b2 = Ledger.accountBalance(acct, after, emptyList())
            check("linked: account out == amount once $tag", Math.round(b2.moneyOut * 100.0) == amount, "${b2.moneyOut}")
            val s2 = Ledger.summary(mapOf("expenses" to after, "items" to listOf(acct, loan)), from, to, now, null)
            check("linked: spent == interest+fee once $tag", Math.round(s2.spent * 100.0) == sp.expense, "spent=${s2.spent}")
            val st2 = Ledger.loanStatus(loan, after, now)
            check("linked: loan sees the event once $tag", Math.abs(st2.outstandingPrincipal - s1.outstandingPrincipal) < 0.011 * months, "${st2.outstandingPrincipal} vs ${s1.outstandingPrincipal}")
            // undo restores the entries
            val undone = plan.changes.map { apply(apply(it.rec, it.fields), it.undo) }
            check("undo restores debit type $tag", undone[0]["type"] == debit["type"] && undone[0]["loanEvent"] == null)
            // the same plan cannot run twice
            check("a used debit is refused $tag", !LoanPayments.linkToBankDebit(rec, after[0], now).ok)
        }
        // the payment cannot be dated in the future or before the loan
        check("future date refused $tag", LoanPayments.problem(loan, event, amount, sp, now + 3 * 86_400_000L, now, acct) != null)
        check("before loan start refused $tag", LoanPayments.problem(loan, event, amount, sp, at(2024, 1, 1), now, acct) != null)
        check("fee at or above amount refused $tag", LoanPayments.split(event, amount, out, amount) == null)
    }
    // personal/shared account mismatch must be refused
    val pLoan = mapOf<String, Any?>("id" to "L9", "type" to "loan", "title" to "x", "principal" to 100000.0, "interestRate" to 9.0, "tenureMonths" to 24.0, "startMillis" to at(2025, 1, 1), "isPersonal" to true, "isDeleted" to false)
    val shared = mapOf<String, Any?>("id" to "A9", "type" to "account", "title" to "joint", "isDeleted" to false)
    val sp = LoanPayments.split("PREPAY", 10000_00, 90000_00, 0)!!
    check("space mismatch refused", LoanPayments.problem(pLoan, "PREPAY", 10000_00, sp, at(2026, 1, 5), now, shared) != null || Ledger.isPersonal(pLoan) == Ledger.isPersonal(shared))
    if (afterEnd > 0 && System.getenv("QA_STRICT_LOAN") == "1") check("LOAN-6 strict", false)
    if (afterEnd > 0) finding("LOAN-6", "$afterEnd closing payments dated after the loan's last scheduled due date leave the loan open with full outstanding principal (the event is only applied while walking the schedule).")
    // ---- overdue balances, late foreclosure, reversal (retained regression for the owner's Build 368 checklist) ----
    run {
        val l = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "QA loan", "principal" to 600000.0, "interestRate" to 10.0, "tenureMonths" to 36.0, "startMillis" to at(2025, 1, 1), "isDeleted" to false)
        val base = Ledger.loanStatus(l, emptyList(), now)
        check("overdue setup: nothing paid, some instalments overdue", base.schedule.any { it.status == "OVERDUE" })
        val mid = at(2026, 8, 15)
        val outMid = Math.round(base.outstandingPrincipal * 100.0)
        val spC = LoanPayments.split("FORECLOSE", 400000_00L, outMid, 0)!!
        val fc = LoanPayments.eventRecord(l, "FORECLOSE", "TENURE", 400000_00L, spC, mid, null, "u", "QA", now) + mapOf("id" to "fc1", "isPaid" to true)
        val s1 = Ledger.loanStatus(l, listOf(fc), now)
        check("late foreclosure: nothing stays overdue", s1.schedule.none { it.status == "OVERDUE" })
        check("late foreclosure: closes the loan", s1.outstandingPrincipal < 0.01, "${s1.outstandingPrincipal}")
        check("late foreclosure: paying less than the balance still closes (rest is interest/charges)", spC.principal <= outMid && spC.total == 400000_00L)
        for ((nm, mut) in listOf("reversed" to mapOf<String, Any?>("reversed" to true), "deleted" to mapOf("isDeleted" to true))) {
            val gone = Ledger.loanStatus(l, listOf(fc + mut), now)
            check("$nm closing payment: loan is as without it", Math.abs(gone.outstandingPrincipal - base.outstandingPrincipal) < 0.011 && gone.schedule.count { it.status == "OVERDUE" } == base.schedule.count { it.status == "OVERDUE" })
            check("$nm payment: summary ignores it", LoanPayments.summary("L1", listOf(fc + mut), false).cashOut == 0L)
            val sm = Ledger.summary(mapOf("expenses" to listOf(fc + mut), "items" to listOf(l)), at(2026, 1, 1), at(2026, 12, 31), now, null)
            check("$nm payment: not counted as spending", sm.spent == 0.0, "${sm.spent}")
        }
        // a partial prepayment on an overdue loan lowers the balance by its principal and does not mark overdue instalments paid
        val spP = LoanPayments.split("PREPAY", 50000_00L, outMid, 0)!!
        val pp = LoanPayments.eventRecord(l, "PREPAY", "TENURE", 50000_00L, spP, mid, null, "u", "QA", now) + mapOf("id" to "pp1", "isPaid" to true)
        val s2 = Ledger.loanStatus(l, listOf(pp), now)
        check("overdue + prepayment: instalments still overdue (a prepayment is not an EMI)", s2.schedule.count { it.status == "OVERDUE" } >= 1)
        check("overdue + prepayment: outstanding is lower than without", s2.outstandingPrincipal < base.outstandingPrincipal)
    }
    // ---- LOAN-5 retained: genuine repeat vs retry (operation id per payment) ----
    run {
        val l = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "QA loan", "principal" to 600000.0, "interestRate" to 10.0, "tenureMonths" to 36.0, "startMillis" to at(2025, 1, 1), "isDeleted" to false)
        val d = at(2026, 3, 3); val a = mapOf("id" to "A1", "type" to "account", "title" to "QA", "isDeleted" to false)
        val sp = LoanPayments.split("PREPAY", 5000_00L, 400000_00L, 0)!!
        fun rec(op: String) = LoanPayments.eventRecord(l, "PREPAY", "TENURE", 5000_00L, sp, d, "A1" to "QA", "u", "QA", now, op) + mapOf("id" to LoanPayments.eventId("L1", "PREPAY", op), "isPaid" to true)
        val op1 = LoanPayments.newOperationId(); val op2 = LoanPayments.newOperationId()
        val store = LinkedHashMap<String, Map<String, Any?>>()
        fun save(r: Map<String, Any?>) { store[r["id"] as String] = r }   // saving the same id again overwrites (Firestore set)
        save(rec(op1)); save(rec(op1)); save(rec(op1))                    // double tap, retry, offline replay of ONE payment
        check("LOAN-5: retries and double taps of one payment are one record", store.size == 1)
        save(rec(op2))                                                     // a second genuine payment: same amount, day, account
        check("LOAN-5: a second genuine identical payment is kept (two records)", store.size == 2)
        val sm = LoanPayments.summary("L1", store.values.toList(), false)
        check("LOAN-5: the loan summary counts both payments' cash", sm.cashOut == 10000_00L, "${sm.cashOut}")
        val bal = Ledger.accountBalance(a + mapOf("id" to "A1", "openingBalance" to 100000.0, "openingDateMillis" to at(2024, 1, 1)), store.values.toList(), emptyList())
        check("LOAN-5: the account falls by both payments", Math.round(bal.moneyOut * 100.0) == 10000_00L, "${bal.moneyOut}")
        check("LOAN-5: operation ids are unique", op1 != op2 && LoanPayments.eventId("L1", "PREPAY", op1) != LoanPayments.eventId("L1", "PREPAY", op2))
        check("LOAN-5: a blank operation id is refused", runCatching { LoanPayments.eventId("L1", "PREPAY", "") }.isFailure)
    }
    println(if (fails == 0) "ALL PASSED ($n checks, $findings finding(s))" else "FAILED $fails of $n")
    if (fails != 0) kotlin.system.exitProcess(1)
}
