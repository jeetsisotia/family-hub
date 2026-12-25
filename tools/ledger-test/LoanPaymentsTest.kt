import com.familyhub.app.money.EmiLink
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.LoanPayments

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean) { n++; if (ok) println("PASS $name") else { fails++; println("FAIL $name") } }
private fun date(y: Int, m: Int, d: Int): Long = java.util.Calendar.getInstance().apply { clear(); set(y, m - 1, d, 12, 0) }.timeInMillis

/** Loan repayments: one atomic record, principal is not consumption, interest and fees are, no double deduction, no double record. */
fun main() {
    val now = date(2026, 12, 19)
    val loan = mapOf<String, Any?>("id" to "L1", "type" to "loan", "title" to "Home", "principal" to 1_000_000.0, "interestRate" to 9.0, "tenureMonths" to 120.0, "startMillis" to date(2025, 1, 5))
    val acct = mapOf<String, Any?>("id" to "A1", "type" to "account", "title" to "HDFC", "openingBalance" to 1_000_000.0, "openingDateMillis" to date(2025, 1, 1))
    fun apply(r: Map<String, Any?>, ch: List<EmiLink.Change>): Map<String, Any?> = ch.firstOrNull { Ledger.id(it.rec) == Ledger.id(r) }?.let { r + it.fields } ?: r

    // split
    val part = LoanPayments.split("PREPAY", 20_000_000L, 80_000_000L, 0L)!!
    check("a part-prepayment is all principal", part.principal == 20_000_000L && part.interest == 0L && part.fee == 0L && part.expense == 0L)
    val close = LoanPayments.split("FORECLOSE", 80_500_000L, 80_000_000L, 100_000L)!!
    check("closing: the principal left is cleared; the fee stays a fee; the rest is NOT assumed to be interest, it is unallocated", close.principal == 80_000_000L && close.interest == 0L && close.fee == 100_000L && close.unallocated == 400_000L && close.total == 80_500_000L)
    check("a fee at or above the amount is refused", LoanPayments.split("PREPAY", 1000L, 5000L, 1000L) == null && LoanPayments.split("PREPAY", 1000L, 5000L, -1L) == null)
    check("over-paying a part-prepayment keeps the excess visible as unallocated, never as interest and never lost", LoanPayments.split("PREPAY", 900L, 500L, 0L)!!.let { it.principal == 500L && it.interest == 0L && it.unallocated == 400L && it.total == 900L })

    // record and spending
    val s = LoanPayments.split("PREPAY", 20_050_000L, 80_000_000L, 50_000L)!!
    val rec = LoanPayments.eventRecord(loan, "PREPAY", "TENURE", 20_050_000L, s, date(2026, 12, 10), "A1" to "HDFC", "u1", "Jeet", now)
    check("the record carries the full cash, the split and the event", rec["amountInr"] == 200_500.0 && rec["principalPaise"] == 20_000_000L - 0L && rec["feePaise"] == 50_000L && rec["loanEvent"] == "PREPAY")
    check("spending counts only interest and fees (the 500 fee), not the 2,00,000 principal", Ledger.spendAmount(rec) == 500.0 && Ledger.isSpend(rec))
    val legacy = mapOf<String, Any?>("type" to "EMI", "amountInr" to 20_660.0, "isPaid" to true)
    check("a record saved before the split counts in full: nothing is silently rewritten", Ledger.spendAmount(legacy) == 20_660.0)
    check("a principal larger than the payment can never make spending negative", Ledger.spendAmount(legacy + ("principalPaise" to 99_999_999L)) == 0.0)
    check("a non-EMI record ignores a principal field", Ledger.spendAmount(mapOf("type" to "EXPENSE", "amountInr" to 100.0, "principalPaise" to 5000L)) == 100.0)

    // account balance: full cash out, once
    val bal = Ledger.accountBalance(acct, listOf(rec + ("id" to "e1")), emptyList(), now)
    check("the account loses the full 2,00,500 once", bal.moneyOut == 200_500.0 && bal.balance == 799_500.0)
    check("no account chosen: the payment is saved without touching any account", LoanPayments.eventRecord(loan, "PREPAY", "TENURE", 20_050_000L, s, date(2026, 12, 10), null, "u1", "Jeet", now).let { !it.containsKey("accountId") })

    // LOAN-5: one id per operation, not per amount/day/account
    val op1 = LoanPayments.newOperationId(); val op2 = LoanPayments.newOperationId()
    check("every new operation gets its own id", op1 != op2 && op1.isNotBlank())
    check("a retry, double tap or offline replay of one operation keeps its id", LoanPayments.eventId("L1", "PREPAY", op1) == LoanPayments.eventId("L1", "PREPAY", op1))
    check("two genuine payments of the same amount, day and account get different record ids", LoanPayments.eventId("L1", "PREPAY", op1) != LoanPayments.eventId("L1", "PREPAY", op2))
    val r1 = LoanPayments.eventRecord(loan, "PREPAY", "TENURE", 20_050_000L, s, date(2026, 12, 10), "A1" to "HDFC", "u1", "Jeet", now, op1)
    val r2 = LoanPayments.eventRecord(loan, "PREPAY", "TENURE", 20_050_000L, s, date(2026, 12, 10), "A1" to "HDFC", "u1", "Jeet", now, op2)
    val saved = mapOf(LoanPayments.eventId("L1", "PREPAY", op1) to r1, LoanPayments.eventId("L1", "PREPAY", op2) to r2)
    check("both same-day identical payments survive as two records", saved.size == 2 && r1["operationId"] == op1 && r2["operationId"] == op2)
    val saved2 = HashMap(saved); saved2[LoanPayments.eventId("L1", "PREPAY", op1)] = r1
    check("saving the first one again (retry) leaves exactly two records", saved2.size == 2)
    check("an empty operation id is refused", runCatching { LoanPayments.eventId("L1", "PREPAY", "") }.isFailure)
    val twoSame = listOf(r1 + ("id" to "x1"), r2 + ("id" to "x2"))
    check("two identical payments take twice the cash and lower the loan twice", Ledger.accountBalance(acct, twoSame, emptyList(), now).moneyOut == 401_000.0 && Math.abs((Ledger.loanStatus(loan, emptyList(), now).outstandingPrincipal - Ledger.loanStatus(loan, twoSame, now).outstandingPrincipal) - 400_000.0) < 1.0)

    // validation
    check("a valid payment has no problem", LoanPayments.problem(loan, "PREPAY", 20_050_000L, s, date(2026, 12, 10), now, acct) == null)
    check("a future date is refused", LoanPayments.problem(loan, "PREPAY", 20_050_000L, s, date(2027, 1, 5), now, acct) != null)
    check("a date before the loan started is refused", LoanPayments.problem(loan, "PREPAY", 20_050_000L, s, date(2024, 1, 5), now, acct) != null)
    check("an account from the other space is refused", LoanPayments.problem(loan, "PREPAY", 20_050_000L, s, date(2026, 12, 10), now, acct + ("_private" to true)) != null)
    check("parts that do not add up are refused", LoanPayments.problem(loan, "PREPAY", 20_050_001L, s, date(2026, 12, 10), now, acct) != null)

    // loan status: the payment lowers the liability once
    val e = rec + mapOf("id" to "e1")
    val base = Ledger.loanStatus(loan, emptyList(), now); val after = Ledger.loanStatus(loan, listOf(e), now)
    check("the liability falls by the principal only (2,00,000), the fee does not reduce it", Math.abs((base.outstandingPrincipal - after.outstandingPrincipal) - 200_000.0) < 1.0)

    val nwBefore = Ledger.accountBalance(acct, emptyList(), emptyList(), now).balance - base.outstandingPrincipal
    val nwAfter = Ledger.accountBalance(acct, listOf(e), emptyList(), now).balance - after.outstandingPrincipal
    check("net worth falls only by the 500 charge: cash out 2,00,500 minus liability down 2,00,000", Math.abs((nwBefore - nwAfter) - 500.0) < 1.0)

    // bank debit linking: one outflow, one event
    val debit = mapOf<String, Any?>("id" to "d1", "type" to "EXPENSE", "title" to "NEFT HOME LOAN", "amountInr" to 200_500.0, "dateMillis" to date(2026, 12, 10), "isPaid" to true, "accountId" to "A1", "account" to "HDFC", "category" to "Other")
    val plan = LoanPayments.linkToBankDebit(e, debit, now)
    check("a matching bank debit can be linked", plan.ok && plan.changes.size == 2)
    val d2 = apply(debit, plan.changes); val e2 = apply(e, plan.changes)
    check("the debit becomes the payment with the split", d2["loanEvent"] == "PREPAY" && d2["principalPaise"] == 20_000_000L && Ledger.type(d2) == "EMI")
    check("the saved entry is merged and no longer touches the account", e2["mergedInto"] == "d1" && e2["accountId"] == "")
    val both = listOf(d2 + ("id" to "d1"), e2)
    check("after linking the account loses the money once, not twice", Ledger.accountBalance(acct, both, emptyList(), now).moneyOut == 200_500.0)
    check("after linking, spending counts once and only the fee", both.filter { Ledger.isSpend(it) && it["mergedInto"] == null }.sumOf { Ledger.spendAmount(it) } == 500.0)
    check("after linking, the loan sees one payment", Math.abs((base.outstandingPrincipal - Ledger.loanStatus(loan, both, now).outstandingPrincipal) - 200_000.0) < 1.0)
    check("undo restores both entries exactly", plan.changes.all { c -> c.undo.filterKeys { it != "updatedAt" }.all { (k, v) -> (c.rec[k]) == v } })
    check("a debit of another amount is refused", !LoanPayments.linkToBankDebit(e, debit + ("amountInr" to 100.0), now).ok)
    check("a debit already used is refused", !LoanPayments.linkToBankDebit(e, debit + ("mergedInto" to "x"), now).ok)
    check("an income entry is refused", !LoanPayments.linkToBankDebit(e, debit + ("type" to "INCOME"), now).ok)
    check("an ordinary EMI entry is not a prepayment link", !LoanPayments.linkToBankDebit(mapOf("id" to "x", "type" to "EMI"), debit, now).ok)

    // matching candidates and unlinking
    val other = debit + mapOf("id" to "d2", "amountInr" to 200_500.0, "dateMillis" to date(2026, 12, 12), "title" to "second debit")
    val wrongAmount = debit + mapOf("id" to "d3", "amountInr" to 200_501.0)
    val tooFar = debit + mapOf("id" to "d4", "dateMillis" to date(2026, 11, 1))
    val cands = LoanPayments.debitCandidates(e + ("dateMillis" to date(2026, 12, 10)), listOf(debit, other, wrongAmount, tooFar, e), 6)
    check("candidates: the same amount within a week, nearest first; other amounts, far dates and the payment itself are left out", cands.map { it["id"] } == listOf("d1", "d2"))
    check("a linked debit is recognised", LoanPayments.isLinkedDebit(d2) && !LoanPayments.isLinkedDebit(debit))
    val un = LoanPayments.unlinkBankDebit(d2, both, now)
    check("unlinking has a plan for the debit and the merged entry", un.ok && un.changes.size == 2)
    val d3 = apply(d2, un.changes); val e3 = apply(e2, un.changes)
    check("unlinking gives the bank debit back exactly (an ordinary expense again)", d3["loanEvent"] == null && d3["principalPaise"] == null && Ledger.type(d3) == "EXPENSE" && d3["loanLinkUndo"] == null)
    check("unlinking gives the entry back (counts, and touches its account again)", e3["mergedInto"] == null && e3["accountId"] == "A1" && e3["loanLinkMergedUndo"] == null)
    check("an unlinked debit that was never linked here has nothing to undo", !LoanPayments.unlinkBankDebit(debit, both, now).ok)

    // dues and display
    val dues = Ledger.dues(mapOf("items" to listOf(loan), "expenses" to listOf(e + ("dueDateMillis" to date(2026, 12, 10)))), date(2026, 12, 1), date(2026, 12, 31), now)
    check("a prepayment never appears as a scheduled EMI row in the calendar", dues.none { it.sourceId == "e1" || it.title.contains("prepayment") })
    val sm = LoanPayments.summary("L1", listOf(e, rec + mapOf("id" to "e3", "loanId" to "L1")), false)
    check("the summary shows cash out, principal, interest and fees apart", sm.cashOut == 40_100_000L)
    check("the summary expense is interest plus fees only", sm.expense == 100_000L && sm.principal == 40_000_000L && sm.fees == 100_000L)
    val inst = Ledger.loanStatus(loan, emptyList(), now).schedule.first()
    val isplit = LoanPayments.instalmentSplit(inst, Ledger.paise(inst.emi))!!
    check("a scheduled instalment paid in full splits into its principal and interest", isplit.principal == Ledger.paise(inst.principal) && isplit.total == Ledger.paise(inst.emi) && isplit.interest > 0 && isplit.fee == 0L)
    check("a charge above the EMI is unallocated until classified, never principal and never assumed to be a fee or interest", LoanPayments.instalmentSplit(inst, Ledger.paise(inst.emi) + 5_000L)!!.let { it.unallocated == 5_000L && it.fee == 0L && it.principal == isplit.principal && it.total == Ledger.paise(inst.emi) + 5_000L })
    check("a part payment is wholly unallocated: the lender's allocation is not guessed", LoanPayments.instalmentSplit(inst, Ledger.paise(inst.emi) / 2)!!.let { it.principal == 0L && it.interest == 0L && it.unallocated == Ledger.paise(inst.emi) / 2 })
    check("a rupee short still counts as paid in full", LoanPayments.instalmentSplit(inst, Ledger.paise(inst.emi) - 100L) != null)
    val f = LoanPayments.instalmentFields(loan, emptyList(), 1, Ledger.paise(inst.emi), now)
    val emiRec = mapOf<String, Any?>("id" to "i1", "type" to "EMI", "loanId" to "L1", "installmentNo" to 1.0, "amountInr" to inst.emi, "isPaid" to true, "dateMillis" to inst.dueMillis) + f
    check("a paid instalment counts only its interest as spending", Math.abs(Ledger.spendAmount(emiRec) - inst.interest) < 0.011)
    check("a paid instalment without a split counts in full, as before", Ledger.spendAmount(emiRec - "principalPaise") == inst.emi)
    check("the instalment is still paid on the schedule and the account loses the full EMI", Ledger.loanStatus(loan, listOf(emiRec), now).schedule.first().status == "PAID" && Ledger.accountBalance(acct, listOf(emiRec + ("accountId" to "A1")), emptyList(), now).moneyOut == inst.emi)
    val bank = mapOf<String, Any?>("id" to "b1", "type" to "EXPENSE", "title" to "ACH EMI", "amountInr" to inst.emi, "dateMillis" to inst.dueMillis, "isPaid" to true, "accountId" to "A1", "category" to "Other")
    val lp = EmiLink.link(loan, inst, bank, listOf(bank), now)
    check("linking a bank debit to an instalment records the split on the debit", lp.ok && lp.changes.first().fields["principalPaise"] == Ledger.paise(inst.principal))
    check("undoing the link removes the split again", lp.changes.first().undo["principalPaise"] == null)


    // distinct parts: penalty, foreclosure charge, refundable excess, unallocated
    val parts = LoanPayments.Parts(interest = 300_000L, fee = 10_000L, penalty = 20_000L, foreclosureCharge = 50_000L, excess = 120_000L)
    val sp3 = LoanPayments.split("FORECLOSE", 80_000_000L + 500_000L, 80_000_000L - 0L, parts)!!
    check("every stated part is kept apart and the principal is what is left", sp3.interest == 300_000L && sp3.fee == 10_000L && sp3.penalty == 20_000L && sp3.foreclosureCharge == 50_000L && sp3.excess == 120_000L && sp3.total == 80_500_000L)
    check("the 8,00,000 principal is cleared and nothing is unclassified when the statement accounts for everything", sp3.principal == 80_000_000L && sp3.unallocated == 0L)
    val rec3 = LoanPayments.eventRecord(loan, "FORECLOSE", "TENURE", 80_500_000L, sp3, date(2026, 12, 10), "A1" to "HDFC", "u", "J", now, "op")
    check("spending counts interest, fee, penalty and foreclosure charge (3,800) but not principal and not the refundable excess", Math.abs(Ledger.spendAmount(rec3) - 3_800.0) < 0.001)
    check("the refundable excess is neither spending nor a lower loan balance, but is tracked as due back (1,200)", Ledger.loanExcessPaise(rec3) == 120_000L && LoanPayments.excessDue(listOf(rec3 + ("id" to "x"))) == 120_000L)
    check("a refund received against the excess reduces what is still due back", LoanPayments.excessDue(listOf(rec3 + ("refundAmount" to 1000.0))) == 20_000L)
    check("a reversed or deleted payment has no excess due", LoanPayments.excessDue(listOf(rec3 + ("reversed" to true))) == 0L && LoanPayments.excessDue(listOf(rec3 + ("isDeleted" to true))) == 0L)
    check("the summary shows each kind apart", LoanPayments.summary("L1", listOf(rec3 + ("id" to "x")), false).let { it.penalties == 20_000L && it.foreclosureCharges == 50_000L && it.excess == 120_000L && it.interest == 300_000L && it.fees == 10_000L && it.expense == 380_000L })
    check("parts that leave nothing for the loan are refused", LoanPayments.split("PREPAY", 1000L, 5000L, LoanPayments.Parts(interest = 600L, fee = 400L)) == null)
    check("a negative part is refused", LoanPayments.split("PREPAY", 1000L, 5000L, LoanPayments.Parts(penalty = -1L)) == null)
    // edits keep the parts adding up to the cash that moved
    var cur: Map<String, Any?> = rec3
    for (newAmt in listOf(80_500_000L, 80_000_000L, 50_000L, 1L, 90_000_000L)) {
        cur = cur + LoanPayments.afterAmountEdit(cur, newAmt) + ("amountInr" to Ledger.rupees(newAmt))
        check("after editing the amount to $newAmt paise the parts still add up exactly", LoanPayments.splitOf(cur)!!.total == newAmt)
    }
    check("editing keeps the principal first and puts any extra into unallocated, never interest", LoanPayments.afterAmountEdit(rec3, 90_000_000L).let { (it["principalPaise"] as Long) == 80_000_000L && (it["unallocatedPaise"] as Long) == 9_500_000L && (it["interestPaise"] as Long) == 300_000L })
    check("a record with no split is left alone by an edit", LoanPayments.afterAmountEdit(legacy, 1000L).isEmpty())
    // several bank debits match: the person must choose
    val dA = mapOf<String, Any?>("id" to "da", "type" to "EXPENSE", "amountInr" to 200_500.0, "dateMillis" to date(2026, 12, 10), "isPaid" to true)
    val dB = dA + ("id" to "db")
    val amb = LoanPayments.debitCandidates(e + ("dateMillis" to date(2026, 12, 10)), listOf(dA, dB), 6)
    check("two matching debits are ambiguous: no automatic link", LoanPayments.ambiguous(amb) && amb.size == 2 && !LoanPayments.ambiguous(amb.take(1)))
    // retries and unlinking keep exact accounting: link, unlink, link again changes nothing twice
    val p1 = LoanPayments.linkToBankDebit(e, debit, now); val dd = apply(debit, p1.changes); val ee = apply(e, p1.changes)
    val p2 = LoanPayments.unlinkBankDebit(dd, listOf(dd, ee), now); val d4 = apply(dd, p2.changes); val e4 = apply(ee, p2.changes)
    val p3 = LoanPayments.linkToBankDebit(e4, d4, now); val d5 = apply(d4, p3.changes); val e5 = apply(e4, p3.changes)
    check("link, unlink and link again leaves exactly one outflow and one liability reduction", Ledger.accountBalance(acct, listOf(d5 + ("id" to "d1"), e5), emptyList(), now).moneyOut == 200_500.0 && e5["mergedInto"] == "d1")
    check("a debit already carrying a payment cannot be linked twice (retry or sync replay)", !LoanPayments.linkToBankDebit(e5, d5, now).ok)
    // partial instalment: nothing is guessed, spending is the whole payment as before
    val halfPaid = Ledger.paise(inst.emi) / 2
    val partRec = mapOf<String, Any?>("id" to "pp", "type" to "EMI", "loanId" to "L1", "installmentNo" to 1.0, "amountInr" to Ledger.rupees(halfPaid), "isPaid" to true, "dateMillis" to inst.dueMillis) + LoanPayments.instalmentFields(loan, emptyList(), 1, halfPaid, now)
    check("a part payment of an EMI carries an unallocated breakdown and counts in full until the lender's allocation is known", LoanPayments.splitOf(partRec)!!.unallocated == halfPaid && Math.abs(Ledger.spendAmount(partRec) - Ledger.rupees(halfPaid)) < 0.001)
    check("a part payment leaves the instalment part-paid, not paid", Ledger.loanStatus(loan, listOf(partRec), now).schedule.first().status == "PARTIAL")

    // EXCESS-1: a lender refund of a declared excess lowers the excess due, not spending as well.
    val xr = mapOf<String, Any?>("id" to "xr", "type" to "EMI", "amountInr" to 100_000.0, "principalPaise" to 7_000_000L, "interestPaise" to 0L, "excessPaise" to 3_000_000L, "dateMillis" to 1L)
    check("EXCESS-1: a refund of the whole excess clears it and spending stays 0", Ledger.loanExcessDuePaise(listOf(xr + ("refundAmount" to 30_000.0))) == 0L && Ledger.spendAmount(xr + ("refundAmount" to 30_000.0)) == 0.0)
    check("EXCESS-1: a part refund leaves the rest due and spending unchanged", Ledger.loanExcessDuePaise(listOf(xr + ("refundAmount" to 10_000.0))) == 2_000_000L && Ledger.spendAmount(xr + ("refundAmount" to 10_000.0)) == 0.0)
    val xi = xr + ("interestPaise" to 2_000_000L) + ("excessPaise" to 1_000_000L) + ("amountInr" to 100_000.0)
    check("EXCESS-1: only the refund above the excess lowers spending (spend 20,000 - 5,000)", Ledger.spendAmount(xi + ("refundAmount" to 15_000.0)) == 15_000.0 && Ledger.loanExcessDuePaise(listOf(xi + ("refundAmount" to 15_000.0))) == 0L)
    check("EXCESS-1: a refund on an ordinary expense still lowers spending as before", Ledger.spendAmount(mapOf("type" to "EXPENSE", "amountInr" to 100.0, "refundAmount" to 30.0)) == 70.0)

    // REV-1: a reversed payment is not posted: not spending, not in the account, and the loan reopens.
    check("REV-1: a reversed loan payment is not posted and not spending", !Ledger.isPosted(xi + ("reversed" to true)) && !Ledger.isSpend(xi + ("reversed" to true)) && Ledger.isPosted(xi + ("reversed" to false)))
    check("REV-1: restoring a reversed payment counts it again", Ledger.isSpend(xi + ("reversed" to false)))

    // EXCESS-1b: the actual loan-detail history and summary use the same excess-first arithmetic as net worth.
    val historyPayment = rec3 + ("id" to "history-payment")
    for ((refund, expectedDue, expectedSpend) in listOf(
        Triple(0.0, 120_000L, 380_000L), Triple(1_000.0, 20_000L, 380_000L),
        Triple(1_200.0, 0L, 380_000L), Triple(2_000.0, 0L, 300_000L)
    )) {
        val row = historyPayment + ("refundAmount" to refund)
        val rows = LoanPayments.history("L1", listOf(row), false)
        val totals = LoanPayments.summary("L1", rows, false)
        check("EXCESS-1b: refund $refund shows only remaining excess and net spending in detail", rows.size == 1 &&
            totals.excess == expectedDue && totals.netSpend == expectedSpend && totals.cashOut == 80_500_000L &&
            totals.principal == 80_000_000L && totals.expense == 380_000L &&
            totals.excess == Ledger.loanExcessDuePaise(rows) && totals.netSpend == Ledger.paise(Ledger.spendAmount(row)))
    }
    val reversedHistory = historyPayment + mapOf("reversed" to true, "refundAmount" to 1_000.0)
    val restoredHistory = reversedHistory + ("reversed" to false)
    val invalidHistory = listOf(
        historyPayment + ("id" to "merged") + ("mergedInto" to "bank"),
        historyPayment + ("id" to "deleted") + ("isDeleted" to true),
        historyPayment + ("id" to "wrong-space") + ("_private" to true),
        historyPayment + ("id" to "wrong-loan") + ("loanId" to "L2"),
        historyPayment + ("id" to "pending") + ("status" to "PENDING"),
        reversedHistory + ("id" to "failed-reversed") + ("status" to "FAILED"),
        reversedHistory + ("id" to "unpaid-reversed") + ("isPaid" to false),
        historyPayment + ("id" to "not-emi") + ("type" to "EXPENSE"),
        historyPayment + ("id" to "not-event") + ("loanEvent" to ""),
        historyPayment + ("id" to "")
    )
    val historyOnly = LoanPayments.history("L1", invalidHistory + reversedHistory, false)
    check("REV-1 detail: reversed formerly posted payment stays reachable; merged, deleted, foreign-scope, pending and malformed rows stay out", historyOnly == listOf(reversedHistory))
    check("REV-1 detail: visible reversed payment contributes nothing to the posted summary", LoanPayments.summary("L1", historyOnly, false).let { it.cashOut == 0L && it.principal == 0L && it.excess == 0L && it.netSpend == 0L })
    check("REV-1 detail: restoring resumes the same pending excess and spending", LoanPayments.summary("L1", LoanPayments.history("L1", listOf(restoredHistory), false), false).let { it.cashOut == 80_500_000L && it.excess == 20_000L && it.netSpend == 380_000L })
    check("REV-1 detail: private history stays private", LoanPayments.history("L1", listOf(historyPayment, historyPayment + ("_private" to true)), true).single()["_private"] == true)
    check("REV-1 detail: a blank loan route opens no history", LoanPayments.history("", listOf(historyPayment + ("loanId" to "")), false).isEmpty())
    val legacyHistory = historyPayment.filterKeys { it !in LoanPayments.PART_FIELDS } + ("id" to "legacy-history")
    check("EXCESS-1b: pre-split history has no invented parts; its spending matches Ledger", LoanPayments.summary("L1", LoanPayments.history("L1", listOf(legacyHistory), false), false).let { it.excess == 0L && it.principal == 0L && it.netSpend == Ledger.paise(Ledger.spendAmount(legacyHistory)) })

    // EXCESS-1c: detached lender credits retain the cash posting and require explicit allocation.
    val lenderPayment = historyPayment + mapOf("accountId" to "A1", "refundAmount" to 0.0)
    for (refund in listOf(1000.0, 1200.0, 2000.0)) {
        val credit = mapOf<String, Any?>("id" to "credit", "type" to "INCOME", "amountInr" to refund, "isPaid" to true, "accountId" to "A1", "dateMillis" to now)
        val link = Ledger.refundChange(lenderPayment, credit, false)!!
        val paid = lenderPayment + link.purchase; val linked = credit + link.credit
        val undo = Ledger.refundChange(paid, linked, true)!!
        val restored = paid + undo.purchase; val pending = linked + undo.credit
        check("EXCESS-1c: $refund retained as bank cash, not income/spending refund", pending["pendingLoanCredit"] == true && !Ledger.isIncome(pending) && !Ledger.isRefund(pending) && Ledger.pendingLoanCreditPaise(pending) == Ledger.paise(refund) && Ledger.accountBalance(acct, listOf(restored, pending), emptyList(), now).balance == Ledger.accountBalance(acct, listOf(paid, linked), emptyList(), now).balance)
        check("EXCESS-1c: $refund relinks exactly once and refuses reversed/foreign payment", Ledger.hasRefundLink(pending) && !Ledger.canChangePostingStatus(pending) && Ledger.refundChange(restored, pending, true) == null && runCatching { Ledger.refundChange(restored + ("reversed" to true), pending, false) }.isFailure && runCatching { Ledger.refundChange(restored, pending + ("_private" to true), false) }.isFailure && Ledger.refundChange(restored, pending, false) == link)
        // QA 370-2: a credit linked by mistake can become ordinary income again, in one write that the entry's lock still guards.
        val released = pending + Ledger.releaseLoanCredit(pending)
        check("EXCESS-1c: $refund released credit is plain income once and fully editable", Ledger.isIncome(released) && !Ledger.isRefund(released) && Ledger.pendingLoanCreditPaise(released) == 0L && !Ledger.hasRefundLink(released) && Ledger.canChangePostingStatus(released))
        check("EXCESS-1c: only a waiting credit can be released", listOf(credit, linked, released, pending + ("isDeleted" to true)).all { runCatching { Ledger.releaseLoanCredit(it) }.isFailure })
        check("EXCESS-1c: malformed old flags cannot misclassify held credit", !Ledger.isIncome(pending + ("notExpense" to false)) && !Ledger.isRefund(pending + ("isRefund" to true)))
    }
    // QA 370-1: the link locks amounts and the relationship, never the account, card, date or category.
    val refunded = mapOf<String, Any?>("id" to "r", "type" to "EXPENSE", "amountInr" to 900.0, "refundAmount" to 100.0)
    for (row in listOf(refunded, mapOf("id" to "c", "refundOf" to "r"), mapOf("id" to "p", "pendingLoanCredit" to true))) {
        check("refund lock leaves account, card, date and category editable for ${row["id"]}", Ledger.refundLockReason(row, setOf("accountId", "account", "cardId", "card", "dateMillis", "category", "updatedAt")) == null)
        for (key in listOf("amountInr", "isDeleted", "type", "isPaid", "refundOf", "pendingLoanCredit", "mergedInto", "principalPaise", "excessPaise", "reversed"))
            check("refund lock holds $key for ${row["id"]}", Ledger.refundLockReason(row, setOf("category", key)) != null)
        check("refund lock holds a whole replacement for ${row["id"]}", Ledger.refundLockReason(row, null) != null)
    }
    check("a reversal says how to proceed", Ledger.refundLockReason(refunded, setOf("reversed"))!!.contains("unlink it first"))
    check("an entry without a refund is never locked", Ledger.refundLockReason(refunded - "refundAmount", null) == null)
    check("principal correction is not inferred from lender credit", runCatching { Ledger.refundChange(lenderPayment, mapOf("id" to "too-large", "type" to "INCOME", "amountInr" to 5001.0), false) }.isFailure)

    // EDIT-1b persisted-state guard: stale forms must never overwrite a new link or resurrect a deleted expense.
    val opened = mapOf<String, Any?>("id" to "fresh", "type" to "EXPENSE", "amountInr" to 1000.0, "dateMillis" to now, "updatedAt" to 1L)
    check("same current expense passes the fresh guard", runCatching { LoanPayments.requireFreshExpense(opened, opened.toMap()) }.isSuccess)
    check("family marker absence vs false is equivalent", runCatching { LoanPayments.requireFreshExpense(opened + ("_private" to false), opened) }.isSuccess)
    check("private record has its own identity", runCatching { LoanPayments.requireFreshExpense(opened + ("_private" to true), opened) }.isFailure)
    for (changed in listOf(
        mapOf("id" to "other"), mapOf("isDeleted" to true), mapOf("amountInr" to 500.0), mapOf("updatedAt" to 2L),
        mapOf("refundAmount" to 100.0), mapOf("refundOf" to "ref"), mapOf("pendingLoanCredit" to true),
        mapOf("type" to "EMI", "loanId" to "L1", "principalPaise" to 100_000L), mapOf("importedRenewal" to true),
        mapOf("reversed" to true), mapOf("title" to "Changed while open"), mapOf("unknownFutureField" to 1L)
    )) {
        check("fresh guard refuses stale ${changed.keys.joinToString()}", runCatching { LoanPayments.requireFreshExpense(opened, opened + changed) }.isFailure)
    }
    val del = LoanPayments::requireSameToDelete
    for (k in listOf("title", "notes", "category", "tags", "updatedAt", "updatedByUid", "updatedByName"))
        check("a changed $k does not block a delete", runCatching { del(opened, opened + (k to "other")) }.isSuccess)
    for (changed in listOf(mapOf("amountInr" to 999.0), mapOf("dateMillis" to 5L), mapOf("type" to "INCOME"), mapOf("accountId" to "other"),
        mapOf("loanId" to "other"), mapOf("cardId" to "other"), mapOf("isPaid" to "changed"), mapOf("isDeleted" to true), mapOf("id" to "other"), mapOf("_private" to true), mapOf("newField" to 1L)))
        check("a delete is refused when ${changed.keys.first()} changed",
            runCatching { del(opened, opened + changed) }.exceptionOrNull() is LoanPayments.ChangedMeanwhile)
    // One open sheet, several changes: each write starts from the copy the sheet had before the first one arrived back.
    val cat = mapOf("category" to "Food", "categoryConfirmed" to true, "updatedAt" to 9L)
    val notExpense = mapOf("notExpense" to true)
    val paidFrom = mapOf("account" to "HDFC", "accountId" to "A1", "card" to "None", "cardId" to "", "updatedAt" to 9L)
    val taps = mapOf("category" to cat, "not an expense" to notExpense, "paid from" to paidFrom, "paid" to mapOf("isPaid" to true))
    for ((first, a) in taps) {
        for ((second, b) in taps) if (first != second)
            check("$first, then $second in one sheet", runCatching { LoanPayments.requireFreshFields(opened, opened + a, b.keys) }.isSuccess)
        check("$first changed elsewhere to another value refuses the same change", runCatching { LoanPayments.requireFreshFields(opened, opened + a, a.keys) }.isFailure)
    }
    check("category, then delete in one sheet", runCatching { del(opened, opened + cat) }.isSuccess)
    for (changed in listOf(mapOf("amountInr" to 999.0), mapOf("dateMillis" to 5L), mapOf("type" to "INCOME"), mapOf("loanId" to "L"), mapOf("refundOf" to "r"),
        mapOf("pendingLoanCredit" to true), mapOf("isDeleted" to true), mapOf("reversed" to true), mapOf("newField" to 1L)))
        check("a one-tap change is refused when ${changed.keys.first()} changed", runCatching { LoanPayments.requireFreshFields(opened, opened + changed, cat.keys) }.isFailure)
    val stored = mapOf<String, Any?>("category" to "Food", "amountInr" to 100L, "updatedAt" to 9L)
    check("a slow save that arrived is recognised", LoanPayments.alreadySaved(stored, mapOf("category" to "Food", "amountInr" to 100.0), setOf("fxRate")))
    check("a different value is not taken as saved", !LoanPayments.alreadySaved(stored, mapOf("category" to "Rent"), emptySet()) && !LoanPayments.alreadySaved(stored, mapOf("amountInr" to 100.5), emptySet()))
    check("a missing or not yet removed field is not taken as saved", !LoanPayments.alreadySaved(stored, mapOf("note" to null), emptySet()) && !LoanPayments.alreadySaved(stored, mapOf("category" to "Food"), setOf("updatedAt")))
    check("nothing known is not taken as saved", !LoanPayments.alreadySaved(emptyMap(), mapOf("a" to 1), emptySet()) && !LoanPayments.alreadySaved(stored, emptyMap(), emptySet()))
    check("an edit is still refused when only the title changed", runCatching { LoanPayments.requireFreshExpense(opened, opened + ("title" to "other")) }.isFailure)
    check("marking deleted is recognised", LoanPayments.onlyMarksDeleted(mapOf("isDeleted" to true, "deletedAt" to 1L, "deletedByUid" to "u")))
    check("a restore or a mixed edit is not a delete", !LoanPayments.onlyMarksDeleted(mapOf("isDeleted" to false)) &&
        !LoanPayments.onlyMarksDeleted(mapOf("isDeleted" to true, "amountInr" to 1.0)))
    check("path-only input is not a fresh opened expense", runCatching { LoanPayments.requireFreshExpense(mapOf("id" to "fresh"), opened) }.isFailure)
    check("a new entry saved under its reserved id is not treated as an edit", LoanPayments.isReservedId(mapOf("id" to "n", "_private" to true)))
    check("an opened expense is treated as an edit", !LoanPayments.isReservedId(opened))
    check("unlinked deletion is allowed", runCatching { LoanPayments.requireUnlinkedDelete(opened) }.isSuccess)
    for (linked in listOf(mapOf("refundAmount" to 100.0), mapOf("pendingLoanCredit" to true), mapOf("refundOf" to "p"), mapOf("refundAppliedPaise" to 100L), mapOf("importedRenewal" to true), mapOf("mergedInto" to "debit"), mapOf("loanLinkUndo" to emptyMap<String, Any?>()), mapOf("loanLinkMergedUndo" to emptyMap<String, Any?>()), mapOf("emiLinkUndo" to emptyMap<String, Any?>()), mapOf("emiLinkedAt" to now))) {
        check("generic delete holds linked ${linked.keys.joinToString()}", runCatching { LoanPayments.requireUnlinkedDelete(opened + linked) }.isFailure)
    }

    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILURES: $fails")
    if (fails > 0) System.exit(1)
}
