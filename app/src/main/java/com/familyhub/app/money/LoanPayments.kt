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
    const val PENALTY = "penaltyPaise"
    const val FORECLOSURE_CHARGE = "foreclosureChargePaise"
    const val EXCESS = "excessPaise"
    const val UNALLOCATED = "unallocatedPaise"
    /** Every part a payment can divide into, in the order an edit keeps them when the amount shrinks. */
    val PART_FIELDS = listOf(PRINCIPAL, INTEREST, FEE, PENALTY, FORECLOSURE_CHARGE, EXCESS, UNALLOCATED)

    /**
     * How a payment divides, in paise. [total] is the cash that left the account.
     * Principal lowers the loan. Interest, fees, penalties, foreclosure charges and any [unallocated] part count as spending.
     * A refundable [excess] is money due back from the lender: neither spending nor a lower loan balance.
     * [unallocated] is what has not been classified (a part payment whose lender allocation is unknown, or an amount above what is owed):
     * it is never assumed to be interest.
     */
    data class Split(
        val principal: Long, val interest: Long, val fee: Long,
        val penalty: Long = 0L, val foreclosureCharge: Long = 0L, val excess: Long = 0L, val unallocated: Long = 0L
    ) {
        val total: Long get() = principal + interest + fee + penalty + foreclosureCharge + excess + unallocated
        /** What counts as spending: everything except principal and a refundable excess. */
        val expense: Long get() = interest + fee + penalty + foreclosureCharge + unallocated
        fun fields(): Map<String, Any?> = mapOf(PRINCIPAL to principal, INTEREST to interest, FEE to fee, PENALTY to penalty, FORECLOSURE_CHARGE to foreclosureCharge, EXCESS to excess, UNALLOCATED to unallocated)
    }

    /** What the lender's own statement says besides principal, in paise. Anything not stated stays unallocated. */
    data class Parts(val interest: Long = 0L, val fee: Long = 0L, val penalty: Long = 0L, val foreclosureCharge: Long = 0L, val excess: Long = 0L) {
        val sum: Long get() = interest + fee + penalty + foreclosureCharge + excess
        val valid: Boolean get() = interest >= 0 && fee >= 0 && penalty >= 0 && foreclosureCharge >= 0 && excess >= 0
    }

    /** The saved split of a record, or null when it was saved without one. */
    fun splitOf(r: Map<String, Any?>): Split? {
        if (r[PRINCIPAL] !is Number) return null
        fun v(k: String) = (r[k] as? Number)?.toLong()?.coerceAtLeast(0L) ?: 0L
        return Split(v(PRINCIPAL), v(INTEREST), v(FEE), v(PENALTY), v(FORECLOSURE_CHARGE), v(EXCESS), v(UNALLOCATED))
    }

    /** Compare the opened document with the transaction read, including document id and space.
     * A debit can become a split EMI between opening an ordinary expense and pressing Save. */
    fun requireFresh(opened: Map<String, Any?>, current: Map<String, Any?>) {
        require(Ledger.id(opened).isNotBlank() && Ledger.live(current) && opened == current) {
            "This transaction changed. Reopen it and review the new details."
        }
    }

    private val metadata = setOf("title", "category", "categoryConfirmed", "notes", "proofPhoto",
        "updatedAt", "updatedByUid", "updatedByName")

    /** General actions must not remove half of a relationship, or bypass reversal history. */
    fun protectedEntry(row: Map<String, Any?>): Boolean =
        Ledger.hasRefundLink(row) || Ledger.hasUnsupportedLenderCredit(row) ||
            row["importedRenewal"] == true || row.str("mergedInto").isNotBlank() ||
            isEvent(row) || splitOf(row) != null || row["loanLinkSourceId"] != null || isLinkedDebit(row) || row["loanLinkMergedUndo"] is Map<*, *> ||
            row["emiLinkUndo"] is Map<*, *> || row["emiLinkedAt"] is Number

    fun requireMutable(row: Map<String, Any?>, keys: Set<String> = emptySet()) {
        require(!protectedEntry(row) || (keys.isNotEmpty() && keys.all { it in metadata || it == "subcategory" })) {
            "Unlink the payment or refund first. Reverse a loan payment from the loan screen."
        }
    }

    fun editPatch(opened: Map<String, Any?>, current: Map<String, Any?>, proposed: Map<String, Any?>,
                  personal: Boolean): Map<String, Any?> {
        requireFresh(opened, current)
        require(!Ledger.hasRefundLink(current) && current["importedRenewal"] != true &&
            current.str("mergedInto").isBlank() && allocationEditAllowed(current, proposed, personal)) {
            "Review linked transactions and loan allocations before editing."
        }
        val changed = proposed.filter { (key, value) -> current[key] != value }
        return if (protectedEntry(current)) {
            require(personal == Ledger.isPersonal(current)) { "A loan payment must stay in its original space." }
            changed.filterKeys { it in metadata }
        } else changed
    }

    /** A retry must never rewrite a payment that has since been linked, refunded or reversed. */
    fun sameOperation(current: Map<String, Any?>, incoming: Map<String, Any?>): Boolean =
        incoming.str("operationId").isNotBlank() && Ledger.live(current) &&
            (PART_FIELDS + listOf("operationId", "loanId", "loanEvent", "prepayMode", "memberUid",
                "dateMillis", "accountId", "amountInr")).all { current[it] == incoming[it] }

    /** Generic edits must not change a saved lender allocation. Correct it through the loan payment flow. */
    fun amountEditAllowed(record: Map<String, Any?>, newAmountPaise: Long): Boolean =
        Ledger.type(record) != "EMI" || splitOf(record) == null || newAmountPaise == Ledger.paiseOf(record)

    /** A generic form may change labels/notes, but must not reclassify a lender-confirmed payment or
     * move its accounting into another space. Absent keys are unchanged on a merge save. */
    fun allocationEditAllowed(record: Map<String, Any?>, proposed: Map<String, Any?>, personal: Boolean): Boolean {
        if (Ledger.type(record) != "EMI" || splitOf(record) == null) return true
        if (personal != Ledger.isPersonal(record)) return false
        if ("amountInr" in proposed && !amountEditAllowed(record, Ledger.paiseOf(proposed))) return false
        if ("type" in proposed && Ledger.type(proposed) != "EMI") return false
        val keys = PART_FIELDS + listOf("loanId", "loan", "loanEvent", "prepayMode", "installmentNo",
            "dateMillis", "dueDateMillis", "dueKind", "dueKey", "isPaid", "notExpense",
            "account", "accountId", "card", "cardId", "cardKind", "paymentMethod", "mergedInto",
            "loanLinkUndo", "loanLinkMergedUndo", "reversed", "refundOf", "refundAmount", "refundAppliedPaise")
        return keys.all { key ->
            if (key !in proposed) true else {
                val old = record[key]
                val next = proposed[key]
                when {
                    old is Number && next is Number -> old.toDouble() == next.toDouble()
                    else -> old == next
                }
            }
        }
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
     * The split of a prepayment or closing payment. [parts] is what the person says the lender charged besides principal. Principal is what is
     * left of the amount, never more than the principal owed. Anything beyond that is NOT guessed to be interest: it stays [Split.unallocated]
     * until the person classifies it (interest, penalty, foreclosure charge or a refundable excess).
     * Returns null when the numbers cannot be right (a negative part, or parts that leave nothing for the loan).
     */
    fun split(event: String, amountPaise: Long, outstandingPaise: Long, parts: Parts): Split? {
        if (amountPaise <= 0L || !parts.valid || parts.sum >= amountPaise || outstandingPaise < 0L) return null
        val rest = amountPaise - parts.sum
        val principal = minOf(rest, outstandingPaise)
        return Split(principal, parts.interest, parts.fee, parts.penalty, parts.foreclosureCharge, parts.excess, rest - principal)
    }

    /** As above with only a lender charge stated. */
    fun split(event: String, amountPaise: Long, outstandingPaise: Long, feePaise: Long): Split? = split(event, amountPaise, outstandingPaise, Parts(fee = feePaise))

    /**
     * The split of one scheduled instalment. Paid in full (a rupee or 2% short still counts, as the calendar does): principal and interest as
     * scheduled; anything paid above the EMI stays unallocated (it may be a charge, a penalty or an excess to be refunded: the person says).
     * A part payment is entirely unallocated: how the lender splits it between principal and interest is not guessed.
     */
    fun instalmentSplit(inst: Ledger.Installment, paidPaise: Long): Split? {
        val emi = Ledger.paise(inst.emi)
        if (paidPaise <= 0L || emi <= 0L) return null
        if (paidPaise + maxOf(100L, Math.round(emi * 0.02)) < emi) return Split(0L, 0L, 0L, unallocated = paidPaise)
        val principal = minOf(Ledger.paise(inst.principal), paidPaise).coerceAtLeast(0L)
        val extra = maxOf(0L, paidPaise - emi)
        return Split(principal, paidPaise - principal - extra, 0L, unallocated = extra)
    }

    /** The fields to save on a payment of an instalment (empty when it is not split), so a paid EMI is not counted as consumption in full. */
    fun instalmentFields(loan: Map<String, Any?>, expenses: List<Map<String, Any?>>, installmentNo: Int, paidPaise: Long, now: Long): Map<String, Any?> {
        val inst = Ledger.loanStatus(loan, expenses, now).schedule.firstOrNull { it.no == installmentNo } ?: return emptyMap()
        val sp = instalmentSplit(inst, paidPaise) ?: return emptyMap()
        return sp.fields()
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
        data.putAll(split.fields())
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
    private fun matchable(row: Map<String, Any?>): Boolean =
        Ledger.isPosted(row) && row["status"] in listOf(null, "", "POSTED") &&
            row["reversed"] != true && row["isRefund"] != true && row["importedRenewal"] != true &&
            row["emiLinkedAt"] == null && row["emiLinkUndo"] == null && row["loanLinkSourceId"] == null &&
            !isLinkedDebit(row) && row["loanLinkMergedUndo"] == null && row.str("mergedInto").isBlank() &&
            !Ledger.hasRefundLink(row) && !Ledger.hasUnsupportedLenderCredit(row)

    private fun freeDebit(row: Map<String, Any?>): Boolean =
        row["type"] == "EXPENSE" && row.str("dueKey").isBlank() && !protectedEntry(row) && matchable(row)

    fun linkToBankDebit(event: Map<String, Any?>, debit: Map<String, Any?>, now: Long): EmiLink.Plan {
        val eid = Ledger.id(event); val did = Ledger.id(debit)
        if (eid.isBlank() || did.isBlank()) return EmiLink.Plan(emptyList(), "This entry is not saved yet.")
        if (!isEvent(event) || event["type"] != "EMI" || !matchable(event))
            return EmiLink.Plan(emptyList(), "Choose an active, unlinked prepayment or closing payment.")
        if (Ledger.hasRefundLink(event) || Ledger.hasRefundLink(debit)) return EmiLink.Plan(emptyList(), "Unlink refunds before linking a bank debit.")
        if (eid == did) return EmiLink.Plan(emptyList(), "Choose the bank debit, not the payment itself.")
        if (Ledger.isPersonal(event) != Ledger.isPersonal(debit)) return EmiLink.Plan(emptyList(), "Choose a debit in the payment's space.")
        if (!freeDebit(debit)) return EmiLink.Plan(emptyList(), "Choose an unused, posted expense.")
        if (Ledger.paiseOf(debit) != Ledger.paiseOf(event)) return EmiLink.Plan(emptyList(), "The amounts differ: the debit is ${Ledger.paiseOf(debit)} paise, the payment ${Ledger.paiseOf(event)}.")
        val fields = LinkedHashMap<String, Any?>()
        for (k in listOf("type", "loanId", "loan", "loanEvent", "prepayMode") + PART_FIELDS) fields[k] = event[k]
        fields["isPaid"] = true; fields["notExpense"] = false; fields["updatedAt"] = now
        val undo = LinkedHashMap<String, Any?>(); for (k in fields.keys) undo[k] = debit[k]; undo["updatedAt"] = now
        val merged = mapOf<String, Any?>("mergedInto" to did, "notExpense" to true, "accountId" to "", "account" to "", "updatedAt" to now)
        val mergedUndo = mapOf<String, Any?>("mergedInto" to event["mergedInto"], "notExpense" to event["notExpense"], "accountId" to event["accountId"], "account" to event["account"], "updatedAt" to now)
        // Kept on the records themselves, so the link can be removed later (not only by an Undo straight after).
        fields["loanLinkSourceId"] = eid
        undo["loanLinkSourceId"] = null
        fields["loanLinkUndo"] = undo.filterKeys { it != "updatedAt" && it != "loanLinkSourceId" }
        undo["loanLinkUndo"] = null
        val mergedWithUndo = LinkedHashMap(merged); mergedWithUndo["loanLinkMergedUndo"] = mergedUndo.filterKeys { it != "updatedAt" }
        val mergedUndoAll = LinkedHashMap(mergedUndo); mergedUndoAll["loanLinkMergedUndo"] = null
        return EmiLink.Plan(listOf(EmiLink.Change(debit, fields, undo), EmiLink.Change(event, mergedWithUndo, mergedUndoAll)))
    }

    private fun knownPostedStatus(status: Any?): Boolean = status in listOf(null, "", "POSTED")

    /** Legacy reversal repair never invents an allocation, posting status, or unlink. */
    private fun requireReversalCompatible(record: Map<String, Any?>) {
        require(!Ledger.hasUnsupportedLenderCredit(record)) {
            "This lender credit needs reconciliation with a compatible app before reversing or restoring."
        }
        require(record["refundOf"] in listOf(null, "") && record["refundAppliedPaise"] == null &&
            record["refundCreditId"] in listOf(null, "") &&
            (record["refundAmount"] == null || record["refundAmount"] is Number &&
                (record["refundAmount"] as Number).toDouble() == 0.0) &&
            record["isRefund"] in listOf(null, false) && record["importedRenewal"] in listOf(null, false)) {
            "Unlink refunds before reversing this payment."
        }
        require(record["mergedInto"] in listOf(null, "") &&
            listOf("loanLinkSourceId", "loanLinkUndo", "loanLinkMergedUndo", "emiLinkUndo",
                "emiLinkedAt", "emiMergedOriginals").all { record[it] == null }) {
            "Unlink the bank debit before reversing this payment."
        }
    }

    /** Only an unlinked, saved loan event may be reversed. A matched real debit must first be unlinked.
     * Use against the current stored record, not only the screen snapshot. An exact canonical retry is a no-op.
     * Build 368 used only the posting status for cash. Repair an already-reversed legacy row only when
     * its still-present, known posting status is the evidence of the original status; never infer one. */
    fun reversalChange(record: Map<String, Any?>, reverse: Boolean, now: Long): Map<String, Any?> {
        val wasReversed = record["reversed"] == true
        val voidedHere = wasReversed && record["status"] == "VOID" && "statusBeforeReversal" in record
        require(record["reversed"] in listOf(null, false, true) &&
            Ledger.live(record) && Ledger.type(record) == "EMI" && isEvent(record) && (Ledger.isPaidDue(record) || voidedHere) &&
            record.str("mergedInto").isBlank()) { "Choose a saved loan payment." }
        if (wasReversed && !voidedHere) {
            requireReversalCompatible(record)
            require(record["type"] == "EMI" && knownPostedStatus(record["status"]) &&
                record["isPaid"] in listOf(null, true) && record["statusBeforeReversal"] == null) {
                "This legacy reversal needs review before changing its posting status."
            }
            if (reverse) {
                // This is a compatibility normalization, not a new reversal. Keep the
                // original reversedAtMillis, cash amount, liability and other history.
                return mapOf("status" to "VOID", "statusBeforeReversal" to record["status"], "updatedAt" to now)
            }
            // A deliberate Restore can keep the known original posting status unchanged.
            // Unlike guessed reconstruction, the exact value survives in the legacy row.
            return mapOf("reversed" to false, "reversedAtMillis" to null, "updatedAt" to now)
        }
        if (wasReversed == reverse) return emptyMap()
        requireReversalCompatible(record)
        require(record["type"] == "EMI" && record["isPaid"] in listOf(null, true) &&
            (voidedHere || record["statusBeforeReversal"] == null) &&
            knownPostedStatus(if (voidedHere) record["statusBeforeReversal"] else record["status"])) {
            "This payment's original posting status needs review."
        }
        // Build 368 understands VOID but does not exclude reversed=true from the bank ledger.
        val patch = mutableMapOf<String, Any?>("reversed" to reverse, "reversedAtMillis" to if (reverse) now else null, "updatedAt" to now)
        if (reverse) {
            patch["statusBeforeReversal"] = record["status"]
            patch["status"] = "VOID"
        } else if (voidedHere) {
            patch["status"] = record["statusBeforeReversal"]
            patch["statusBeforeReversal"] = null
        }
        return patch
    }

    /** True for a bank debit that carries a prepayment or closing payment through a link made here. */
    fun isLinkedDebit(r: Map<String, Any?>): Boolean = r["loanLinkUndo"] is Map<*, *>

    /** Bank debits that could be this payment: the same amount to the paisa, within a week of its date, in its space, not already used. Nearest date first. */
    fun debitCandidates(event: Map<String, Any?>, txns: List<Map<String, Any?>>, limit: Int = 6): List<Map<String, Any?>> {
        if (!isEvent(event) || event["type"] != "EMI" || !matchable(event)) return emptyList()
        val at = event.num("dateMillis") ?: return emptyList()
        return txns.filter { t ->
            Ledger.id(t).isNotBlank() && Ledger.id(t) != Ledger.id(event) &&
                Ledger.isPersonal(t) == Ledger.isPersonal(event) && freeDebit(t) &&
                Ledger.paiseOf(t) == Ledger.paiseOf(event) && Math.abs((t.num("dateMillis") ?: Long.MIN_VALUE / 2) - at) <= 7 * Ledger.DAY
        }.sortedBy { Math.abs((it.num("dateMillis") ?: 0L) - at) }.take(limit)
    }

    /** More than one debit fits: the person must choose which one it is. A link is never made automatically, and never on a guess between several. */
    fun ambiguous(candidates: List<Map<String, Any?>>): Boolean = candidates.size > 1

    /** Removes a link made by [linkToBankDebit]: the debit goes back to how it was and the entry merged into it counts again. */
    fun unlinkBankDebit(debit: Map<String, Any?>, txns: List<Map<String, Any?>>, now: Long): EmiLink.Plan {
        if (Ledger.hasRefundLink(debit)) return EmiLink.Plan(emptyList(), "Unlink refunds before unlinking this bank debit.")
        if (Ledger.hasUnsupportedLenderCredit(debit))
            return EmiLink.Plan(emptyList(), "This lender credit needs reconciliation before unlinking.")
        val back = debit["loanLinkUndo"] as? Map<*, *> ?: return EmiLink.Plan(emptyList(), "This is not a linked payment.")
        val did = Ledger.id(debit)
        val sourceId = debit.str("loanLinkSourceId")
        if (sourceId.isBlank() || did.isBlank() || sourceId == did)
            return EmiLink.Plan(emptyList(), "Review this older bank match before unlinking.")
        if (txns.any { Ledger.isPersonal(it) == Ledger.isPersonal(debit) &&
                it.str("mergedInto") == did && Ledger.hasUnsupportedLenderCredit(it) })
            return EmiLink.Plan(emptyList(), "This lender credit needs reconciliation before unlinking.")
        val changes = ArrayList<EmiLink.Change>()
        val restore = LinkedHashMap<String, Any?>(); back.forEach { (k, v) -> restore[k.toString()] = v }
        restore["loanLinkSourceId"] = null; restore["loanLinkUndo"] = null; restore["updatedAt"] = now
        changes += EmiLink.Change(debit, restore, emptyMap())
        txns.filter { Ledger.isPersonal(it) == Ledger.isPersonal(debit) && it.str("mergedInto") == did && it["loanLinkMergedUndo"] is Map<*, *> }.forEach { m ->
            val r = LinkedHashMap<String, Any?>(); (m["loanLinkMergedUndo"] as Map<*, *>).forEach { (k, v) -> r[k.toString()] = v }
            r["loanLinkMergedUndo"] = null; r["updatedAt"] = now
            changes += EmiLink.Change(m, r, emptyMap())
        }
        if (changes.size != 2 || Ledger.id(changes.last().rec) != sourceId)
            return EmiLink.Plan(emptyList(), "Reopen after the original payment has synced.")
        if (changes.any { Ledger.hasUnsupportedLenderCredit(it.rec + it.fields) })
            return EmiLink.Plan(emptyList(), "This lender credit needs reconciliation before unlinking.")
        return EmiLink.Plan(changes)
    }

    /** Totals for the loan screen: what left the accounts, what cleared the liability, what counted as spending, what is due back, what is unclassified. */
    data class Summary(
        val cashOut: Long, val principal: Long, val interest: Long, val fees: Long,
        val penalties: Long = 0L, val foreclosureCharges: Long = 0L, val excess: Long = 0L, val unallocated: Long = 0L,
        val netExpense: Long = interest + fees + penalties + foreclosureCharges + unallocated
    ) { val expense: Long get() = netExpense }

    fun summary(loanId: String, records: List<Map<String, Any?>>, personal: Boolean): Summary {
        var cash = 0L; var p = 0L; var i = 0L; var f = 0L; var pen = 0L; var fc = 0L; var x = 0L; var u = 0L; var net = 0L
        for (r in records) {
            if (!Ledger.isPosted(r) || Ledger.type(r) != "EMI" || r.str("mergedInto").isNotBlank() || r.str("loanId") != loanId || Ledger.isPersonal(r) != personal || r["reversed"] == true) continue
            cash += Ledger.paiseOf(r)
            if (Ledger.isSpend(r)) net += Ledger.paise(Ledger.spendAmount(r))
            val sp = splitOf(r) ?: continue // saved before the split: shown as cash only
            p += principalOf(r); i += sp.interest; f += sp.fee; pen += sp.penalty; fc += sp.foreclosureCharge; x += Ledger.loanExcessRemainingPaise(r); u += sp.unallocated
        }
        return Summary(cash, p, i, f, pen, fc, x, u, net)
    }

    /** Refundable excess still due back from lenders, in paise (declared excess on posted, live, unreversed payments, less what has been refunded to it). */
    fun excessDue(records: List<Map<String, Any?>>): Long = Ledger.loanExcessDuePaise(records)

    /**
     * The fields to write when the amount of a split payment is edited, so the parts always add up to the cash that moved: the principal is kept
     * (never above the new amount), then each other part in turn while it fits, and whatever is left becomes unallocated for the person to
     * classify again. Nothing is guessed to be interest. Empty when the record has no split.
     */
    fun afterAmountEdit(record: Map<String, Any?>, newAmountPaise: Long): Map<String, Any?> {
        val old = splitOf(record) ?: return emptyMap()
        if (newAmountPaise <= 0L) return emptyMap()
        var left = newAmountPaise
        fun take(v: Long): Long { val t = minOf(v, left); left -= t; return t }
        val p = take(old.principal); val i = take(old.interest); val f = take(old.fee); val pen = take(old.penalty); val fc = take(old.foreclosureCharge); val x = take(old.excess)
        val u = take(old.unallocated) + left
        return Split(p, i, f, pen, fc, x, u).fields()
    }
}
