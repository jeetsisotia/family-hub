package com.familyhub.app.money

import kotlin.math.abs
import kotlin.math.max

/**
 * Linking a bank transaction to a loan EMI (D08, owner UAT of build 244, 5 Dec 2026), in plain Kotlin (no Android
 * code), tested in tools/ledger-test.
 *
 * The problem it fixes: paying "KIA Seltos EMI 25/84" from the EMI calendar saved an EMI entry of ₹20,660, and the
 * bank's own debit for the same payment ("ACH D- Racpc II Gurugram…", ₹20,660, HDFC ••2855, 5 Dec) was imported as a
 * second expense. Both counted as spending.
 *
 * Linking never creates an entry. The bank transaction becomes the payment of that instalment (loan id, instalment
 * number, type EMI), and any other entry for the same instalment (for example the one saved by "Mark paid") is kept
 * but merged into it: `mergedInto` points at the bank transaction and it no longer counts as spending or as a payment.
 * Every field that changes is recorded for Undo, so unlinking restores both entries exactly.
 */
object EmiLink {
    /** An EMI due whose exact bank debit is already in the ledger but not linked yet: no reminder for it. */
    fun paidByUnlinkedDebit(d: Ledger.Due, data: Map<String, List<Map<String, Any?>>>, now: Long): Boolean {
        if (d.kind != "emi" || d.sourceCollection != "items" || !d.key.startsWith("loan:")) return false
        val no = d.key.substringAfterLast(':').toIntOrNull() ?: return false
        val loan = data["items"].orEmpty().firstOrNull { Ledger.id(it) == d.sourceId } ?: return false
        val expenses = data["expenses"].orEmpty()
        val inst = Ledger.loanStatus(loan, expenses, now).schedule.firstOrNull { it.no == no } ?: return false
        val debit = likelyPaidBy(loan, inst, expenses) ?: return false
        // Two loans with the same EMI amount: one debit cannot be told apart, so neither reminder is hidden.
        val sameScope = data["items"].orEmpty().filter { it["type"] == "loan" && Ledger.isPersonal(it) == Ledger.isPersonal(loan) && Ledger.live(it) }
        val claimants = sameScope.count { other ->
            val o = Ledger.loanStatus(other, expenses, now).schedule.firstOrNull { it.status != "PAID" && kotlin.math.abs(it.dueMillis - inst.dueMillis) <= 25L * 86_400_000L }
            o != null && likelyPaidBy(other, o, expenses)?.let { Ledger.id(it) == Ledger.id(debit) } == true
        }
        return claimants <= 1
    }

    /** The dues still open: one rule for the Home brief, Finance, answers, forecast and reminders. */
    fun open(dues: List<Ledger.Due>, data: Map<String, List<Map<String, Any?>>>, now: Long): List<Ledger.Due> =
        dues.filter { !paidByUnlinkedDebit(it, data, now) }

    private fun Map<String, Any?>.s(k: String): String = (this[k] as? String).orEmpty()
    private fun Map<String, Any?>.n(k: String): Double? = (this[k] as? Number)?.toDouble()
    private fun Map<String, Any?>.l(k: String): Long? = (this[k] as? Number)?.toLong()
    private const val DAY = 86_400_000L

    /** One record to update, the fields to write and what to write back to undo it. */
    data class Change(val rec: Map<String, Any?>, val fields: Map<String, Any?>, val undo: Map<String, Any?>)

    data class Plan(val changes: List<Change>, val problem: String? = null) {
        val ok: Boolean get() = problem == null && changes.isNotEmpty()
    }

    /** A transaction that could be the payment of an instalment, with why it was suggested. */
    data class Candidate(val txn: Map<String, Any?>, val score: Int, val exactAmount: Boolean, val daysFromDue: Int, val reasons: List<String>)

    /** Words that bank debits for loan EMIs usually carry (NACH/ACH/ECS mandates, standing instructions). */
    private val EMI_WORDS = Regex("(?i)\\b(emi|ach|nach|ecs|loan|si|mandate|auto ?debit|standing instruction|racpc)\\b")

