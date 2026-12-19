import com.familyhub.app.money.Ledger
import com.familyhub.app.money.MerchantRules
import com.familyhub.app.money.FinanceMonth
import com.familyhub.app.money.LoanPrepay
import com.familyhub.app.money.Xirr
import com.familyhub.app.money.Investments
import com.familyhub.app.money.MoneyPlans
import com.familyhub.app.money.MerchantRecategorize
import com.familyhub.app.money.Reconciliation
import java.util.Calendar

var failures = 0
fun check(name: String, cond: Boolean, detail: Any? = null) {
    if (cond) println("PASS $name") else { failures++; println("FAIL $name ${detail ?: ""}") }
}
fun near(a: Double, b: Double, tol: Double = 0.6) = kotlin.math.abs(a - b) <= tol
fun at(y: Int, m: Int, d: Int) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0, 0) }.timeInMillis

fun main() {
    val now = at(2026, 11, 26)
    val acct = mapOf("id" to "a1", "type" to "account", "title" to "HDFC Savings", "openingBalance" to 50000.0, "openingDateMillis" to at(2026, 11, 1))
    val cash = mapOf("id" to "a2", "type" to "account", "title" to "Cash", "category" to "Cash", "openingBalance" to 2000.0)
    val card = mapOf("id" to "c1", "type" to "card", "title" to "HDFC Millennia", "statementDay" to 5.0, "dueDay" to 23.0, "limitInr" to 100000.0)
    val debit = mapOf("id" to "d1", "type" to "debit_card", "title" to "HDFC Debit", "accountId" to "a1")
    val loan = mapOf("id" to "l1", "type" to "loan", "title" to "Car loan", "principal" to 500000.0, "interestRate" to 9.0, "tenureMonths" to 60.0, "startMillis" to at(2026, 6, 10))
    val tx = listOf(
        mapOf("id" to "t1", "type" to "INCOME", "title" to "Salary", "amountInr" to 100000.0, "dateMillis" to at(2026, 11, 1), "accountId" to "a1"),
        mapOf("id" to "t2", "type" to "EXPENSE", "title" to "Groceries", "amountInr" to 3000.0, "dateMillis" to at(2026, 11, 3), "paymentMethod" to "UPI", "accountId" to "a1"),
        // Card purchases: one in the closed cycle (before 5 Nov), one unbilled.
        mapOf("id" to "t3", "type" to "EXPENSE", "title" to "Amazon", "amountInr" to 8000.0, "dateMillis" to at(2026, 11, 2), "paymentMethod" to "Credit card", "card" to "HDFC Millennia"),
        mapOf("id" to "t4", "type" to "EXPENSE", "title" to "Swiggy", "amountInr" to 1500.0, "dateMillis" to at(2026, 11, 20), "paymentMethod" to "Credit card", "cardId" to "c1"),
        // Partial card payment from the bank.
        mapOf("id" to "t5", "type" to "CARD_PAYMENT", "title" to "Card bill", "amountInr" to 5000.0, "dateMillis" to at(2026, 11, 15), "accountId" to "a1", "cardId" to "c1"),
        // Transfer to cash wallet.
        mapOf("id" to "t6", "type" to "TRANSFER", "title" to "ATM", "amountInr" to 4000.0, "dateMillis" to at(2026, 11, 10), "accountId" to "a1", "toAccountId" to "a2"),
        // Debit card spend maps to the linked account.
        mapOf("id" to "t7", "type" to "EXPENSE", "title" to "Fuel", "amountInr" to 2500.0, "dateMillis" to at(2026, 11, 12), "paymentMethod" to "Debit card", "card" to "HDFC Debit"),
        // A reminder (unpaid bill) is not spending and not money out.
        mapOf("id" to "t8", "type" to "BILL", "title" to "Electricity", "amountInr" to 1840.0, "dateMillis" to at(2026, 11, 30), "dueDateMillis" to at(2026, 11, 30), "isPaid" to false, "accountId" to "a1"),
        // Paid EMI for instalments 1..5 of the car loan.
        *(1..5).map { i -> mapOf("id" to "e$i", "type" to "EMI", "title" to "Car EMI", "amountInr" to 10379.0, "dateMillis" to at(2026, 5 + i, 10), "isPaid" to true, "loanId" to "l1", "installmentNo" to i.toDouble(), "accountId" to "a9") }.toTypedArray(),
        // Before the opening date: ignored for the balance.
        mapOf("id" to "t9", "type" to "EXPENSE", "title" to "Old", "amountInr" to 999.0, "dateMillis" to at(2026, 10, 20), "accountId" to "a1"),
        // Refund to the card.
        mapOf("id" to "t10", "type" to "INCOME", "title" to "Amazon refund", "amountInr" to 1000.0, "dateMillis" to at(2026, 11, 21), "cardId" to "c1", "notExpense" to true),
        // Deleted entries never count.
        mapOf("id" to "t11", "type" to "EXPENSE", "title" to "Deleted", "amountInr" to 7777.0, "dateMillis" to at(2026, 11, 4), "accountId" to "a1", "isDeleted" to true)
    )

    val b = Ledger.accountBalance(acct, tx, listOf(debit))
    // 50000 + 100000 - 3000 - 5000 (card payment) - 4000 (transfer) - 2500 (debit card) = 135500
    check("bank balance", near(b.balance, 135500.0), b)
    val c = Ledger.accountBalance(cash, tx, listOf(debit))
    check("cash gets the transfer", near(c.balance, 6000.0), c)

    val cs = Ledger.cardStatus(card, tx, now)
    // Statement on 5 Nov: 8000. Since then: +1500 -1000 refund, paid 5000. Outstanding 3500, due 3000.
    check("card statement amount", near(cs.statementAmount, 8000.0), cs)
    check("card outstanding", near(cs.outstanding, 3500.0), cs.outstanding)
    check("card amount due after partial payment", near(cs.amountDue, 3000.0), cs.amountDue)
    check("card min due", near(cs.minDue, 200.0), cs.minDue)
    check("card available", near(cs.available ?: -1.0, 96500.0), cs.available)
    check("card due date is 23 Nov", Ledger.startOfDay(cs.dueMillis) == Ledger.startOfDay(at(2026, 11, 23)), cs.dueMillis)

    val emi = Ledger.emi(500000.0, 9.0, 60)
    check("EMI formula", near(emi, 10379.18, 0.05), emi)
    val ls = Ledger.loanStatus(loan, tx, now)
    check("loan paid count", ls.paidCount == 5, ls.paidCount)
    check("loan remaining", ls.remaining == 55, ls.remaining)
    check("loan next due is instalment 6 on 10 Nov (overdue)", ls.nextDue?.no == 6 && ls.nextDue?.status == "OVERDUE", ls.nextDue)
    check("loan outstanding principal sensible", ls.outstandingPrincipal in 460000.0..470000.0, ls.outstandingPrincipal)
    check("schedule ends at zero", near(ls.schedule.last().balanceAfter, 0.0, 1.0), ls.schedule.last())
    check("total interest", near(ls.totalInterest, 122750.0, 60.0), ls.totalInterest)

    // Old-style loan with only outstanding + EMI.
    val old = mapOf("id" to "l2", "type" to "loan", "title" to "Phone EMI", "amountInr" to 12000.0, "emiAmount" to 2000.0, "nextDueMillis" to at(2026, 12, 5))
    val os = Ledger.loanStatus(old, emptyList(), now)
    check("old loan months", os.tenure == 6, os.tenure)

    // D08 (owner recording 5 Dec 2026): KIA Seltos ₹12,68,000 at 9.4% for 84 months from 5 Dec 2024, EMI ₹20,660,
    // "EMIs already paid" typed as the amount ₹4,95,840. Before the fix every EMI to Nov 2031 showed Paid.
    val kiaNow = at(2026, 12, 5) + 10 * 3600_000L
    val kia = mapOf("id" to "kia", "type" to "loan", "title" to "KIA Seltos", "principal" to 1268000.0, "interestRate" to 9.4,
        "tenureMonths" to 84.0, "startMillis" to at(2024, 12, 5), "emiAmount" to 20660.0, "paidInstallments" to 495840.0, "amountInr" to 1239600.0)
    val k1 = Ledger.loanStatus(kia, emptyList(), kiaNow)
    check("D08: an amount typed as a count marks nothing paid", k1.paidCount == 0, k1.paidCount)
    check("D08: no future EMI is ever paid from declared history", k1.schedule.none { it.status == "PAID" }, k1.schedule.count { it.status == "PAID" })
    check("D08: the problem is explained", k1.historyProblem?.contains("looks like an amount") == true, k1.historyProblem)
    check("D08: 24 EMIs suggested (4,95,840 / 20,660)", k1.suggestedPaidCount == 24, k1.suggestedPaidCount)
    check("D08: EMI 25 due today is not paid", k1.schedule[24].status == "DUE", k1.schedule[24])
    val k2 = Ledger.loanStatus(kia + ("paidInstallments" to 24.0), emptyList(), kiaNow)
    check("D08: confirming 24 marks EMIs 1-24 paid", k2.paidCount == 24 && k2.schedule.take(24).all { it.status == "PAID" }, k2.paidCount)
    check("D08: EMI 25 (today) due, 26 upcoming", k2.schedule[24].status == "DUE" && k2.schedule[25].status == "UPCOMING", k2.schedule[24].status + "/" + k2.schedule[25].status)
    check("D08: 60 EMIs left", k2.remaining == 60 && k2.historyProblem == null, k2.remaining)
    check("D08: scheduled repayments left ≈ 60 × EMI", near(k2.scheduledLeft, 60 * 20660.0, 200.0), k2.scheduledLeft)
    check("D08: principal outstanding is less than scheduled repayments", k2.outstandingPrincipal < k2.scheduledLeft && k2.outstandingPrincipal > 900000.0, k2.outstandingPrincipal)
    val k3 = Ledger.loanStatus(kia + ("paidInstallments" to 30.0), emptyList(), kiaNow)
    check("D08: more declared than due is capped at the 25 due", k3.paidCount == 25 && k3.historyProblem != null, k3.paidCount)
    check("D08: a non-amount large value gives no suggestion", Ledger.declaredHistory(500.0, 84, 25, 20660.0).let { it.count == 0 && it.suggestion == null && it.problem != null }, "")
    val advance = listOf(mapOf("id" to "adv", "type" to "EMI", "title" to "KIA EMI", "amountInr" to 20660.0, "loanId" to "kia", "isPaid" to true, "installmentNo" to 26.0, "dateMillis" to kiaNow))
    val k4 = Ledger.loanStatus(kia + ("paidInstallments" to 24.0), advance, kiaNow)
    check("D08: a recorded advance payment still marks a future EMI paid", k4.schedule[25].status == "PAID" && k4.schedule[24].status == "DUE", k4.schedule[25].status)

    val data = mapOf("expenses" to tx, "items" to listOf(acct, cash, card, debit, loan))
    val from = at(2026, 11, 1) - 12 * 3600_000L
    val to = Ledger.endOfDay(at(2026, 11, 30))
    val s = Ledger.summary(data, from, to, now)
    // Income 100000 (refund to card is notExpense). Spend: 3000 + 8000 + 1500 + 2500 + EMI(10 Nov? none paid in Nov) = 15000.
    check("month income", near(s.income, 100000.0), s.income)
    check("month spend excludes transfers, card payments, unpaid bills", near(s.spent, 15000.0), s.spent)
    check("cash total", near(s.cash, 6000.0), s.cash)
    check("bank total", near(s.bank, 135500.0), s.bank)
    check("card outstanding total", near(s.cardOutstanding, 3500.0), s.cardOutstanding)

    val dues = Ledger.dues(data, from, to, now)
    val names = dues.map { it.kind + ":" + it.title + ":" + it.status }
    check("dues include electricity unpaid", names.any { it.startsWith("bill:Electricity:UNPAID") }, names)
    check("dues include card bill", dues.any { it.kind == "card" }, names)
    check("dues include overdue EMI 6", dues.any { it.kind == "emi" && it.title.contains("6/60") && it.status == "OVERDUE" }, names)

    // Duplicates across sources.
    val sms = mapOf("id" to "x1", "type" to "EXPENSE", "title" to "SWIGGY", "amountInr" to 645.0, "dateMillis" to at(2026, 11, 24), "last4" to "4321")
    val mail = mapOf("id" to "x2", "type" to "EXPENSE", "title" to "Swiggy order", "amountInr" to 645.0, "dateMillis" to at(2026, 11, 24) + 3_600_000L, "last4" to "4321")
    val other = mapOf("id" to "x3", "type" to "EXPENSE", "title" to "Zomato", "amountInr" to 645.0, "dateMillis" to at(2026, 11, 24), "last4" to "9999")
    check("same payment from SMS and email is a duplicate", Ledger.sameTransaction(sms, mail))
    check("different card is not a duplicate", !Ledger.sameTransaction(sms, other))

    // A card bill saved and marked paid must not be charged to the card again or taken from the bank.
    val savedBill = mapOf("id" to "sb", "type" to "BILL", "title" to "HDFC Millennia bill", "amountInr" to 8000.0, "dateMillis" to at(2026, 11, 23),
        "dueDateMillis" to at(2026, 11, 23), "isPaid" to true, "dueKey" to "card:c1:2026-11", "dueKind" to "card", "cardId" to "c1", "notExpense" to true, "accountId" to "a1")
    val tx2 = tx + savedBill
    check("saved card bill not charged again", near(Ledger.cardStatus(card, tx2, now).outstanding, 3500.0), Ledger.cardStatus(card, tx2, now).outstanding)
    check("saved card bill not taken from bank", near(Ledger.accountBalance(acct, tx2, listOf(debit)).balance, 135500.0))
    check("saved card bill is not spending", !Ledger.isSpend(savedBill))
    val d2 = Ledger.dues(mapOf("expenses" to tx2, "items" to listOf(acct, cash, card, debit, loan)), at(2026, 11, 1), at(2026, 11, 30), now)
    check("saved card bill replaces generated one", d2.count { it.kind == "card" && it.dueMillis in at(2026, 11, 1)..at(2026, 11, 30) } == 1 && d2.first { it.key == "card:c1:2026-11" }.status == "PAID", d2.filter { it.kind == "card" })
    // No due day saved: 18 days after the statement.
    val noDue = mapOf("id" to "c2", "type" to "card", "title" to "SBI", "statementDay" to 5.0)
    check("default due day", Ledger.cardDueDay(noDue) == 23, Ledger.cardDueDay(noDue))
    check("default due day wraps", Ledger.cardDueDay(mapOf("statementDay" to 20.0)) == 10)

    check("saving is not spending", !Ledger.isSpend(mapOf("type" to "SAVING", "amountInr" to 5000.0)))
    check("transfer is not spending or income", !Ledger.isSpend(tx[5]) && !Ledger.isIncome(tx[5]))
    check("card payment is not spending", !Ledger.isSpend(tx[4]))

    val bankSide = mapOf("type" to "CARD_PAYMENT", "amountInr" to 12601.0, "dateMillis" to at(2026, 11, 5), "last4" to "1234", "refNo" to "111222333")
    val cardSide = mapOf("type" to "CARD_PAYMENT", "amountInr" to 12601.0, "dateMillis" to at(2026, 11, 6), "last4" to "4321", "cardId" to "c1")
    check("card payment seen from bank and card is one payment", Ledger.sameTransaction(bankSide, cardSide))
    check("payments to two different cards are not duplicates", !Ledger.sameTransaction(cardSide + ("id" to "p1"), cardSide + mapOf("id" to "p2", "cardId" to "c2")))

    // ---------- money is added up in paise: no floating-point drift ----------
    val zeroAcct = mapOf("id" to "z1", "type" to "account", "title" to "Wallet", "openingBalance" to 0.0)
    val tiny = listOf(
        mapOf("id" to "p1", "type" to "INCOME", "amountInr" to 0.1, "dateMillis" to at(2026, 11, 2), "accountId" to "z1"),
        mapOf("id" to "p2", "type" to "INCOME", "amountInr" to 0.2, "dateMillis" to at(2026, 11, 2), "accountId" to "z1"),
        mapOf("id" to "p3", "type" to "EXPENSE", "amountInr" to 0.3, "dateMillis" to at(2026, 11, 3), "paymentMethod" to "UPI", "accountId" to "z1")
    )
    val zb = Ledger.accountBalance(zeroAcct, tiny, emptyList())
    check("0.10 + 0.20 - 0.30 leaves exactly zero", zb.balance == 0.0, zb.balance)
    val card3 = mapOf("id" to "c3", "type" to "card", "title" to "ICICI Amazon", "statementDay" to 5.0, "dueDay" to 23.0)
    val split = listOf(
        mapOf("id" to "q1", "type" to "EXPENSE", "amountInr" to 300.3, "dateMillis" to at(2026, 11, 2), "paymentMethod" to "Credit card", "cardId" to "c3"),
        mapOf("id" to "q2", "type" to "CARD_PAYMENT", "amountInr" to 100.1, "dateMillis" to at(2026, 11, 10), "cardId" to "c3"),
        mapOf("id" to "q3", "type" to "CARD_PAYMENT", "amountInr" to 200.2, "dateMillis" to at(2026, 11, 12), "cardId" to "c3")
    )
    val cs3 = Ledger.cardStatus(card3, split, now)
    check("card bill paid in two parts leaves nothing due", cs3.amountDue == 0.0 && cs3.minDue == 0.0 && cs3.outstanding == 0.0, cs3)
    val month3 = Ledger.summary(mapOf("expenses" to List(3) { i -> mapOf("id" to "m$i", "type" to "EXPENSE", "amountInr" to 0.1, "dateMillis" to at(2026, 11, 4)) }, "items" to emptyList()),
        at(2026, 11, 1), at(2026, 11, 30), now)
    check("three spends of 0.10 add up to exactly 0.30", month3.spent == 0.3, month3.spent)

    val namedAccount = acct + ("id" to "second-account")
    val namedCard = card + ("id" to "second-card")
    val linkedAccount = mapOf("accountId" to "a1", "account" to acct["title"])
    val linkedCard = mapOf("cardId" to "c1", "card" to card["title"])
    check("stable account ID wins over a conflicting name",
        Ledger.touchesAccount(linkedAccount, acct, emptyList()) && !Ledger.touchesAccount(linkedAccount, namedAccount, emptyList()))
    check("stable card ID wins over a conflicting name and is scoped",
        Ledger.touchesCard(linkedCard, card) && !Ledger.touchesCard(linkedCard, namedCard) &&
            !Ledger.touchesCard(linkedCard, card + ("_private" to true)))
    val incoming = mapOf("type" to "TRANSFER", "amountInr" to 30.0, "dateMillis" to now,
        "toAccountId" to "a1", "toAccount" to acct["title"])
    check("incoming transfer follows a stable scoped destination",
        Ledger.accountBalance(acct, listOf(incoming), emptyList()).moneyIn == 30.0 &&
            Ledger.accountBalance(namedAccount, listOf(incoming), emptyList()).moneyIn == 0.0 &&
            Ledger.accountBalance(acct + ("_private" to true), listOf(incoming), emptyList()).moneyIn == 0.0)

    val leapMarch = at(2028, 3, 5)
    val endOfMonthCard = card + ("statementDay" to 31)
    val endOfMonthRows = listOf(
        mapOf("cardId" to "c1", "amountInr" to 100.0, "dateMillis" to at(2028, 2, 29)),
        mapOf("cardId" to "c1", "amountInr" to 25.0, "dateMillis" to at(2028, 3, 5)),
        mapOf("cardId" to "c1", "amountInr" to 999.0, "dateMillis" to at(2028, 3, 6)),
        mapOf("cardId" to "second-card", "amountInr" to 80.0, "dateMillis" to at(2028, 2, 24))
    )
    val endOfMonthStatus = Ledger.cardStatus(endOfMonthCard, endOfMonthRows, leapMarch)
    val otherCardStatus = Ledger.cardStatus(namedCard + ("statementDay" to 20), endOfMonthRows, leapMarch)
    check("independent cycles honor leap month-end and exclude future-dated purchases",
        endOfMonthStatus.lastStatementMillis == Ledger.endOfDay(at(2028, 2, 29)) &&
            endOfMonthStatus.statementAmount == 100.0 && endOfMonthStatus.unbilled == 25.0 &&
            otherCardStatus.lastStatementMillis == Ledger.endOfDay(at(2028, 2, 20)) && otherCardStatus.unbilled == 80.0)

    val purchase = mapOf("id" to "refund-purchase", "type" to "EXPENSE", "amountInr" to 640.0)
    val firstCredit = mapOf("id" to "first-credit", "type" to "INCOME", "amountInr" to 140.05)
    val secondCredit = firstCredit + mapOf("id" to "second-credit", "amountInr" to 499.95)
    val firstLink = checkNotNull(Ledger.refundChange(purchase, firstCredit, false))
    val afterFirst = purchase + firstLink.purchase
    val linkedCredit = firstCredit + firstLink.credit
    check("refund retry before commit computes the same pair",
        Ledger.refundChange(purchase, firstCredit, false) == firstLink)
    check("refund retry after commit does not double count",
        Ledger.refundChange(afterFirst, linkedCredit, false) == null && Ledger.spendAmount(afterFirst) == 499.95)
    val allRefunded = afterFirst + checkNotNull(Ledger.refundChange(afterFirst, secondCredit, false)).purchase
    check("two partial credits hit exact purchase total", Ledger.spendAmount(allRefunded) == 0.0)
    val removed = checkNotNull(Ledger.refundChange(allRefunded, linkedCredit + ("amountInr" to 1.0), true))
    check("unlink removes only the captured amount and leaves the credit a refund",
        Ledger.spendAmount(allRefunded + removed.purchase) == 140.05 && Ledger.isRefund(firstCredit + removed.credit) &&
            Ledger.refundChange(allRefunded + removed.purchase, linkedCredit + removed.credit, true) == null)
    check("cross-space links and duplicate credit across purchases are rejected",
        runCatching { Ledger.refundChange(purchase, firstCredit + ("_private" to true), false) }.isFailure &&
            runCatching { Ledger.refundChange(purchase + ("id" to "other"), linkedCredit, false) }.isFailure)
    // Cross-month refund: purchase on 25 Nov, refund credited on 3 Dec.
    val xNov = at(2026, 11, 25); val xDec = at(2026, 12, 3)
    val novFrom = at(2026, 11, 1); val novTo = Ledger.endOfDay(at(2026, 11, 30)); val decFrom = at(2026, 12, 1); val decTo = Ledger.endOfDay(at(2026, 12, 31))
    val buy = mapOf("id" to "x-buy", "type" to "EXPENSE", "amountInr" to 1000.0, "dateMillis" to xNov, "category" to "Shopping", "isPaid" to true)
    val back = mapOf("id" to "x-back", "type" to "INCOME", "amountInr" to 400.0, "dateMillis" to xDec, "isRefund" to true, "isPaid" to true)
    val link = checkNotNull(Ledger.refundChange(buy, back, false))
    val linked = listOf(buy + link.purchase, back + link.credit)
    check("cross-month linked refund: purchase month shows net spend once",
        Ledger.totals(linked, novFrom, novTo).spent == Ledger.paise(600.0) && Ledger.totals(linked, novFrom, novTo).byCategory.single().second == Ledger.paise(600.0))
    check("cross-month linked refund: refund month gets no income and no second reduction",
        Ledger.totals(linked, decFrom, decTo).income == 0L && Ledger.totals(linked, decFrom, decTo).spent == 0L && Ledger.totals(linked, decFrom, decTo).refunds == 0L)
    val unlinked = listOf(buy, back)
    check("cross-month unlinked refund: counted as a refund (not income) in the month it arrived, purchase month unchanged",
        Ledger.totals(unlinked, novFrom, novTo).spent == Ledger.paise(1000.0) && Ledger.totals(unlinked, decFrom, decTo).refunds == Ledger.paise(400.0) &&
            Ledger.totals(unlinked, decFrom, decTo).income == 0L)
    check("a pending refund cannot be linked",
        runCatching { Ledger.refundChange(purchase, firstCredit + ("status" to "pending"), false) }.isFailure)
    check("an extra paisa is rejected",
        runCatching { Ledger.refundChange(afterFirst, secondCredit + ("amountInr" to 499.96), false) }.isFailure)
    check("a one-sided legacy link with zero aggregate can be repaired",
        Ledger.refundChange(purchase, firstCredit + ("refundOf" to purchase["id"]), false) == firstLink)

    // ---------- refunds are not income ----------
    val refundTx = listOf(
        mapOf("id" to "r1", "type" to "INCOME", "title" to "Salary", "amountInr" to 50000.0, "dateMillis" to at(2026, 11, 1)),
        mapOf("id" to "r2", "type" to "EXPENSE", "title" to "Myntra", "amountInr" to 2000.0, "dateMillis" to at(2026, 11, 5), "paymentMethod" to "UPI"),
        mapOf("id" to "r3", "type" to "INCOME", "title" to "Refund", "amountInr" to 2000.0, "dateMillis" to at(2026, 11, 9), "isRefund" to true, "notExpense" to true)
    )
    val rs = Ledger.summary(mapOf("expenses" to refundTx, "items" to emptyList()), at(2026, 11, 1), at(2026, 11, 30), now)
    check("a refund is not income", rs.income == 50000.0, rs.income)
    check("a refund lowers spending", rs.spent == 0.0, rs.spent)
    val merged = refundTx.toMutableList().also { it[1] = it[1] + ("refundAmount" to 2000.0); it[2] = it[2] + ("refundOf" to "r2") }
    val ms = Ledger.summary(mapOf("expenses" to merged, "items" to emptyList()), at(2026, 11, 1), at(2026, 11, 30), now)
    check("a merged refund is not counted twice", ms.spent == 0.0 && ms.income == 50000.0, ms.spent)
    check("transaction displays the net purchase while preserving original and posted amounts",
        Ledger.transactionDisplayAmount(merged[1]) == 0.0 &&
            Ledger.transactionDisplayAmount(merged[1] + ("refundAmount" to 0.10)) == 1999.90 &&
            Ledger.amount(merged[1]) == 2000.0 && Ledger.transactionDisplayAmount(merged[2]) == 2000.0)

    // ---------- one category for the same merchant (like Axio) ----------
    check("SWIGGY and 'Swiggy order from Meghana Foods' are the same merchant", MerchantRules.same("SWIGGY", "Swiggy order from Meghana Foods"))
    check("a UPI handle names its merchant", MerchantRules.same("swiggy@icici", "Swiggy"))
    check("'Payment to Zepto' and 'ZEPTO MARKETPLACE' are the same merchant", MerchantRules.same("Payment to Zepto", "ZEPTO MARKETPLACE PVT LTD"))
    check("Indian Oil and Indian Bank are different", !MerchantRules.same("Indian Oil", "Indian Bank"))
    check("Amazon Pay and Amazon Prime are different", !MerchantRules.same("Amazon Prime Video", "Amazon Fresh"))
    check("a two-letter name never matches", !MerchantRules.same("AB", "AB Stores"))
    check("a name that is only payment words has no merchant", MerchantRules.key("UPI payment to") == "")
    val shop = listOf(
        mapOf("id" to "s1", "type" to "EXPENSE", "title" to "Swiggy order from Meghana Foods", "category" to "Other", "amountInr" to 645.0),
        mapOf("id" to "s2", "type" to "EXPENSE", "title" to "SWIGGY", "merchant" to "swiggy@icici", "category" to "Food"),
        mapOf("id" to "s3", "type" to "EXPENSE", "title" to "Swiggy Instamart", "category" to "Dining"),
        mapOf("id" to "s4", "type" to "INCOME", "title" to "Swiggy refund", "category" to "Other"),
        mapOf("id" to "s5", "type" to "TRANSFER", "title" to "Swiggy wallet top-up", "category" to "Transfer"),
        mapOf("id" to "s6", "type" to "EXPENSE", "title" to "Swiggy", "category" to "Other", "isDeleted" to true),
        mapOf("id" to "s7", "type" to "EXPENSE", "title" to "Zomato", "category" to "Other")
    )
    val same = MerchantRules.matches(shop[0], shop, "Dining").map { it["id"] }
    check("same-merchant spends with another category are offered", same == listOf("s2"), same)
    check("refunds, transfers, deleted entries and other shops are left alone", "s4" !in same && "s5" !in same && "s6" !in same && "s7" !in same)
    val rules = listOf(
        MerchantRules.ruleData("Swiggy", "Dining", 1L),
        MerchantRules.ruleData("Swiggy Instamart", "Groceries", 2L),
        MerchantRules.ruleData("Old shop", "Other", 3L) + ("isDeleted" to true)
    )
    check("a remembered merchant gets its category", MerchantRules.categoryFor("SWIGGY*ORDER", rules) == "Dining", MerchantRules.categoryFor("SWIGGY*ORDER", rules))
    check("the more exact rule wins", MerchantRules.categoryFor("Swiggy Instamart Bangalore", rules) == "Groceries", MerchantRules.categoryFor("Swiggy Instamart Bangalore", rules))
    check("an unknown merchant keeps its own category", MerchantRules.categoryFor("Zomato", rules) == null)
    check("a deleted rule is ignored", MerchantRules.categoryFor("Old shop", rules) == null)
    val wide = listOf(MerchantRules.ruleData("Swiggy order from Meghana Foods", "Dining", 1L))
    check("a plain SMS name uses the only matching longer rule", MerchantRules.categoryFor("SWIGGY", wide) == "Dining")
    val clash = wide + MerchantRules.ruleData("Swiggy Instamart", "Groceries", 2L)
    check("longer rules that disagree are not guessed", MerchantRules.categoryFor("SWIGGY", clash) == null, MerchantRules.categoryFor("SWIGGY", clash))
    check("the rule id is stable for the same merchant", MerchantRules.ruleId("SWIGGY") == MerchantRules.ruleId("swiggy@ybl"), MerchantRules.ruleId("SWIGGY"))
    check("the label is tidy", MerchantRules.label("SWIGGY*ORDER") == "Swiggy", MerchantRules.label("SWIGGY*ORDER"))

    // ---------- shared totals (Finance, Insights, assistant and budget alerts use these) ----------
    val nov = listOf(
        mapOf("id" to "m1", "type" to "EXPENSE", "title" to "Swiggy", "category" to "Dining", "amountInr" to 100.10, "dateMillis" to at(2026, 11, 3)),
        mapOf("id" to "m2", "type" to "EXPENSE", "title" to "Zomato", "category" to "Dining", "amountInr" to 200.20, "dateMillis" to at(2026, 11, 4)),
        mapOf("id" to "m3", "type" to "EXPENSE", "title" to "Big Bazaar", "category" to "Groceries", "amountInr" to 600.0, "dateMillis" to at(2026, 11, 5), "refundAmount" to 100.0),
        mapOf("id" to "m4", "type" to "INCOME", "title" to "Salary", "amountInr" to 50000.0, "dateMillis" to at(2026, 11, 1)),
        mapOf("id" to "m5", "type" to "INCOME", "title" to "Refund Amazon", "amountInr" to 250.0, "dateMillis" to at(2026, 11, 6), "isRefund" to true),
        mapOf("id" to "m6", "type" to "TRANSFER", "title" to "To cash", "amountInr" to 4000.0, "dateMillis" to at(2026, 11, 7)),
        mapOf("id" to "m7", "type" to "CARD_PAYMENT", "title" to "Card bill", "amountInr" to 5000.0, "dateMillis" to at(2026, 11, 8)),
        mapOf("id" to "m8", "type" to "EXPENSE", "title" to "Gone", "category" to "Dining", "amountInr" to 999.0, "dateMillis" to at(2026, 11, 9), "isDeleted" to true),
        mapOf("id" to "m9", "type" to "BILL", "title" to "Electricity", "category" to "Bills", "amountInr" to 1840.0, "dateMillis" to at(2026, 11, 10), "isPaid" to false),
        mapOf("id" to "m10", "type" to "EXPENSE", "title" to "Old month", "category" to "Dining", "amountInr" to 77.0, "dateMillis" to at(2026, 10, 31)),
        mapOf("id" to "m11", "type" to "SAVING", "title" to "FD", "amountInr" to 3000.0, "dateMillis" to at(2026, 11, 12))
    )
    val tt = Ledger.totals(nov, at(2026, 11, 1), at(2026, 11, 30))
    check("totals: spending is added in paise, merged refunds and deletions handled", tt.gross == 100_10L + 200_20L + 500_00L, tt.gross)
    check("totals: a refund that arrives lowers spending, and is not income", tt.refunds == 250_00L && tt.spent == tt.gross - 250_00L && tt.income == 50_000_00L, "${tt.spent} ${tt.refunds} ${tt.income}")
    check("totals: transfers, card payments, unpaid bills and other months are left out", tt.spends.map { it["id"] }.toSet() == setOf("m1", "m2", "m3"), tt.spends.map { it["id"] })
    check("totals: categories are biggest first and add up to the gross spend", tt.byCategory == listOf("Groceries" to 500_00L, "Dining" to 300_30L) && tt.byCategory.sumOf { it.second } == tt.gross, tt.byCategory)
    check("totals: money put into savings is counted separately", tt.saved == 3000_00L, tt.saved)
    check("totals: 0.10 + 0.20 - 0.30 is exactly zero", Ledger.totals(listOf(
        mapOf("id" to "p1", "type" to "EXPENSE", "amountInr" to 0.10, "dateMillis" to at(2026, 11, 3)),
        mapOf("id" to "p2", "type" to "EXPENSE", "amountInr" to 0.20, "dateMillis" to at(2026, 11, 3)),
        mapOf("id" to "p3", "type" to "INCOME", "amountInr" to 0.30, "dateMillis" to at(2026, 11, 3), "isRefund" to true)
    ), at(2026, 11, 1), at(2026, 11, 30)).spent == 0L)
    check("totals: a big refund never makes spending negative", Ledger.totals(listOf(
        mapOf("id" to "q1", "type" to "EXPENSE", "amountInr" to 100.0, "dateMillis" to at(2026, 11, 3)),
        mapOf("id" to "q2", "type" to "INCOME", "amountInr" to 500.0, "dateMillis" to at(2026, 11, 4), "isRefund" to true)
    ), at(2026, 11, 1), at(2026, 11, 30)).spent == 0L)
    val me = Ledger.totals(nov, at(2026, 11, 1), at(2026, 11, 30)) { it["id"] == "m1" || it["id"] == "m5" }
    check("totals: a filter (for example one person) applies to spending and refunds", me.gross == 100_10L && me.refunds == 250_00L)
    check("totals: an entry saved without a type counts as an expense", Ledger.totals(listOf(mapOf("id" to "z", "amountInr" to 50.0, "dateMillis" to at(2026, 11, 3))), at(2026, 11, 1), at(2026, 11, 30)).spent == 50_00L)

    // ---------- finding entries saved twice ----------
    val dupe = listOf(
        mapOf("id" to "d1", "type" to "EXPENSE", "title" to "Swiggy", "amountInr" to 450.0, "dateMillis" to at(2026, 11, 10), "refNo" to "R123"),
        mapOf("id" to "d2", "type" to "EXPENSE", "title" to "SWIGGY*ORDER", "amountInr" to 450.0, "dateMillis" to at(2026, 11, 10) + 3_600_000L, "refNo" to "R123"),
        mapOf("id" to "d3", "type" to "EXPENSE", "title" to "Swiggy", "amountInr" to 450.0, "dateMillis" to at(2026, 11, 10) + 7_200_000L, "refNo" to "R123"),
        // Same amount and day at another shop is a different payment.
        mapOf("id" to "d4", "type" to "EXPENSE", "title" to "Cinema tickets", "amountInr" to 450.0, "dateMillis" to at(2026, 11, 10)),
        // Same shop and amount a week later is a different payment.
        mapOf("id" to "d5", "type" to "EXPENSE", "title" to "Swiggy", "amountInr" to 450.0, "dateMillis" to at(2026, 11, 17)),
        // Same shop, same day, different amount.
        mapOf("id" to "d6", "type" to "EXPENSE", "title" to "Swiggy", "amountInr" to 120.0, "dateMillis" to at(2026, 11, 10)),
        // A deleted copy is not a duplicate.
        mapOf("id" to "d7", "type" to "EXPENSE", "title" to "Swiggy", "amountInr" to 450.0, "dateMillis" to at(2026, 11, 10), "isDeleted" to true),
        // The salary and an expense of the same amount are different directions.
        mapOf("id" to "d8", "type" to "INCOME", "title" to "Swiggy refund", "amountInr" to 450.0, "dateMillis" to at(2026, 11, 10)),
        mapOf("id" to "d9", "type" to "EXPENSE", "title" to "Uber", "amountInr" to 210.0, "dateMillis" to at(2026, 11, 12)),
        mapOf("id" to "d10", "type" to "EXPENSE", "title" to "Uber trip", "amountInr" to 210.0, "dateMillis" to at(2026, 11, 12) + 1_800_000L)
    )
    val groups = Ledger.duplicateGroups(dupe)
    check("duplicates: the same payment saved three times is one group of three", groups.firstOrNull()?.map { it["id"] } == listOf("d1", "d2", "d3"), groups.map { g -> g.map { it["id"] } })
    check("duplicates: a similar name on the same day also groups", groups.any { g -> g.map { it["id"] } == listOf("d9", "d10") }, groups.map { g -> g.map { it["id"] } })
    check("duplicates: other shops, other days, other amounts, deleted copies and refunds stay apart", groups.size == 2 && groups.flatten().none { it["id"] in setOf("d4", "d5", "d6", "d7", "d8") }, groups.map { g -> g.map { it["id"] } })
    check("duplicates: nothing found when nothing repeats", Ledger.duplicateGroups(dupe.filter { it["id"] in setOf("d1", "d4", "d5", "d6") }).isEmpty())
    check("duplicates: a long list is handled quickly", run {
        val big = (0 until 5000).map { i -> mapOf("id" to "b$i", "type" to "EXPENSE", "title" to "Shop ${i % 40}", "amountInr" to (10.0 + i), "dateMillis" to at(2026, 1, 1) + i * 3_600_000L) }
        val t0 = System.currentTimeMillis()
        Ledger.duplicateGroups(big)
        System.currentTimeMillis() - t0 < 2000
    })

    // Repeating renewals on the 31st must not drift to the 28th after February (Phase 7 fix).
    run {
        val sub = mapOf("id" to "s31", "type" to "subscription", "title" to "Cloud plan", "amountInr" to 99.0, "cycle" to "Monthly", "renewalMillis" to at(2026, 1, 31))
        val dues = Ledger.dues(mapOf("items" to listOf(sub), "expenses" to emptyList()), at(2026, 3, 1), at(2026, 5, 31), at(2026, 3, 1))
        val days = dues.filter { it.key.startsWith("sub:") }.map { Calendar.getInstance().apply { timeInMillis = it.dueMillis }.get(Calendar.DAY_OF_MONTH) }
        check("renewal on the 31st: 31 Mar, 30 Apr, 31 May (no drift to the 28th)", days == listOf(31, 30, 31), days)
        val day = { t: Long -> Calendar.getInstance().apply { timeInMillis = t }.get(Calendar.DAY_OF_MONTH) }
        var p = at(2026, 1, 31)
        val seen = ArrayList<Int>()
        repeat(4) { p = Ledger.addMonthsKeepingDay(p, 1, 31); seen.add(day(p)) }
        check("monthly premium on the 31st paid 4 times: 28 Feb, 31 Mar, 30 Apr, 31 May", seen == listOf(28, 31, 30, 31), seen)
        check("yearly premium on 29 Feb 2028 moves to 28 Feb 2029", day(Ledger.addMonthsKeepingDay(at(2028, 2, 29), 12, 29)) == 28)
        check("renewal on the 31st: next one after February is 31 March", Calendar.getInstance().apply {
            timeInMillis = Ledger.nextOccurrence(at(2026, 1, 31), 1, at(2026, 3, 2))
        }.get(Calendar.DAY_OF_MONTH) == 31)
    }

    // ---------- Finance dashboard and Transactions (FinanceMonth) ----------
    run {
        val F = com.familyhub.app.money.FinanceMonth

        val rows = listOf(
            mapOf("id" to "m1", "type" to "INCOME", "title" to "Salary", "amountInr" to 80000.0, "dateMillis" to at(2026, 11, 1), "category" to "Salary"),
            mapOf("id" to "m2", "type" to "EXPENSE", "title" to "Big Basket", "amountInr" to 2500.25, "dateMillis" to at(2026, 11, 3), "category" to "Groceries"),
            mapOf("id" to "m3", "type" to "EXPENSE", "title" to "Swiggy", "amountInr" to 450.0, "dateMillis" to at(2026, 11, 3), "category" to "Dining"),
            mapOf("id" to "m4", "type" to "EXPENSE", "title" to "Petrol", "amountInr" to 3000.0, "dateMillis" to at(2026, 11, 10), "category" to "Fuel"),
            mapOf("id" to "m5", "type" to "EXPENSE", "title" to "Rent", "amountInr" to 20000.0, "dateMillis" to at(2026, 11, 5), "category" to "Rent"),
            mapOf("id" to "m6", "type" to "EXPENSE", "title" to "Movie", "amountInr" to 600.0, "dateMillis" to at(2026, 11, 12), "category" to "Entertainment"),
            mapOf("id" to "m7", "type" to "EXPENSE", "title" to "Medicines", "amountInr" to 900.0, "dateMillis" to at(2026, 11, 14), "category" to "Health"),
            mapOf("id" to "m8", "type" to "TRANSFER", "title" to "ATM", "amountInr" to 5000.0, "dateMillis" to at(2026, 11, 15)),
            mapOf("id" to "m9", "type" to "EXPENSE", "title" to "Deleted", "amountInr" to 999.0, "dateMillis" to at(2026, 11, 16), "isDeleted" to true),
            mapOf("id" to "m10", "type" to "INCOME", "title" to "Refund", "amountInr" to 100.0, "dateMillis" to at(2026, 11, 17), "isRefund" to true, "category" to "Dining"),
            mapOf("id" to "m11", "type" to "BILL", "title" to "Electricity", "amountInr" to 1840.0, "dateMillis" to at(2026, 11, 30), "isPaid" to false),
            // Last month
            mapOf("id" to "o1", "type" to "INCOME", "title" to "Salary", "amountInr" to 80000.0, "dateMillis" to at(2026, 10, 1), "category" to "Salary"),
            mapOf("id" to "o2", "type" to "EXPENSE", "title" to "Rent", "amountInr" to 20000.0, "dateMillis" to at(2026, 10, 5), "category" to "Rent"),
            mapOf("id" to "o3", "type" to "EXPENSE", "title" to "Groceries", "amountInr" to 5000.0, "dateMillis" to at(2026, 10, 8), "category" to "Groceries")
        )
        val v = F.view(rows, at(2026, 11, 20))
        // Spent: 2500.25 + 450 + 3000 + 20000 + 600 + 900 = 27450.25, less the 100 refund = 27350.25
        check("month: income", v.income == 8_000_000L, v.income)
        check("month: spent after refund (paise exact)", v.spent == 2_735_025L, v.spent)
        check("month: balance = income - spent", v.balance == 8_000_000L - 2_735_025L)
        check("month: transfers, deleted and unpaid bills are not spending", v.top.none { it.first == "Other" } && v.top.size == 5, v.top)
        check("month: top 5 in order", v.top.map { it.first } == listOf("Rent", "Fuel", "Groceries", "Health", "Entertainment"), v.top.map { it.first })
        check("month: vs last month (25000 -> 27350.25 = +9%)", v.spentChangePct == 9 && v.incomeChangePct == 0, v.spentChangePct)
        check("month: latest 5 newest first, no deleted entries or unpaid bills", v.latest.map { it["id"] } == listOf("m10", "m8", "m7", "m6", "m4"), v.latest.map { it["id"] })
        val empty = F.view(rows, at(2026, 9, 20))
        check("month: an empty month has no comparison against an empty one", empty.spent == 0L && empty.spentChangePct == null && empty.latest.isEmpty())
        val nov = F.month(at(2026, 11, 20))
        val exp = F.list(rows, com.familyhub.app.money.FinanceMonth.Kind.EXPENSE, nov.from, nov.to)
        check("transactions: expenses only", exp.map { it["id"] } == listOf("m7", "m6", "m4", "m5", "m2", "m3"), exp.map { it["id"] })
        check("transactions: expense total", F.total(exp, com.familyhub.app.money.FinanceMonth.Kind.EXPENSE) == 2_745_025L)
        check("transactions: income excludes refunds", F.list(rows, com.familyhub.app.money.FinanceMonth.Kind.INCOME, nov.from, nov.to).map { it["id"] } == listOf("m1"))
        check("transactions: search by name", F.list(rows, com.familyhub.app.money.FinanceMonth.Kind.EXPENSE, nov.from, nov.to, query = "swig").map { it["id"] } == listOf("m3"))
        check("transactions: search by amount", F.list(rows, com.familyhub.app.money.FinanceMonth.Kind.EXPENSE, nov.from, nov.to, query = "2500").map { it["id"] } == listOf("m2"))
        check("transactions: category filter", F.list(rows, com.familyhub.app.money.FinanceMonth.Kind.EXPENSE, nov.from, nov.to, category = "rent").map { it["id"] } == listOf("m5"))
        val b = F.breakdown(exp, com.familyhub.app.money.FinanceMonth.Kind.EXPENSE)
        check("breakdown: rent first, shares add to about 100", b.first().first == "Rent" && b.sumOf { it.third } in 99..101, b)
        val days = F.byDay(exp)
        check("by day: 3 Nov groups two entries", days.first { it.second.size == 2 }.second.map { it["id"] }.toSet() == setOf("m2", "m3"))
        check("month range: November", F.month(at(2026, 11, 20)).from == Ledger.startOfDay(at(2026, 11, 1)) && F.month(at(2026, 11, 20)).to == Ledger.startOfDay(at(2026, 12, 1)) - 1)
        check("month range: back from January", F.month(at(2026, 1, 15), -1).from == Ledger.startOfDay(at(2025, 12, 1)))
        // Categories
        val existing = listOf("Pet care" to "Spending", "Side work" to "Income")
        val sp = listOf("Groceries", "Dining"); val inc = listOf("Salary")
        check("category: built-in duplicate refused", F.isDuplicateCategory(" groceries ", "Spending", existing, sp, inc))
        check("category: custom duplicate refused (case, spaces)", F.isDuplicateCategory("PET   care", "Spending", existing, sp, inc))
        check("category: same name for the other type is allowed", !F.isDuplicateCategory("Pet care", "Income", existing, sp, inc))
        check("category: Both clashes with either", F.isDuplicateCategory("Side work", "Both", existing, sp, inc))
        check("category: renaming to its own name is fine", !F.isDuplicateCategory("Pet Care", "Spending", existing, sp, inc, ignoreName = "Pet care"))
        check("category: new name allowed", !F.isDuplicateCategory("Gym", "Spending", existing, sp, inc))
    }

    // ---------- Moving existing transactions to another category (Recategorize) ----------
    run {
        val R = com.familyhub.app.money.Recategorize
        val KE = com.familyhub.app.money.FinanceMonth.Kind.EXPENSE
        val d = at(2026, 11, 10)
        val rows = listOf(
            mapOf("id" to "r1", "type" to "EXPENSE", "title" to "Swiggy", "merchant" to "SWIGGY", "category" to "Other", "amountInr" to 450.0, "dateMillis" to d, "isPaid" to true, "isDeleted" to false, "account" to "HDFC", "notes" to "keep me", "proofPhoto" to "r1.jpg"),
            mapOf("id" to "r2", "type" to "EXPENSE", "title" to "Zomato", "category" to "", "amountInr" to 300.0, "dateMillis" to d, "isPaid" to true, "isDeleted" to false, "card" to "Amex 1005"),
            mapOf("id" to "r3", "type" to "EXPENSE", "title" to "BigBasket", "category" to "Groceries", "subcategory" to "Veg", "amountInr" to 1200.0, "dateMillis" to d, "isPaid" to true, "isDeleted" to false, "account" to "HDFC"),
            mapOf("id" to "r4", "type" to "TRANSFER", "title" to "To savings", "category" to "", "amountInr" to 5000.0, "dateMillis" to d, "isPaid" to true, "isDeleted" to false),
            mapOf("id" to "r5", "type" to "EXPENSE", "title" to "Old", "category" to "Other", "amountInr" to 10.0, "dateMillis" to d, "isPaid" to true, "isDeleted" to true),
            mapOf("id" to "r6", "type" to "INCOME", "title" to "Salary", "category" to "Salary", "amountInr" to 90000.0, "dateMillis" to d, "isPaid" to true, "isDeleted" to false),
            mapOf("id" to "r7", "type" to "EXPENSE", "title" to "Pet shop", "category" to "pet  care", "amountInr" to 800.0, "dateMillis" to d, "isPaid" to true, "isDeleted" to false)
        )
        val p = R.forIds(rows, setOf("r1", "r2", "r3", "r4", "r5", "gone"), "Dining", now = 1L)
        check("recat: changes only live, categorisable entries", p.changes.map { it.rec["id"] } == listOf("r1", "r2", "r3"), p.changes.map { it.rec["id"] })
        check("recat: transfer, deleted and missing ids are skipped and counted", p.skipped == 3, p.skipped)
        // UAT build 244: and marks the category as chosen by the person (so an import's Other no longer needs one).
        check("recat: writes only category, subcategory, categoryConfirmed and updatedAt", p.changes.all { it.fields.keys == setOf("category", "subcategory", "categoryConfirmed", "updatedAt") })
        check("recat: subcategory of the old category is cleared", p.changes.first { it.rec["id"] == "r3" }.fields["subcategory"] == "None")
        check("recat: undo holds the old category and subcategory", p.changes.first { it.rec["id"] == "r3" }.undo.let { it["category"] == "Groceries" && it["subcategory"] == "Veg" })
        // Apply the plan the way the app does (update fields on the same record) and check nothing else changed.
        val after = rows.map { r -> p.changes.firstOrNull { it.rec["id"] == r["id"] }?.let { r + it.fields } ?: r }
        check("recat: same number of records afterwards (no copies, nothing lost)", after.size == rows.size && after.map { it["id"] }.toSet() == rows.map { it["id"] }.toSet())
        val r1 = after.first { it["id"] == "r1" }
        check("recat: amount, date, account, notes and receipt kept", r1["amountInr"] == 450.0 && r1["dateMillis"] == d && r1["account"] == "HDFC" && r1["notes"] == "keep me" && r1["proofPhoto"] == "r1.jpg")
        val nov = com.familyhub.app.money.FinanceMonth.month(d)
        val before = com.familyhub.app.money.FinanceMonth.breakdown(com.familyhub.app.money.FinanceMonth.list(rows, KE, nov.from, nov.to), KE)
        val after2 = com.familyhub.app.money.FinanceMonth.breakdown(com.familyhub.app.money.FinanceMonth.list(after, KE, nov.from, nov.to), KE)
        check("recat: category totals follow the change", after2.first { it.first == "Dining" }.second == 195_000L, after2)
        check("recat: total spending unchanged by a category change", before.sumOf { it.second } == after2.sumOf { it.second })
        check("recat: already in that category is skipped", R.forIds(rows, setOf("r3"), "groceries").let { it.count == 0 && it.skipped == 1 })
        check("recat: blank target changes nothing", R.forIds(rows, setOf("r1"), "  ").count == 0)
        val ren = R.rename(rows, "Pet care", "Pets")
        check("rename: finds the old name ignoring case and spaces", ren.changes.map { it.rec["id"] } == listOf("r7"))
        check("rename: deleted entries are not touched", R.rename(rows, "Other", "Misc").changes.map { it.rec["id"] } == listOf("r1"))
        check("rename: to the same name changes nothing", R.rename(rows, "Groceries", "Groceries").count == 0)
        check("delete: entries move to the chosen category", R.moveAll(rows, "Groceries", "Other").changes.single().fields["category"] == "Other")
        check("usage: counts live entries only", R.usage(rows, "other") == 1 && R.usage(rows, "Salary") == 1)
        val el = R.eligible(rows, KE, nov.from, nov.to, onlyUncategorised = true)
        // D02 (master spec): "Other" is a real category, so only the blank one is uncategorised.
        check("eligible: only uncategorised spending (no transfers, deleted or Other)", el.map { it["id"] }.toSet() == setOf("r2"), el.map { it["id"] })
        check("eligible: search narrows it", R.eligible(rows, KE, nov.from, nov.to, query = "swig").map { it["id"] } == listOf("r1"))
        check("eligible: leaves out the target category", R.eligible(rows, KE, nov.from, nov.to, exclude = "Groceries").none { it["id"] == "r3" })
        check("source: card wins over account, None ignored", R.sourceOf(rows[1]) == "Amex 1005" && R.sourceOf(rows[0]) == "HDFC" && R.sourceOf(rows[3]) == "")
        check("sources: most used first", R.sources(rows).first() == "HDFC", R.sources(rows))
    }

    // ---------- Suspected duplicates with reasons (Duplicates) ----------
    run {
        val D = com.familyhub.app.money.Duplicates
        val t0 = at(2026, 11, 12) + 10 * 3_600_000L
        fun e(id: String, extra: Map<String, Any?>) = mapOf<String, Any?>("id" to id, "type" to "EXPENSE", "amountInr" to 645.0, "dateMillis" to t0, "isPaid" to true, "isDeleted" to false) + extra
        val sms = e("s1", mapOf("title" to "SWIGGY", "merchant" to "SWIGGY", "sourceKey" to "sms-abc", "last4" to "1005", "category" to "Other"))
        val mail = e("g1", mapOf("title" to "Swiggy order", "merchant" to "Swiggy", "sourceKey" to "email-xyz", "last4" to "1005", "dateMillis" to t0 + 20 * 60_000L))
        val typed = e("t1", mapOf("title" to "Swiggy dinner", "merchant" to "Swiggy", "category" to "Dining", "notes" to "Friday", "createdByUid" to "u1"))
        val otherShop = e("o1", mapOf("title" to "Zomato", "merchant" to "Zomato"))
        val refA = e("r1", mapOf("title" to "UPI", "refNo" to "412345678901"))
        val refB = e("r2", mapOf("title" to "UPI payment", "refNo" to "412345678901", "dateMillis" to t0 + 5 * 3_600_000L))
        val g = D.find(listOf(sms, mail, typed, otherShop))
        check("dups: SMS, email and typed entry of one payment form one group", g.size == 1 && g[0].records.map { it["id"] }.toSet() == setOf("s1", "g1", "t1"), g.map { it.records.map { r -> r["id"] } })
        check("dups: a different shop with the same amount and day is not included", g.none { grp -> grp.records.any { it["id"] == "o1" } })
        check("dups: keeps the entry with the most detail (category and notes)", g[0].keep["id"] == "t1", g[0].keep["id"])
        check("dups: SMS plus email with the same card ending is high confidence", g[0].confidence == com.familyhub.app.money.Duplicates.Confidence.HIGH)
        check("dups: reasons name the amount, the card ending, the shop and the sources",
            g[0].reasons.any { it.startsWith("Same amount") } && g[0].reasons.any { it.contains("1005") } &&
                g[0].reasons.any { it.startsWith("Same shop") } && g[0].reasons.any { it.startsWith("Saved from") }, g[0].reasons)
        val r = D.find(listOf(refA, refB))
        check("dups: the same reference number is high confidence", r.size == 1 && r[0].confidence == com.familyhub.app.money.Duplicates.Confidence.HIGH && r[0].reasons.any { it.contains("reference") })
        val two = D.find(listOf(
            e("a", mapOf("title" to "Coffee Day", "merchant" to "Coffee Day", "createdByUid" to "u1")),
            e("b", mapOf("title" to "Coffee Day", "merchant" to "Coffee Day", "createdByUid" to "u2", "dateMillis" to t0 + 3 * 3_600_000L))
        ))
        check("dups: two typed entries by different people are only medium, with a caution",
            two.size == 1 && two[0].confidence == com.familyhub.app.money.Duplicates.Confidence.MEDIUM && two[0].cautions.any { it.contains("different people") }, two.map { it.cautions })
        val monthly = listOf(
            e("m1", mapOf("title" to "Netflix", "merchant" to "Netflix", "dateMillis" to at(2026, 9, 12))),
            e("m2", mapOf("title" to "Netflix", "merchant" to "Netflix", "dateMillis" to at(2026, 10, 12))),
            e("m3", mapOf("title" to "Netflix", "merchant" to "Netflix", "dateMillis" to t0, "sourceKey" to "sms-1")),
            e("m4", mapOf("title" to "Netflix", "merchant" to "Netflix", "dateMillis" to t0 + 60_000L, "sourceKey" to "email-1"))
        )
        val mg = D.find(monthly)
        check("dups: monthly payments in other months are not grouped", mg.size == 1 && mg[0].records.map { it["id"] }.toSet() == setOf("m3", "m4"))
        check("dups: a regular payment gets a caution and is not high confidence", mg[0].cautions.any { it.contains("regular") } && mg[0].confidence == com.familyhub.app.money.Duplicates.Confidence.MEDIUM, mg[0].cautions)
        val transfer = listOf(
            mapOf("id" to "x1", "type" to "TRANSFER", "amountInr" to 5000.0, "dateMillis" to t0, "title" to "To savings", "isDeleted" to false),
            mapOf("id" to "x2", "type" to "EXPENSE", "amountInr" to 5000.0, "dateMillis" to t0, "title" to "Rent", "isDeleted" to false)
        )
        check("dups: a transfer and a rent payment of the same amount are not grouped", D.find(transfer).isEmpty())
        check("dups: 'Not duplicates' hides the group", D.find(listOf(sms, mail, typed), excluded = setOf("g1|s1|t1")).isEmpty())
        check("dups: deleted entries are never offered", D.find(listOf(sms, mail + mapOf("isDeleted" to true))).isEmpty())
        val rf = D.removeFields(typed, 5L)
        check("dups: removing goes to Recently deleted and remembers the kept entry", rf["isDeleted"] == true && rf["duplicateOf"] == "t1")
        check("dups: restore clears it", D.restoreFields(6L).let { it["isDeleted"] == false && it["duplicateOf"] == null })
        check("dups: origin from the source key", D.origin(sms) == "SMS" && D.origin(mail) == "Email" && D.origin(typed) == "Typed in")
    }

    // ---------- assistant: finding the transaction for "change category" ----------
    run {
        val F = com.familyhub.app.money.TxnFinder
        val cats = listOf("Groceries", "Dining", "Shopping", "Transport", "Other", "Pet care")
        val recs = listOf(
            mapOf("id" to "s1", "type" to "EXPENSE", "title" to "Swiggy order from Meghana Foods", "amountInr" to 645.0, "category" to "Dining", "dateMillis" to at(2026, 11, 25)),
            mapOf("id" to "s2", "type" to "EXPENSE", "title" to "SWIGGY", "amountInr" to 645.0, "category" to "Other", "dateMillis" to at(2026, 11, 25) + 3600_000L),
            mapOf("id" to "s3", "type" to "EXPENSE", "title" to "Swiggy Instamart", "amountInr" to 1210.0, "category" to "Groceries", "dateMillis" to at(2026, 11, 20)),
            mapOf("id" to "s4", "type" to "EXPENSE", "title" to "Swiggy old", "amountInr" to 300.0, "category" to "Dining", "dateMillis" to at(2026, 11, 1), "isDeleted" to true),
            mapOf("id" to "s5", "type" to "TRANSFER", "title" to "Swiggy wallet top-up", "amountInr" to 500.0, "dateMillis" to at(2026, 11, 2)),
            mapOf("id" to "t9", "type" to "EXPENSE", "title" to "Test transaction", "amountInr" to 99.0, "category" to "Other", "dateMillis" to at(2026, 11, 26))
        )
        val r1 = F.parse("Change the category of Swiggy order from Meghana Foods to Shopping", cats)
        check("recat: reads 'change the category of X to Y'", r1?.category == "shopping" && r1.query == "swiggy meghana foods", r1)
        check("recat: one exact match", F.match(recs, r1!!).map { it["id"] } == listOf("s1"))
        check("recat: category resolved to the person's name", F.resolveCategory(r1.category, cats) == "Shopping")
        val r2 = F.parse("please change category of swiggy to shopping", cats)!!
        check("recat: several matches, newest first; deleted and transfers left out", F.match(recs, r2).map { it["id"] } == listOf("s2", "s1", "s3"))
        val r3 = F.parse("move swiggy ₹645 to Shopping", cats)!!
        check("recat: amount narrows it", r3.amount == 645.0 && F.match(recs, r3).map { it["id"] } == listOf("s2", "s1"), r3)
        val r4 = F.parse("change my last swiggy transaction's category to shopping", cats)!!
        check("recat: 'last' picks only the newest", r4.latest && F.match(recs, r4).map { it["id"] } == listOf("s2"), r4)
        check("recat: Hinglish 'X ki category Y kar do'", F.parse("test transaction ki category shopping kar do", cats)?.let { F.match(recs, it).map { r -> r["id"] } } == listOf("t9"))
        check("recat: Hinglish 'X ko Y mein daal do'", F.parse("swiggy instamart ko groceries mein daal do", cats)?.let { F.match(recs, it).map { r -> r["id"] } } == listOf("s3"))
        check("recat: 'move the meeting to Friday' is not a category change", F.parse("move the meeting to Friday", cats) == null)
        check("recat: 'mark the task as done' is not one", F.parse("mark the car service task as done", cats) == null)
        check("recat: 'put milk in shopping' (shopping list) is not one", F.parse("put milk in shopping", cats) == null)
        check("recat: 'put X under shopping category' is one", F.parse("put swiggy instamart under shopping category", cats)?.category == "shopping")
        check("recat: unknown category is kept as typed (the app says it does not exist)", F.parse("change category of swiggy to Gadgets", cats)?.let { F.resolveCategory(it.category, cats) } == null)
        check("recat: nothing found for an unknown shop", F.match(recs, F.parse("change category of Zomato to Shopping", cats)!!).isEmpty())
        check("recat: intent seen even when unreadable", F.isIntent("can you fix the category of my expense"))
        check("recat: a question is not a change", !F.isIntent("how much did I spend on shopping"))
        check("recat: plural forms resolve", F.resolveCategory("grocery", cats) == "Groceries")
        // "Mukul" requests in many forms: the word "category" (and the request's own words) never become part of the name.
        val mk = recs + listOf(
            mapOf("id" to "m1", "type" to "EXPENSE", "title" to "UPI/MUKUL KUMAR/okaxis", "amountInr" to 250.0, "category" to "Other", "dateMillis" to at(2026, 11, 24)),
            mapOf("id" to "m2", "type" to "EXPENSE", "title" to "Paid", "notes" to "To Mukul", "amountInr" to 90.0, "category" to "Other", "dateMillis" to at(2026, 11, 22))
        )
        val mukul = listOf(
            "Change the category of Mukul to Shopping.", "change category of mukul to shopping", "Change category Mukul to Shopping",
            "change Mukul category to Shopping", "Change Mukul's category to Shopping", "Set the category for Mukul as Shopping",
            "Please change the category of the Mukul transaction to Shopping", "Category of Mukul should be Shopping",
            "Mukul ki category shopping kar do", "Mukul ka category Shopping karo", "Mukul ko shopping mein daal do",
            "Mukul wala payment shopping category mein daal do", "move Mukul to Shopping", "recategorize mukul as shopping"
        )
        for (q in mukul) {
            val r = F.parse(q, cats)
            check("recat: '$q' -> mukul / shopping", r?.query == "mukul" && F.resolveCategory(r.category, cats) == "Shopping", r)
        }
        check("recat: Mukul matches the UPI title and the 'To Mukul' note, newest first",
            F.match(mk, F.parse("change the category of Mukul to Shopping", cats)!!).map { it["id"] } == listOf("m1", "m2"))
        check("recat: AI title cleaned", F.cleanQuery("Change category of Mukul") == "mukul" && F.cleanQuery("Mukul ki category") == "mukul", F.cleanQuery("Change category of Mukul"))
        check("recat: near match for a name run together (MUKULKUMAR)",
            F.near(listOf(mapOf("id" to "x", "type" to "EXPENSE", "title" to "MUKULKUMAR UPI", "amountInr" to 10.0, "dateMillis" to 1L)),
                com.familyhub.app.money.TxnFinder.Request("mukul kumar", "shopping")).size == 1)
        check("recat: near never offers deleted entries or transfers", F.near(recs, com.familyhub.app.money.TxnFinder.Request("swiggy wallet", "shopping")).none { it["id"] == "s4" || it["id"] == "s5" })

        val plan = com.familyhub.app.money.Recategorize.forIds(recs, setOf("s1"), "Shopping", 7L)
        // UAT build 244: a category chosen by a person is marked chosen ("categoryConfirmed"), and Undo puts that back too.
        check("recat: the shared plan changes only the category fields, Undo keeps the old one",
            plan.count == 1 && plan.changes[0].fields.keys == setOf("category", "subcategory", "categoryConfirmed", "updatedAt") &&
                plan.changes[0].undo["category"] == "Dining" && plan.changes[0].undo.containsKey("categoryConfirmed"))
    }

    // ---------- D01 follow-up: merge and reorder categories ----------
    run {
        val R = com.familyhub.app.money.Recategorize
        val rows = listOf(
            mapOf("id" to "c1", "type" to "EXPENSE", "title" to "Petrol", "category" to "Fuel ", "amountInr" to 900.0, "dateMillis" to 1L, "isPaid" to true, "isDeleted" to false),
            mapOf("id" to "c2", "type" to "EXPENSE", "title" to "Diesel", "category" to "fuel", "amountInr" to 800.0, "dateMillis" to 1L, "isPaid" to true, "isDeleted" to false),
            mapOf("id" to "c3", "type" to "EXPENSE", "title" to "Bus", "category" to "Travel", "amountInr" to 50.0, "dateMillis" to 1L, "isPaid" to true, "isDeleted" to false),
            mapOf("id" to "c4", "type" to "EXPENSE", "title" to "Old", "category" to "Fuel", "amountInr" to 10.0, "dateMillis" to 1L, "isPaid" to true, "isDeleted" to true))
        val m = R.merge(rows, "Fuel", "Transport", 5L)
        check("merge: every live entry of the old category moves, deleted ones untouched", m != null && m.changes.map { it.rec["id"] }.toSet() == setOf("c1", "c2"))
        check("merge: undo keeps the old category", m!!.changes.all { it.undo["category"].toString().trim().equals("fuel", true) })
        check("merge: into itself is refused", R.merge(rows, "Fuel", " fuel") == null && R.merge(rows, "Fuel", "") == null)
        val names = listOf("A", "B", "C", "D")
        check("reorder: move C up swaps only B and C", R.reorder(names, 2, -1) == mapOf("C" to 20, "B" to 30))
        check("reorder: first item cannot move up", R.reorder(names, 0, -1).isEmpty())
        check("reorder: last item cannot move down", R.reorder(names, 3, 1).isEmpty())
        check("reorder: move A down", R.reorder(names, 0, 1) == mapOf("B" to 10, "A" to 20))
    }

    emiLinkChecks()
    // A paid renewal, a skip, and an instrument ID can be identical in the other privacy space.
    run {
        val date = at(2026, 12, 9)
        val family = mapOf("id" to "same", "type" to "subscription", "title" to "Family service",
            "amountInr" to 249.0, "cycle" to "Monthly", "renewalMillis" to date)
        val personal = family + mapOf("title" to "Private service", "_private" to true)
        val items = listOf(family, personal)
        val initial = Ledger.dues(mapOf("items" to items), date - Ledger.DAY, date + Ledger.DAY, date)
        check("renewal: two equal IDs still produce one due in each space", initial.size == 2 && initial.map { it.personal }.toSet() == setOf(false, true))
        val paid = mapOf("id" to "same-payment", "type" to "EXPENSE", "title" to "Family service",
            "dueKey" to initial.first().key, "dueKind" to "subscription", "dateMillis" to date, "amountInr" to 249.0)
        val privatePayment = paid + mapOf("title" to "Private service", "_private" to true)
        val mixed = Ledger.dues(mapOf("items" to items, "expenses" to listOf(paid)), date - Ledger.DAY, date + Ledger.DAY, date)
        check("renewal: a Family payment cannot mark a Personal renewal paid", mixed.size == 2 &&
            mixed.single { it.personal }.status == "UNPAID" && mixed.single { !it.personal }.status == "PAID")
        val skipped = privatePayment + mapOf("isDeleted" to true, "skipped" to true)
        val remaining = Ledger.dues(mapOf("items" to items, "expenses" to listOf(skipped)), date - Ledger.DAY, date + Ledger.DAY, date)
        check("renewal: a Personal skip leaves the Family renewal", remaining.singleOrNull()?.let { !it.personal && it.status == "UNPAID" } == true)
        check("renewal: mutation and proof lookups use their original space",
            Ledger.scopedRecord(items, "same", true) == personal &&
            Ledger.scopedRecord(listOf(privatePayment, paid), "same-payment", false) == paid)
        check("renewal: a deleted source cannot fall back to a record in the other space",
            Ledger.scopedRecord(listOf(family, personal + ("isDeleted" to true)), "same", true) == null)
    }

    fun renewalDate(text: String): Long = text.split("-").map(String::toInt).let { at(it[0], it[1], it[2]) }
    val renewalFixture = listOf(java.io.File("tools/fixtures/renewal-import.tsv"), java.io.File("../fixtures/renewal-import.tsv")).first { it.isFile }
    for (line in renewalFixture.readLines().drop(1)) {
        val (label, anchor, day, expected) = line.split('	')
        val sub = mapOf("id" to "video", "type" to "subscription", "title" to "Música", "renewalMillis" to renewalDate(anchor),
            "amountInr" to 299.0, "cycle" to if (label == "annual") "Yearly" else "Monthly", "_private" to true)
        val tx = mapOf("type" to "EXPENSE", "title" to "UPI MÚSICA", "dateMillis" to renewalDate(day),
            "isPaid" to true, "amountInr" to 299.0, "_private" to true)
        val now = renewalDate(day)
        val match = Ledger.matchImportedRenewal(tx, listOf(sub), now)
        check("imported renewal: $label", match?.dueMillis == expected.takeUnless { it == "-" }?.let(::renewalDate))
        check("imported renewal: competing subscriptions, different scopes and failed charges do not link",
            Ledger.matchImportedRenewal(tx, listOf(sub, sub + ("id" to "duplicate")), now) == null &&
            Ledger.matchImportedRenewal(tx, listOf(sub + ("_private" to false)), now) == null &&
            Ledger.matchImportedRenewal(tx + ("status" to "Failed"), listOf(sub), now) == null)
        if (match == null) continue
        val paid = tx + match.fields() + mapOf("id" to "charge", "refNo" to "VALID123")
        val credit = tx + mapOf("type" to "INCOME", "id" to "credit", "title" to "Refund from Música",
            "refNo" to "VALID123", "isRefund" to true, "amountInr" to 99.0)
        val purchase = Ledger.renewalRefundPurchase(credit, listOf(paid))
        check("imported renewal: only same-scope explicit refund with matching original reference",
            purchase == paid && Ledger.renewalRefundPurchase(credit + ("refNo" to "DIFFERENT"), listOf(paid)) == null &&
                Ledger.renewalRefundPurchase(credit + ("_private" to false), listOf(paid)) == null)
        val patch = Ledger.refundChange(paid, credit, false)!!
        val due = Ledger.dues(mapOf("items" to listOf(sub), "expenses" to listOf(paid + patch.purchase)),
            match.dueMillis, match.dueMillis, now).singleOrNull()
        check("imported renewal: refunds reduce recorded payment without creating a second due",
            due?.status == "PAID" && due.amount == 200.0 && due.renewalRefund == 99.0)
        check("imported renewal: uses the existing Web occurrence identity", Ledger.renewalDocumentId("sub:video:2028-02") == "web_due_sub%3Avideo%3A2028-02")
    }

    run {
        val shared = mapOf("id" to "same", "type" to "account", "title" to "Savings")
        val privateAccount = shared + ("_private" to true)
        val transfer = mapOf("type" to "TRANSFER", "toAccount" to "Savings", "_private" to true)
        check("finance details: collisions require a scoped route and destination",
            Ledger.instrumentForRoute(listOf(shared, privateAccount), "account", "same") == null &&
                Ledger.instrumentForRoute(listOf(shared, privateAccount), "account", Ledger.instrumentRouteKey(privateAccount)) == privateAccount &&
                !Ledger.isTransferDestination(transfer, shared) && Ledger.isTransferDestination(transfer, privateAccount))
        val card = mapOf("id" to "credit", "type" to "card", "statementDay" to 5, "limitInr" to 5000)
        val overpay = mapOf("type" to "CARD_PAYMENT", "cardId" to "credit", "dateMillis" to at(2026, 11, 3), "amountInr" to 800)
        val charge = mapOf("type" to "EXPENSE", "cardId" to "credit", "dateMillis" to at(2026, 11, 8), "amountInr" to 500)
        val status = Ledger.cardStatus(card, listOf(overpay, charge), at(2026, 11, 9))
        check("card balance: statement credit offsets later charges",
            status.outstanding == 0.0 && status.amountDue == 0.0 && status.unbilled == 500.0 && status.creditBalance == 300.0)
    }

    run {
        val scoped = mapOf("type" to "card", "id" to "cycle", "statementDay" to 5, "_private" to true)
        fun posting(kind: String, amount: Int, date: Long, personal: Boolean = true) =
            mapOf("cardId" to "cycle", "type" to kind, "amountInr" to amount, "dateMillis" to date, "_private" to personal)
        val records = listOf(
            posting("EXPENSE", 300, at(2026, 11, 2)),
            posting("INCOME", 50, at(2026, 11, 3)),
            posting("CARD_PAYMENT", 100, at(2026, 11, 4)),
            posting("EXPENSE", 999, at(2026, 11, 4), false),
            posting("EXPENSE", 888, at(2026, 10, 5)),
            posting("EXPENSE", 777, at(2026, 11, 6)),
            posting("EXPENSE", 666, at(2026, 11, 1)) + ("dueKind" to "card")
        )
        val cycle = Ledger.cardStatus(scoped, records, at(2026, 11, 10)).history.first()
        val activity = Ledger.cardCycleActivity(scoped, records, cycle.statementMillis)
        check("statement activity uses the same charges, credits and payments as statement history",
            activity.map { it.kind to it.amountPaise } == listOf("Payment" to 10000L, "Credit" to 5000L, "Charge" to 30000L) &&
                cycle.spent == 250.0 && cycle.paid == 100.0)
    }

    run {
        val sharedCard = mapOf("id" to "first", "type" to "card", "title" to "Bank card")
        val otherCard = sharedCard + ("id" to "second")
        val privateCard = sharedCard + ("_private" to true)
        val privateAccount = mapOf("id" to "bank", "type" to "account", "title" to "Savings", "_private" to true)
        val sharedAccount = privateAccount - "_private"
        val debit = mapOf("id" to "debit", "type" to "debit_card", "title" to "Bank debit", "accountId" to "bank", "_private" to true)
        val rows = listOf(sharedCard, otherCard, privateCard, privateAccount, debit, sharedAccount)
        val family = Ledger.fundingSources(rows, false)
        val personal = Ledger.fundingSources(rows, true)
        val legacy = mapOf("card" to "Bank card")
        check("manual funding: duplicate legacy labels cannot select a card",
            Ledger.savedFundingSource(legacy, family) == null &&
                Ledger.savedFundingSource(legacy + ("cardId" to "second"), family) == otherCard)
        check("manual funding: same ID in the other space cannot select a card",
            Ledger.savedFundingSource(mapOf("cardId" to "first", "_private" to true), family) == null &&
                Ledger.savedFundingSource(mapOf("cardId" to "first", "_private" to true), personal) == privateCard)
        val chosenCard = Ledger.fundingFields(otherCard, family, "UPI")
        val changed = Ledger.fundingFields(sharedAccount, family, "Credit card")
        val chosenDebit = Ledger.fundingFields(debit, rows, "")
        val cleared = Ledger.fundingFields(null, family, "Credit card")
        check("manual funding: select by ID, clear stale links, and resolve debit bank in the same space",
            chosenCard["cardId"] == "second" && chosenCard["accountId"] == "" &&
                changed["cardId"] == "" && changed["cardKind"] == "" && changed["accountId"] == "bank" &&
                chosenDebit["accountId"] == "bank" && chosenDebit["cardId"] == "debit" &&
                cleared["cardId"] == "" && cleared["accountId"] == "")
        val loan = mapOf("id" to "loan", "type" to "loan")
        val privateLoan = loan + ("_private" to true)
        check("loan details: colliding loan IDs require a scoped route",
            Ledger.instrumentForRoute(listOf(loan, privateLoan), "loan", "loan") == null &&
                Ledger.instrumentForRoute(listOf(loan, privateLoan), "loan", Ledger.instrumentRouteKey(privateLoan)) == privateLoan)
    }

    run {
        val card = mapOf("id" to "cutoff", "type" to "card", "statementDay" to 5,
            "openingOutstanding" to 700, "openingDateMillis" to at(2026, 11, 10))
        val oldCharge = mapOf("cardId" to "cutoff", "type" to "EXPENSE", "amountInr" to 100, "dateMillis" to at(2026, 11, 7))
        val nextCharge = oldCharge + ("dateMillis" to at(2026, 11, 12))
        val rows = listOf(oldCharge, nextCharge)
        val beforeOpening = Ledger.cardStatus(card, rows, at(2026, 11, 9))
        val afterOpening = Ledger.cardStatus(card, rows, at(2026, 11, 15))
        val afterFirstClose = Ledger.cardStatus(card, rows, at(2026, 12, 6))
        val first = afterFirstClose.history.singleOrNull()
        check("card statement history starts at the first closing date with evidence",
            beforeOpening.outstanding == 0.0 && afterOpening.outstanding == 800.0 && afterOpening.history.isEmpty() &&
                first?.statementMillis == Ledger.endOfDay(at(2026, 12, 5)) && first.closing == 800.0 && first.spent == 100.0 &&
                Ledger.cardCycleActivity(card, rows, first.statementMillis).map { it.record } == listOf(nextCharge))
    }

    run {
        val reportDate = at(2026, 11, 5)
        val card = mapOf("bankBillAmount" to 499.99, "bankMinDue" to 75.0, "bankDueMillis" to at(2026, 11, 23),
            "bankBillFrom" to "SMS", "lastSeenAvailable" to 12001.5, "lastSeenAvailableAt" to reportDate)
        val bill = Ledger.reportedCardBill(card)
        val credit = Ledger.reportedCardCredit(card, at(2026, 11, 6))
        check("issuer card observations retain reported amounts, provenance and dates",
            bill?.amount == 499.99 && bill.minimum == 75.0 && bill.source == "SMS" &&
                credit?.available == 12001.5 && credit.seenAt == reportDate &&
                Ledger.reportedCardBill(card + ("bankMinDue" to 500))?.minimum == null &&
                Ledger.reportedCardCredit(card, at(2026, 11, 4)) == null)
    }

    run {
        val originalZone = java.util.TimeZone.getDefault()
        try {
            val zone = java.util.TimeZone.getTimeZone("America/Los_Angeles")
            java.util.TimeZone.setDefault(zone)
            val paidAt = Calendar.getInstance(zone).apply { clear(); set(2027, Calendar.MARCH, 15, 0, 30) }.timeInMillis
            val sub = mapOf("id" to "music", "type" to "subscription", "title" to "Music Plus", "amountInr" to 300)
            val charge = mapOf("type" to "EXPENSE", "title" to "Music Plus", "amountInr" to 300, "dateMillis" to paidAt, "isPaid" to true)
            check("renewal matching uses local days across a daylight-saving change",
                Ledger.matchImportedRenewal(charge, listOf(sub + ("renewalMillis" to at(2027, 3, 12))), paidAt) != null &&
                    Ledger.matchImportedRenewal(charge, listOf(sub + ("renewalMillis" to at(2027, 3, 11))), paidAt) == null)
        } finally {
            java.util.TimeZone.setDefault(originalZone)
        }
    }

    run {
        val paidAt = at(2027, 2, 28)
        val payment = mapOf("id" to "charge", "type" to "EXPENSE", "title" to "New provider descriptor",
            "_private" to true, "amountInr" to 339.45, "dateMillis" to paidAt, "refundAmount" to 40.0)
        val plan = mapOf("id" to "music", "type" to "subscription", "title" to "Music Plus",
            "_private" to true, "amountInr" to 300, "renewalMillis" to at(2027, 1, 31))
        val family = plan + mapOf("title" to "Family copy", "_private" to false)
        val options = Ledger.renewalReviewOptions(payment, listOf(plan, family), emptyList(), paidAt)
        val nearest = options.firstOrNull()
        check("confirmed renewal review offers the nearest exact occurrence within the transaction's space",
            nearest?.match?.key == "sub:music:2027-02" && nearest.match.dueMillis == paidAt &&
                nearest.scheduledAmount == 300.0 && options.all { it.title == "Music Plus" })
        val previous = mapOf("dueKey" to nearest?.match?.key, "_private" to true, "isDeleted" to true)
        check("confirmed renewal review excludes recorded or skipped occurrences and failed or already linked expenses",
            Ledger.renewalReviewOptions(payment, listOf(plan), listOf(previous), paidAt).none { it.match == nearest?.match } &&
                Ledger.renewalReviewOptions(payment, listOf(plan + ("renewalClaims" to mapOf("2027-02" to "other"))),
                    emptyList(), paidAt).none { it.match == nearest?.match } &&
                Ledger.renewalReviewOptions(payment + ("status" to "Failed"), listOf(plan), emptyList(), paidAt).isEmpty() &&
                Ledger.renewalReviewOptions(payment + ("loanId" to "loan"), listOf(plan), emptyList(), paidAt).isEmpty())
    }

    run {
        val card = mapOf("id" to "alert-card", "type" to "card", "statementDay" to 26, "dueDay" to 2)
        val dueDate = at(2027, 1, 31)
        val received = at(2027, 1, 27)
        val cycle = Ledger.issuerCardOccurrence(card, dueDate, received)
        check("a verified issuer date can belong to a cycle whose configured due date falls in the next month",
            cycle?.key == "card:alert-card:2027-02" && cycle.closedAt == Ledger.endOfDay(at(2027, 1, 26)) &&
                Ledger.issuerCardOccurrence(card, dueDate, at(2027, 1, 24)) == null)
        val bill = mapOf("id" to "notice", "type" to "BILL", "sourceKey" to "sms-due-notice", "cardId" to "alert-card",
            "notExpense" to true, "amountInr" to 500.0, "isPaid" to false, "dateMillis" to dueDate,
            "dueKey" to cycle?.key, "issuerDueMillis" to dueDate, "cardStatementMillis" to cycle?.closedAt)
        val posting = mapOf("type" to "CARD_PAYMENT", "cardId" to "alert-card", "amountInr" to 499.5, "dateMillis" to at(2027, 1, 30))
        val unrelated = posting + mapOf("amountInr" to 50.0, "_private" to true)
        val future = posting + mapOf("amountInr" to 50.0, "dateMillis" to at(2027, 2, 1))
        val expenses = listOf(bill, posting, unrelated, future)
        val remaining = Ledger.savedCardBillBalance(bill, card, expenses, dueDate)
        val due = Ledger.dues(mapOf("items" to listOf(card), "expenses" to expenses), dueDate, dueDate, dueDate).singleOrNull()
        check("issuer statements use same-space posted payments, keep exact paise and do not duplicate generated dues",
            remaining?.remaining == 0.5 && due?.kind == "card" && due.status == "UNPAID")
        val part = posting + ("amountInr" to 0.5)
        val settled = Ledger.dues(mapOf("items" to listOf(card), "expenses" to expenses + part), dueDate, dueDate, dueDate).singleOrNull()
        check("verified card postings can settle the matching saved alert", settled?.status == "PAID")
    }

    run {
        val plannedBill = mapOf("type" to "BILL", "dueKind" to "card", "cardId" to "card")
        val legacyBill = mapOf("type" to "BILL", "notExpense" to true, "sourceKey" to "sms-due-card", "cardId" to "card")
        check("the funding picker preserves the source and destination of moves and card bills",
            listOf("CARD_PAYMENT", "TRANSFER", "ADJUSTMENT").none { Ledger.canPickPaymentSource(mapOf("type" to it)) } &&
                !Ledger.canPickPaymentSource(plannedBill) && !Ledger.canPickPaymentSource(legacyBill) &&
                Ledger.canPickPaymentSource(mapOf("type" to "EXPENSE")) &&
                Ledger.canPickPaymentSource(mapOf("type" to "INCOME")))
    }

    run {
        val date = at(2027, 1, 20)
        val before = date - 90 * 60_000L
        val after = date + 90 * 60_000L
        val account = mapOf("id" to "balance-bank", "type" to "account", "openingBalance" to 1000,
            "openingDateMillis" to at(2027, 1, 1), "lastSeenBalanceFrom" to "SMS")
        val spend = mapOf("accountId" to "balance-bank", "type" to "EXPENSE", "amountInr" to 100, "dateMillis" to before)
        val later = spend + ("dateMillis" to after)
        val ledger = Ledger.accountBalance(account, listOf(spend, later), emptyList(), Ledger.reportCutoff(account, date))
        val adjustment = Ledger.accountAdjustment(account, ledger.balance, 925.0, after, date)
        val repeated = Ledger.accountAdjustment(account, ledger.balance - 10.0, 925.0, after, date)
        check("matched bank notifications use the reported time and one stable adjustment document",
            ledger.balance == 900.0 && adjustment?.amount == 25.0 && adjustment.dateMillis == date &&
                adjustment.documentId == repeated?.documentId)
        val statement = account + ("lastSeenBalanceFrom" to "Statement")
        check("statement dates cover the whole day and can legitimately report a negative account balance",
            Ledger.reportCutoff(statement, date) == Ledger.endOfDay(date) &&
                Ledger.accountAdjustment(statement, ledger.balance, -100.0, after, date)?.amount == -1000.0)
    }

    val unpostedDate = 1_802_000_000_000L
    val unpostedBank = mapOf("id" to "unposted-bank", "type" to "account", "openingBalance" to 1000.0)
    val unpostedCard = mapOf("id" to "unposted-card", "type" to "card", "statementDay" to 5)
    val unpostedExpense = mapOf("type" to "EXPENSE", "id" to "auth", "amountInr" to 89.0,
        "dateMillis" to unpostedDate, "accountId" to "unposted-bank", "status" to "PROCESSING")
    val failedPayment = unpostedExpense + mapOf("id" to "failed", "type" to "CARD_PAYMENT", "cardId" to "unposted-card", "status" to "FAILED")
    val authorizedRefund = unpostedExpense + mapOf("id" to "refund-auth", "type" to "INCOME", "cardId" to "unposted-card",
        "status" to "AUTHORIZED", "isRefund" to true)
    val unposted = listOf(unpostedExpense, failedPayment, authorizedRefund)
    check("unposted authorizations, payments and credits have no impact on recorded balances",
        unposted.none(Ledger::isPosted) && Ledger.accountBalance(unpostedBank, unposted, emptyList()).balance == 1000.0 &&
            Ledger.cardStatus(unpostedCard, unposted, unpostedDate).outstanding == 0.0 &&
            !Ledger.isRefund(authorizedRefund) && !Ledger.isSpend(unpostedExpense))
    check("posting status follows the canonical ledger and linked renewals require reconciliation",
        Ledger.postingStatusChange(unpostedExpense, Ledger.PostingStatus.POSTED)["isPaid"] == true &&
            runCatching { Ledger.postingStatusChange(unpostedExpense + ("dueKey" to "renewal"), Ledger.PostingStatus.FAILED) }.isFailure)
    run {
        fun day(year: Int, month: Int, date: Int): Long = java.util.Calendar.getInstance().apply {
            clear()
            set(year, month - 1, date, 12, 0)
        }.timeInMillis
        val today = day(2027, 2, 28)
        val subscription = mapOf("id" to "music", "type" to "subscription", "cycle" to "Monthly",
            "renewalMillis" to day(2027, 1, 31), "amountInr" to 299.0)
        val payment = mapOf("id" to "payment", "type" to "EXPENSE", "subscriptionId" to "music",
            "dueKind" to "subscription", "dateMillis" to today, "dueKey" to "sub:music:2027-02",
            "amountInr" to 319.0, "refundAmount" to 20.0)
        val possible = listOf(payment, payment + ("_private" to true), payment + ("status" to "PENDING"),
            payment + mapOf("dueKey" to "sub:music:2027-03", "skipped" to true, "isDeleted" to true))
        val summary = Ledger.subscriptionPayments(subscription, possible, today)
        check("only same-space confirmed renewals appear in payment history and skipped cycles are excluded",
            summary.recent == listOf(payment) && summary.priceDifference == 20.0 &&
                summary.nextRenewal == day(2027, 4, 30) && Ledger.spendAmount(payment) == 299.0)
    }
    run {
        val source = mapOf("id" to "cash", "title" to "Cash", "_private" to true)
        check("source type changes preserve only linked same-space records, including archived and legacy rows",
            !Ledger.instrumentHasHistory(source, listOf(mapOf("accountId" to "cash"))) &&
                !Ledger.instrumentHasHistory(source, listOf(mapOf("accountId" to "other", "account" to "Cash", "_private" to true))) &&
                Ledger.instrumentHasHistory(source, listOf(mapOf("toAccountId" to "cash", "isDeleted" to true, "_private" to true))) &&
                Ledger.instrumentHasHistory(source, listOf(mapOf("account" to "Cash", "_private" to true))))
    }
    run {
        val row = mapOf<String, Any?>("type" to "EXPENSE", "merchant" to "Café नमस्ते", "amountInr" to 100.01, "refundAmount" to 1.01)
        val alias = row + mapOf("merchant" to "CAFE\u0301 नमस्ते@upi", "amountInr" to 0.11,
            "refundAmount" to 0.0, "dateMillis" to Ledger.importedNoon(2027, 2, 5))
        val other = row + ("merchant" to "Café नमस्कार")
        val matches = Ledger.merchantHistory(listOf(row, alias, other, row + ("status" to "PENDING"),
            row + ("type" to "CARD_PAYMENT")))
        check("merchant history groups Unicode and UPI aliases with paise-accurate net totals",
            matches.map { Triple(it.key, it.count, it.netPaise) } ==
                listOf(Triple("café नमस्ते", 2, 9911L), Triple("café नमस्कार", 1, 9900L)))
    }
    moneyChecks1()
    moneyChecks2()
    moneyChecks3()
    moneyChecks4()
    moneyChecks5()
    moneyChecks6()
    moneyChecks7()
    moneyChecks8()
    moneyChecks9()
    moneyChecks10()
    moneyChecks11()
    moneyChecks12()
    moneyChecks13()
    moneyChecks14()
    println(if (failures == 0) "ALL PASSED" else "$failures FAILED")
    if (failures != 0) kotlin.system.exitProcess(1)
}

