package com.familyhub.app.ui.money

import com.familyhub.app.data.remote.PRIVATE_FLAG
import com.familyhub.app.data.remote.Rec
import com.familyhub.app.money.Ledger
import com.familyhub.app.money.LoanPayments
import com.familyhub.app.ui.AppEnv
import com.familyhub.app.ui.modules.num
import com.familyhub.app.ui.modules.str
import java.util.Calendar

/**
 * What the buttons on a due do. A card bill is settled with a card payment (never an expense);
 * an EMI, bill, subscription or premium becomes a paid entry in Finance. Moving, snoozing or skipping
 * a due that the app worked out (card bill, loan instalment, renewal) saves it as an entry first,
 * so the change sticks for that month only.
 */
object DueActions {

    private fun source(env: AppEnv, d: Ledger.Due): Rec =
        requireNotNull(Ledger.scopedRecord(env.data[d.sourceCollection].orEmpty(), d.sourceId, d.personal)) {
            "This due has changed. Reopen it before saving."
        }

    fun paymentAccounts(env: AppEnv, d: Ledger.Due): List<Rec> =
        env.data["items"].orEmpty().filter {
            Ledger.live(it) && Ledger.isPersonal(it) == d.personal && it.str("type") == "account"
        }

    fun paidRecord(env: AppEnv, d: Ledger.Due): Rec? = d.paidTxnId?.let { id ->
        Ledger.scopedRecord(env.data["expenses"].orEmpty(), id, d.personal)
    }

    private fun linkFields(d: Ledger.Due): Map<String, Any?> {
        val parts = d.key.split(':')
        return when (d.kind) {
            "card" -> mapOf("cardId" to d.sourceId)
            "emi" -> if (d.sourceCollection == "items") mapOf("loanId" to d.sourceId, "installmentNo" to parts.getOrNull(2)?.toDoubleOrNull()) else emptyMap()
            "subscription" -> mapOf("subscriptionId" to d.sourceId)
            "policy" -> mapOf("policyId" to d.sourceId)
            else -> emptyMap()
        }
    }

    /** Saves a generated due as an entry so it can be moved, snoozed or skipped. Returns the new fields. */
    private suspend fun materialise(env: AppEnv, d: Ledger.Due, extra: Map<String, Any?>) {
        source(env, d)
        val data = HashMap<String, Any?>()
        data["type"] = if (d.kind == "emi") "EMI" else "BILL"
        data["title"] = d.title
        data["amountInr"] = d.amount
        data["category"] = d.category
        data["dateMillis"] = d.dueMillis
        data["dueDateMillis"] = d.dueMillis
        data["isPaid"] = false
        data["isDeleted"] = false
        data["dueKey"] = d.key
        data["dueKind"] = d.kind
        // A card bill repeats purchases already counted, so it never counts as spending itself.
        data["notExpense"] = d.kind == "card"
        if (d.minAmount != null) data["minDue"] = d.minAmount
        data["memberUid"] = env.uid
        data["memberName"] = env.profile.name
        data["createdAt"] = System.currentTimeMillis()
        data.putAll(linkFields(d))
        data.putAll(extra)
        if (d.kind == "subscription") env.repo.saveSubscriptionDue(env.familyId, env.uid, d, data)
        else env.repo.saveScoped(env.familyId, env.uid, "expenses", null, data, d.personal)
    }

    fun savedBillForCard(env: AppEnv, card: Rec, status: Ledger.CardStatus, now: Long): Ledger.Due? {
        val expenses = env.data["expenses"].orEmpty()
        val key = Ledger.cardBillKey(card, status.dueMillis)
        val bill = expenses.singleOrNull {
            Ledger.live(it) && Ledger.isPersonal(it) == Ledger.isPersonal(card) &&
                it.str("dueKey") == key && Ledger.isSavedCardBill(it) && Ledger.touchesCard(it, card)
        } ?: return null
        val dueDate = (bill["dueDateMillis"] as? Number)?.toLong() ?: return null
        return Ledger.dues(mapOf("items" to listOf(card), "expenses" to expenses), dueDate, dueDate, now)
            .singleOrNull { it.key == key && it.sourceId == Ledger.id(bill) && it.sourceCollection == "expenses" }
    }

    fun payableAmount(env: AppEnv, due: Ledger.Due): Double {
        if (due.kind != "card" || due.sourceCollection != "expenses") return due.amount
        val bill = Ledger.scopedRecord(env.data["expenses"].orEmpty(), due.sourceId, due.personal) ?: return 0.0
        val card = Ledger.scopedRecord(env.data["items"].orEmpty(), bill.str("cardId"), due.personal) ?: return 0.0
        return Ledger.savedCardBillBalance(bill, card, env.data["expenses"].orEmpty(), System.currentTimeMillis())?.remaining ?: 0.0
    }