    /** Money that never moves to a loan: income, refunds, transfers between own accounts, card bills, savings. */
    private fun canBePayment(t: Map<String, Any?>): Boolean =
        Ledger.isPosted(t) && !LoanPayments.isEvent(t) && t["importedRenewal"] != true && t["reversed"] != true && t.s("dueKind") != "subscription" && !Ledger.hasRefundLink(t) && Ledger.type(t) !in setOf("INCOME", "TRANSFER", "CARD_PAYMENT", "SAVING", "ADJUSTMENT") &&
            t["isRefund"] != true && t.s("mergedInto").isBlank() && (t.n("amountInr") ?: 0.0) > 0.0

    /** The loan and instalment a transaction is the payment of, or null. */
    fun linkOf(t: Map<String, Any?>): Pair<String, Int>? {
        val loan = t.s("loanId")
        val no = t.n("installmentNo")?.toInt() ?: return null
        return if (loan.isBlank() || Ledger.type(t) != "EMI" || t.s("mergedInto").isNotBlank()) null else loan to no
    }

    /** True for a transaction linked here (as opposed to an entry saved by "Mark paid"). */
    fun isBankLinked(t: Map<String, Any?>): Boolean = t.l("emiLinkedAt") != null

    /**
     * Entries saved in SARAH AI for the same loan and instalment (by "Mark paid", or moved or snoozed dues), other than
     * [exceptId]: the ones a link merges. Other bank payments linked to it (part payments) are kept as payments.
     */
    fun sameInstalment(loanId: String, no: Int, txns: List<Map<String, Any?>>, exceptId: String): List<Map<String, Any?>> =
        txns.filter { t ->
            Ledger.live(t) && Ledger.id(t) != exceptId && t.s("mergedInto").isBlank() && !isBankLinked(t) &&
                Ledger.type(t) == "EMI" && t.s("loanId") == loanId && t.n("installmentNo")?.toInt() == no
        }

    /** How much has been paid towards instalment [no] (linked and recorded payments, merged ones excluded). */
    fun paidTowards(loanId: String, no: Int, txns: List<Map<String, Any?>>): Double =
        Ledger.rupees(txns.filter { t ->
            Ledger.live(t) && t.s("mergedInto").isBlank() && Ledger.type(t) == "EMI" && Ledger.isPosted(t) &&
                t.s("loanId") == loanId && t.n("installmentNo")?.toInt() == no
        }.sumOf { Ledger.paiseOf(it) })

    private fun normAccount(v: String) = v.trim().lowercase()

    /**
     * Transactions that may be the payment of [inst] for [loan], best first. Amount close to the EMI (or a part of it),
     * dated from 20 days before to 10 days after the due date, not already the payment of another instalment.
     */
    fun suggestions(
        loan: Map<String, Any?>, inst: Ledger.Installment, txns: List<Map<String, Any?>>, limit: Int = 6
    ): List<Candidate> {
        val loanId = Ledger.id(loan)
        val emi = inst.emi
        if (emi <= 0.0) return emptyList()
        val tol = max(1.0, emi * 0.01)
        val loanWords = loan.s("title").lowercase().split(Regex("[^a-z0-9]+")).filter { it.length >= 3 }
        val lender = loan.s("lender").lowercase().trim()
        val payAccount = normAccount(loan.s("account"))
        // An entry that is already the payment of an instalment (this one or another) is never offered again.
        return txns.asSequence().filter { t -> canBePayment(t) && Ledger.isPersonal(t) == Ledger.isPersonal(loan) && linkOf(t) == null }.mapNotNull { t ->
            val amount = t.n("amountInr") ?: 0.0
            val at = t.l("dateMillis") ?: return@mapNotNull null
            val days = ((at - inst.dueMillis) / DAY).toInt()
            if (days < -20 || days > 10) return@mapNotNull null
            val exact = abs(amount - emi) <= tol
            val partial = !exact && amount < emi && amount >= emi * 0.1
            if (!exact && !partial) return@mapNotNull null
            val reasons = ArrayList<String>()
            var score = if (exact) 50 else 15
            reasons += if (exact) "Same amount as the EMI" else "Part of the EMI"
            when {
                abs(days) <= 3 -> { score += 30; reasons += if (days == 0) "Paid on the due date" else "Within 3 days of the due date" }
                abs(days) <= 10 -> { score += 15; reasons += "Within 10 days of the due date" }
                else -> reasons += "Paid ${-days} days early"
            }
            val text = (t.s("title") + " " + t.s("notes") + " " + t.s("merchant")).lowercase()
            if (EMI_WORDS.containsMatchIn(text) || Ledger.type(t) == "EMI" || t.s("category").equals("EMI", true)) { score += 15; reasons += "Looks like a loan debit" }
            if (loanWords.any { it in text } || (lender.isNotBlank() && lender in text)) { score += 10; reasons += "Mentions the loan" }
            val acc = normAccount(t.s("account"))
            if (payAccount.isNotBlank() && acc == payAccount) { score += 10; reasons += "From the loan's account" }
            Candidate(t, score, exact, days, reasons)
        }.filter { it.score > 0 }
            .sortedWith(compareByDescending<Candidate> { it.score }.thenBy { abs(it.daysFromDue) })
            .take(limit).toList()
    }