// ---------- D08 follow-up (UAT of build 244): link a bank transaction to a loan EMI ----------
fun emiLinkChecks() {
    val L = com.familyhub.app.money.EmiLink
    val now = at(2026, 12, 5) + 10 * 3600_000L
    val kia = mapOf("id" to "kia", "type" to "loan", "title" to "KIA Seltos", "principal" to 1268000.0, "interestRate" to 9.4,
        "tenureMonths" to 84.0, "startMillis" to at(2024, 12, 5), "emiAmount" to 20660.0, "paidInstallments" to 24.0, "account" to "HDFC Bank account")
    // "Mark paid" on EMI 25 saved this entry; the bank's ACH debit for the same payment was imported separately.
    val appEmi = mapOf<String, Any?>("id" to "app25", "type" to "EMI", "title" to "KIA Seltos EMI 25/84", "amountInr" to 20660.0, "dateMillis" to now,
        "loanId" to "kia", "installmentNo" to 25.0, "isPaid" to true, "dueKey" to "loan:kia:25", "dueKind" to "emi", "category" to "Loan & EMI",
        "account" to "HDFC Bank account", "isDeleted" to false)
    val ach = mapOf<String, Any?>("id" to "ach", "type" to "EXPENSE", "title" to "ACH D- Racpc II Gurugram-no", "amountInr" to 20660.0,
        "dateMillis" to now + 3600_000L, "category" to "EMI", "account" to "HDFC Bank account", "accountId" to "a1", "refNo" to "ach1",
        "isPaid" to true, "isDeleted" to false, "notes" to "Added from bank SMS (ending 2855)")
    val coffee = mapOf<String, Any?>("id" to "cof", "type" to "EXPENSE", "title" to "Cafe", "amountInr" to 220.0, "dateMillis" to now, "isDeleted" to false)
    val salary = mapOf<String, Any?>("id" to "sal", "type" to "INCOME", "title" to "Salary", "amountInr" to 20660.0, "dateMillis" to now, "isDeleted" to false)
    val txns = listOf(appEmi, ach, coffee, salary)
    fun spent(list: List<Map<String, Any?>>) = list.filter { Ledger.isSpend(it) }.sumOf { Ledger.spendAmount(it) }
    check("EMI link: before linking the same EMI counts twice (2 × ₹20,660 + ₹220)", near(spent(txns), 41540.0), spent(txns))

    val st = Ledger.loanStatus(kia, txns, now)
    val inst25 = st.schedule[24]
    check("EMI link: EMI 25 is paid from the app entry", inst25.status == "PAID", inst25.status)
    val sug = L.suggestions(kia, inst25.copy(status = "DUE"), txns)
    check("EMI link: the bank debit is the first suggestion, the app's own entry and income are not offered",
        sug.firstOrNull()?.txn?.get("id") == "ach" && sug.none { it.txn["id"] == "app25" || it.txn["id"] == "sal" || it.txn["id"] == "cof" }, sug.map { it.txn["id"] })
    check("EMI link: the suggestion says why", sug.first().exactAmount && sug.first().reasons.any { it.contains("Same amount") })
    check("EMI link: EMI 25 is suggested for the bank debit", L.instalmentFor(ach, Ledger.loanStatus(kia, listOf(ach), now))?.no == 25)

    val plan = L.link(kia, inst25, ach, txns, now, "Jeet")
    check("EMI link: nothing new is created (only the debit and the duplicate change)", plan.ok && plan.changes.map { it.rec["id"] } == listOf("ach", "app25"), plan)
    val f = plan.changes[0].fields
    check("EMI link: the debit becomes EMI 25 of the loan", f["type"] == "EMI" && f["loanId"] == "kia" && f["installmentNo"] == 25.0 && f["isPaid"] == true && f["dueKey"] == "loan:kia:25")
    check("EMI link: an audit of who and when is kept", f["emiLinkedAt"] == now && f["emiLinkedBy"] == "Jeet")
    check("EMI link: the debit keeps its own category EMI", !f.containsKey("category"))
    check("EMI link: the duplicate is kept but merged", plan.changes[1].fields == mapOf("mergedInto" to "ach", "notExpense" to true, "updatedAt" to now))
    val after = txns.map { r -> plan.changes.firstOrNull { it.rec["id"] == r["id"] }?.let { r + it.fields } ?: r }
    check("EMI link: after linking the EMI counts once, as interest and charges only (its principal lowers the loan, it is not spending)", near(spent(after), 20880.0 - Ledger.rupees(plan.changes[0].fields["principalPaise"] as Long)), spent(after))
    val st2 = Ledger.loanStatus(kia, after, now)
    check("EMI link: EMI 25 still paid, by the bank debit; 59 left", st2.schedule[24].status == "PAID" && st2.remaining == 59, st2.remaining)
    check("EMI link: the merged entry is not shown as a second due", Ledger.dues(mapOf("expenses" to after, "items" to listOf(kia)), at(2026, 12, 1), at(2026, 12, 31), now)
        .count { it.key == "loan:kia:25" } == 1)
    check("EMI link: the same debit cannot be linked again", !L.link(kia, inst25, after.first { it["id"] == "ach" }, after, now).ok)
    check("EMI link: a linked debit is not suggested for another EMI", L.suggestions(kia, st2.schedule[25], after).none { it.txn["id"] == "ach" })
    check("EMI link: income cannot be an EMI payment", !L.link(kia, inst25, salary, txns, now).ok)
    check("EMI link: no double count is reported after linking", L.possibleDoubles(after).isEmpty() && L.possibleDoubles(txns).size == 1)

    val privateDebit = ach + ("_private" to true)
    val privateEmi = appEmi + ("_private" to true)
    check("EMI source: a matching debit in another space is neither suggested nor linkable",
        L.suggestions(kia, inst25, listOf(privateDebit)).isEmpty() && !L.link(kia, inst25, privateDebit, listOf(privateDebit), now).ok)
    check("EMI source: a same-ID instalment in another space stays unpaid",
        Ledger.loanStatus(kia, listOf(privateEmi), now).schedule[24].status != "PAID")
    check("EMI source: link leaves another space's matching EMI alone",
        L.link(kia, inst25, ach, listOf(ach, privateEmi), now).changes.map { it.rec["id"] } == listOf("ach"))
    check("EMI source: unlink leaves another space's same-ID merged entry alone",
        L.unlink(ach + L.link(kia, inst25, ach, listOf(ach), now).changes.first().fields,
            listOf(privateEmi + ("mergedInto" to "ach")), now).changes.size == 1)
    check("EMI unlink: another scope cannot substitute for a missing merged entry",
        !L.unlink(ach + f, listOf(privateEmi + ("mergedInto" to "ach")), now).ok)
    check("EMI unlink: wrong loan or unexpected merged entry refuses the whole plan",
        !L.unlink(ach + f, after.map { if (it["id"] == "app25") it + ("loanId" to "other") else it }, now).ok &&
        !L.unlink(ach + f, after + listOf(coffee + ("mergedInto" to "ach")), now).ok)
    check("EMI unlink: a legacy or malformed undo never invents an expense",
        !L.unlink(ach + (f - "emiLinkUndo"), after, now).ok &&
        !L.unlink(ach + (f - "emiMergedOriginals"), after, now).ok &&
        !L.unlink(ach + f + ("emiLinkUndo" to mapOf("type" to "EXPENSE", "amountInr" to 1)), after, now).ok)
    val excluded = appEmi + ("notExpense" to true)
    val originalPlan = L.link(kia, inst25, ach, listOf(ach, excluded), now)
    val savedDebit = ach + originalPlan.changes.first().fields
    val savedOther = excluded + originalPlan.changes.last().fields
    check("EMI unlink: restore an existing spending exclusion",
        L.unlink(savedDebit, listOf(savedDebit, savedOther), now).changes.last().fields["notExpense"] == true)
    check("EMI source: linked renewal and refund payments are never reclassified",
        !L.link(kia, inst25, ach + ("dueKind" to "subscription"), txns, now).ok &&
            !L.link(kia, inst25, ach + ("refundAmount" to 10.0), txns, now).ok)

    // Unlink restores both entries exactly.
    val un = L.unlink(after.first { it["id"] == "ach" }, after, now + 1)
    val back = after.map { r -> un.changes.firstOrNull { it.rec["id"] == r["id"] }?.let { (r + it.fields).filterValues { v -> v != null } } ?: r }
    val achBack = back.first { it["id"] == "ach" }
    check("EMI unlink: the debit gets its type and fields back", achBack["type"] == "EXPENSE" && achBack["loanId"] == null && achBack["installmentNo"] == null &&
        achBack["dueKey"] == null && achBack["emiLinkedAt"] == null && achBack["category"] == "EMI", achBack)
    check("EMI unlink: the merged entry counts again", back.first { it["id"] == "app25" }.let { it["mergedInto"] == null && it["notExpense"] == false })
    check("EMI unlink: totals are as before linking", near(spent(back), spent(txns)), spent(back))

    // Partial and several payments towards one EMI.
    val part1 = ach + mapOf("id" to "p1", "amountInr" to 10000.0)
    val part2 = ach + mapOf("id" to "p2", "amountInr" to 10660.0, "dateMillis" to now + 2 * 86_400_000L)
    val kiaNoHistory = kia
    val l1 = L.link(kiaNoHistory, inst25.copy(status = "DUE"), part1, listOf(part1, part2), now)
    val s1 = listOf(part1 + l1.changes[0].fields, part2)
    val stP = Ledger.loanStatus(kiaNoHistory, s1, now)
    check("EMI link: a part payment leaves the EMI part paid, not paid", stP.schedule[24].status == "PARTIAL" && stP.paidCount == 24, stP.schedule[24].status)
    val l2 = L.link(kiaNoHistory, stP.schedule[24], part2, s1, now)
    val s2 = listOf(s1[0], part2 + l2.changes[0].fields)
    check("EMI link: two part payments that add up to the EMI make it paid", Ledger.loanStatus(kiaNoHistory, s2, now).schedule[24].status == "PAID")
    check("EMI link: an amount far from the EMI is not suggested", L.suggestions(kia, inst25.copy(status = "DUE"), listOf(coffee)).isEmpty())
    val early = ach + mapOf("id" to "adv", "dateMillis" to inst25.dueMillis - 12 * 86_400_000L)
    check("EMI link: an advance payment up to 20 days early is suggested", L.suggestions(kia, inst25.copy(status = "DUE"), listOf(early)).size == 1)
    // UAT 10 Dec: a part payment leaves only the rest due; an exact unlinked bank debit stops the reminder.
    val dueP = Ledger.dues(mapOf("items" to listOf(kiaNoHistory), "expenses" to s1), now - 86_400_000L, now + 86_400_000L, now).first { it.key == "loan:kia:25" }
    check("EMI due: a part payment leaves only the rest (₹10,660), not the full EMI", near(dueP.amount, 10660.0) && dueP.status != "PAID", dueP)
    val st0 = Ledger.loanStatus(kia + ("paidInstallments" to 0.0), emptyList(), now)
    val unlinked = ach + mapOf("dateMillis" to now)
    check("EMI reminder: the exact bank debit near the due date counts as paid for reminders",
        L.likelyPaidBy(kia + ("paidInstallments" to 0.0), st0.schedule[24], listOf(unlinked)) != null)
    check("EMI reminder: a different amount or a shop purchase does not hide the reminder",
        L.likelyPaidBy(kia + ("paidInstallments" to 0.0), st0.schedule[24], listOf(coffee, ach + mapOf("amountInr" to 2000.0))) == null)
    val kia0 = kia + ("paidInstallments" to 0.0)
    fun hides(t: Map<String, Any?>) = L.likelyPaidBy(kia0, st0.schedule[24], listOf(t)) != null
    check("EMI reminder safety: an insurance debit of the same amount does not hide the EMI", !hides(unlinked + mapOf("title" to "ACH D- LIC premium")))
    check("EMI reminder safety: a debit from another account that does not name the loan does not hide it",
        !hides(unlinked + mapOf("account" to "SBI Savings", "title" to "ACH D- Racpc II Gurugram-no")))
    check("EMI reminder safety: a debit from another account that names the loan does hide it",
        hides(unlinked + mapOf("account" to "SBI Savings", "title" to "ACH D- KIA Seltos loan")))
    check("EMI reminder safety: a debit 8 days away does not hide it", !hides(unlinked + mapOf("dateMillis" to now + 8 * 86_400_000L)))
    check("EMI reminder safety: a refund or reversal of the same amount does not hide it",
        !hides(unlinked + mapOf("isRefund" to true)) && !hides(unlinked + mapOf("type" to "INCOME")) && !hides(unlinked + mapOf("status" to "FAILED")))
    check("EMI reminder safety: a debit already linked to another instalment is not reused",
        !hides(unlinked + mapOf("type" to "EMI", "loanId" to "kia", "installmentNo" to 24.0)))
    check("EMI reminder safety: a deleted entry does not hide it", !hides(unlinked + mapOf("isDeleted" to true)))
    check("EMI link: an EMI is never paid just because its date passed", Ledger.loanStatus(kia + ("paidInstallments" to 0.0), emptyList(), now).schedule[24].status == "DUE")
}
fun moneyChecks1() {
    // Money is summed in whole paise: ten 0.10 amounts are exactly 1.00 (adding Doubles gives 0.9999999999999999).
    val tenths = List(10) { 0.1 }
    check("paise sum: ten ₹0.10 amounts total exactly ₹1.00", Ledger.sumRupees(tenths) { it } == 1.0, Ledger.sumRupees(tenths) { it })
    check("paise sum: 0.10 + 0.20 - 0.30 is exactly zero", Ledger.sumRupees(listOf(0.1, 0.2, -0.3)) { it } == 0.0)
    check("paise sum: missing and non-finite amounts count as zero",
        Ledger.sumRupees(listOf<Double?>(12.5, null, Double.NaN, Double.POSITIVE_INFINITY, 7.5)) { it } == 20.0)
    check("paise sum: an empty list is zero", Ledger.sumRupees(emptyList<Double>()) { it } == 0.0)
    // Exact totals and drill-down (2.2): over random ledgers, Finance home and the Transactions list give the same spending and
    // income for a month, the category breakdown adds up to the total, and each category's own list adds up to its row.
    run {
        val now17 = at(2026, 12, 17); val mo = FinanceMonth.month(now17)
        val kinds = listOf("EXPENSE", "EXPENSE", "EXPENSE", "INCOME", "TRANSFER", "CARD_PAYMENT", "BILL", "EMI")
        val cats = listOf("Dining", "Travel", "", "Groceries", "Other", "Bills")
        var mismatches = 0; var example = ""
        repeat(2000) { seed ->
            val rnd = kotlin.random.Random(seed)
            val recs = (0 until rnd.nextInt(1, 25)).map { i ->
                val t = kinds[rnd.nextInt(kinds.size)]; val amt = rnd.nextInt(1, 500000) / 100.0
                val day = rnd.nextLong(mo.from - 20L * 86_400_000L, mo.to + 5L * 86_400_000L)
                val r = mutableMapOf<String, Any?>("id" to "r$i", "type" to t, "amountInr" to amt, "dateMillis" to day,
                    "category" to cats[rnd.nextInt(cats.size)], "isDeleted" to (rnd.nextInt(10) == 0), "createdAt" to day)
                if (t == "BILL" || t == "EMI") r["isPaid"] = rnd.nextBoolean()
                if (t == "EXPENSE" && rnd.nextInt(6) == 0) r["refundAmount"] = rnd.nextInt(0, (amt * 100).toInt() + 1) / 100.0
                if (t == "INCOME" && rnd.nextInt(4) == 0) { r["isRefund"] = true; if (rnd.nextBoolean()) r["refundOf"] = "r0" }
                if (rnd.nextInt(12) == 0) r["notExpense"] = true
                r.toMap()
            }
            val v = FinanceMonth.view(recs, now17)
            val exp = FinanceMonth.list(recs, FinanceMonth.Kind.EXPENSE, mo.from, mo.to)
            val inc = FinanceMonth.list(recs, FinanceMonth.Kind.INCOME, mo.from, mo.to)
            val bd = FinanceMonth.breakdown(exp, FinanceMonth.Kind.EXPENSE)
            val ok = FinanceMonth.spent(exp, recs, mo.from, mo.to).net == v.spent &&
                FinanceMonth.total(inc, FinanceMonth.Kind.INCOME) == v.income &&
                bd.sumOf { it.second } == FinanceMonth.total(exp, FinanceMonth.Kind.EXPENSE) &&
                bd.all { (c, p, _) -> FinanceMonth.total(FinanceMonth.list(recs, FinanceMonth.Kind.EXPENSE, mo.from, mo.to, category = c), FinanceMonth.Kind.EXPENSE) == p }
            if (!ok) { mismatches++; if (example.isEmpty()) example = "seed $seed" }
        }
        check("exact totals: Finance home and Transactions agree on spending and income for 2000 random months", mismatches == 0, example)
        check("exact totals: category breakdown and each category drill-down add up exactly (2000 random months)", mismatches == 0, example)
    }
    val moneyBack = listOf(
        mapOf("id" to "p", "type" to "EXPENSE", "amountInr" to 1000.0, "dateMillis" to at(2026, 12, 5), "isDeleted" to false),
        mapOf("id" to "b", "type" to "INCOME", "isRefund" to true, "amountInr" to 250.0, "dateMillis" to at(2026, 12, 9), "isDeleted" to false)
    )
    val mo12 = FinanceMonth.month(at(2026, 12, 17))
    val sp = FinanceMonth.spent(FinanceMonth.list(moneyBack, FinanceMonth.Kind.EXPENSE, mo12.from, mo12.to), moneyBack, mo12.from, mo12.to)
    check("exact totals: ₹1,000 spent with ₹250 money back not linked shows ₹750 spent (gross ₹1,000, back ₹250)",
        sp.net == 75000L && sp.gross == 100000L && sp.unlinkedRefunds == 25000L, sp)
    check("exact totals: money back larger than spending never shows below zero",
        FinanceMonth.spent(emptyList(), moneyBack, mo12.from, mo12.to).net == 0L)
    val backMix = moneyBack + listOf(
        mapOf("id" to "merged", "type" to "INCOME", "isRefund" to true, "refundOf" to "p", "amountInr" to 40.0, "dateMillis" to at(2026, 12, 10), "isDeleted" to false),
        mapOf("id" to "salary", "type" to "INCOME", "amountInr" to 900.0, "dateMillis" to at(2026, 12, 11), "isDeleted" to false),
        mapOf("id" to "old", "type" to "INCOME", "isRefund" to true, "amountInr" to 60.0, "dateMillis" to at(2026, 11, 20), "isDeleted" to false)
    )
    check("drill-down: money back not yet linked lists only this month's unlinked refunds (not merged ones, salary or last month)",
        FinanceMonth.moneyBack(backMix, mo12.from, mo12.to).map { it["id"] } == listOf("b"), FinanceMonth.moneyBack(backMix, mo12.from, mo12.to).map { it["id"] })
    check("drill-down: the listed money back adds up to the amount taken off Total spent",
        FinanceMonth.moneyBack(backMix, mo12.from, mo12.to).sumOf { Ledger.paiseOf(it) } ==
            FinanceMonth.spent(FinanceMonth.list(backMix, FinanceMonth.Kind.EXPENSE, mo12.from, mo12.to), backMix, mo12.from, mo12.to).unlinkedRefunds)
}
fun moneyChecks2() {
    // 2.2 credit utilisation: outstanding ÷ limit in whole percent, computed in paise.
    check("utilisation: ₹3,500 of ₹1,00,000 is 4%", Ledger.utilizationPct(3500.0, 100000.0) == 4)
    check("utilisation: ₹33,333.33 of ₹1,00,000 is 33%", Ledger.utilizationPct(33333.33, 100000.0) == 33)
    check("utilisation: no limit, zero or invalid limit gives none",
        Ledger.utilizationPct(100.0, null) == null && Ledger.utilizationPct(100.0, 0.0) == null && Ledger.utilizationPct(100.0, Double.NaN) == null)
    check("utilisation: a credit balance counts as 0%, over the limit shows above 100%",
        Ledger.utilizationPct(-500.0, 10000.0) == 0 && Ledger.utilizationPct(12000.0, 10000.0) == 120)
    val st1 = Ledger.cardStatus(mapOf("id" to "u1", "type" to "card", "title" to "U", "statementDay" to 5.0, "dueDay" to 23.0, "limitInr" to 100000.0), emptyList(), at(2026, 11, 18))
    val cardsU = listOf(st1.copy(outstanding = 2500.0, limit = 10000.0), st1.copy(outstanding = 500.0, limit = 20000.0), st1.copy(outstanding = 900.0, limit = null))
    val tu = Ledger.totalUtilization(cardsU)
    check("utilisation: combined = total outstanding ÷ total limit over cards with a limit (₹3,000 of ₹30,000 = 10%, 2 cards)",
        tu != null && tu.pct == 10 && tu.usedPaise == 300000L && tu.limitPaise == 3000000L && tu.cards == 2, tu)
    check("utilisation: none when no card has a limit", Ledger.totalUtilization(listOf(st1.copy(limit = null))) == null)
}
fun moneyChecks3() {
    // 2.2 prepayment simulation (whole paise, month by month; bank charges not included).
    run {
        val bal = 10_00_000_00L; val rate = 9.0; val emi = Ledger.paise(Ledger.emi(1000000.0, 9.0, 120))   // ₹10 lakh, 9 %, 10 years
        val base = LoanPrepay.payoff(bal, rate, emi)
        check("prepay: a 10-year EMI repays ₹10 lakh at 9% in 120 months", base?.months == 120, base)
        check("prepay: total interest over 10 years is about ₹5.2 lakh", base != null && kotlin.math.abs(base.interestPaise - 52_000_000L) < 1_000_000L, base)
        val t = LoanPrepay.effect(bal, rate, emi, 2_00_000_00L, LoanPrepay.Mode.REDUCE_TENURE)
        check("prepay: ₹2 lakh now, keep the EMI: the loan ends sooner and interest falls", t != null && t.monthsSaved > 0 && t.interestSavedPaise > 0 && t.emiAfterPaise == emi, t)
        check("prepay: interest saved equals interest before minus interest after", t != null && t.interestSavedPaise == t.before.interestPaise - t.after.interestPaise)
        val e = LoanPrepay.effect(bal, rate, emi, 2_00_000_00L, LoanPrepay.Mode.REDUCE_EMI)
        check("prepay: ₹2 lakh now, keep the months: the EMI falls and the months stay", e != null && e.emiAfterPaise < emi && e.monthsSaved == 0 && e.interestSavedPaise > 0, e)
        check("prepay: reducing tenure saves more interest than reducing the EMI", t != null && e != null && t.interestSavedPaise > e.interestSavedPaise)
        val f = LoanPrepay.effect(bal, rate, emi, bal, LoanPrepay.Mode.REDUCE_TENURE)
        check("prepay: paying the whole outstanding principal closes the loan and saves all remaining interest",
            f != null && f.closes && f.after.months == 0 && f.interestSavedPaise == base!!.interestPaise, f)
        check("prepay: more than the outstanding counts as closing it (only the outstanding is used)",
            LoanPrepay.effect(bal, rate, emi, bal + 5_000_00L, LoanPrepay.Mode.REDUCE_EMI)?.let { it.closes && it.prepayPaise == bal } == true)
        check("prepay: an EMI that does not cover the interest is not simulated", LoanPrepay.effect(bal, rate, 1_000_00L, 50_000_00L, LoanPrepay.Mode.REDUCE_TENURE) == null)
        check("prepay: a zero-rate loan saves no interest but ends sooner",
            LoanPrepay.effect(1_20_000_00L, 0.0, 10_000_00L, 30_000_00L, LoanPrepay.Mode.REDUCE_TENURE)?.let { it.interestSavedPaise == 0L && it.monthsSaved == 3 } == true)
    }
}
fun moneyChecks4() {
    // 2.2 investments: XIRR from real dated flows only.
    run {
        fun d(y: Int, m: Int, dd: Int) = at(y, m, dd)
        val one = Xirr.xirr(listOf(Xirr.Flow(d(2025, 1, 1), -1_00_000_00L), Xirr.Flow(d(2026, 1, 1), 1_10_000_00L)))
        check("xirr: ₹1 lakh grown to ₹1.1 lakh in one year is 10% a year", one != null && kotlin.math.abs(one - 0.10) < 0.0005, one)
        val two = Xirr.xirr(listOf(Xirr.Flow(d(2024, 1, 1), -1_00_000_00L), Xirr.Flow(d(2026, 1, 1), 1_21_000_00L)))
        check("xirr: ₹1 lakh to ₹1.21 lakh in two years is 10% a year (compounded)", two != null && kotlin.math.abs(two - 0.10) < 0.0005, two)
        val loss = Xirr.xirr(listOf(Xirr.Flow(d(2025, 1, 1), -1_00_000_00L), Xirr.Flow(d(2026, 1, 1), 90_000_00L)))
        check("xirr: a fall to ₹90,000 in a year is −10% a year", loss != null && kotlin.math.abs(loss + 0.10) < 0.0005, loss)
        // 12 monthly SIPs of ₹10,000 and a value of ₹1,26,000 a month after the last: about 9–10 % a year.
        val sip = (1..12).map { Xirr.Flow(d(2025, it, 5), -10_000_00L) } + Xirr.Flow(d(2026, 1, 5), 1_26_000_00L)
        val r = Xirr.xirr(sip)
        check("xirr: 12 monthly ₹10,000 SIPs worth ₹1,26,000 give about 9.8% a year", r != null && r in 0.09..0.11, r)
        check("xirr: the rate found makes the net present value zero (to the paisa)",
            r != null && kotlin.math.abs(Xirr.npv(r, sip, sip.first().atMillis)) < 1.0)
        check("xirr: no return without both money in and value out", Xirr.xirr(listOf(Xirr.Flow(d(2025, 1, 1), -100L), Xirr.Flow(d(2025, 6, 1), -100L))) == null)
        check("xirr: no return on less than a day of history", Xirr.xirr(listOf(Xirr.Flow(d(2025, 1, 1), -100L), Xirr.Flow(d(2025, 1, 1), 110L))) == null)
        val s = Xirr.summary(sip)
        check("xirr: summary invested ₹1,20,000, value ₹1,26,000, gain ₹6,000", s.investedPaise == 1_20_000_00L && s.receivedPaise == 1_26_000_00L && s.gainPaise == 6_000_00L, s)
    }
}
fun moneyChecks5() {
    // 2.2 investments: real dated ledger entries, provenance kept apart (verified import vs entered by hand).
    run {
        val h = mapOf("id" to "mf1", "type" to "investment", "title" to "Axis Bluechip SIP", "kind" to "Mutual fund / SIP",
            "currentValueInr" to 126000.0, "valueDateMillis" to at(2026, 1, 5))
        val sipImported = (1..6).map { m -> mapOf("id" to "s$m", "type" to "SAVING", "amountInr" to 10000.0, "dateMillis" to at(2025, m, 5),
            "investmentId" to "mf1", "investmentFlow" to "contribution", "sourceKey" to "sms:$m", "isDeleted" to false) }
        val sipManual = (7..12).map { m -> Investments.manualEntry(h, false, 10000.0, at(2025, m, 5), "u", "Me", 0L) + ("id" to "m$m") }
        val noise = listOf(
            mapOf("id" to "x1", "type" to "SAVING", "amountInr" to 999.0, "dateMillis" to at(2025, 3, 1), "investmentId" to "other", "investmentFlow" to "contribution"),
            mapOf("id" to "x2", "type" to "SAVING", "amountInr" to 500.0, "dateMillis" to at(2025, 3, 1), "investmentId" to "mf1", "investmentFlow" to "contribution", "isDeleted" to true),
            mapOf("id" to "x3", "type" to "SAVING", "amountInr" to 700.0, "dateMillis" to at(2025, 3, 1), "investmentId" to "mf1", "investmentFlow" to "contribution", "status" to "FAILED", "isPaid" to false))
        val sm = Investments.summary(h, sipImported + sipManual + noise)
        check("investments: 12 contributions counted; other holdings, deleted and failed entries ignored", sm.entries.size == 12 && sm.investedPaise == 1_20_000_00L, sm.entries.size)
        check("investments: 6 verified (imported) and 6 manual entries are told apart", sm.verifiedCount == 6 && sm.manualCount == 6)
        check("investments: manual entries carry no source key and say 'Entered by you'",
            sipManual.all { Investments.sourceOf(it) == Investments.Source.MANUAL && it["notes"] == "Entered by you" && it["sourceKey"] == null })
        check("investments: gain = value + withdrawn − invested (₹6,000)", sm.gainPaise == 6_000_00L, sm.gainPaise)
        check("investments: XIRR matches the same flows computed directly",
            sm.xirr != null && kotlin.math.abs(sm.xirr!! - Xirr.xirr((1..12).map { Xirr.Flow(at(2025, it, 5), -10_000_00L) } + Xirr.Flow(at(2026, 1, 5), 1_26_000_00L))!!) < 1e-9, sm.xirr)
        val wd = Investments.manualEntry(h, true, 20000.0, at(2025, 12, 20), "u", "Me", 0L) + ("id" to "w1")
        val sw = Investments.summary(h.plus("currentValueInr" to 106000.0), sipImported + sipManual + wd)
        check("investments: a withdrawal is a TRANSFER (not income) and counts as money out", wd["type"] == "TRANSFER" && sw.withdrawnPaise == 20_000_00L && sw.gainPaise == 6_000_00L)
        check("investments: a contribution entered by hand is SAVING (not spending)", sipManual.all { it["type"] == "SAVING" } && sipManual.none { Ledger.isSpend(it) })
        check("investments: no return without a current value", Investments.summary(h - "currentValueInr", sipImported).let { it.xirr == null && it.gainPaise == null })
        check("investments: no return when the value is dated before the last entry (never invented)",
            Investments.summary(h.plus("valueDateMillis" to at(2025, 3, 1)), sipImported).xirr == null)
        val debit = mapOf("id" to "d1", "type" to "EXPENSE", "title" to "ACH D- AXIS MF SIP", "amountInr" to 10000.0, "dateMillis" to at(2026, 2, 5), "sourceKey" to "sms:x", "isDeleted" to false)
        val cands = Investments.linkCandidates(h, listOf(mapOf("id" to "d0", "type" to "EXPENSE", "title" to "Swiggy", "amountInr" to 300.0, "dateMillis" to at(2026, 2, 6), "isDeleted" to false), debit))
        check("investments: an imported SIP debit naming the fund is the first link candidate", cands.firstOrNull()?.get("id") == "d1", cands.map { it["id"] })
        val linked = debit + Investments.linkFields(h, 0L)
        check("investments: linking keeps it verified, makes it a SAVING contribution, and it stops counting as spending",
            Investments.sourceOf(linked) == Investments.Source.VERIFIED && linked["type"] == "SAVING" && !Ledger.isSpend(linked) &&
                Investments.entries("mf1", listOf(linked)).single().source == Investments.Source.VERIFIED)
        val alloc = Investments.allocation(listOf(h, mapOf("id" to "fd", "type" to "investment", "kind" to "Fixed deposit", "currentValueInr" to 200000.0), mapOf("id" to "z", "type" to "investment", "kind" to "Gold")))
        check("investments: allocation by kind from entered values, largest first, holdings without a value left out",
            alloc == listOf("Fixed deposit" to 2_00_000_00L, "Mutual fund / SIP" to 1_26_000_00L), alloc)
    }
}
fun moneyChecks6() {
    // 2.2 reimbursements, lending, sinking funds, yearly / financial-year summaries.
    run {
        val travel = mapOf("id" to "t1", "type" to "EXPENSE", "title" to "Client visit cab", "amountInr" to 1200.0, "dateMillis" to at(2026, 5, 10),
            "reimbursable" to true, "reimburseFrom" to "Employer", "isDeleted" to false)
        val hotel = mapOf("id" to "t2", "type" to "EXPENSE", "title" to "Hotel", "amountInr" to 4500.0, "dateMillis" to at(2026, 6, 2),
            "reimbursable" to true, "reimburseFrom" to "Employer", "refundAmount" to 4500.0, "isDeleted" to false)
        val part = mapOf("id" to "t3", "type" to "EXPENSE", "title" to "Medical", "amountInr" to 3000.0, "dateMillis" to at(2026, 7, 1),
            "reimbursable" to true, "reimburseFrom" to "Insurer", "refundAmount" to 1000.0, "isDeleted" to false)
        val rs = MoneyPlans.reimbursements(listOf(travel, hotel, part, travel + ("id" to "t4") + ("isDeleted" to true)))
        val rt = MoneyPlans.reimbursementTotals(rs)
        check("reimbursements: outstanding = amount − money back linked (₹1,200 + ₹2,000), deleted ignored",
            rs.size == 3 && rt.outstandingPaise == 3_200_00L && rt.openCount == 2, rt)
        check("reimbursements: a fully reimbursed spend is settled and counts as no spending", rs.single { it.id == "t2" }.settled &&
            Ledger.paise(Ledger.spendAmount(hotel)) == 0L)
        check("reimbursements: grouped by who pays back, largest first", rt.byPayer == listOf("Insurer" to 2_000_00L, "Employer" to 1_200_00L), rt.byPayer)
        check("reimbursements: oldest open claim date is reported", rt.oldestOpenMillis == at(2026, 5, 10))

        val lend = listOf(
            MoneyPlans.lendingEntry("Ravi", MoneyPlans.LENT, 5000.0, at(2026, 3, 1), "u", "Me", 0L),
            MoneyPlans.lendingEntry("ravi ", MoneyPlans.REPAID_TO_ME, 2000.0, at(2026, 4, 1), "u", "Me", 0L),
            MoneyPlans.lendingEntry("Asha", MoneyPlans.BORROWED, 800.0, at(2026, 3, 5), "u", "Me", 0L),
            MoneyPlans.lendingEntry("Neha", MoneyPlans.LENT, 300.0, at(2026, 3, 5), "u", "Me", 0L),
            MoneyPlans.lendingEntry("Neha", MoneyPlans.REPAID_TO_ME, 300.0, at(2026, 3, 9), "u", "Me", 0L))
        val lb = MoneyPlans.lendingBalances(lend)
        check("lending: Ravi owes ₹3,000 (names matched ignoring case/spaces), you owe Asha ₹800, Neha settled and hidden",
            lb.map { it.person to it.owedToMePaise } == listOf("Ravi" to 3_000_00L, "Asha" to -800_00L), lb)
        check("lending: entries are moves, never spending or income", lend.none { Ledger.isSpend(it) || Ledger.isIncome(it) })

        val now = at(2026, 12, 17)
        val sk = MoneyPlans.sinking(24000.0, 6000.0, at(2026, 6, 17), at(2027, 6, 17), now)
        check("sinking fund: ₹18,000 left over 6 months is ₹3,000 a month", sk.monthsLeft == 6 && sk.monthlyPaise == 3_000_00L, sk)
        check("sinking fund: half the time gone expects ₹12,000 saved, so ₹6,000 is behind", sk.expectedByNowPaise == 12_000_00L && sk.onTrack == false, sk)
        check("sinking fund: a reached target needs nothing more", MoneyPlans.sinking(5000.0, 5000.0, null, at(2027, 1, 1), now).let { it.reached && it.monthlyPaise == 0L })
        check("sinking fund: a past date with money left is overdue and asks for the rest now",
            MoneyPlans.sinking(5000.0, 1000.0, null, at(2026, 11, 1), now).let { it.overdue && it.monthlyPaise == 4_000_00L })
        check("sinking fund: an uneven amount is rounded up to the paisa (₹100 over 3 months = ₹33.34)",
            MoneyPlans.sinking(100.0, 0.0, null, at(2027, 3, 17), now).monthlyPaise == 33_34L)

        val fy = MoneyPlans.financialYear(2026)
        check("financial year: FY 2026-27 runs 1 Apr 2026 to 31 Mar 2027", fy.label == "FY 2026-27" && fy.from == at(2026, 4, 1) - 12 * 3_600_000L &&
            MoneyPlans.financialYearOf(at(2027, 3, 31)).label == "FY 2026-27" && MoneyPlans.financialYearOf(at(2027, 4, 1)).label == "FY 2027-28", fy)
        check("financial year: FY 2009-10 label keeps two digits", MoneyPlans.financialYear(2009).label == "FY 2009-10")
        val yearLedger = listOf(
            mapOf("id" to "a", "type" to "EXPENSE", "category" to "Insurance", "amountInr" to 24500.0, "dateMillis" to at(2026, 5, 1), "isDeleted" to false),
            mapOf("id" to "b", "type" to "EXPENSE", "category" to "Dining", "amountInr" to 500.0, "dateMillis" to at(2026, 5, 2), "isDeleted" to false),
            mapOf("id" to "c", "type" to "INCOME", "category" to "Salary", "amountInr" to 100000.0, "dateMillis" to at(2026, 5, 1), "isDeleted" to false),
            mapOf("id" to "d", "type" to "SAVING", "category" to "Investments", "amountInr" to 10000.0, "dateMillis" to at(2026, 6, 5), "isDeleted" to false,
                "investmentId" to "mf1", "investmentFlow" to "contribution"),
            mapOf("id" to "e", "type" to "EXPENSE", "category" to "Dining", "amountInr" to 900.0, "dateMillis" to at(2027, 4, 2), "isDeleted" to false),
            travel, hotel)
        val sum = MoneyPlans.summary(yearLedger, fy)
        val monthSum = sum.byMonth.sumOf { it.second }
        check("year summary: income, spending (reimbursed hotel net of money back), investments and saving for FY 2026-27",
            sum.incomePaise == 1_00_000_00L && sum.spentPaise == 26_200_00L && sum.investedPaise == 10_000_00L && sum.savedPaise == 10_000_00L, sum)
        check("year summary: twelve months, and the months add up to the year's spending", sum.byMonth.size == 12 && monthSum == sum.spentPaise, monthSum)
        check("year summary: biggest spend and tax-time record categories (Insurance, Investments) are listed; next year left out",
            sum.biggest?.get("id") == "a" && sum.records == listOf("Insurance" to 24_500_00L, "Investments" to 10_000_00L), sum.records)
        check("calendar year: 2026 runs 1 Jan to 31 Dec", MoneyPlans.calendarYear(2026).let { it.from == at(2026, 1, 1) - 12 * 3_600_000L && it.label == "2026" })
    }
}
fun moneyChecks7() {
    // 2.2 merchant-wide categorisation (one engine for Edit details, the detail sheet and bulk review).
    run {
        check("merchant: a name the bank cut short matches the full name (Connaught Plaza Restau)", MerchantRules.same("CONNAUGHT PLAZA RESTAU", "Connaught Plaza Restaurants"))
        check("merchant: a short cut-off word (3 letters) does not stretch a match", !MerchantRules.same("Indian Oil", "Indian Oilfields Services"))
        check("merchant: a different second word still keeps merchants apart", !MerchantRules.same("Connaught Plaza Restau", "Connaught Place Restaurants"))
        fun t(id: String, title: String, amt: Double, cat: String, day: Int, extra: Map<String, Any?> = emptyMap()) =
            mapOf("id" to id, "type" to "EXPENSE", "title" to title, "amountInr" to amt, "category" to cat, "dateMillis" to at(2026, 11, day), "isDeleted" to false) + extra
        val orig = t("o", "CONNAUGHT PLAZA RESTAU", 217.36, "Other", 20, mapOf("refNo" to "1"))
        val all = listOf(orig,
            t("a", "Connaught Plaza Restaurants", 105.0, "Other", 10, mapOf("refNo" to "2")),              // automatic Other → uncategorised
            t("b", "CONNAUGHT PLAZA REST", 300.0, "Dining", 12),                                          // already right
            t("c", "Connaught Plaza Restau", 80.0, "Office", 14, mapOf("categoryConfirmed" to true)),     // person chose Office: protected
            t("d", "Connaught Plaza Restau", 50.0, "", 15),                                               // blank → uncategorised
            t("e", "Connaught Plaza Restau", 70.0, "Groceries", 16),                                      // automatic other category
            t("f", "Connaught Plaza Restau", 999.0, "Other", 17, mapOf("isDeleted" to true)),
            t("g", "Connaught Plaza Restau", 40.0, "Other", 18, mapOf("type" to "TRANSFER")),
            t("h", "Connaught Plaza Restau", 25.0, "Other", 19, mapOf("type" to "INCOME")),
            t("a", "Connaught Plaza Restaurants", 105.0, "Other", 10, mapOf("refNo" to "2", "_private" to true)), // same id, my own scope
            t("x", "Swiggy", 300.0, "Other", 19))
        val rows = MerchantRecategorize.rows(orig, all, "Dining")
        check("merchant review lists every same-merchant spend in scope, both scopes kept apart, newest first (no deleted, transfer, income or other shop)",
            rows.map { it.key } == listOf("family:e", "family:d", "family:c", "family:b", "family:a", "private:a"), rows.map { it.key })
        check("merchant review marks already-correct, person-chosen and uncategorised entries",
            rows.single { it.id == "b" }.alreadyCorrect && rows.single { it.id == "c" }.manual && rows.single { it.key == "family:a" }.uncategorised && rows.single { it.id == "d" }.uncategorised)
        val unc = MerchantRecategorize.defaultSelection(rows, MerchantRecategorize.Mode.UNCATEGORISED)
        check("choice 'all uncategorised from this merchant' selects only those", unc == setOf("family:a", "private:a", "family:d"), unc)
        val elig = MerchantRecategorize.defaultSelection(rows, MerchantRecategorize.Mode.ALL_ELIGIBLE)
        check("choice 'all eligible' leaves person-chosen and already-right entries alone", elig == setOf("family:a", "private:a", "family:d", "family:e"), elig)
        check("choices 'only this' and 'selected' start with nothing else selected",
            MerchantRecategorize.defaultSelection(rows, MerchantRecategorize.Mode.ONLY_THIS).isEmpty() && MerchantRecategorize.defaultSelection(rows, MerchantRecategorize.Mode.SELECTED).isEmpty())
        val tot = MerchantRecategorize.totals(rows, elig + "family:b")
        check("selected count and total skip already-right entries (4 entries, ₹330)", tot.count == 4 && tot.paise == 330_00L, tot)
        val plan = MerchantRecategorize.plan(orig, false, rows, elig + "family:c", "Dining", 1L)
        check("plan writes the original plus the selected ones, a protected entry only because it was picked by hand",
            plan.changes.map { Ledger.instrumentRouteKey(it.rec) }.toSet() == setOf("family:o", "family:a", "private:a", "family:d", "family:e", "family:c"), plan.changes.size)
        check("plan changes only category fields and keeps Undo values", plan.changes.all { c -> c.fields.keys == setOf("category", "subcategory", "categoryConfirmed", "updatedAt") &&
            c.undo.containsKey("category") })
        check("plan after Edit details (original already saved) leaves the original out",
            MerchantRecategorize.plan(orig, true, rows, unc, "Dining", 1L).changes.none { it.rec["id"] == "o" })
        val big = (1..1234).map { t("m$it", "Connaught Plaza Restau", 10.0, "Other", 1 + it % 28, mapOf("refNo" to "$it")) }
        val bigRows = MerchantRecategorize.rows(orig, big + orig, "Dining")
        val bigPlan = MerchantRecategorize.plan(orig, false, bigRows, MerchantRecategorize.defaultSelection(bigRows, MerchantRecategorize.Mode.ALL_ELIGIBLE), "Dining", 1L)
        val bb = MerchantRecategorize.batches(bigPlan)
        check("no 300 cap: 1,235 changes go in 7 batches of at most 200", bigPlan.count == 1235 && bb.size == 7 && bb.all { it.size <= 200 } && bb.sumOf { it.size } == 1235, bigPlan.count)
        val half = bigPlan.changes.take(600).map { it.rec + it.fields }
        val fresh = big.map { r -> half.firstOrNull { it["id"] == r["id"] } ?: r } + (orig + mapOf("category" to "Dining", "categoryConfirmed" to true))
        check("Retry writes only what did not get through (635 left, none twice)", MerchantRecategorize.remaining(bigPlan, fresh, "Dining").size == 635)
        check("a transfer or a nameless entry gets no merchant review",
            !MerchantRecategorize.eligible(t("z", "Connaught Plaza Restau", 1.0, "Other", 1, mapOf("type" to "TRANSFER"))) && !MerchantRecategorize.eligible(t("y", "UPI", 1.0, "Other", 1)))
    }
}
fun moneyChecks8() {
    // 2.2 guided reconciliation: reported vs calculated at the same date, explained, adjustment only previewed.
    run {
        val hdfc = mapOf("id" to "hdfc", "type" to "account", "title" to "HDFC Savings", "last4" to "2855", "isDeleted" to false,
            "lastSeenBalanceFrom" to "SMS")
        fun e(id: String, ty: String, amt: Double, d: Long, extra: Map<String, Any?> = emptyMap()) =
            mapOf("id" to id, "type" to ty, "title" to id, "amountInr" to amt, "dateMillis" to d, "accountId" to "hdfc", "account" to "HDFC Savings", "isDeleted" to false) + extra
        val tx = listOf(
            e("salary", "INCOME", 50000.0, at(2026, 9, 1)), e("rent", "EXPENSE", 25000.0, at(2026, 9, 5)),
            e("salary2", "INCOME", 50000.0, at(2026, 11, 1)), e("emi", "EXPENSE", 55899.0, at(2026, 11, 10)),
            e("coffee", "EXPENSE", 250.0, at(2026, 11, 12)), e("coffee2", "EXPENSE", 250.0, at(2026, 11, 12)),
            mapOf("id" to "loose", "type" to "EXPENSE", "title" to "Payment", "amountInr" to 79989.0, "dateMillis" to at(2026, 10, 20), "isDeleted" to false))
        val reportAt = at(2026, 11, 15)
        val r = Reconciliation.account(hdfc, tx, emptyList(), 99090.0, reportAt)
        check("reconcile: calculated balance at the reported date and the exact difference (₹99,090 − ₹18,601 = ₹80,489)",
            r.calculatedPaise == 18_601_00L && r.differencePaise == 80_489_00L && !r.matches, r.copy(relevant = emptyList(), causes = emptyList()))
        val kinds = r.causes.map { it.kind }
        check("reconcile: explains a missing opening balance, a month with no entries, duplicates and an entry with no account",
            kinds.containsAll(listOf("opening", "gap", "duplicates", "unlinked")), kinds)
        check("reconcile: the empty month named is October 2026", r.causes.single { it.kind == "gap" }.detail.contains("Oct 2026"))
        check("reconcile: relevant entries are this account's, within a week of the report", r.relevant.map { it["id"] }.toSet() == setOf("emi", "coffee", "coffee2"), r.relevant.map { it["id"] })
        val r2 = Reconciliation.account(hdfc, tx, emptyList(), 18601.0 + 79989.0, reportAt)
        check("reconcile: an entry equal to the difference is pointed out as evidence", r2.causes.any { c -> c.kind == "exact" && c.evidence.any { it["id"] == "loose" } }, r2.causes.map { it.kind })
        check("reconcile: a matching balance has no causes", Reconciliation.account(hdfc, tx, emptyList(), 18601.0, reportAt).let { it.matches && it.causes.isEmpty() })
        val now = at(2026, 12, 17)
        val pv = Reconciliation.adjustmentPreview(hdfc, r, now)
        check("reconcile: adjustment preview shows amount, date, reason and balance before/after (nothing saved)",
            pv != null && pv.amountPaise == 80_489_00L && pv.beforePaise == 18_601_00L && pv.afterPaise == 99_090_00L && pv.reason.contains("Not income or spending") &&
                pv.dateMillis == reportAt, pv)
        check("reconcile: the preview's id is stable, so confirming twice saves one adjustment", pv?.documentId == Reconciliation.adjustmentPreview(hdfc, r, now)?.documentId)
        check("reconcile: no adjustment is offered when the balance matches", Reconciliation.adjustmentPreview(hdfc, Reconciliation.account(hdfc, tx, emptyList(), 18601.0, reportAt), now) == null)

        val icici = mapOf("id" to "icici", "type" to "card", "title" to "ICICI Amazon Pay", "last4" to "9007", "limitInr" to 1000000.0,
            "statementDay" to 5.0, "dueDay" to 23.0, "isDeleted" to false)
        val cardLoose = mapOf("id" to "amz", "type" to "EXPENSE", "title" to "Amazon", "amountInr" to 72643.0, "dateMillis" to at(2026, 11, 20),
            "paymentMethod" to "Credit card", "isDeleted" to false)
        val cr = Reconciliation.cardAvailable(icici, listOf(cardLoose), 927357.0, at(2026, 11, 25))
        check("card reconcile: limit ₹10,00,000 minus nothing linked = ₹10,00,000; issuer ₹9,27,357; difference −₹72,643",
            cr != null && cr.calculatedPaise == 10_00_000_00L && cr.differencePaise == -72_643_00L, cr?.copy(relevant = emptyList(), causes = emptyList()))
        check("card reconcile: explains no linked purchases, credit card entries with no card, and the exact ₹72,643 entry",
            cr != null && cr.causes.map { it.kind }.containsAll(listOf("card_unlinked", "unlinked", "limit", "exact")), cr?.causes?.map { it.kind })
        val linked = cardLoose + mapOf("cardId" to "icici", "card" to "ICICI Amazon Pay")
        check("card reconcile: once the purchase is on the card, the available limit matches",
            Reconciliation.cardAvailable(icici, listOf(linked), 927357.0, at(2026, 11, 25))?.matches == true)
        check("card reconcile: a card without a limit cannot be compared", Reconciliation.cardAvailable(icici - "limitInr", listOf(linked), 1.0, at(2026, 11, 25)) == null)
    }
}

