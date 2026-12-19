package com.familyhub.app.money

/**
 * Loan repayments as money that moved (pure Kotlin, tested in tools/ledger-test).
 *
 * One loan payment is ONE record. It carries the full cash that left the account (amountInr) and how that cash splits:
 * principal (the liability goes down; it is not consumption), interest and fees (these ARE expenses). Because the cash, the
 * split and the loan event live in one record, a single write is atomic: the account balance, the loan balance and spending
 * can never disagree, and a retry cannot record it twice (the id is stable).
 *
 * Nothing existing is rewritten: records saved before this have no split and keep counting as they did.
 */
object LoanPayments {
    const val PRINCIPAL = "principalPaise"
    const val INTEREST = "interestPaise"
    const val FEE = "feePaise"

    /** How a payment divides, in paise. [total] is the cash that left the account. */
    data class Split(val principal: Long, val interest: Long, val fee: Long) {
        val total: Long get() = principal + interest + fee
        /** What counts as spending: interest and fees, never principal. */
        val expense: Long get() = interest + fee
    }

    private fun Map<String, Any?>.num(k: String): Long? = (this[k] as? Number)?.toLong()
    private fun Map<String, Any?>.str(k: String): String = (this[k] as? String).orEmpty()

    fun isEvent(r: Map<String, Any?>): Boolean = r.str("loanEvent") in Ledger.LOAN_EVENTS

    /** The principal part of a saved payment, in paise; 0 when it was saved without a split. Never more than the payment itself. */
    fun principalOf(r: Map<String, Any?>): Long = Ledger.loanPrincipalPaise(r)

    /** How much the loan balance falls: the principal when the payment carries a split, else the whole amount (records saved before the split). */
    fun liabilityOf(r: Map<String, Any?>): Long = Ledger.loanLiabilityPaise(r)

    /** What the payment counts as spending: its amount minus principal. */
    fun expenseOf(r: Map<String, Any?>): Long = Ledger.paiseOf(r) - principalOf(r)

    /**
     * The split of a prepayment or closing payment. Principal is what clears the loan (never more than the principal left),
     * [fee] is what the lender charged on top, and anything else paid is interest (accrued interest on a closing payment).
     * Returns null when the numbers cannot be right (a negative part, a fee above the payment).
     */
    fun split(event: String, amountPaise: Long, outstandingPaise: Long, feePaise: Long): Split? {
        if (amountPaise <= 0L || feePaise < 0L || feePaise >= amountPaise || outstandingPaise < 0L) return null
        val afterFee = amountPaise - feePaise
        val principal = minOf(afterFee, outstandingPaise)
        // A part-prepayment that is entered as one number is all principal; only a closing payment can carry interest.
        val interest = if (event == "FORECLOSE") afterFee - principal else 0L
        val extra = if (event == "FORECLOSE") 0L else afterFee - principal
        // Anything above the principal left on a part-prepayment is not principal: report it as interest rather than lose it.
        return Split(principal, interest + extra, feePaise)
    }

    /**
     * The split of one scheduled instalment, or null when it cannot be told honestly. Paid in full (a rupee or 2% short still counts, as the
     * calendar does): principal and interest as scheduled, and anything paid above the EMI is a lender charge. A part payment is not split:
     * which part of it is principal is the lender's rule, so it stays whole (counted as before) rather than guessed.
     */
    fun instalmentSplit(inst: Ledger.Installment, paidPaise: Long): Split? {
        val emi = Ledger.paise(inst.emi)
        if (paidPaise <= 0L || emi <= 0L) return null
        if (paidPaise + maxOf(100L, Math.round(emi * 0.02)) < emi) return null
        val principal = minOf(Ledger.paise(inst.principal), paidPaise).coerceAtLeast(0L)
        val fee = maxOf(0L, paidPaise - emi)
        return Split(principal, paidPaise - principal - fee, fee)
    }

    /** The fields to save on a payment of an instalment (empty when it is not split), so a paid EMI is not counted as consumption in full. */
    fun instalmentFields(loan: Map<String, Any?>, expenses: List<Map<String, Any?>>, installmentNo: Int, paidPaise: Long, now: Long): Map<String, Any?> {
        val inst = Ledger.loanStatus(loan, expenses, now).schedule.firstOrNull { it.no == installmentNo } ?: return emptyMap()
        val sp = instalmentSplit(inst, paidPaise) ?: return emptyMap()
        return mapOf(PRINCIPAL to sp.principal, INTEREST to sp.interest, FEE to sp.fee)
    }

    /**
     * LOAN-5: one new random id per genuinely new payment, made once when the person starts recording it (not from its amount, day or account),
     * so two real payments of the same amount on the same day from the same account both survive. The same id is reused by a retry, a double
     * tap and an offline replay of that one operation, so those still write one record.
     */
    fun newOperationId(): String = java.util.UUID.randomUUID().toString()