    /**
     * A bank debit that is almost certainly the payment of [inst] although nobody linked it: the exact EMI amount, within
     * 5 days of the due date, worded like a loan debit. Reminders stop for it (Link payment still offers the match), so
     * an EMI paid by auto-debit does not keep reminding as due.
     */
    fun likelyPaidBy(loan: Map<String, Any?>, inst: Ledger.Installment, txns: List<Map<String, Any?>>): Map<String, Any?>? =
        suggestions(loan, inst, txns, 3).firstOrNull { c ->
            // Same amount and a loan-like debit are not enough (an insurance or SIP debit can match): the debit must also
            // name this loan or its lender, or come from the loan's own account with a loan-like description.
            c.exactAmount && abs(c.daysFromDue) <= 5 && Ledger.isPosted(c.txn) && c.reasons.contains("Looks like a loan debit") &&
                !NOT_A_LOAN.containsMatchIn((c.txn.s("title") + " " + c.txn.s("notes") + " " + c.txn.s("merchant")).lowercase()) &&
                (c.reasons.contains("Mentions the loan") || c.reasons.contains("From the loan's account"))
        }?.txn

    /** Debits that look like an EMI by amount but are other regular payments. */
    private val NOT_A_LOAN = Regex("\\b(insurance|premium|sip|mutual fund|lic|subscription|netflix|spotify|rent|credit card|card bill)\\b")

    /**
     * The instalment a transaction most likely pays: the unpaid (or part-paid) instalment whose due date is nearest
     * to it, within 20 days before to 10 days after. Null when none is that close.
     */
    fun instalmentFor(t: Map<String, Any?>, status: Ledger.LoanStatus): Ledger.Installment? {
        val at = t.l("dateMillis") ?: return null
        return status.schedule.filter { it.status != "PAID" }
            .filter { val d = ((at - it.dueMillis) / DAY).toInt(); d in -20..10 }
            .minByOrNull { abs(at - it.dueMillis) }
    }

    /** Loans a transaction could pay, best first: an instalment near its date with a matching amount. */
    fun loansFor(t: Map<String, Any?>, loans: List<Map<String, Any?>>, txns: List<Map<String, Any?>>, now: Long): List<Pair<Map<String, Any?>, Ledger.Installment?>> {
        val amount = t.n("amountInr") ?: 0.0
        return loans.filter { Ledger.live(it) && Ledger.isPersonal(it) == Ledger.isPersonal(t) }.map { loan ->
            val st = Ledger.loanStatus(loan, txns, now)
            loan to instalmentFor(t, st)
        }.sortedWith(compareByDescending<Pair<Map<String, Any?>, Ledger.Installment?>> { (_, inst) ->
            inst != null && abs((inst.emi) - amount) <= max(1.0, inst.emi * 0.01)
        }.thenByDescending { it.second != null })
    }

