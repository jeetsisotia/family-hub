import com.familyhub.app.money.*

var failed = 0
fun check(name: String, ok: Boolean) { println((if (ok) "PASS " else "FAIL ") + name); if (!ok) failed++ }

fun main() {
    val now = System.currentTimeMillis()
    fun sms(body: String, id: Long = body.hashCode().toLong()) = SmsText.InboxSms(id, "VM-HDFCBK", body, now)
    val spend = SmsText.parseInbox(listOf(sms("Rs.1200.00 debited from A/c XX1234 on 11-12-26 to VPA swiggy@icici UPI Ref 6123456789. Not you? Call 18002586161")))
    check("UPI debit parsed as one spend", spend.txns.size == 1 && AutoSmsLogic.kindOf(spend.txns[0]) == AutoSmsLogic.SPEND)
    val sal = SmsText.parseInbox(listOf(sms("Rs.85000.00 credited to A/c XX1234 on 01-12-26 by salary from ACME LTD. Avl Bal Rs.90000.00")))
    check("salary credit kind", sal.txns.size == 1 && AutoSmsLogic.kindOf(sal.txns[0]) == AutoSmsLogic.SALARY)
    val ref = SmsText.parseInbox(listOf(sms("Refund of Rs.499.00 credited to A/c XX1234 on 10-12-26 from AMAZON. Avl Bal Rs.9000.00")))
    check("refund credit kind", ref.txns.size == 1 && AutoSmsLogic.kindOf(ref.txns[0]) == AutoSmsLogic.REFUND)
    val otp = SmsText.parseInbox(listOf(sms("123456 is your OTP for transaction of Rs.500.00. Do not share.")))
    check("OTP never parsed", otp.txns.isEmpty() && otp.alerts.isEmpty())
    val twice = SmsText.parseInbox(listOf(sms("Rs.300.00 debited from A/c XX1234 to VPA a@b UPI Ref 1", 1), sms("Rs.300.00 debited from A/c XX1234 to VPA a@b UPI Ref 1", 2)))
    check("same SMS twice is one transaction", twice.txns.size == 1)

    check("quiet hours wrap midnight", AutoSmsLogic.inQuietHours(23 * 60, 22 * 60, 7 * 60) && AutoSmsLogic.inQuietHours(3 * 60, 22 * 60, 7 * 60) && !AutoSmsLogic.inQuietHours(12 * 60, 22 * 60, 7 * 60))
    check("quiet hours same-day window and none", AutoSmsLogic.inQuietHours(10 * 60, 9 * 60, 11 * 60) && !AutoSmsLogic.inQuietHours(12 * 60, 9 * 60, 11 * 60) && !AutoSmsLogic.inQuietHours(5, 0, 0))
    check("rupees Indian grouping", AutoSmsLogic.rupees(1200.0) == "₹1,200" && AutoSmsLogic.rupees(123456.5) == "₹1,23,456.50" && AutoSmsLogic.rupees(85000.0) == "₹85,000")
    val t = AutoSmsLogic.text(AutoSmsLogic.SPEND, 1200.0, "Swiggy", "1234")
    check("lock-screen text hides amount and merchant", !t.publicTitle.contains("1,200") && !t.publicText.contains("Swiggy") && t.text.contains("₹1,200") && t.text.contains("Swiggy"))
    check("summary wording", AutoSmsLogic.summary(3, 1) == "3 transactions added, 1 needs review" && AutoSmsLogic.summary(1, 0) == "1 transaction added" && AutoSmsLogic.summary(0, 2) == "2 need review")
    check("old history is silent, fresh is announced", !AutoSmsLogic.isFresh(now - 5 * 86_400_000L, now) && AutoSmsLogic.isFresh(now - 3_600_000L, now))
    for (body in listOf("Txn of Rs.900.00 on card XX1234 failed. Not charged.", "Your payment of Rs.500.00 was declined.", "Rs.2500.00 will be debited from A/c XX1234 on 15-12-26 towards EMI"))
        check("failed/pending/scheduled not a transaction: " + body.take(24), SmsText.parseInbox(listOf(sms(body))).txns.isEmpty())
    val rev = SmsText.parseInbox(listOf(sms("Rs.1200.00 reversed to your A/c XX1234 for txn at FLIPKART. Avl Bal Rs.5000")))
    check("reversal is a refund, not income", rev.txns.size == 1 && AutoSmsLogic.kindOf(rev.txns[0]) == AutoSmsLogic.REFUND)
    val emi = SmsText.parseInbox(listOf(sms("Rs.25000.00 debited from A/c XX1234 towards EMI for loan a/c XX9876")))
    check("EMI debit kind", emi.txns.size == 1 && AutoSmsLogic.kindOf(emi.txns[0]) == AutoSmsLogic.EMI)
    check("unusual needs history", !AutoSmsLogic.isUnusual(9000.0, listOf(500.0, 600.0)))
    check("unusual 3x median", AutoSmsLogic.isUnusual(9000.0, listOf(500.0, 600.0, 700.0, 800.0, 900.0)))
    check("not unusual below 3x or small", !AutoSmsLogic.isUnusual(1500.0, listOf(100.0, 100.0, 100.0, 100.0, 100.0)) && !AutoSmsLogic.isUnusual(2000.0, listOf(800.0, 800.0, 800.0, 800.0, 800.0)))
    val subs = listOf(mapOf("type" to "subscription", "title" to "Netflix Premium"), mapOf("type" to "subscription", "title" to "Spotify"),
        mapOf("type" to "subscription", "title" to "Old Netflix", "isDeleted" to true))
    check("renewal matches the one saved subscription", AutoSmsLogic.renewalMatch("Netflix", subs)?.get("title") == "Netflix Premium")
    check("generic or unknown renewal matches none", AutoSmsLogic.renewalMatch("Subscription", subs) == null && AutoSmsLogic.renewalMatch("Hotstar", subs) == null)
    check("two candidates match none", AutoSmsLogic.renewalMatch("Spotify", subs + mapOf("type" to "subscription", "title" to "Spotify Family")) == null)
    check("no lookalike is new", AutoSmsLogic.duplicateOutcome("sms-a", emptyList()) == AutoSmsLogic.Dup.NEW)
    check("same SMS again is skipped", AutoSmsLogic.duplicateOutcome("sms-a", listOf("sms-a")) == AutoSmsLogic.Dup.SKIP)
    check("same payment from email or manual is skipped", AutoSmsLogic.duplicateOutcome("sms-a", listOf("mail-x")) == AutoSmsLogic.Dup.SKIP && AutoSmsLogic.duplicateOutcome("sms-a", listOf("")) == AutoSmsLogic.Dup.SKIP)
    check("a different identical SMS goes to review, never dropped", AutoSmsLogic.duplicateOutcome("sms-b", listOf("sms-a")) == AutoSmsLogic.Dup.REVIEW)
    val due = SmsText.parseInbox(listOf(sms("Dear Customer, EMI of Rs.25,000 for your loan a/c XX9876 is due on 05-01-2027. Please maintain sufficient balance.")))
    check("EMI due SMS is an alert, not a transaction", due.txns.isEmpty() && due.alerts.any { it.kind == "emi_due" && it.amount == 25000.0 && it.last4 == "9876" })
    val bounce = SmsText.parseInbox(listOf(sms("Your EMI of Rs.25000 for loan a/c XX9876 has bounced. Pay immediately to avoid charges.")))
    check("bounced EMI is overdue", bounce.alerts.any { it.kind == "emi_overdue" })
    val loans = listOf(mapOf("id" to "L1", "type" to "loan", "title" to "Kia Seltos", "lender" to "HDFC Bank", "emiAmount" to 25000.0),
        mapOf("id" to "L2", "type" to "loan", "title" to "Home", "lender" to "SBI", "emiAmount" to 40000.0))
    val bankOf = { s: String -> AlertParser.bankName("", s).ifBlank { s } }
    check("EMI notice matches the one loan by lender and amount", AutoSmsLogic.loanMatch(AlertParser.bankName("", "HDFC Bank"), 25000.0, loans, bankOf)?.get("id") == "L1")
    check("EMI notice with another amount matches none", AutoSmsLogic.loanMatch(AlertParser.bankName("", "HDFC Bank"), 26000.0, loans, bankOf) == null)
    val dueAt = 1_800_000_000_000L
    val personalLoan = loans.first() + ("_private" to true)
    val personalLoans = loans.map { it + ("_private" to true) }
    val payment = mapOf("id" to "E1", "_private" to true, "type" to "EMI", "loanId" to "L1",
        "amountInr" to 25000.0, "dateMillis" to dueAt - 2 * 86_400_000L, "isPaid" to true)
    fun alreadyPaid(row: Map<String, Any?>, candidates: List<Map<String, Any?>> = personalLoans) =
        AutoSmsLogic.emiAlreadyPaid(personalLoan, 25000.0, dueAt, listOf(row), candidates)
    check("same private posted EMI paid before the due date", alreadyPaid(payment))
    check("amount tolerance still applies", alreadyPaid(payment + ("amountInr" to 24999.5)))
    check("last month's EMI does not count", !alreadyPaid(payment + ("dateMillis" to dueAt - 31 * 86_400_000L)))
    check("equal unrelated purchase is not an EMI payment", !alreadyPaid(payment - "loanId" + ("type" to "EXPENSE")))
    check("equal transfer is not an EMI payment", !alreadyPaid(payment + ("type" to "TRANSFER")))
    check("family EMI with same loan id cannot hide a private EMI", !alreadyPaid(payment + ("_private" to false)))
    check("different loan id cannot hide an EMI", !alreadyPaid(payment + mapOf("loanId" to "L2", "loan" to "Kia Seltos")))
    check("unlinked EMI is not enough", !alreadyPaid(payment - "loanId"))
    val legacy = payment - "loanId" + ("loan" to "Kia Seltos")
    check("unambiguous legacy title link still counts", alreadyPaid(legacy))
    check("legacy title shared by two private loans is ambiguous", !alreadyPaid(legacy,
        personalLoans + (personalLoan + ("id" to "L3"))))
    check("same legacy title in another space does not make private link ambiguous", alreadyPaid(legacy,
        personalLoans + (personalLoan + mapOf("id" to "L3", "_private" to false))))
    for (bad in listOf("status" to "PENDING", "status" to "FAILED", "isPaid" to false, "reversed" to true,
        "isDeleted" to true, "mergedInto" to "bank-payment", "loanEvent" to "PREPAY", "loanEvent" to "FORECLOSE", "isRefund" to true))
        check("non-installment or non-posted row does not hide EMI: ${bad.first}=${bad.second}", !alreadyPaid(payment + bad))
    // Queued notices are re-evaluated after import, with persisted links rather than debit amount.
    val sameAmountLoan = personalLoans[1] + ("emiAmount" to 25000.0)
    val sameAmountLoans = listOf(personalLoan, sameAmountLoan)
    fun notice(loan: Map<String, Any?>, rows: List<Map<String, Any?>>, due: Long? = dueAt) =
        AutoSmsLogic.shouldNotifyEmiDue(loan, 25000.0, due, rows, sameAmountLoans)
    check("same amount two loans: persisted link suppresses only its own due notice",
        !notice(personalLoan, listOf(payment)) && notice(sameAmountLoan, listOf(payment)))
    check("unlinked debit cannot suppress either loan", notice(personalLoan, listOf(payment - "loanId")) &&
        notice(sameAmountLoan, listOf(payment - "loanId")))
    check("pending or refunded linked row cannot suppress", notice(personalLoan, listOf(payment + ("status" to "PENDING"))) &&
        notice(personalLoan, listOf(payment + ("isRefund" to true))))
    check("replayed persisted payment still suppresses only the same known installment", !notice(personalLoan, listOf(payment, payment)) &&
        notice(sameAmountLoan, listOf(payment, payment)) && notice(personalLoan, listOf(payment), dueAt + 31 * 86_400_000L))
    check("unknown overdue date cannot be treated as today's installment", notice(personalLoan, listOf(payment), null))
    // Exercise the real parsed alert through loan selection and persisted payment suppression, not just hand-built due dates.
    val parsedDue = due.alerts.single { it.kind == "emi_due" }
    val actualDue = requireNotNull(parsedDue.dueMillis) { "Dated EMI SMS lost its due date" }
    val matched = AutoSmsLogic.loanMatch(parsedDue.bank, parsedDue.amount, sameAmountLoans, bankOf)
    check("parsed EMI notice selects its lender despite another equal EMI", matched?.get("id") == "L1")
    val sameLender = sameAmountLoan + ("lender" to "HDFC Bank")
    check("parsed notice with two indistinguishable active loans must await review",
        AutoSmsLogic.loanMatch(parsedDue.bank, parsedDue.amount, listOf(personalLoan, sameLender), bankOf) == null)
    if (matched != null) {
        val otherPayment = payment + mapOf("dateMillis" to actualDue, "loanId" to "L2")
        val ownPayment = payment + ("dateMillis" to actualDue)
        val wrongSpace = ownPayment + ("_private" to false)
        fun parsedNotice(rows: List<Map<String, Any?>>) =
            AutoSmsLogic.shouldNotifyEmiDue(matched, requireNotNull(parsedDue.amount), parsedDue.dueMillis, rows, sameAmountLoans)
        check("parsed dated notice survives another equal EMI and same-id family payment but not its own posted installment",
            parsedNotice(listOf(otherPayment, wrongSpace)) && !parsedNotice(listOf(otherPayment, wrongSpace, ownPayment)))
    }
    check("EMI debit is still a transaction", SmsText.parseInbox(listOf(sms("Rs.25000.00 debited from A/c XX1234 towards EMI for loan a/c XX9876"))).txns.size == 1)
    val nowT = 1_800_000_000_000L; val dueT = nowT + 5 * 86_400_000L
    check("named bill with amount and future due is saved", AutoSmsLogic.billDueAccept("Airtel Postpaid bill", 799.0, dueT, nowT, emptyList()))
    check("generic, past or amountless bill goes to review", !AutoSmsLogic.billDueAccept("bill", 799.0, dueT, nowT, emptyList()) &&
        !AutoSmsLogic.billDueAccept("Airtel Postpaid bill", 799.0, nowT - 3 * 86_400_000L, nowT, emptyList()) && !AutoSmsLogic.billDueAccept("Airtel Postpaid bill", null, dueT, nowT, emptyList()))
    check("same unpaid bill already due nearby is not added twice", !AutoSmsLogic.billDueAccept("Airtel Postpaid bill", 799.0, dueT, nowT,
        listOf(mapOf("type" to "BILL", "title" to "Airtel postpaid bill", "isPaid" to false, "dueDateMillis" to dueT + 86_400_000L))))
    println(if (failed == 0) "ALL PASSED (Auto SMS)" else "$failed FAILED")
    if (failed != 0) System.exit(1)
}