    suspend fun markPaid(env: AppEnv, d: Ledger.Due, amount: Double, accountId: String, proof: String?) {
        require(amount.isFinite() && amount > 0) { "Enter a valid amount." }
        val account = paymentAccounts(env, d).firstOrNull { Ledger.id(it) == accountId }
        require(accountId.isBlank() || account != null) { "Choose a current account in the same space." }
        val accountFields = mapOf("account" to account?.str("title").orEmpty(), "accountId" to account?.let(Ledger::id).orEmpty())
        val now = System.currentTimeMillis()
        val src = source(env, d)
        if (d.kind == "card" && d.sourceCollection == "expenses") {
            env.repo.recordSavedCardBillPayment(env.familyId, env.uid, d, amount, accountId, env.profile.name, proof,
                env.data["expenses"].orEmpty())
            return
        }
        if (d.kind == "card") {
            val cardId = d.sourceId
            val card = requireNotNull(Ledger.scopedRecord(env.data["items"].orEmpty(), cardId, d.personal)
                ?.takeIf { it.str("type") == "card" }) { "This credit card is no longer available in this space." }
            env.repo.saveScoped(
                env.familyId, env.uid, "expenses", null,
                mapOf(
                    "type" to "CARD_PAYMENT", "title" to "${card.str("title")} payment",
                    "amountInr" to amount, "dateMillis" to now, "cardId" to cardId, "card" to card.str("title"),
                    "category" to "Credit card", "isDeleted" to false,
                    "proofPhoto" to proof, "memberUid" to env.uid, "memberName" to env.profile.name, "createdAt" to now
                ) + accountFields,
                d.personal
            )
            return
        }
        if (d.sourceCollection == "expenses") {
            // A saved EMI entry marked paid: record how the payment divides (principal is not spending), else clear any older split.
            val emiSplit: Map<String, Any?> = if (Ledger.type(src) == "EMI" && src.str("loanId").isNotBlank()) {
                val loanRec = Ledger.scopedRecord(env.data["items"].orEmpty(), src.str("loanId"), d.personal)
                val no = (src["installmentNo"] as? Number)?.toInt()
                val f = if (loanRec != null && no != null) LoanPayments.instalmentFields(loanRec, env.data["expenses"].orEmpty().filter { Ledger.id(it) != Ledger.id(src) }, no, Ledger.paise(amount), now) else emptyMap()
                if (f.isEmpty()) mapOf(LoanPayments.PRINCIPAL to null, LoanPayments.INTEREST to null, LoanPayments.FEE to null) else f
            } else emptyMap()
            env.repo.setFieldsScoped(
                env.familyId, env.uid, "expenses", src,
                mapOf(
                    "isPaid" to true, "paidOnMillis" to now, "dateMillis" to now, "amountInr" to amount,
                    "proofPhoto" to (proof ?: src["proofPhoto"]), "snoozedUntilMillis" to null
                ) + accountFields + emiSplit
            )
            return
        }
        // A generated EMI, renewal or premium: record the payment.
        val loan = if (d.kind == "emi") src else null
        val data = HashMap<String, Any?>()
        data["type"] = if (d.kind == "emi") "EMI" else "EXPENSE"
        data["title"] = d.title
        data["amountInr"] = amount
        data["category"] = d.category
        data["dateMillis"] = now
        data["dueDateMillis"] = d.dueMillis
        data["isPaid"] = true
        data["paidOnMillis"] = now
        data["isDeleted"] = false
        data["dueKey"] = d.key
        data["dueKind"] = d.kind
        data.putAll(accountFields)
        data["proofPhoto"] = proof
        data["memberUid"] = env.uid
        data["memberName"] = env.profile.name
        data["createdAt"] = now
        // Card EMIs are paid through the card bill, so they are not counted twice.
        if (loan?.str("loanType") == "Credit card EMI") data["notExpense"] = true
        data.putAll(linkFields(d))
        // A paid instalment records how it divides: principal lowers the loan and is not spending; interest and charges are.
        if (d.kind == "emi" && loan != null) (data["installmentNo"] as? Number)?.toInt()?.let { no ->
            data.putAll(LoanPayments.instalmentFields(loan, env.data["expenses"].orEmpty(), no, Ledger.paise(amount), now))
        }
        if (d.kind == "subscription") env.repo.saveSubscriptionDue(env.familyId, env.uid, d, data)
        else env.repo.saveScoped(env.familyId, env.uid, "expenses", null, data, d.personal)
        // Move a yearly premium to next year.
        if (d.kind == "policy") {
            val months = when (src.str("premiumCycle").lowercase()) { "monthly" -> 1; "quarterly" -> 3; "half-yearly" -> 6; else -> 12 }
            // The original day of the month is remembered, so a premium due on the 31st returns to the 31st.
            val anchor = (src["premiumDueDay"] as? Number)?.toInt()
                ?: Calendar.getInstance().apply { timeInMillis = d.dueMillis }.get(Calendar.DAY_OF_MONTH)
            val next = Ledger.addMonthsKeepingDay(d.dueMillis, months, anchor)
            env.repo.setFieldsScoped(env.familyId, env.uid, "items", src, mapOf("premiumDueMillis" to next, "premiumDueDay" to anchor))
        }
    }