    /**
     * The changes that make [txn] the payment of instalment [no] of [loan]. Nothing new is created. Other entries
     * for the same instalment are merged into [txn] (kept, not counted). Refused when the transaction cannot be a
     * payment or is already the payment of a different instalment (unlink it first).
     */
    fun link(
        loan: Map<String, Any?>, inst: Ledger.Installment, txn: Map<String, Any?>, txns: List<Map<String, Any?>>, now: Long, byName: String = ""
    ): Plan {
        val loanId = Ledger.id(loan)
        val tid = Ledger.id(txn)
        if (loanId.isBlank() || tid.isBlank()) return Plan(emptyList(), "This entry is not saved yet.")
        if (Ledger.isPersonal(txn) != Ledger.isPersonal(loan)) return Plan(emptyList(), "Choose a loan in the transaction's space.")
        if (!canBePayment(txn)) return Plan(emptyList(), "Only a payment out of an account or card can be an EMI payment.")
        linkOf(txn)?.let { (l, n) ->
            if (l == loanId && n == inst.no && isBankLinked(txn)) return Plan(emptyList(), "It is already the payment of EMI ${inst.no}.")
            if (isBankLinked(txn)) return Plan(emptyList(), "It is already linked to another EMI. Remove that link first.")
        }
        val title = loan.s("title")
        val fields = LinkedHashMap<String, Any?>()
        fields["type"] = "EMI"
        fields["loanId"] = loanId
        fields["loan"] = title
        fields["installmentNo"] = inst.no.toDouble()
        fields["isPaid"] = true
        fields["dueDateMillis"] = inst.dueMillis
        fields["dueKey"] = "loan:$loanId:${inst.no}"
        fields["dueKind"] = "emi"
        fields["emiLinkedAt"] = now
        if (byName.isNotBlank()) fields["emiLinkedBy"] = byName
        val cat = txn.s("category").trim()
        if (cat.isBlank() || cat.equals("Other", true)) { fields["category"] = "EMI"; fields["categoryConfirmed"] = true }
        // A bank debit counted as "Not an expense" stays out of spending only if it is not the EMI payment: as the
        // payment it now counts once, in place of the merged entry.
        if (txn["notExpense"] == true) fields["notExpense"] = false
        // The linked bank debit is the payment of this instalment: record how it divides (principal is not spending; interest and charges are).
        LoanPayments.instalmentSplit(inst, Ledger.paiseOf(txn))?.let { sp ->
            fields.putAll(sp.fields())
        }
        fields["updatedAt"] = now
        val undo = LinkedHashMap<String, Any?>()
        for (k in fields.keys) undo[k] = txn[k]
        // Kept on the transaction itself, so the link can be removed later (not only by the Undo straight after).
        fields["emiLinkUndo"] = undo.filterKeys { it != "updatedAt" && it != "emiLinkedAt" && it != "emiLinkedBy" }
        undo["emiLinkUndo"] = null
        undo["updatedAt"] = now
        val others = sameInstalment(loanId, inst.no, txns.filter { Ledger.isPersonal(it) == Ledger.isPersonal(txn) }, tid)
        if (others.any { Ledger.id(it).isBlank() || Ledger.hasRefundLink(it) || LoanPayments.isEvent(it) ||
                it["reversed"] == true || it["importedRenewal"] == true || it["loanLinkUndo"] != null } ||
            others.distinctBy(Ledger::id).size != others.size)
            return Plan(emptyList(), "Review the existing instalment records before matching.")
        fields["emiMergedOriginals"] = others.associate { Ledger.id(it) to (it["notExpense"] == true) }
        undo["emiMergedOriginals"] = null
        val changes = ArrayList<Change>()
        changes += Change(txn, fields, undo)
        for (other in others) {
            changes += Change(
                other,
                mapOf("mergedInto" to tid, "notExpense" to true, "updatedAt" to now),
                mapOf("mergedInto" to other["mergedInto"], "notExpense" to other["notExpense"], "updatedAt" to now)
            )
        }
        return Plan(changes)
    }