fun moneyChecks9() {
    // 2.2 merchant-rule management: turned-off rules are kept but categorise nothing; deleted ones are gone.
    val R = com.familyhub.app.money.MerchantRules
    val on = R.ruleData("SWIGGY INSTAMART", "Groceries", 1L) + ("id" to R.ruleId("SWIGGY INSTAMART"))
    val off = R.ruleData("UBER INDIA", "Travel", 1L) + mapOf("id" to R.ruleId("UBER INDIA"), "disabled" to true)
    val gone = R.ruleData("ZOMATO", "Food", 1L) + mapOf("id" to R.ruleId("ZOMATO"), "isDeleted" to true)
    val items = listOf(on, off, gone)
    check("rules: active rule categorises", R.categoryFor("SWIGGY INSTAMART BLR", items) == "Groceries")
    check("rules: turned-off rule categorises nothing", R.categoryFor("UBER INDIA TRIP", items) == null)
    check("rules: deleted rule categorises nothing", R.categoryFor("ZOMATO ORDER", items) == null)
    check("rules: manage list keeps turned-off, drops deleted", R.all(items).map { it["merchant"] } == listOf("swiggy instamart", "uber"))
    check("rules: active list drops turned-off", R.active(items).size == 1)
    val tx = listOf(
        mapOf("id" to "t1", "merchant" to "SWIGGY INSTAMART", "isDeleted" to false),
        mapOf("id" to "t2", "title" to "Swiggy Instamart Bangalore", "isDeleted" to false),
        mapOf("id" to "t3", "merchant" to "SWIGGY", "isDeleted" to false),
        mapOf("id" to "t4", "merchant" to "SWIGGY INSTAMART", "isDeleted" to true))
    run {
        val Rc = com.familyhub.app.money.Recategorize
        val rule = R.ruleData("SWIGGY", "Dining", 1L) + ("id" to "r1")
        val sub = mapOf("id" to "c2", "type" to "category", "title" to "Swiggy", "parent" to "Dining", "isDeleted" to false)
        val other = mapOf("id" to "c3", "type" to "category", "title" to "Fuel", "parent" to "None", "isDeleted" to false)
        val items2 = listOf(rule, sub, other)
        val ren = Rc.dependents(items2, "Dining", "Eating out", 5L)
        check("category rename: rule and subcategory follow", ren.size == 2 && ren.any { it.first["id"] == "r1" && it.second["category"] == "Eating out" } &&
            ren.any { it.first["id"] == "c2" && it.second["parent"] == "Eating out" })
        val del = Rc.dependents(items2, "dining", null, 5L)
        check("category delete-only: its rules turn off, subcategories become main", del.any { it.first["id"] == "r1" && it.second["disabled"] == true } &&
            del.any { it.first["id"] == "c2" && it.second["parent"] == "None" })
        check("category merge into its own subcategory never nests it in itself", Rc.dependents(items2, "Dining", "Swiggy", 5L).none { it.first["id"] == "c2" })
        check("category unchanged name: nothing to update", Rc.dependents(items2, "Dining", "Dining").isEmpty() && Rc.dependents(items2, "Unused", "X").isEmpty())
    }
    check("rules: reapply covers that merchant's live entries only", R.covered(on, tx).map { it["id"] } == listOf("t1", "t2"))
}