    /** The record id of one payment operation. */
    fun eventId(loanId: String, event: String, operationId: String): String {
        require(operationId.isNotBlank()) { "A payment needs its operation id." }
        return "loanev-$loanId-$event-$operationId"
    }

    /** Kept only for the older id rule (loan, kind, amount, day, account) that records saved by Build 367 and 368-candidates used; new payments never use it. */
    @Deprecated("Same-day payments of the same amount collide (LOAN-5). Use newOperationId and eventId(loanId, event, operationId).")
    fun eventId(loanId: String, event: String, amountPaise: Long, dateMillis: Long, accountId: String): String {
        val day = java.text.SimpleDateFormat("yyyyMMdd", java.util.Locale.US).format(java.util.Date(dateMillis))
        return "loanev-$loanId-$event-$amountPaise-$day-" + accountId.ifBlank { "none" }
    }

    /** The record to save for a prepayment or closing payment. [account] is the explicit paying account (id to title) or null for none. */
    fun eventRecord(
        loan: Map<String, Any?>, event: String, mode: String, amountPaise: Long, split: Split, dateMillis: Long,
        account: Pair<String, String>?, uid: String, name: String, now: Long, operationId: String = ""
    ): Map<String, Any?> {
        require(split.total == amountPaise) { "The parts must add up to the amount paid." }
        val data = LinkedHashMap<String, Any?>()
        data["type"] = "EMI"
        data["title"] = Ledger.run { loan.s("title") } + if (event == "FORECLOSE") " closing payment" else " prepayment"
        data["loanId"] = Ledger.id(loan); data["loan"] = Ledger.run { loan.s("title") }
        data["loanEvent"] = event; data["prepayMode"] = mode
        if (operationId.isNotBlank()) data["operationId"] = operationId
        data["amountInr"] = Ledger.rupees(amountPaise)
        data[PRINCIPAL] = split.principal; data[INTEREST] = split.interest; data[FEE] = split.fee
        data["category"] = "Loan"; data["dateMillis"] = dateMillis
        data["isPaid"] = true; data["isDeleted"] = false
        data["memberUid"] = uid; data["memberName"] = name
        data["createdAt"] = now; data["updatedAt"] = now
        if (account != null) { data["accountId"] = account.first; data["account"] = account.second }
        return data
    }

    /** Why a payment cannot be saved, or null. */
    fun problem(loan: Map<String, Any?>, event: String, amountPaise: Long, split: Split?, dateMillis: Long, now: Long, account: Map<String, Any?>?): String? {
        if (split == null) return "Check the amount and the fee: the fee must be less than the amount paid."
        if (split.total != amountPaise) return "The parts must add up to the amount paid."
        if (dateMillis > Ledger.endOfDay(now)) return "A payment cannot be dated in the future."
        val start = (loan["startMillis"] as? Number)?.toLong()
        if (start != null && dateMillis < Ledger.startOfDay(start)) return "A payment cannot be dated before the loan started."
        if (account != null) {
            if (!Ledger.live(account) || Ledger.run { account.s("type") } != "account") return "Choose an active account."
            if (Ledger.isPersonal(account) != Ledger.isPersonal(loan)) return "Choose an account in the loan's space."
        }
        return null
    }

    /**
     * An imported bank debit that is this same prepayment or closing payment: the debit becomes the payment (it carries the loan
     * event and the split) and the entry saved here is merged into it, so the money leaves the account once. Nothing is created.
     */
    fun linkToBankDebit(event: Map<String, Any?>, debit: Map<String, Any?>, now: Long): EmiLink.Plan {
        val eid = Ledger.id(event); val did = Ledger.id(debit)
        if (eid.isBlank() || did.isBlank()) return EmiLink.Plan(emptyList(), "This entry is not saved yet.")
        if (!isEvent(event)) return EmiLink.Plan(emptyList(), "Only a prepayment or closing payment can be linked this way.")
        if (eid == did) return EmiLink.Plan(emptyList(), "Choose the bank debit, not the payment itself.")
        if (Ledger.isPersonal(event) != Ledger.isPersonal(debit)) return EmiLink.Plan(emptyList(), "Choose a debit in the payment's space.")
        if (!Ledger.live(debit) || debit.str("mergedInto").isNotBlank() || isEvent(debit)) return EmiLink.Plan(emptyList(), "That debit is already used.")
        if (Ledger.type(debit) in setOf("INCOME", "TRANSFER", "CARD_PAYMENT", "SAVING", "ADJUSTMENT") || debit["isRefund"] == true) return EmiLink.Plan(emptyList(), "Only a payment out of an account can be linked.")
        if (Ledger.paiseOf(debit) != Ledger.paiseOf(event)) return EmiLink.Plan(emptyList(), "The amounts differ: the debit is ${Ledger.paiseOf(debit)} paise, the payment ${Ledger.paiseOf(event)}.")
        val fields = LinkedHashMap<String, Any?>()
        for (k in listOf("type", "loanId", "loan", "loanEvent", "prepayMode", PRINCIPAL, INTEREST, FEE)) fields[k] = event[k]
        fields["isPaid"] = true; fields["notExpense"] = false; fields["updatedAt"] = now
        val undo = LinkedHashMap<String, Any?>(); for (k in fields.keys) undo[k] = debit[k]; undo["updatedAt"] = now
        val merged = mapOf<String, Any?>("mergedInto" to did, "notExpense" to true, "accountId" to "", "account" to "", "updatedAt" to now)
        val mergedUndo = mapOf<String, Any?>("mergedInto" to event["mergedInto"], "notExpense" to event["notExpense"], "accountId" to event["accountId"], "account" to event["account"], "updatedAt" to now)
        // Kept on the records themselves, so the link can be removed later (not only by an Undo straight after).
        fields["loanLinkUndo"] = undo.filterKeys { it != "updatedAt" }
        undo["loanLinkUndo"] = null
        val mergedWithUndo = LinkedHashMap(merged); mergedWithUndo["loanLinkMergedUndo"] = mergedUndo.filterKeys { it != "updatedAt" }
        val mergedUndoAll = LinkedHashMap(mergedUndo); mergedUndoAll["loanLinkMergedUndo"] = null
        return EmiLink.Plan(listOf(EmiLink.Change(debit, fields, undo), EmiLink.Change(event, mergedWithUndo, mergedUndoAll)))
    }