    suspend fun snooze(env: AppEnv, d: Ledger.Due, until: Long) {
        if (d.sourceCollection == "expenses") {
            val src = source(env, d)
            env.repo.setFieldsScoped(env.familyId, env.uid, "expenses", src, mapOf("snoozedUntilMillis" to until))
        } else materialise(env, d, mapOf("snoozedUntilMillis" to until))
    }

    suspend fun reschedule(env: AppEnv, d: Ledger.Due, newDue: Long) {
        if (d.sourceCollection == "expenses") {
            val src = source(env, d)
            env.repo.setFieldsScoped(
                env.familyId, env.uid, "expenses", src,
                mapOf("dueDateMillis" to newDue, "dateMillis" to newDue, "snoozedUntilMillis" to null)
            )
        } else materialise(env, d, mapOf("dueDateMillis" to newDue, "dateMillis" to newDue))
    }

    /** Removes a saved bill, or skips a generated due for this month only. */
    suspend fun delete(env: AppEnv, d: Ledger.Due) {
        if (d.sourceCollection == "expenses") {
            val src = source(env, d)
            env.repo.setFieldsScoped(env.familyId, env.uid, "expenses", src, mapOf("isDeleted" to true))
        } else materialise(env, d, mapOf("isDeleted" to true, "skipped" to true))
    }

    suspend fun attachProof(env: AppEnv, d: Ledger.Due, proof: String) {
        val rec = paidRecord(env, d) ?: return
        env.repo.setFieldsScoped(env.familyId, env.uid, "expenses", rec, mapOf("proofPhoto" to proof))
    }

    /** Money between your own accounts, or from an account to a credit card. Neither is income nor spending. */
    suspend fun transfer(env: AppEnv, source: Rec, destination: Rec, amount: Double, at: Long, note: String) {
        require(amount.isFinite() && amount > 0) { "Enter a valid amount." }
        val items = env.data["items"].orEmpty()
        val personal = Ledger.isPersonal(source)
        require(Ledger.isPersonal(destination) == personal && Ledger.id(source) != Ledger.id(destination)) {
            "Choose two different records in the same space."
        }
        val from = Ledger.scopedRecord(items, Ledger.id(source), personal)?.takeIf { it.str("type") == "account" }
        val to = Ledger.scopedRecord(items, Ledger.id(destination), personal)?.takeIf { it.str("type") in listOf("account", "card") }
        require(from != null && to != null) { "One of these records changed. Reopen the transfer." }
        val cardPayment = to.str("type") == "card"
        val destinationFields = if (cardPayment) mapOf("card" to to.str("title"), "cardId" to Ledger.id(to))
            else mapOf("toAccount" to to.str("title"), "toAccountId" to Ledger.id(to))
        env.repo.saveScoped(
            env.familyId, env.uid, "expenses", null,
            mapOf(
                "type" to if (cardPayment) "CARD_PAYMENT" else "TRANSFER",
                "title" to if (cardPayment) "${to.str("title")} payment" else "${from.str("title")} → ${to.str("title")}",
                "amountInr" to amount, "dateMillis" to at,
                "account" to from.str("title"), "accountId" to Ledger.id(from),
                "category" to if (cardPayment) "Credit card" else "Transfer",
                "notes" to note, "isDeleted" to false, "memberUid" to env.uid, "memberName" to env.profile.name,
                "createdAt" to System.currentTimeMillis()
            ) + destinationFields, personal
        )
    }

    /** Brings an account in line with its statement by recording the difference (not income or spending). */
    suspend fun reconcile(env: AppEnv, account: Rec, statementBalance: Double, reportedAt: Long? = null): Boolean {
        val now = System.currentTimeMillis()
        val cutoff = reportedAt?.let { Ledger.reportCutoff(account, it) } ?: Ledger.endOfDay(now)
        val debit = env.data["items"].orEmpty().filter { Ledger.live(it) && it.str("type") == "debit_card" }
        val calculated = Ledger.accountBalance(account, env.data["expenses"].orEmpty(), debit, cutoff).balance
        val adjustment = Ledger.accountAdjustment(account, calculated, statementBalance, now, reportedAt) ?: return false
        return env.repo.recordAccountAdjustment(env.familyId, env.uid, account, adjustment, statementBalance, reportedAt)
    }

    fun cardOutstandingNote(c: Ledger.CardStatus): String =
        if (c.amountDue <= 0.0) "Nothing due" else "Due ${inr(c.amountDue)} • minimum ${inr(c.minDue)}"

    fun num(r: Rec, k: String) = r.num(k)
}