fun moneyChecks10() {
    // 2.2 budget rollover and spending pace.
    val B = com.familyhub.app.money.BudgetPace
    val day = 86_400_000L
    check("rollover: unspent part carries when on", B.carried(1_000_000, 700_000, true) == 300_000L)
    check("rollover: nothing carries when off", B.carried(1_000_000, 700_000, false) == 0L)
    check("rollover: overspending never carries", B.carried(1_000_000, 1_200_000, true) == 0L)
    check("rollover: no budget last month, nothing carries", B.carried(0, 0, true) == 0L)
    // A fixed 30-day month built from local calendar dates, so the result never depends on the machine's time zone
    // (epoch 0 is local midnight only in UTC, which made these checks pass on CI and fail elsewhere).
    fun localDay(d: Int, ms: Long = 0L): Long = java.util.Calendar.getInstance().apply { clear(); set(2026, java.util.Calendar.JUNE, d, 0, 0, 0); timeInMillis += ms }.timeInMillis
    val start = localDay(1); val end = localDay(31) - 1   // 1 to 30 June
    val p = B.pace(3_000_000, 0, 1_000_000, start, end, localDay(10, 5))   // day 10, ₹10,000 of ₹30,000
    check("pace: even share by day 10 is a third", p.expectedByNowPaise == 1_000_000L && p.daysLeft == 20)
    check("pace: on track at an even pace", p.status == com.familyhub.app.money.BudgetPace.Status.ON_TRACK && p.projectedPaise == 3_000_000L)
    check("pace: per-day allowance for the rest", p.perDayLeftPaise == 100_000L)
    val fast = B.pace(3_000_000, 0, 1_800_000, start, end, localDay(10))
    check("pace: spending fast is flagged before going over", fast.status == com.familyhub.app.money.BudgetPace.Status.FAST && fast.projectedPaise == 5_400_000L)
    check("pace: over budget", B.pace(3_000_000, 0, 3_100_000, start, end, localDay(21)).status == com.familyhub.app.money.BudgetPace.Status.OVER)
    check("pace: rollover raises the limit and shows what carried", B.pace(3_000_000, 300_000, 3_100_000, start, end, localDay(21)).let { it.status != com.familyhub.app.money.BudgetPace.Status.OVER && it.limitPaise == 3_300_000L && it.carriedPaise == 300_000L })
    check("pace: no projection on the first day", B.pace(3_000_000, 0, 500_000, start, end, localDay(1, 2 * 3_600_000L)).projectedPaise == null)
    check("pace: last day leaves the remainder for today", B.pace(3_000_000, 0, 2_900_000, start, end, end).let { it.daysLeft == 0 && it.perDayLeftPaise == 100_000L })
}