    /** True for a bank debit that carries a prepayment or closing payment through a link made here. */
    fun isLinkedDebit(r: Map<String, Any?>): Boolean = r["loanLinkUndo"] is Map<*, *>

    /** Bank debits that could be this payment: the same amount to the paisa, within a week of its date, in its space, not already used. Nearest date first. */
    fun debitCandidates(event: Map<String, Any?>, txns: List<Map<String, Any?>>, limit: Int = 6): List<Map<String, Any?>> {
        val at = event.num("dateMillis") ?: return emptyList()
        return txns.filter { t ->
            Ledger.id(t) != Ledger.id(event) && Ledger.live(t) && Ledger.isPersonal(t) == Ledger.isPersonal(event) && t.str("mergedInto").isBlank() && !isEvent(t) &&
                Ledger.type(t) !in setOf("INCOME", "TRANSFER", "CARD_PAYMENT", "SAVING", "ADJUSTMENT") && t["isRefund"] != true && Ledger.isPaidDue(t) &&
                Ledger.paiseOf(t) == Ledger.paiseOf(event) && Math.abs((t.num("dateMillis") ?: Long.MIN_VALUE / 2) - at) <= 7 * Ledger.DAY
        }.sortedBy { Math.abs((it.num("dateMillis") ?: 0L) - at) }.take(limit)
    }

    /** Removes a link made by [linkToBankDebit]: the debit goes back to how it was and the entry merged into it counts again. */
    fun unlinkBankDebit(debit: Map<String, Any?>, txns: List<Map<String, Any?>>, now: Long): EmiLink.Plan {
        val back = debit["loanLinkUndo"] as? Map<*, *> ?: return EmiLink.Plan(emptyList(), "This is not a linked payment.")
        val did = Ledger.id(debit)
        val changes = ArrayList<EmiLink.Change>()
        val restore = LinkedHashMap<String, Any?>(); back.forEach { (k, v) -> restore[k.toString()] = v }
        restore["loanLinkUndo"] = null; restore["updatedAt"] = now
        changes += EmiLink.Change(debit, restore, emptyMap())
        txns.filter { Ledger.isPersonal(it) == Ledger.isPersonal(debit) && it.str("mergedInto") == did && it["loanLinkMergedUndo"] is Map<*, *> }.forEach { m ->
            val r = LinkedHashMap<String, Any?>(); (m["loanLinkMergedUndo"] as Map<*, *>).forEach { (k, v) -> r[k.toString()] = v }
            r["loanLinkMergedUndo"] = null; r["updatedAt"] = now
            changes += EmiLink.Change(m, r, emptyMap())
        }
        return EmiLink.Plan(changes)
    }

    /** Totals for the loan screen: what left the account, what cleared the liability, what counted as expense. */
    data class Summary(val cashOut: Long, val principal: Long, val interest: Long, val fees: Long) { val expense: Long get() = interest + fees }

    fun summary(loanId: String, records: List<Map<String, Any?>>, personal: Boolean): Summary {
        var cash = 0L; var p = 0L; var i = 0L; var f = 0L
        for (r in records) {
            if (!Ledger.isPosted(r) || Ledger.type(r) != "EMI" || r.str("mergedInto").isNotBlank() || r.str("loanId") != loanId || Ledger.isPersonal(r) != personal || r["reversed"] == true) continue
            val a = Ledger.paiseOf(r); cash += a
            val pr = principalOf(r)
            if (r.num(PRINCIPAL) != null) { p += pr; i += r.num(INTEREST) ?: 0L; f += r.num(FEE) ?: 0L } else { /* saved before the split: shown as cash only */ }
        }
        return Summary(cash, p, i, f)
    }
}
