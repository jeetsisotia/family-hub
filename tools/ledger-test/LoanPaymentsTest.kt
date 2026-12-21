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

    check("stable operation replay leaves a later reversal intact", LoanPayments.sameOperation(r1 + ("reversed" to true), r1))
    check("conflicting payment id cannot change the split or operation", !LoanPayments.sameOperation(r1, r2) && !LoanPayments.sameOperation(r1, r1 + ("principalPaise" to 1L)))
    val opened = r1 + ("id" to "payment")
    check("split edit emits metadata only", LoanPayments.editPatch(opened, opened, opened + ("title" to "New"), false) == mapOf("title" to "New"))
    val staleDebit = mapOf<String, Any?>("id" to "payment", "type" to "EXPENSE", "amountInr" to r1["amountInr"])
    check("ordinary debit allocated during edit cannot overwrite split", runCatching { LoanPayments.editPatch(staleDebit, opened, staleDebit, false) }.isFailure)
    for (delta in listOf(mapOf("id" to "other"), mapOf("_private" to true), mapOf("refundAmount" to 20.0),
        mapOf("reversed" to true), mapOf("isDeleted" to true), mapOf("accountId" to "other"), mapOf("principalPaise" to 1L))) {
        check("stale plan refused for ${delta.keys}", runCatching { LoanPayments.requireFresh(opened, opened + delta) }.isFailure)
    }

    for (attachment in listOf(mapOf("loanLinkUndo" to emptyMap<String, Any?>()), mapOf("emiLinkUndo" to emptyMap<String, Any?>()),
        mapOf("loanLinkMergedUndo" to emptyMap<String, Any?>()), mapOf("pendingLoanCredit" to true), mapOf("mergedInto" to "d"),
        mapOf("principalPaise" to 100L), mapOf("refundOf" to "p"), mapOf("refundAmount" to 10.0))) {
        val allocated = staleDebit + attachment
        check("stale delete rejected for ${attachment.keys}", runCatching { LoanPayments.requireFresh(staleDebit, allocated) }.isFailure)
        check("fresh delete and amount changes refused for ${attachment.keys}", listOf(emptySet(), setOf("isDeleted"), setOf("amountInr")).all {
            runCatching { LoanPayments.requireMutable(allocated, it) }.isFailure
        })
        check("category metadata allowed for ${attachment.keys}", runCatching { LoanPayments.requireMutable(allocated, setOf("category", "updatedAt")) }.isSuccess)
    }
    check("ordinary delete allowed", runCatching { LoanPayments.requireMutable(staleDebit, setOf("isDeleted")) }.isSuccess)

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

    // Independent review (PR #288): correcting an unlinked bookkeeping entry must reverse all ledgers, not the loan alone.
    val reverse = LoanPayments.reversalChange(e, true, now)
    val reversed = e + reverse
    check("reversal removes the debit and spending, keeping a saved history row", Ledger.live(reversed) && !Ledger.isPosted(reversed) &&
        !Ledger.isSpend(reversed) && Ledger.accountBalance(acct, listOf(reversed), emptyList(), now).balance ==
        Ledger.accountBalance(acct, emptyList(), emptyList(), now).balance)
    check("reversal restores the liability before the payment", Ledger.loanStatus(loan, listOf(reversed), now).outstandingPrincipal == base.outstandingPrincipal)
    check("retrying the same reversal is a no-op", LoanPayments.reversalChange(reversed, true, now).isEmpty())
    check("Build 368 posting predicate excludes the reversed debit", !Ledger.isPaidDue(reversed) && reversed["status"] == "VOID")
    val withStatus = e + ("status" to "POSTED")
    val voided = withStatus + LoanPayments.reversalChange(withStatus, true, now)
    check("restore returns the original posting status", LoanPayments.reversalChange(voided, false, now)["status"] == "POSTED")
    check("legacy reversed record without VOID remains restorable", LoanPayments.reversalChange(e + ("reversed" to true), false, now)["reversed"] == false)
    for (originalStatus in listOf(null, "", "POSTED")) {
        val oldReversed = e + mapOf("reversed" to true, "status" to originalStatus, "reversedAtMillis" to now - 100L)
        val repair = LoanPayments.reversalChange(oldReversed, true, now)
        check("known legacy reversal normalizes exactly (prior=$originalStatus)",
            repair == mapOf("status" to "VOID", "statusBeforeReversal" to originalStatus, "updatedAt" to now))
        val normalized = oldReversed + repair
        check("both readers now exclude cash, and history timestamp survives", Ledger.isPaidDue(oldReversed) &&
            !Ledger.isPosted(oldReversed) && !Ledger.isPaidDue(normalized) && !Ledger.isPosted(normalized) &&
            normalized["reversedAtMillis"] == now - 100L &&
            Ledger.accountBalance(acct, listOf(oldReversed), emptyList(), now) == Ledger.accountBalance(acct, listOf(normalized), emptyList(), now) &&
            LoanPayments.reversalChange(normalized, true, now).isEmpty())
        val repairedRestore = normalized + LoanPayments.reversalChange(normalized, false, now)
        val directRestore = oldReversed + LoanPayments.reversalChange(oldReversed, false, now)
        check("restoration retains proven original status and counts once in both readers", listOf(repairedRestore, directRestore).all {
            it["status"] == originalStatus && Ledger.isPaidDue(it) && Ledger.isPosted(it) &&
                Ledger.accountBalance(acct, listOf(it), emptyList(), now) == Ledger.accountBalance(acct, listOf(e), emptyList(), now)
        })
    }
    val legacyReversed = e + mapOf("reversed" to true, "status" to "POSTED")
    for (unsafe in listOf(mapOf("status" to "VOID"), mapOf("status" to "UNKNOWN"), mapOf("isPaid" to false),
        mapOf("isPaid" to "true"), mapOf("statusBeforeReversal" to "POSTED"),
        mapOf("excessPaise" to 1L), mapOf("excessPaise" to "0"), mapOf("excessPaise" to 0.0), mapOf("pendingLoanCredit" to true),
        mapOf("pendingLoanCredit" to "false"), mapOf("refundOf" to "other"), mapOf("refundAppliedPaise" to 1L),
        mapOf("refundCreditId" to "c"), mapOf("refundCreditId" to " "), mapOf("refundCreditId" to 0),
        mapOf("refundAmount" to 1.0), mapOf("isRefund" to true), mapOf("loanLinkUndo" to emptyMap<String, Any?>()),
        mapOf("emiLinkUndo" to emptyMap<String, Any?>()), mapOf("mergedInto" to "other"))) {
        check("legacy repair and restore refuse unsafe state $unsafe", listOf(true, false).all {
            runCatching { LoanPayments.reversalChange(legacyReversed + unsafe, it, now) }.isFailure
        })
    }
    for (clearCreditId in listOf(null, "")) {
        val clearRefund = legacyReversed + ("refundCreditId" to clearCreditId)
        check("legacy repair accepts exactly empty or null refund credit id",
            LoanPayments.reversalChange(clearRefund, true, now)["status"] == "VOID" &&
            LoanPayments.reversalChange(clearRefund, false, now)["reversed"] == false)
    }
    check("new reversal and canonical restore refuse nonempty credit id",
        runCatching { LoanPayments.reversalChange(e + ("refundCreditId" to "c"), true, now) }.isFailure &&
        runCatching { LoanPayments.reversalChange(reversed + ("refundCreditId" to "c"), false, now) }.isFailure)
    val restored = reversed + LoanPayments.reversalChange(reversed, false, now)
    check("restoring the reversed payment restores cash, spending and loan exactly once", Ledger.isSpend(restored) &&
        Ledger.accountBalance(acct, listOf(restored), emptyList(), now) == Ledger.accountBalance(acct, listOf(e), emptyList(), now) &&
        Ledger.loanStatus(loan, listOf(restored), now).outstandingPrincipal == after.outstandingPrincipal)
    check("reversal refuses a refund-linked payment or imported matched bank debit",
        runCatching { LoanPayments.reversalChange(e + ("refundAmount" to 1.0), true, now) }.isFailure &&
        runCatching { LoanPayments.reversalChange(e + ("loanLinkUndo" to emptyMap<String, Any?>()), true, now) }.isFailure)

    // bank debit linking: one outflow, one event
    val debit = mapOf<String, Any?>("id" to "d1", "type" to "EXPENSE", "title" to "NEFT HOME LOAN", "amountInr" to 200_500.0, "dateMillis" to date(2026, 12, 10), "isPaid" to true, "accountId" to "A1", "account" to "HDFC", "category" to "Other")
    for (used in listOf(debit + ("emiLinkUndo" to emptyMap<String, Any?>()), debit + ("importedRenewal" to true),
        debit + ("loanLinkSourceId" to "other"), debit + ("type" to "BILL"))) {
        check("ineligible debit hidden and refused", LoanPayments.debitCandidates(e, listOf(used)).isEmpty() &&
            !LoanPayments.linkToBankDebit(e, used, now).ok)
    }
    val plan = LoanPayments.linkToBankDebit(e, debit, now)
    check("a matching bank debit can be linked", plan.ok && plan.changes.size == 2)
    check("a reversed event cannot be linked or suggested for matching", !LoanPayments.linkToBankDebit(reversed, debit, now).ok &&
        LoanPayments.debitCandidates(reversed, listOf(debit)).isEmpty())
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
    check("linked debit points back to the saved payment", d2["loanLinkSourceId"] == "e1")
    check("an unrelated merged payment cannot stand in for the source",
        !LoanPayments.unlinkBankDebit(d2, listOf(d2, e2 + ("id" to "another")), now).ok)
    check("legacy links without a reciprocal id require review",
        !LoanPayments.unlinkBankDebit(d2 - "loanLinkSourceId", both, now).ok)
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
    check("a rupee short still counts as paid in full", LoanPayments.instalmentSplit(inst, Ledger.paise(inst.emi) - 100L)?.let { it.principal > 0L && it.unallocated == 0L && it.total == Ledger.paise(inst.emi) - 100L } == true)
    val f = LoanPayments.instalmentFields(loan, emptyList(), 1, Ledger.paise(inst.emi), now)
    val emiRec = mapOf<String, Any?>("id" to "i1", "type" to "EMI", "loanId" to "L1", "installmentNo" to 1.0, "amountInr" to inst.emi, "isPaid" to true, "dateMillis" to inst.dueMillis) + f
    check("a paid instalment counts only its interest as spending", Math.abs(Ledger.spendAmount(emiRec) - inst.interest) < 0.011)
    check("a paid instalment without a split counts in full, as before", Ledger.spendAmount(emiRec - "principalPaise") == inst.emi)
    check("the instalment is still paid on the schedule and the account loses the full EMI", Ledger.loanStatus(loan, listOf(emiRec), now).schedule.first().status == "PAID" && Ledger.accountBalance(acct, listOf(emiRec + ("accountId" to "A1")), emptyList(), now).moneyOut == inst.emi)
    val bank = mapOf<String, Any?>("id" to "b1", "type" to "EXPENSE", "title" to "ACH EMI", "amountInr" to inst.emi, "dateMillis" to inst.dueMillis, "isPaid" to true, "accountId" to "A1", "category" to "Other")
    val lp = EmiLink.link(loan, inst, bank, listOf(bank), now)
    check("linking a bank debit to an instalment records the split on the debit", lp.ok && lp.changes.first().fields["principalPaise"] == Ledger.paise(inst.principal))
    check("undoing the link removes the split again", lp.changes.first().undo["principalPaise"] == null)


    for (amount in listOf(inst.emi / 2, inst.emi + 250.0)) {
        val paid = bank + ("amountInr" to amount)
        val match = EmiLink.link(loan, inst, paid, listOf(paid), now)
        val saved = paid + match.changes.single().fields
        val breakdown = LoanPayments.splitOf(saved)
        check("matched partial or excess EMI retains every unallocated paisa", breakdown != null &&
            breakdown.total == Ledger.paise(amount) && breakdown.unallocated ==
                (if (amount < inst.emi) Ledger.paise(amount) else 25_000L))
        val undoMatch = EmiLink.unlink(saved, listOf(saved), now)
        check("unlink removes the temporary allocation", undoMatch.ok &&
            LoanPayments.PART_FIELDS.all { undoMatch.changes.single().fields.containsKey(it) && undoMatch.changes.single().fields[it] == null })
    }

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
    // EXCESS-1: a lender credit repays declared excess before reducing consumption.
    val excessPayment = mapOf<String, Any?>("id" to "excess", "type" to "EMI", "amountInr" to 100000.0,
        "principalPaise" to 7_000_000L, "interestPaise" to 500_000L, "excessPaise" to 2_500_000L,
        "isPaid" to true, "accountId" to "A1", "dateMillis" to now)
    val credit1 = mapOf<String, Any?>("id" to "credit1", "type" to "INCOME", "amountInr" to 10000.0, "accountId" to "A1", "isPaid" to true, "dateMillis" to now)
    // Previously persisted fixtures remain readable, but don't create new
    // incompatible allocations while Build 368 readers are still active.
    val afterFirst = excessPayment + ("refundAmount" to 10000.0)
    val linkedCredit = credit1 + mapOf("refundOf" to "excess", "refundAppliedPaise" to 1_000_000L,
        "isRefund" to true, "pendingLoanCredit" to false, "notExpense" to true)
    check("released reader overstates spending for declared excess", maxOf(0L,
        Ledger.paiseOf(afterFirst) - Ledger.loanPrincipalPaise(afterFirst) - 1_000_000L) == 2_000_000L &&
        Ledger.paise(Ledger.spendAmount(afterFirst)) == 500_000L)
    check("new excess allocation held", runCatching { Ledger.refundChange(excessPayment, credit1, false) }.isFailure)
    check("returning 10,000 excess leaves spending at 5,000", Ledger.spendAmount(afterFirst) == 5000.0)
    check("only 15,000 excess remains due", Ledger.loanExcessDuePaise(listOf(afterFirst)) == 1_500_000L)
    check("the receiving account gains the credit once", Ledger.accountBalance(acct, listOf(afterFirst, linkedCredit), emptyList(), now).balance == 910000.0)
    check("refunding the same credit again is a no-op", Ledger.refundChange(afterFirst, linkedCredit, false) == null)
    check("unlink cannot create an incompatible pending refund", runCatching { Ledger.refundChange(afterFirst, linkedCredit, true) }.isFailure)
    val pending = linkedCredit + mapOf("refundOf" to "", "refundAppliedPaise" to null,
        "isRefund" to false, "pendingLoanCredit" to true, "notExpense" to true)
    val refundRestored = afterFirst + ("refundAmount" to 0.0)
    val rowsPending = listOf(refundRestored, pending)
    check("pending credit stays in bank", Ledger.accountBalance(acct, rowsPending, emptyList(), now).balance == 910000.0)
    check("pending credit is neither spending relief nor income", !Ledger.isIncome(pending) && !Ledger.isRefund(pending) && Ledger.totals(rowsPending, now - 1, now + 1).spent == 500_000L)
    check("pending credit held against refundRestored receivable", Ledger.loanExcessDuePaise(rowsPending) - Ledger.pendingLoanCreditPaise(pending) == 1_500_000L)
    check("pending credit protected, retry safe", Ledger.hasRefundLink(pending) && !Ledger.canChangePostingStatus(pending) && Ledger.refundChange(refundRestored, pending, true) == null)
    check("unposted or deleted credit has no offset", listOf(mapOf("isPaid" to false), mapOf("isDeleted" to true)).all { Ledger.pendingLoanCreditPaise(pending + it) == 0L })
    check("cannot allocate to reversed payment", runCatching { Ledger.refundChange(refundRestored + ("reversed" to true), pending, false) }.isFailure)
    check("relink and mixed refund held without rewriting prior allocations",
        runCatching { Ledger.refundChange(refundRestored, pending, false) }.isFailure &&
        runCatching { Ledger.refundChange(afterFirst, credit1 + mapOf("id" to "credit2", "amountInr" to 17000.0), false) }.isFailure)
    val afterSecond = afterFirst + ("refundAmount" to 27000.0)
    check("loan detail shows only remaining excess and actual net spending after a mixed receipt",
        LoanPayments.summary("L1", listOf(afterFirst + ("loanId" to "L1")), false).let { it.excess == 1_500_000L && it.expense == 500_000L } &&
        LoanPayments.summary("L1", listOf(afterSecond + ("loanId" to "L1")), false).let { it.excess == 0L && it.expense == 300_000L })
    check("mixed credit clears excess then reduces expense by 2,000", Ledger.loanExcessDuePaise(listOf(afterSecond)) == 0L && Ledger.spendAmount(afterSecond) == 3000.0)
    check("only 3,000 refundable cash remains; not principal", Ledger.refundableRemainingPaise(afterSecond) == 300_000L)
    check("excessive refund is refused", runCatching { Ledger.refundChange(afterSecond, credit1 + ("id" to "third"), false) }.isFailure)
    val undone = afterSecond + ("refundAmount" to 17000.0)
    check("unlinking one credit recomputes excess and spending without drift", Ledger.loanExcessDuePaise(listOf(undone)) == 800_000L && Ledger.spendAmount(undone) == 5000.0)
    val zeroExpense = excessPayment + mapOf("interestPaise" to 0L, "excessPaise" to 3_000_000L)
    check("zero spending still has 30,000 available to refund", Ledger.spendAmount(zeroExpense) == 0.0 && Ledger.refundableRemainingPaise(zeroExpense) == 3_000_000L)
    check("already cleared zero-spending excess still reads correctly", Ledger.loanExcessDuePaise(listOf(zeroExpense + ("refundAmount" to 30000.0))) == 0L)
    val ordinary = excessPayment + mapOf("excessPaise" to 0L, "refundAmount" to 0.0)
    check("ordinary zero-excess lender refund still works", Ledger.refundChange(ordinary, credit1, false)?.purchase == mapOf("refundAmount" to 10000.0))
    for (unsafe in listOf(mapOf("excessPaise" to "0"), mapOf("excessPaise" to 0.0), mapOf("excessPaise" to -1L), mapOf("pendingLoanCredit" to "false"), mapOf("pendingLoanCredit" to true))) {
        check("malformed or unsupported excess/pending marker on either side held $unsafe",
            runCatching { Ledger.refundChange(ordinary + unsafe, credit1, false) }.isFailure &&
            runCatching { Ledger.refundChange(ordinary, credit1 + unsafe, false) }.isFailure)
    }
    check("cross-space and reversed loan payment refunds rejected", runCatching { Ledger.refundChange(excessPayment, credit1 + ("_private" to true), false) }.isFailure && runCatching { Ledger.refundChange(excessPayment + ("reversed" to true), credit1, false) }.isFailure)
    check("EDIT-1: ordinary editor preserves the original amount of a split loan payment", LoanPayments.amountEditAllowed(excessPayment, 10_000_000L) && !LoanPayments.amountEditAllowed(excessPayment, 8_000_000L) && LoanPayments.amountEditAllowed(legacy, 8_000_000L))
    check("ordinary editor cannot change the transaction type, date, lender parts, account or privacy space",
        listOf(mapOf("type" to "EXPENSE"), mapOf("dateMillis" to now + 1L), mapOf("principalPaise" to 1L),
            mapOf("accountId" to "A2")).all { !LoanPayments.allocationEditAllowed(excessPayment, it, false) } &&
        !LoanPayments.allocationEditAllowed(excessPayment, emptyMap(), true))
    check("ordinary editor may update labels while preserving the allocation", LoanPayments.allocationEditAllowed(excessPayment,
        mapOf("type" to "EMI", "amountInr" to 100000, "principalPaise" to 7000000.0, "title" to "Updated note"), false))
    val rng = kotlin.random.Random(369)
    repeat(1000) {
        val principal = rng.nextLong(1, 1_000_000)
        val excess = rng.nextLong(0, 100_000)
        val expenses = rng.nextLong(0, 100_000)
        val refunded = rng.nextLong(0, excess + expenses + 1)
        val row = excessPayment + mapOf("amountInr" to Ledger.rupees(principal + excess + expenses), "principalPaise" to principal, "excessPaise" to excess, "refundAmount" to Ledger.rupees(refunded))
        require(Ledger.paise(Ledger.spendAmount(row)) == expenses - maxOf(0L, refunded - excess))
        require(Ledger.loanExcessRemainingPaise(row) == maxOf(0L, excess - refunded))
        require(Ledger.refundableRemainingPaise(row) == excess + expenses - refunded)
    }
    check("1,000 random refund allocations conserve paise", true)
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
    check("missing other side cannot leave a half-unlinked debit", !LoanPayments.unlinkBankDebit(dd, listOf(dd), now).ok)
    val p2 = LoanPayments.unlinkBankDebit(dd, listOf(dd, ee), now); val d4 = apply(dd, p2.changes); val e4 = apply(ee, p2.changes)
    val p3 = LoanPayments.linkToBankDebit(e4, d4, now); val d5 = apply(d4, p3.changes); val e5 = apply(e4, p3.changes)
    check("link, unlink and link again leaves exactly one outflow and one liability reduction", Ledger.accountBalance(acct, listOf(d5 + ("id" to "d1"), e5), emptyList(), now).moneyOut == 200_500.0 && e5["mergedInto"] == "d1")
    check("a debit already carrying a payment cannot be linked twice (retry or sync replay)", !LoanPayments.linkToBankDebit(e5, d5, now).ok)
    // partial instalment: nothing is guessed, spending is the whole payment as before
    val halfPaid = Ledger.paise(inst.emi) / 2
    val partRec = mapOf<String, Any?>("id" to "pp", "type" to "EMI", "loanId" to "L1", "installmentNo" to 1.0, "amountInr" to Ledger.rupees(halfPaid), "isPaid" to true, "dateMillis" to inst.dueMillis) + LoanPayments.instalmentFields(loan, emptyList(), 1, halfPaid, now)
    check("a part payment of an EMI carries an unallocated breakdown and counts in full until the lender's allocation is known", LoanPayments.splitOf(partRec)!!.unallocated == halfPaid && Math.abs(Ledger.spendAmount(partRec) - Ledger.rupees(halfPaid)) < 0.001)
    check("a part payment leaves the instalment part-paid, not paid", Ledger.loanStatus(loan, listOf(partRec), now).schedule.first().status == "PARTIAL")

    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILURES: $fails")
    if (fails > 0) System.exit(1)
}