fun moneyChecks11() {
    // 2.2 salary tracking from the ledger.
    val M = com.familyhub.app.money.MoneyPlans
    fun at(y: Int, m: Int, d: Int) = java.util.Calendar.getInstance().apply { clear(); set(y, m, d, 10, 0) }.timeInMillis
    fun inc(id: String, amt: Double, t: Long, cat: String = "Salary", title: String = "ACME PVT LTD") =
        mapOf("id" to id, "type" to "INCOME", "amountInr" to amt, "dateMillis" to t, "category" to cat, "title" to title, "isDeleted" to false)
    val ledger = listOf(
        inc("s1", 85_000.0, at(2026, 8, 30)), inc("s2", 85_000.0, at(2026, 9, 31)), inc("s3", 92_500.50, at(2026, 10, 30)),
        inc("x", 500.0, at(2026, 10, 12), "Interest", "INT CREDIT"),
        inc("w", 1_200.0, at(2026, 10, 2), "Other", "NEFT SAL CR BONUS"),
        mapOf("id" to "d", "type" to "INCOME", "amountInr" to 99_999.0, "dateMillis" to at(2026, 10, 15), "category" to "Salary", "isDeleted" to true))
    val s = M.salary(ledger, at(2026, 11, 17))
    check("salary: interest is not salary, salary words count", !M.isSalary(ledger[3]) && M.isSalary(ledger[4]))
    check("salary: deleted entries are left out", s.months.sumOf { it.paise } == 26_370_050L)
    check("salary: change from last month in paise (raise plus a bonus credit)", s.changePaise == 750_050L + 120_000L)
    check("salary: usual day from recent months", s.usualDay == 30)
    check("salary: not late before the usual day", !s.lateThisMonth)
    val early = listOf(inc("e1", 50_000.0, at(2026, 8, 1)), inc("e2", 50_000.0, at(2026, 9, 1)), inc("e3", 50_000.0, at(2026, 10, 2)))
    check("salary: late when the usual day plus 3 days passed with nothing this month", M.salary(early, at(2026, 11, 10)).lateThisMonth)
    check("salary: not late within the 3 days' grace", !M.salary(early, at(2026, 11, 4)).lateThisMonth)
    check("salary: not late once this month's salary arrived", !M.salary(early + inc("e4", 50_000.0, at(2026, 11, 3)), at(2026, 11, 10)).lateThisMonth)
    check("salary: one month is not enough for a usual day", M.salary(listOf(ledger[0]), at(2026, 9, 5)).usualDay == null)
}