    /**
     * Removing a link made by [link]: the transaction gets its own type, category and due fields back, and every entry
     * merged into it counts again exactly as before. Entries saved by "Mark paid" are not unlinked here (they are the
     * app's own record of the payment; delete them or mark them not paid instead).
     */
    fun unlink(txn: Map<String, Any?>, txns: List<Map<String, Any?>>, now: Long): Plan {
        val tid = Ledger.id(txn)
        if (!isBankLinked(txn)) return Plan(emptyList(), "This entry was not linked to an EMI here.")
        val blocked = Plan(emptyList(), "Cannot verify this match. Refresh the loan and review the original entries.")
        val (loanId, number) = linkOf(txn) ?: return blocked
        if (tid.isBlank() || !Ledger.isPosted(txn) || Ledger.hasRefundLink(txn) || LoanPayments.isEvent(txn)) return blocked
        val prev = txn["emiLinkUndo"] as? Map<*, *> ?: return blocked
        val originals = txn["emiMergedOriginals"] as? Map<*, *> ?: return blocked
        val merged = txns.filter { Ledger.live(it) && Ledger.isPersonal(it) == Ledger.isPersonal(txn) && it.s("mergedInto") == tid }
        if (originals.size != merged.size || originals.keys != merged.map(Ledger::id).toSet() ||
            originals.values.any { it !is Boolean } || merged.any {
                Ledger.type(it) != "EMI" || it.s("loanId") != loanId || it.n("installmentNo")?.toDouble() != number.toDouble() ||
                    it["notExpense"] != true || isBankLinked(it) || Ledger.hasRefundLink(it) || LoanPayments.isEvent(it)
            }) return blocked
        val allowed = setOf("type", "loanId", "loan", "installmentNo", "isPaid", "dueDateMillis", "dueKey", "dueKind",
            "category", "categoryConfirmed", "notExpense") + LoanPayments.PART_FIELDS
        if ("type" !in prev || prev.keys.any { it !in allowed }) return blocked
        val fields = LinkedHashMap<String, Any?>()
        prev.forEach { (key, value) -> fields[key as String] = value }
        fields["emiMergedOriginals"] = null
        fields["emiLinkedAt"] = null
        fields["emiLinkedBy"] = null
        fields["emiLinkUndo"] = null
        fields["updatedAt"] = now
        val changes = ArrayList<Change>()
        changes += Change(txn, fields, emptyMap())
        merged.forEach { m ->
            changes += Change(m, mapOf("mergedInto" to null, "notExpense" to originals[Ledger.id(m)], "updatedAt" to now), emptyMap())
        }
        return Plan(changes)
    }

    /**
     * Probable double counts for the Accuracy check: an EMI entry saved in the app for a loan instalment and a bank
     * debit of the same amount within 3 days that is not linked to anything. Pairs of (app entry, bank debit).
     */
    fun possibleDoubles(txns: List<Map<String, Any?>>): List<Pair<Map<String, Any?>, Map<String, Any?>>> {
        val appEmis = txns.filter { t ->
            Ledger.isSpend(t) && Ledger.type(t) == "EMI" && t.s("loanId").isNotBlank() && !isBankLinked(t) && t.s("mergedInto").isBlank()
        }
        val used = HashSet<Pair<Boolean, String>>()
        val out = ArrayList<Pair<Map<String, Any?>, Map<String, Any?>>>()
        for (e in appEmis) {
            val amt = e.n("amountInr") ?: continue
            val at = e.l("dateMillis") ?: continue
            val bank = txns.firstOrNull { t ->
                Ledger.isPersonal(t) == Ledger.isPersonal(e) && Ledger.id(t) != Ledger.id(e) &&
                    (Ledger.isPersonal(t) to Ledger.id(t)) !in used && Ledger.isSpend(t) && linkOf(t) == null &&
                    Ledger.type(t) != "EMI" && abs((t.n("amountInr") ?: 0.0) - amt) <= max(1.0, amt * 0.005) &&
                    abs((t.l("dateMillis") ?: Long.MIN_VALUE / 2) - at) <= 3 * DAY
            } ?: continue
            used += Ledger.isPersonal(bank) to Ledger.id(bank)
            out += e to bank
        }
        return out
    }
}