fun moneyChecks12() {
    // 2.2 net-worth history: one private snapshot per month, written only when it changed.
    val N = com.familyhub.app.money.NetWorthHistory
    fun at(y: Int, m: Int, d: Int) = java.util.Calendar.getInstance().apply { clear(); set(y, m, d, 12, 0) }.timeInMillis
    check("net worth: one id per calendar month", N.id(at(2026, 11, 1)) == "nw_202612" && N.id(at(2026, 11, 31)) == "nw_202612" && N.id(at(2027, 0, 1)) == "nw_202701")
    val dec = N.data(500_000.25, 120_000.0, at(2026, 11, 17)) + ("id" to "nw_202612")
    check("net worth: exact paise", dec["netPaise"] == 38_000_025L)
    val held = N.data(500_000.25, 120_000.0, at(2026, 11, 17), 10_000.25)
    check("net worth: pending credit changes snapshot and clears on relink", held["netPaise"] == 37_000_000L && N.needsWrite(dec, held) && N.needsWrite(held, dec))
    check("net worth: legacy snapshot defaults to no pending credit", !N.needsWrite(dec - "pendingCreditPaise", dec))
    check("net worth: unchanged figures are not written again", !N.needsWrite(dec, N.data(500_000.25, 120_000.0, at(2026, 11, 18))))
    check("net worth: changed figures update the month", N.needsWrite(dec, N.data(500_100.0, 120_000.0, at(2026, 11, 18))) && N.needsWrite(null, dec))
    val nov = N.data(450_000.0, 130_000.0, at(2026, 10, 30)) + ("id" to "nw_202611")
    val s = N.series(listOf(dec, nov, mapOf("type" to "goal")))
    check("net worth: series oldest first", s.map { it.month } == listOf(10, 11) && s[1].netPaise - s[0].netPaise == 6_000_025L)
}

fun moneyChecks13() {
    // 2.2 insurance claims on top of reimbursements.
    val M = com.familyhub.app.money.MoneyPlans
    val bill = mapOf("id" to "h1", "type" to "EXPENSE", "amountInr" to 48_250.75, "dateMillis" to 1_000L, "title" to "City Hospital", "isDeleted" to false)
    val claim = bill + M.insuranceClaim("private:pol1", "Star Health", " CLM-778 ", 5L) + ("refundAmount" to 30_000.0)
    val r = M.reimbursements(listOf(claim)).single()
    check("claim: linked to the policy, number trimmed, filed", r.isInsurance && r.policyKey == "private:pol1" && r.claimNumber == "CLM-778" && r.claimStatus == M.CLAIM_FILED && r.from == "Insurance: Star Health")
    check("claim: outstanding is the bill less money received, in paise", r.outstandingPaise == 1_825_075L)
    val rej = M.reimbursements(listOf(claim + ("claimStatus" to M.CLAIM_REJECTED))).single()
    check("claim: a rejected claim is not money still to come", rej.outstandingPaise == 0L && rej.settled && M.reimbursementTotals(listOf(rej)).outstandingPaise == 0L)
    check("claim: an unknown status is ignored", M.reimbursements(listOf(claim + ("claimStatus" to "Lost"))).single().claimStatus == "")
    check("claim: an ordinary reimbursement is not insurance", !M.reimbursements(listOf(bill + mapOf("reimbursable" to true))).single().isInsurance)
}


fun moneyChecks14() {
    val M = com.familyhub.app.money.MoneyPlans
    fun cal(y: Int, m: Int, d: Int) = java.util.Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis
    fun inc(id: String, title: String, amt: Double, t: Long, cat: String = "Salary") =
        mapOf<String, Any?>("id" to id, "type" to "INCOME", "title" to title, "amountInr" to amt, "dateMillis" to t, "category" to cat, "isDeleted" to false)
    // F1: a mid-month bonus tagged Salary must not move the usual salary day.
    val l = listOf(inc("a1", "ACME", 80_000.0, cal(2026, 9, 1)), inc("a2", "ACME", 80_000.0, cal(2026, 10, 1)), inc("a3", "ACME", 80_000.0, cal(2026, 11, 1)),
        inc("a4", "Bonus", 5_000.0, cal(2026, 10, 20)), inc("a5", "Bonus", 5_000.0, cal(2026, 11, 20)))
    val s = M.salary(l, cal(2026, 12, 10))
    check("F1: usual salary day stays 1 with a mid-month bonus, and a missing December salary is late on the 10th", s.usualDay == 1 && s.lateThisMonth, s)
    check("F1: month totals still include the bonus", s.months.first().paise == 85_000_00L, s.months.first())
    // F2: a repayment or advance mentioning salary is not pay.
    check("F2: 'Salary advance repaid to friend' is not salary", !M.isSalary(inc("r", "Salary advance repaid to friend", 500.0, cal(2026, 10, 3), "Others")))
    check("F2: a loan or refund wording is not salary", !M.isSalary(inc("r2", "Salary loan refund", 500.0, cal(2026, 10, 3), "Others")))
    check("F2: a plain salary credit still is", M.isSalary(inc("r3", "SALARY OCT", 50_000.0, cal(2026, 10, 1), "Others")))
    // F3: a 25-hour day at a clock change is still one calendar day.
    val saved = java.util.TimeZone.getDefault()
    try {
        java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("America/New_York"))
        val B = com.familyhub.app.money.BudgetPace
        val start = cal(2026, 11, 1); val end = cal(2026, 11, 30)
        val last = B.pace(100_000_00L, 0L, 50_000_00L, start, end, cal(2026, 11, 30))
        check("F3: on the last day of a month with a clock change, 0 days are left", last.daysLeft == 0, last)
        val second = B.pace(100_000_00L, 0L, 0L, start, end, cal(2026, 11, 2))
        check("F3: on 2 Nov (clock went back on the 1st) 28 days are left", second.daysLeft == 28, second)
    } finally { java.util.TimeZone.setDefault(saved) }
}
