package com.familyhub.app.money

import java.util.Calendar
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToLong

/**
 * The money maths for accounts, cards, loans and dues, kept free of Android so it can be tested on its own.
 *
 * Rules (each one is checked by LedgerTest):
 * - Spending counts when it happens: a card purchase is an expense on the day it is made.
 * - Paying a card bill (CARD_PAYMENT) lowers the card's outstanding and the bank balance, but is not an expense.
 * - Moving money between your own accounts (TRANSFER) is neither income nor expense.
 * - A bill or EMI counts as spending only once it is marked paid. A reminder is never a payment.
 * - Refunds merged into a purchase reduce what it counts for; balances use the real money that moved.
 */
object Ledger {
    const val DAY = 86_400_000L

    // ---------- record helpers ----------
    fun Map<String, Any?>.s(k: String): String = (this[k] as? String).orEmpty()
    fun Map<String, Any?>.n(k: String): Double? = when (val v = this[k]) {
        is Number -> v.toDouble()
        is String -> v.replace(",", "").trim().toDoubleOrNull()
        else -> null
    }
    fun Map<String, Any?>.l(k: String): Long? = when (val v = this[k]) {
        is Number -> v.toLong()
        is String -> v.trim().toLongOrNull()
        else -> null
    }
    fun Map<String, Any?>.b(k: String): Boolean = this[k] == true

    fun id(r: Map<String, Any?>): String = r.s("id")
    fun type(r: Map<String, Any?>): String = r.s("type").uppercase().ifBlank { "EXPENSE" }
    fun live(r: Map<String, Any?>): Boolean = !r.b("isDeleted")
    fun isPersonal(r: Map<String, Any?>): Boolean = r.b("_private")
    fun scopedKey(r: Map<String, Any?>): Pair<Boolean, String> = isPersonal(r) to id(r)

    fun scopedRecord(
        rows: List<Map<String, Any?>>, recordId: String, personal: Boolean
    ): Map<String, Any?>? = if (recordId.isBlank()) null else rows.firstOrNull {
        live(it) && id(it) == recordId && isPersonal(it) == personal
    }
    fun instrumentRouteKey(record: Map<String, Any?>): String =
        (if (isPersonal(record)) "private:" else "family:") + id(record)

    fun instrumentForRoute(rows: List<Map<String, Any?>>, type: String, key: String): Map<String, Any?>? =
        rows.singleOrNull { live(it) && it.s("type") == type &&
            (if (key.startsWith("private:") || key.startsWith("family:")) instrumentRouteKey(it) == key else id(it) == key) }

    fun amount(r: Map<String, Any?>): Double = r.n("amountInr") ?: 0.0

    /**
     * Money is added up in whole paise (a Long), never by adding Doubles, so totals cannot drift
     * (0.10 + 0.20 − 0.30 is exactly zero). Rupee figures are made from the paise total at the end.
     */
    fun paise(v: Double): Long = Math.round(v * 100.0)
    fun rupees(p: Long): Double = p / 100.0
    fun paiseOf(r: Map<String, Any?>): Long = paise(amount(r))

    /** The principal part of a saved loan payment, in paise (0 when saved without a split; never more than the payment). It is not consumption. */
    fun loanPrincipalPaise(r: Map<String, Any?>): Long {
        if (type(r) != "EMI") return 0L
        val p = (r["principalPaise"] as? Number)?.toLong() ?: return 0L
        return p.coerceIn(0L, paiseOf(r))
    }

    /** A refundable excess the person declared on a loan payment, in paise: money paid above what was owed, due back from the lender. It is neither spending nor a lower loan balance. */
    fun loanExcessPaise(r: Map<String, Any?>): Long {
        if (type(r) != "EMI") return 0L
        val x = (r["excessPaise"] as? Number)?.toLong() ?: return 0L
        return x.coerceIn(0L, paiseOf(r) - loanPrincipalPaise(r))
    }

    /** Refundable excess still due back from lenders, in paise: declared on posted, live, unreversed loan payments, less any refund received against them. */
    fun loanExcessDuePaise(records: List<Map<String, Any?>>): Long =
        records.filter { isPosted(it) && it.s("mergedInto").isBlank() && !it.b("reversed") }.sumOf(::loanExcessRemainingPaise)

    /** How far a recorded prepayment or closing payment lowers the loan balance: its principal, or the whole amount for records saved before the split. */
    fun loanLiabilityPaise(r: Map<String, Any?>): Long = if ((r["principalPaise"] as? Number) != null) loanPrincipalPaise(r) else paiseOf(r)
    /** Adds rupee amounts in whole paise (see [paise]); a missing or non-finite amount counts as zero. */
    inline fun <T> sumRupees(items: Iterable<T>, amount: (T) -> Double?): Double =
        rupees(items.sumOf { t -> amount(t)?.takeIf { it.isFinite() }?.let(::paise) ?: 0L })

    /** Money types that only move money around and never count as income or spending. */
    val MOVES = setOf("TRANSFER", "CARD_PAYMENT", "ADJUSTMENT")

    private val unpostedStatuses = setOf("PENDING", "PROCESSING", "AUTHORIZED", "FAILED", "DECLINED", "VOID", "CANCELED", "CANCELLED")

    fun isPaidDue(r: Map<String, Any?>): Boolean =
        r["isPaid"] != false && r.s("status").trim().uppercase(java.util.Locale.ROOT) !in unpostedStatuses

    /** Reversing a recorded loan payment corrects the bookkeeping, not the real bank statement. */
    fun isReversedLoanPayment(r: Map<String, Any?>): Boolean = type(r) == "EMI" && r.b("reversed")

    fun isPosted(r: Map<String, Any?>): Boolean = live(r) && isPaidDue(r) && !isReversedLoanPayment(r)

    enum class PostingStatus(val title: String) { POSTED("Posted"), PENDING("Pending"), FAILED("Failed") }

    fun canChangePostingStatus(record: Map<String, Any?>): Boolean =
        live(record) && type(record) in setOf("EXPENSE", "INCOME") && !hasRefundLink(record) &&
            !hasUnsupportedLenderCredit(record) && !record.b("importedRenewal") &&
            listOf("dueKey", "loanId", "mergedInto", "duplicateOf", "subscriptionId")
                .all { record.s(it).isBlank() }

    fun postingStatusChange(record: Map<String, Any?>, status: PostingStatus): Map<String, Any?> {
        require(canChangePostingStatus(record)) { "Review the linked payment or refund before changing posting status." }
        return mapOf("status" to status.name, "isPaid" to (status == PostingStatus.POSTED))
    }

    /** Counts as spending in reports and budgets. */
    fun isSpend(r: Map<String, Any?>): Boolean {
        if (!isPosted(r) || r.b("notExpense")) return false
        return when (type(r)) {
            // Money put into savings is kept, not spent; it shows in the savings figure.
            "EXPENSE", "BILL", "EMI" -> true
            else -> false
        }
    }

    fun isIncome(r: Map<String, Any?>): Boolean = isPosted(r) && !r.b("notExpense") && !r.b("isRefund") && type(r) == "INCOME"

    /**
     * Money back for a purchase (a refund or reversal) that has not been merged into that purchase.
     * It lowers spending in the month it arrives and is never income. A merged refund ("refundOf" set)
     * is already taken off its purchase, so it is not counted again.
     */
    fun isRefund(r: Map<String, Any?>): Boolean = isPosted(r) && r.b("isRefund") && type(r) == "INCOME" && r.s("refundOf").isBlank()

    /** Existing linked credits use excess-first allocation: returned excess is not a second spending reduction.
     * This uses the existing aggregate refund field so older Android/web clients retain compatible records.
     * A lender principal correction is a separate operation, not an ordinary purchase refund.
     */
    fun loanExcessRemainingPaise(r: Map<String, Any?>): Long =
        max(0L, loanExcessPaise(r) - max(0L, paise(r.n("refundAmount") ?: 0.0)))

    /** Remaining linkable credit: the non-principal cash, including money due back from the lender. */
    fun refundableRemainingPaise(r: Map<String, Any?>): Long =
        max(0L, paiseOf(r) - loanPrincipalPaise(r) - max(0L, paise(r.n("refundAmount") ?: 0.0)))

    /** What a purchase counts for after merged refunds. */
    fun spendAmount(r: Map<String, Any?>): Double =
        rupees(max(0L, paiseOf(r) - loanPrincipalPaise(r) -
            max(loanExcessPaise(r), max(0L, paise(r.n("refundAmount") ?: 0.0)))))

    fun transactionDisplayAmount(r: Map<String, Any?>): Double =
        if (isSpend(r)) spendAmount(r) else amount(r)

    data class RefundChange(val purchase: Map<String, Any?>, val credit: Map<String, Any?>)

    /**
     * Older released readers cannot account for declared lender excess or a pending
     * lender credit. Existing amounts remain readable, not rewritten. A malformed
     * marker is not treated as zero/false at a write boundary.
     */
    fun hasUnsupportedLenderCredit(row: Map<String, Any?>): Boolean {
        val excess = row["excessPaise"]
        val zero = when (excess) {
            null -> true
            is Byte, is Short, is Int, is Long -> (excess as Number).toLong() == 0L
            else -> false
        }
        return !zero || row["pendingLoanCredit"] !in listOf(null, false)
    }

    /** Plan against records read in the same transaction that will persist both updates. */
    fun refundChange(purchase: Map<String, Any?>, credit: Map<String, Any?>, unlink: Boolean): RefundChange? {
        val purchaseId = id(purchase)
        require(purchaseId.isNotBlank() && id(credit).isNotBlank() && purchaseId != id(credit) &&
            sameScope(purchase, credit)) { "Choose two different entries in the same space." }
        val expense = type(purchase) in setOf("EXPENSE", "BILL", "EMI") && !purchase.b("notExpense")
        require(live(purchase) && live(credit) && expense && (unlink || (isPosted(purchase) && !purchase.b("reversed") && purchase.s("mergedInto").isBlank())) && type(credit) == "INCOME") {
            "Choose an active expense and refund credit."
        }
        if (!unlink) require(isPosted(credit)) {
            "Only a confirmed refund credit can be linked."
        }
        val linked = credit.s("refundOf")
        val gross = paiseOf(purchase)
        val applied = paise(purchase.n("refundAmount") ?: 0.0)
        val repair = canRepairRefund(purchase, credit)
        if (unlink && linked.isBlank() || !unlink && linked == purchaseId && !repair) return null
        require(if (unlink) linked == purchaseId else linked.isBlank() || repair) { "This credit is linked to another purchase." }
        require(!hasUnsupportedLenderCredit(purchase) && !hasUnsupportedLenderCredit(credit)) {
            "This lender credit needs reconciliation with a compatible app before linking or unlinking."
        }
        val creditAmount = if (unlink) credit.l("refundAppliedPaise") ?: paiseOf(credit) else paiseOf(credit)
        require(creditAmount > 0 && gross > 0 && applied in 0L..gross) { "Review the saved refund amounts first." }
        val next = if (unlink) {
            require(applied >= creditAmount || applied == 0L && credit.l("refundAppliedPaise") == null) {
                "This refund total needs reconciliation before unlinking."
            }
            (applied - creditAmount).coerceAtLeast(0)
        } else {
            require(creditAmount <= refundableRemainingPaise(purchase)) { "The credit exceeds the remaining refundable amount (principal corrections are separate)." }
            applied + creditAmount
        }
        // Only ordinary, backwards-compatible refunds may change. Existing pending
        // lender credit and excess allocations were rejected above; do not create
        // a new pending state or reinterpret legacy principal/charges.
        return RefundChange(
            mapOf("refundAmount" to rupees(next)),
            mapOf(
                "refundOf" to if (unlink) "" else purchaseId,
                "refundAppliedPaise" to if (unlink) null else creditAmount,
                "isRefund" to true,
                "pendingLoanCredit" to false,
                "notExpense" to true
            )
        )
    }

    fun canRepairRefund(purchase: Map<String, Any?>, credit: Map<String, Any?>): Boolean =
        id(purchase).isNotBlank() && credit.s("refundOf") == id(purchase) && sameScope(purchase, credit) &&
            credit.l("refundAppliedPaise") == null && paise(purchase.n("refundAmount") ?: 0.0) == 0L

    fun pendingLoanCreditPaise(row: Map<String, Any?>): Long =
        if (row.b("pendingLoanCredit") && type(row) == "INCOME" && isPosted(row) &&
            row.s("refundOf").isBlank() && !row.b("reversed") && row.s("mergedInto").isBlank())
            paiseOf(row).coerceAtLeast(0L) else 0L

    fun hasRefundLink(row: Map<String, Any?>): Boolean =
        row.b("pendingLoanCredit") || row.s("refundOf").isNotBlank() || (row.n("refundAmount") ?: 0.0) > 0

    private val renewalNoise = setOf("upi", "pos", "ecom", "payment", "autopay", "debit", "purchase", "refund", "from", "for")
    private val renewalSeparator = Regex("[^\\p{L}\\p{M}\\p{N}]+")
    private val renewableCycles = setOf("", "monthly", "quarterly", "yearly", "annual", "annually", "half-yearly", "half yearly")
    private val unconfirmedRenewal = unpostedStatuses + "REVERSED"

    private fun renewalMerchant(value: String): String =
        java.text.Normalizer.normalize(value.lowercase(java.util.Locale.ROOT), java.text.Normalizer.Form.NFC)
            .split(renewalSeparator).filter { it.isNotBlank() && it !in renewalNoise }.joinToString(" ")

    /** Match known merchant descriptors without joining similarly named businesses. */
    fun merchantHistoryKey(record: Map<String, Any?>): String =
        renewalMerchant(record.s("merchant").ifBlank { record.s("title") }.substringBefore('@'))

    data class MerchantHistory(val key: String, val name: String, val count: Int, val netPaise: Long)

    fun merchantHistory(records: List<Map<String, Any?>>): List<MerchantHistory> =
        records.filter(::isSpend).groupBy(::merchantHistoryKey).filterKeys(String::isNotBlank).map { (key, rows) ->
            val latest = rows.maxBy { it.l("dateMillis") ?: 0L }
            MerchantHistory(key, latest.s("merchant").ifBlank { latest.s("title") }, rows.size,
                rows.sumOf { paise(spendAmount(it)) })
        }.sortedWith(compareByDescending<MerchantHistory> { it.netPaise }.thenBy { it.key })

    /** The same occurrence identity is used by imports and the due editor on both platforms. */
    fun renewalDocumentId(key: String): String = "web_due_" + encodeRecordKey(key)

    private fun encodeRecordKey(key: String): String =
        java.net.URLEncoder.encode(key, "UTF-8").replace("+", "%20")
            .replace("%21", "!").replace("%27", "'").replace("%28", "(").replace("%29", ")").replace("%7E", "~")

    /** Fill missing transfer endpoints without changing the transaction or its existing account links. */
    fun reconcileTransfer(entry: Map<String, Any?>, from: Map<String, Any?>, to: Map<String, Any?>): Map<String, Any?> {
        require(live(entry) && type(entry) == "TRANSFER" && listOf(from, to).all {
            live(it) && sameScope(entry, it) && it.s("type") == "account" && id(it).isNotBlank()
        } && id(from) != id(to)) { "Choose two different accounts in this transaction’s space." }
        fun matches(key: String, title: String, account: Map<String, Any?>): Boolean {
            val stored = entry.s(key)
            return if (stored.isNotBlank()) stored == id(account)
            else entry.s(title).isBlank() || entry.s(title) == account.s("title")
        }
        require(matches("accountId", "account", from) && matches("toAccountId", "toAccount", to)) {
            "An existing transfer endpoint changed. Reopen the transaction."
        }
        return mapOf("accountId" to id(from), "account" to from.s("title"),
            "toAccountId" to id(to), "toAccount" to to.s("title"))
    }

    data class RenewalMatch(val subscriptionId: String, val key: String, val dueMillis: Long) {
        fun fields(): Map<String, Any?> =
            mapOf("subscriptionId" to subscriptionId, "dueKey" to key, "dueKind" to "subscription", "dueDateMillis" to dueMillis, "importedRenewal" to true)
    }

    fun matchImportedRenewal(entry: Map<String, Any?>, items: List<Map<String, Any?>>, now: Long): RenewalMatch? {
        if (!live(entry) || type(entry) != "EXPENSE" || entry["isPaid"] != true || entry.b("notExpense") ||
            entry.b("isRefund") || hasRefundLink(entry) || entry.s("dueKey").isNotBlank() ||
            entry.s("status").trim().uppercase(java.util.Locale.ROOT) in unconfirmedRenewal) return null
        val amount = amount(entry)
        val date = entry.l("dateMillis") ?: return null
        if (!amount.isFinite() || amount <= 0 || amount > 1e10 || date !in 1..endOfDay(now)) return null
        val merchant = renewalMerchant(entry.s("merchant").ifBlank { entry.s("title") })
        if (merchant.length < 3 || merchant in setOf("payment", "refund", "unknown", "other")) return null
        val start = startOfDay(shiftLocalDays(date, -3))
        val end = endOfDay(shiftLocalDays(date, 3))
        return items.mapNotNull { sub ->
            if (!sameScope(entry, sub) || !live(sub) || sub.s("type") != "subscription" ||
                sub.s("status").let { it.isNotBlank() && !it.equals("Active", true) } ||
                id(sub).isBlank() || !amount(sub).isFinite() || paiseOf(sub) != paise(amount) ||
                listOf(sub.s("title"), sub.s("provider")).none { renewalMerchant(it) == merchant }) return@mapNotNull null
            val cycle = sub.s("cycle").trim().lowercase(java.util.Locale.ROOT)
            if (cycle !in renewableCycles) return@mapNotNull null
            val anchor = sub.l("renewalMillis")?.takeIf { it in 1..end } ?: return@mapNotNull null
            val due = nextOccurrence(anchor, cycleMonths(cycle), start)
            if (due !in start..end) return@mapNotNull null
            RenewalMatch(id(sub), subscriptionDueKey(sub, due), due)
        }.singleOrNull()
    }

    data class RenewalOption(val match: RenewalMatch, val title: String, val scheduledAmount: Double)

    /** Explicit review can link a known payment when its merchant text or price has changed. */
    fun renewalReviewOptions(
        payment: Map<String, Any?>,
        items: List<Map<String, Any?>>,
        expenses: List<Map<String, Any?>>,
        now: Long
    ): List<RenewalOption> {
        val charged = payment.l("dateMillis")?.takeIf { it in 1..endOfDay(now) } ?: return emptyList()
        val gross = amount(payment)
        if (type(payment) != "EXPENSE" || !isSpend(payment) || !isPaidDue(payment) || !gross.isFinite() ||
            gross <= 0 || gross > 1e10 || id(payment).isBlank() || payment.b("isRefund") ||
            listOf("dueKey", "loanId", "mergedInto", "subscriptionId").any { payment.s(it).isNotBlank() } ||
            payment.s("status").trim().uppercase(java.util.Locale.ROOT) in unconfirmedRenewal) return emptyList()
        val from = startOfDay(shiftLocalDays(charged, -35))
        val to = endOfDay(shiftLocalDays(charged, 35))
        val used = expenses.filter { sameScope(payment, it) }.mapNotNull { it.s("dueKey").takeIf(String::isNotBlank) }.toSet()
        return buildList {
            for (sub in items) {
                if (!sameScope(payment, sub) || !live(sub) || sub.s("type") != "subscription" || id(sub).isBlank() ||
                    sub.s("status").let { it.isNotBlank() && !it.equals("Active", true) }) continue
                val cycle = sub.s("cycle").trim().lowercase(java.util.Locale.ROOT)
                if (cycle !in renewableCycles) continue
                val anchor = sub.l("renewalMillis")?.takeIf { it in 1..to } ?: continue
                val scheduled = amount(sub).takeIf { it.isFinite() && it in 0.0..1e10 } ?: continue
                val claims = sub["renewalClaims"] as? Map<*, *>
                val months = cycleMonths(cycle)
                var (count, date) = occurrenceAtOrAfter(anchor, months, from)
                while (date in from..to && count < 1200) {
                    val key = subscriptionDueKey(sub, date)
                    if (key !in used && claims?.containsKey(monthKey(date)) != true) {
                        add(RenewalOption(RenewalMatch(id(sub), key, date), sub.s("title").ifBlank { "Subscription" }, scheduled))
                    }
                    count++
                    date = addMonths(anchor, months * count)
                }
            }
        }.sortedWith(compareBy<RenewalOption> { kotlin.math.abs(it.match.dueMillis - charged) }.thenBy { it.title })
    }

    fun statementReferenceKey(value: String): String {
        val reference = value.trim().lowercase(java.util.Locale.ROOT)
        if (reference.length < 6) return ""
        return java.security.MessageDigest.getInstance("SHA-256").digest(reference.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(java.util.Locale.ROOT, it.toInt() and 255) }
    }

    private fun matchingReference(a: Map<String, Any?>, b: Map<String, Any?>, minLength: Int): Boolean? {
        val rawA = a.s("refNo").trim()
        val rawB = b.s("refNo").trim()
        val keyA = a.s("statementReferenceKey")
        val keyB = b.s("statementReferenceKey")
        if (keyA.isBlank() && keyB.isBlank()) {
            return if (rawA.length >= minLength && rawB.length >= minLength) rawA.equals(rawB, true) else null
        }
        val first = keyA.ifBlank { statementReferenceKey(rawA) }
        val second = keyB.ifBlank { statementReferenceKey(rawB) }
        return if (first.isNotBlank() && second.isNotBlank()) first == second else null
    }

    /** Auto-apply only an explicit confirmed refund whose reference matches the original charge. */
    fun renewalRefundPurchase(credit: Map<String, Any?>, expenses: List<Map<String, Any?>>): Map<String, Any?>? {
        val date = credit.l("dateMillis") ?: return null
        val merchant = renewalMerchant(credit.s("merchant").ifBlank { credit.s("title") })
        if (!isRefund(credit) || credit["isPaid"] != true || merchant.length < 3 ||
            credit.s("status").trim().uppercase(java.util.Locale.ROOT) in unconfirmedRenewal) return null
        return expenses.singleOrNull { purchase ->
            val charged = purchase.l("dateMillis") ?: return@singleOrNull false
            purchase.b("importedRenewal") && sameScope(purchase, credit) && isSpend(purchase) &&
                matchingReference(purchase, credit, 6) == true &&
                renewalMerchant(purchase.s("merchant").ifBlank { purchase.s("title") }) == merchant &&
                date in startOfDay(charged)..endOfDay(shiftLocalDays(charged, 60)) &&
                amount(credit).isFinite() && paiseOf(credit) in 1..paise(spendAmount(purchase))
        }
    }

    data class SubscriptionPayments(val recent: List<Map<String, Any?>>, val nextRenewal: Long?, val priceDifference: Double?)

    fun subscriptionPayments(subscription: Map<String, Any?>, transactions: List<Map<String, Any?>>, now: Long): SubscriptionPayments {
        val subscriptionId = id(subscription)
        val history = transactions.filter {
            subscriptionId.isNotBlank() && sameScope(subscription, it) && isSpend(it) &&
                it.s("dueKind") == "subscription" && it.s("subscriptionId") == subscriptionId &&
                (it.l("dateMillis") ?: 0L) in 1..endOfDay(now)
        }.sortedByDescending { it.l("dateMillis") ?: 0L }
        val difference = history.firstOrNull()?.let { latest ->
            subscription.n("amountInr")?.takeIf { it.isFinite() && it >= 0.0 }?.let { rupees(paiseOf(latest) - paise(it)) }
        }?.takeUnless { it == 0.0 }
        val anchor = subscription.l("renewalMillis")
        val cycle = subscription.s("cycle").trim().lowercase(java.util.Locale.ROOT)
        val active = subscription.s("status").trim().let { it.isEmpty() || it.equals("Active", true) }
        if (!active || subscriptionId.isBlank() || anchor == null || anchor <= 0 || cycle !in renewableCycles) {
            return SubscriptionPayments(history.take(12), null, difference)
        }
        val months = cycleMonths(cycle)
        val skipped = transactions.filter { sameScope(subscription, it) && it.b("skipped") &&
            it.s("dueKind") == "subscription" && it.s("subscriptionId") == subscriptionId }
        val used = (history + skipped).map { row -> row.s("dueKey").ifBlank {
            row.l("dueDateMillis")?.let { subscriptionDueKey(subscription, it) }.orEmpty()
        } }.toSet()
        val claims = subscription["renewalClaims"] as? Map<*, *>
        var (index, date) = occurrenceAtOrAfter(anchor, months, startOfDay(now))
        while (index < 1200 && (subscriptionDueKey(subscription, date) in used || claims?.containsKey(monthKey(date)) == true)) {
            date = addMonths(anchor, ++index * months)
        }
        return SubscriptionPayments(history.take(12), date.takeIf { index < 1200 }, difference)
    }

    private fun subscriptionDueKey(sub: Map<String, Any?>, due: Long): String = "sub:${id(sub)}:${monthKey(due)}"

    // ---------- matching records to accounts and cards ----------

    private fun sameScope(a: Map<String, Any?>, b: Map<String, Any?>): Boolean =
        isPersonal(a) == isPersonal(b)

    private fun matchesAccount(ref: Map<String, Any?>, account: Map<String, Any?>, idField: String, titleField: String): Boolean {
        val savedId = ref.s(idField)
        return if (savedId.isNotBlank()) savedId == id(account)
        else ref.s(titleField).isNotBlank() && ref.s(titleField) == account.s("title")
    }

    /** A saved instrument ID takes precedence over legacy display names. */
    fun touchesAccount(t: Map<String, Any?>, account: Map<String, Any?>, debitCards: List<Map<String, Any?>>): Boolean {
        if (!sameScope(t, account)) return false
        if (t.s("accountId").isNotBlank()) return matchesAccount(t, account, "accountId", "account")
        val card = t.s("cardId").ifBlank { t.s("card") }
        if (card.isNotBlank() && card != "None") {
            val debit = debitCards.singleOrNull { sameScope(t, it) && touchesCard(t, it) }
            if (debit != null) return matchesAccount(debit, account, "accountId", "account")
            if (t.s("cardId").isNotBlank()) return false
        }
        return matchesAccount(t, account, "accountId", "account")
    }

    fun isTransferDestination(t: Map<String, Any?>, account: Map<String, Any?>): Boolean =
        type(t) == "TRANSFER" && sameScope(t, account) && matchesAccount(t, account, "toAccountId", "toAccount")

    fun touchesCard(t: Map<String, Any?>, card: Map<String, Any?>): Boolean {
        if (!sameScope(t, card)) return false
        val savedId = t.s("cardId")
        if (savedId.isNotBlank()) return savedId == id(card)
        val legacy = t.s("card")
        return legacy.isNotBlank() && legacy != "None" && (legacy == id(card) || legacy == card.s("title"))
    }

    /** Type corrections must not reinterpret existing postings, including rows that may be restored. */
    fun instrumentHasHistory(instrument: Map<String, Any?>, records: List<Map<String, Any?>>): Boolean {
        val sourceId = id(instrument)
        val title = instrument.s("title").takeUnless { it.isBlank() || it == "None" }
        if (sourceId.isBlank()) return true
        val links = listOf("cardId" to "card", "accountId" to "account", "toAccountId" to "toAccount")
        return records.any { row ->
            sameScope(row, instrument) && links.any { (id, label) ->
                val linked = row.s(id)
                linked == sourceId || (linked.isBlank() && title != null && row.s(label) == title)
            }
        }
    }

    /** A transfer, adjustment, card settlement or card statement needs its original accounting links. */
    fun canPickPaymentSource(record: Map<String, Any?>): Boolean =
        live(record) && type(record) !in MOVES && record.s("dueKind") != "card" && !isSavedCardBill(record)

    fun fundingSources(items: List<Map<String, Any?>>, personal: Boolean): List<Map<String, Any?>> =
        items.filter { live(it) && isPersonal(it) == personal && it.s("type") in setOf("account", "card", "debit_card") }

    fun savedFundingSource(record: Map<String, Any?>, sources: List<Map<String, Any?>>): Map<String, Any?>? {
        val cards = sources.filter { it.s("type") != "account" && touchesCard(record, it) }
        if (cards.isNotEmpty() || record.s("cardId").isNotBlank()) return cards.singleOrNull()
        return sources.singleOrNull { it.s("type") == "account" && touchesAccount(record, it, emptyList()) }
    }

    /** Apply an explicit funding choice. Blank fields clear prior references during a merge. */
    fun fundingFields(source: Map<String, Any?>?, sources: List<Map<String, Any?>>, previousMethod: String): Map<String, Any?> {
        val fields = mutableMapOf<String, Any?>(
            "account" to "None", "accountId" to "", "card" to "None", "cardId" to "",
            "cardKind" to "", "paymentMethod" to ""
        )
        when (source?.s("type")) {
            "card", "debit_card" -> {
                val debit = source.s("type") == "debit_card"
                fields["card"] = source.s("title")
                fields["cardId"] = id(source)
                fields["cardKind"] = if (debit) "debit" else "credit"
                fields["paymentMethod"] = if (debit) "Debit card" else "Credit card"
                if (debit) sources.singleOrNull {
                    it.s("type") == "account" && sameScope(source, it) && matchesAccount(source, it, "accountId", "account")
                }?.let {
                    fields["account"] = it.s("title")
                    fields["accountId"] = id(it)
                }
            }
            "account" -> {
                fields["account"] = source.s("title")
                fields["accountId"] = id(source)
                fields["paymentMethod"] = when {
                    source.s("category").equals("Cash", true) || source.s("title").equals("Cash", true) -> "Cash"
                    previousMethod in setOf("UPI", "Net banking") -> previousMethod
                    else -> ""
                }
            }
        }
        return fields
    }

    private fun isCardPurchase(t: Map<String, Any?>): Boolean =
        t.s("paymentMethod") == "Credit card" || (t.s("paymentMethod").isBlank() && t.s("cardKind") == "credit")

    // ---------- accounts ----------

    data class AccountBalance(
        val id: String, val title: String, val kind: String,
        val opening: Double, val moneyIn: Double, val moneyOut: Double, val balance: Double
    )

    /**
     * Opening balance plus money in, minus money out, counting only entries on or after the opening date.
     * Credit card purchases do not touch the bank until the card bill is paid.
     */
    fun accountBalance(
        account: Map<String, Any?>, txns: List<Map<String, Any?>>, debitCards: List<Map<String, Any?>>,
        upTo: Long = Long.MAX_VALUE
    ): AccountBalance {
        val opening = account.n("openingBalance") ?: 0.0
        // The opening balance is the balance at the start of that day.
        val from = account.l("openingDateMillis")?.let { startOfDay(it) } ?: 0L
        var inflow = 0L
        var outflow = 0L
        val aid = id(account)
        for (t in txns) {
            if (!isPosted(t) || t.s("dueKind") == "card") continue
            val at = t.l("dateMillis") ?: 0L
            if (at < from || at > upTo) continue
            val ty = type(t)
            val a = paiseOf(t)
            // Money arriving from a transfer.
            if (isTransferDestination(t, account)) {
                inflow += a
                continue
            }
            if (!touchesAccount(t, account, debitCards)) continue
            when (ty) {
                "INCOME" -> inflow += a
                "ADJUSTMENT" -> if (a >= 0) inflow += a else outflow += -a
                "TRANSFER", "CARD_PAYMENT" -> outflow += a
                else -> if (!isCardPurchase(t)) outflow += a
            }
        }
        return AccountBalance(
            aid, account.s("title"), account.s("category").ifBlank { "Savings" }, opening,
            rupees(inflow), rupees(outflow), rupees(paise(opening) + inflow - outflow)
        )
    }

    data class AccountAdjustment(val documentId: String, val amount: Double, val dateMillis: Long)

    fun reportCutoff(account: Map<String, Any?>, at: Long): Long =
        if (account.s("lastSeenBalanceFrom").equals("Statement", true)) endOfDay(at) else at

    fun accountAdjustment(
        account: Map<String, Any?>, calculated: Double, target: Double, now: Long, reportedAt: Long? = null
    ): AccountAdjustment? {
        require(calculated.isFinite() && target.isFinite() && kotlin.math.abs(target) <= 1e10) { "Enter a valid balance." }
        require(id(account).isNotBlank() && live(account) && account.s("type") == "account") { "Choose an active account." }
        val at = reportedAt?.let { reportCutoff(account, it) } ?: now
        val openingAt = account.l("openingDateMillis")?.let(::startOfDay) ?: 0L
        require(at in openingAt..endOfDay(now)) { "This date is outside the account's recorded history." }
        val difference = paise(target) - paise(calculated)
        if (difference == 0L) return null
        val stamp = reportedAt?.let { "report:$it" } ?: "manual:${startOfDay(now)}:${paise(calculated)}"
        val key = encodeRecordKey("${id(account)}:$stamp:${paise(target)}")
        require(key.length <= 950) { "This account identifier is too long." }
        return AccountAdjustment("balance_adjustment_$key", rupees(difference), at)
    }

    // ---------- credit cards ----------

    data class CardStatus(
        val id: String, val title: String, val limit: Double?,
        val outstanding: Double, val available: Double?,
        val lastStatementMillis: Long, val nextStatementMillis: Long, val dueMillis: Long,
        val statementAmount: Double, val paidSinceStatement: Double, val amountDue: Double, val minDue: Double,
        val unbilled: Double, val history: List<CardCycle>, val creditBalance: Double, val minimumIsEstimate: Boolean
    )

    /**
     * How much of a credit limit is in use, in whole percent (outstanding ÷ limit, computed in paise). Null without a
     * positive limit. A credit balance (overpayment) counts as 0 %; above the limit shows above 100 %.
     */
    fun utilizationPct(outstanding: Double, limit: Double?): Int? {
        val lim = limit?.takeIf { it.isFinite() && it > 0 }?.let(::paise)?.takeIf { it > 0 } ?: return null
        val used = max(0L, if (outstanding.isFinite()) paise(outstanding) else 0L)
        return Math.round(used * 100.0 / lim).toInt()
    }

    /** Combined utilisation of the cards that have a limit: total outstanding ÷ total limit. Null when none has one. */
    data class Utilization(val pct: Int, val usedPaise: Long, val limitPaise: Long, val cards: Int)

    fun totalUtilization(statuses: List<CardStatus>): Utilization? {
        val withLimit = statuses.filter { utilizationPct(it.outstanding, it.limit) != null }
        if (withLimit.isEmpty()) return null
        val used = withLimit.sumOf { max(0L, paise(it.outstanding)) }
        val lim = withLimit.sumOf { paise(it.limit!!) }
        return Utilization(Math.round(used * 100.0 / lim).toInt(), used, lim, withLimit.size)
    }

    data class ReportedCardBill(val amount: Double, val minimum: Double?, val dueMillis: Long, val source: String)
    data class ReportedCardCredit(val available: Double, val seenAt: Long)

    fun reportedCardBill(card: Map<String, Any?>): ReportedCardBill? {
        val amount = card.n("bankBillAmount")?.takeIf { it.isFinite() && it >= 0 } ?: return null
        val due = card.l("bankDueMillis")?.takeIf { it > 0 } ?: return null
        val minimum = card.n("bankMinDue")?.takeIf { it.isFinite() && it in 0.0..amount }
        return ReportedCardBill(amount, minimum, due, card.s("bankBillFrom"))
    }

    fun reportedCardCredit(card: Map<String, Any?>, now: Long): ReportedCardCredit? {
        val credit = card.n("lastSeenAvailable")?.takeIf { it.isFinite() } ?: return null
        val seen = card.l("lastSeenAvailableAt")?.takeIf { it in 1..now } ?: return null
        return ReportedCardCredit(credit, seen)
    }

    data class CardCycle(
        val statementMillis: Long, val spent: Double, val paid: Double, val closing: Double, val credit: Double
    )

    data class CardPosting(val record: Map<String, Any?>, val dateMillis: Long, val amountPaise: Long, val kind: String)

    private fun cardPosting(card: Map<String, Any?>, record: Map<String, Any?>): CardPosting? {
        val at = record.l("dateMillis") ?: return null
        if (!isPosted(record) || !touchesCard(record, card)) return null
        val type = type(record)
        val kind = when {
            type == "CARD_PAYMENT" -> "Payment"
            type in MOVES || record.s("dueKind") == "card" -> return null
            type == "INCOME" -> "Credit"
            isCardPurchase(record) || record.s("cardKind") == "credit" || record.s("paymentMethod").isBlank() -> "Charge"
            else -> return null
        }
        val amount = paiseOf(record)
        return if (amount != 0L) CardPosting(record, at, amount, kind) else null
    }

    fun cardPostingLabel(posting: CardPosting): String = when (posting.kind) {
        "Payment" -> "Payments"
        "Credit" -> when {
            posting.record.b("isRefund") -> "Refunds"
            posting.record.s("cardStatementKind") == "cashback" || posting.record.s("category").equals("Cashback", true) -> "Cashback"
            else -> "Other credits"
        }
        else -> when (posting.record.s("cardStatementKind").ifBlank {
            when (posting.record.s("category").trim().lowercase(java.util.Locale.ROOT)) {
                "card fees", "annual fee", "late fee", "processing fee" -> "fee"
                "interest", "finance charges" -> "interest"
                "gst", "igst", "cgst", "sgst" -> "tax"
                else -> ""
            }
        }) {
            "fee" -> "Fees"
            "interest" -> "Interest"
            "tax" -> "GST"
            else -> "Purchases and other charges"
        }
    }

    fun cardStatementBreakdown(activity: List<CardPosting>): Map<String, Double> =
        activity.groupingBy(::cardPostingLabel).fold(0L) { total, posting -> total + posting.amountPaise }
            .mapValues { (_, amount) -> rupees(amount) }

    fun cardCycleActivity(card: Map<String, Any?>, txns: List<Map<String, Any?>>, statement: Long): List<CardPosting> {
        val previous = endOfDay(dayOfMonth(statement, statementDay(card), -1))
        val opening = card.l("openingDateMillis")?.let(::startOfDay) ?: 0L
        return txns.mapNotNull { cardPosting(card, it) }
            .filter { it.dateMillis > previous && it.dateMillis in opening..statement }
            .sortedByDescending { it.dateMillis }
    }

    /** The day [day] of the month that holds [at], clamped to the month's length, at noon. */
    fun dayOfMonth(at: Long, day: Int, monthOffset: Int = 0): Long {
        val c = Calendar.getInstance().apply { timeInMillis = at; add(Calendar.MONTH, monthOffset) }
        val d = day.coerceIn(1, c.getActualMaximum(Calendar.DAY_OF_MONTH))
        c.set(Calendar.DAY_OF_MONTH, d)
        c.set(Calendar.HOUR_OF_DAY, 12); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0)
        return c.timeInMillis
    }

    /** Strict local date for imported financial records. Invalid calendar dates stay in review. */
    fun importedNoon(year: Int, month: Int, day: Int): Long? = try {
        java.time.LocalDate.of(year, month, day).atTime(12, 0)
            .atZone(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli()
    } catch (_: java.time.DateTimeException) {
        null
    }

    private fun shiftLocalDays(at: Long, days: Int): Long =
        Calendar.getInstance().apply { timeInMillis = at; add(Calendar.DAY_OF_MONTH, days) }.timeInMillis

    fun endOfDay(at: Long): Long {
        val c = Calendar.getInstance().apply { timeInMillis = at }
        c.set(Calendar.HOUR_OF_DAY, 23); c.set(Calendar.MINUTE, 59); c.set(Calendar.SECOND, 59); c.set(Calendar.MILLISECOND, 999)
        return c.timeInMillis
    }

    fun startOfDay(at: Long): Long {
        val c = Calendar.getInstance().apply { timeInMillis = at }
        c.set(Calendar.HOUR_OF_DAY, 0); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0)
        return c.timeInMillis
    }

    /** Charges, credits and payments on a card, and the bill that follows from them. */
    fun statementDay(card: Map<String, Any?>): Int = (card.n("statementDay") ?: 1.0).toInt().coerceIn(1, 31)

    /** The bill is due on the card's due day, or about 18 days after the statement when none is saved. */
    fun cardDueDay(card: Map<String, Any?>): Int =
        (card.n("dueDay")?.toInt() ?: (statementDay(card) + 18).let { if (it > 28) it - 28 else it }).coerceIn(1, 31)

    fun cardBillKey(card: Map<String, Any?>, scheduled: Long): String = "card:${id(card)}:${monthKey(scheduled)}"

    private fun cardDueAfter(card: Map<String, Any?>, statement: Long): Long {
        val inMonth = dayOfMonth(statement, cardDueDay(card))
        return if (inMonth > statement) inMonth else dayOfMonth(statement, cardDueDay(card), 1)
    }

    data class CardStatementOccurrence(val key: String, val closedAt: Long)

    /** A reviewed issuer due can replace a generated estimate when it agrees with a unique saved cycle. */
    fun issuerCardOccurrence(card: Map<String, Any?>, dueAt: Long, receivedAt: Long): CardStatementOccurrence? {
        if (!live(card) || card.s("type") != "card" || id(card).isBlank() ||
            card.n("statementDay") == null || card.n("dueDay") == null || receivedAt <= 0) return null
        return (-2..0).mapNotNull { offset ->
            val closed = endOfDay(dayOfMonth(dueAt, statementDay(card), offset))
            val scheduled = cardDueAfter(card, closed)
            if (dueAt <= closed || receivedAt !in startOfDay(closed)..endOfDay(dueAt) ||
                dueAt !in startOfDay(shiftLocalDays(scheduled, -5))..endOfDay(shiftLocalDays(scheduled, 5))) return@mapNotNull null
            CardStatementOccurrence(cardBillKey(card, scheduled), closed)
        }.singleOrNull()
    }

    fun isSavedCardBill(record: Map<String, Any?>): Boolean =
        type(record) == "BILL" && record.s("cardId").isNotBlank() &&
            (record.s("dueKind") == "card" || record.b("notExpense") && (record.s("sourceKey").startsWith("sms-due-") ||
                record.s("sourceKey").startsWith("email-due-")))

    data class SavedCardBillBalance(val remaining: Double, val paid: Double, val statementMillis: Long, val originalDueMillis: Long)

    fun savedCardBillBalance(
        bill: Map<String, Any?>, card: Map<String, Any?>, txns: List<Map<String, Any?>>, now: Long
    ): SavedCardBillBalance? {
        if (!live(bill) || !isSavedCardBill(bill) || !touchesCard(bill, card) || card.s("type") != "card" || !live(card)) return null
        val cycle = bill.s("dueKey").substringAfterLast(':').split('-')
        val cycleStart = if (cycle.size == 2) {
            val year = cycle[0].toIntOrNull()
            val month = cycle[1].toIntOrNull()
            if (year != null && month != null) importedNoon(year, month, 1) else null
        } else null
        val originalDue = bill.l("issuerDueMillis") ?: cycleStart?.let { dayOfMonth(it, cardDueDay(card)) }
            ?: bill.l("dueDateMillis") ?: bill.l("dateMillis") ?: return null
        val sameMonth = endOfDay(dayOfMonth(originalDue, statementDay(card)))
        val fallback = if (sameMonth < originalDue) sameMonth else endOfDay(dayOfMonth(originalDue, statementDay(card), -1))
        val statement = (bill.l("cardStatementMillis") ?: bill.l("_webCardStatementMillis"))?.takeIf { it in 1 until originalDue } ?: fallback
        val through = min(endOfDay(now), originalDue + 20 * DAY)
        val observed = txns.filter { isPosted(it) && type(it) == "CARD_PAYMENT" && touchesCard(it, card) &&
            (it.l("dateMillis") ?: 0L) in (statement + 1)..through }.sumOf(::paiseOf)
        val recorded = max(observed, paise(bill.n("_webPaidAmountInr") ?: 0.0))
        val remaining = if (bill.b("isPaid")) 0L else max(0L, paiseOf(bill) - recorded)
        return SavedCardBillBalance(rupees(remaining), rupees(recorded), statement, originalDue)
    }

    fun cardStatus(card: Map<String, Any?>, txns: List<Map<String, Any?>>, now: Long): CardStatus {
        val stDay = statementDay(card)
        var lastSt = endOfDay(dayOfMonth(now, stDay))
        if (lastSt > now) lastSt = endOfDay(dayOfMonth(now, stDay, -1))
        val nextSt = endOfDay(dayOfMonth(lastSt, stDay, 1))
        val due = cardDueAfter(card, lastSt)
        val openingAt = card.l("openingDateMillis")?.let(::startOfDay) ?: 0L
        val through = endOfDay(now)

        val postings = txns.mapNotNull { cardPosting(card, it) }.filter { it.dateMillis in openingAt..through }
        fun charge(posting: CardPosting): Long = when (posting.kind) {
            "Charge" -> posting.amountPaise
            "Credit" -> -posting.amountPaise
            else -> 0L
        }
        fun payment(posting: CardPosting): Long = if (posting.kind == "Payment") posting.amountPaise else 0L

        val openingP = if (openingAt <= through) paise(card.n("openingOutstanding") ?: 0.0) else 0L
        var chargesToStatement = 0L
        var paidToStatement = 0L
        var unbilled = 0L
        var paidSince = 0L
        for (posting in postings) {
            val c = charge(posting)
            val p = payment(posting)
            if (posting.dateMillis <= lastSt) { chargesToStatement += c; paidToStatement += p }
            else { unbilled += c; paidSince += p }
        }
        val closingP = openingP + chargesToStatement - paidToStatement
        val statementP = max(0L, closingP)
        val netP = closingP + unbilled - paidSince
        val outstandingP = max(0L, netP)
        val dueP = max(0L, statementP - paidSince)
        // Card statements usually ask for 5% (at least ₹200, in whole rupees) unless a bill alert said otherwise.
        val minFromAlert = card.n("lastMinDue")?.takeIf { (card.l("lastMinDueFor") ?: 0L) >= lastSt - 5 * DAY }?.let { paise(it) }
        val minP = if (dueP <= 0L) 0L else min(dueP, minFromAlert ?: max(20_000L, ((dueP * 5 + 50) / 100 + 50) / 100 * 100))
        val statementAmount = rupees(statementP)
        val outstanding = rupees(outstandingP)
        val amountDue = rupees(dueP)
        val minDue = rupees(minP)
        val limit = card.n("limitInr")
        val history = (0 until 6).mapNotNull { k ->
            val end = endOfDay(dayOfMonth(lastSt, stDay, -k))
            // An opening balance does not describe any cycles that closed before its effective date.
            if (end < openingAt) return@mapNotNull null
            val start = endOfDay(dayOfMonth(lastSt, stDay, -k - 1))
            var spent = 0L
            var paid = 0L
            var closing = openingP
            for (posting in postings) {
                val at = posting.dateMillis
                if (at in (start + 1)..end) { spent += charge(posting); paid += payment(posting) }
                if (at <= end) closing += charge(posting) - payment(posting)
            }
            CardCycle(end, rupees(spent), rupees(paid), rupees(max(0L, closing)), rupees(max(0L, -closing)))
        }
        return CardStatus(
            id(card), card.s("title"), limit, outstanding, limit?.let { rupees(max(0L, paise(it) - outstandingP)) },
            lastSt, nextSt, due, statementAmount, rupees(paidSince), amountDue, minDue, rupees(unbilled), history, rupees(max(0L, -netP)), minFromAlert == null
        )
    }

    // ---------- loans ----------

    data class Installment(val no: Int, val dueMillis: Long, val emi: Double, val principal: Double, val interest: Double, val balanceAfter: Double, val status: String,
        /** Money already paid towards this instalment (a part payment leaves the rest to pay). */
        val paid: Double = 0.0)

    /** Records that change the loan balance outside the instalments. */
    val LOAN_EVENTS = setOf("PREPAY", "FORECLOSE")

    data class LoanStatus(
        val id: String, val title: String, val principal: Double, val rate: Double, val tenure: Int, val emi: Double,
        val paidCount: Int, val remaining: Int, val outstandingPrincipal: Double, val interestPayable: Double,
        val totalInterest: Double, val nextDue: Installment?, val overdue: Int, val schedule: List<Installment>,
        /** EMI money still to pay on the schedule (EMIs left × EMI): not the same as principal outstanding. */
        val scheduledLeft: Double = 0.0,
        /** Set when "EMIs already paid" cannot be a count of past EMIs; nothing is marked paid from it. */
        val historyProblem: String? = null,
        /** A count the person can confirm (for example 24 when ₹4,95,840 was typed with a ₹20,660 EMI). */
        val suggestedPaidCount: Int? = null,
        /** The loan is closed: a closing payment or prepayments cleared the principal. The instalments after that date are not part of the schedule. */
        val closed: Boolean = false, val closedMillis: Long? = null,
        /** Principal cleared by recorded prepayments and a closing payment (not by instalments), in rupees. */
        val prepaid: Double = 0.0
    )

    /**
     * "EMIs already paid before adding here" is a COUNT of EMIs that had already fallen due. It never marks a future
     * EMI paid (only a recorded payment does), and a value that cannot be such a count is not applied at all: the
     * person is asked to confirm instead (D08, owner recording 5 Dec 2026: ₹4,95,840 typed as a count marked all 84
     * EMIs of a car loan paid through 2031).
     */
    data class DeclaredHistory(val count: Int, val problem: String?, val suggestion: Int?)

    fun declaredHistory(raw: Double?, tenure: Int, dueSoFar: Int, emi: Double): DeclaredHistory {
        if (raw == null || raw <= 0.0) return DeclaredHistory(0, null, null)
        val whole = raw == kotlin.math.floor(raw)
        if (!whole || raw > tenure) {
            val k = if (emi > 0) (raw / emi).roundToLong().toInt() else 0
            val looksLikeAmount = emi > 0 && k in 1..dueSoFar && abs(raw - k * emi) <= 0.01 * raw
            val msg = if (looksLikeAmount) "\"EMIs already paid\" is ${fmtAmount(raw)}, which looks like an amount (= $k EMIs), not a count. No EMI was marked paid from it."
                else "\"EMIs already paid\" is ${fmtAmount(raw)}, more than the $tenure-month tenure. No EMI was marked paid from it."
            return DeclaredHistory(0, msg, if (looksLikeAmount) k else null)
        }
        val n = raw.toInt()
        if (n > dueSoFar) return DeclaredHistory(dueSoFar,
            "$n EMIs were entered as already paid, but only $dueSoFar have fallen due. Later EMIs stay unpaid until a payment is recorded.", null)
        return DeclaredHistory(n, null, null)
    }

    private fun fmtAmount(v: Double): String =
        if (v == kotlin.math.floor(v)) "%,d".format(java.util.Locale("en", "IN"), v.toLong()) else "%.2f".format(java.util.Locale.ROOT, v)

    /** EMI for a loan: P·r·(1+r)^n / ((1+r)^n − 1) with r the monthly rate. */
    fun emi(principal: Double, annualRatePct: Double, months: Int): Double {
        if (months <= 0) return 0.0
        val r = annualRatePct / 1200.0
        if (r == 0.0) return principal / months
        val f = (1 + r).pow(months)
        return principal * r * f / (f - 1)
    }

    fun round2(v: Double) = (v * 100).roundToLong() / 100.0

    /**
     * The full EMI schedule with each instalment's status. Paid instalments come from EMI entries linked to the loan
     * (by loanId, or loan title) that are marked paid; they are matched by instalment number, else in order.
     */
    fun loanStatus(loan: Map<String, Any?>, txns: List<Map<String, Any?>>, now: Long): LoanStatus {
        val p = loan.n("principal") ?: loan.n("amountInr") ?: 0.0
        val rate = loan.n("interestRate") ?: 0.0
        var n = (loan.n("tenureMonths") ?: 0.0).toInt()
        var e = loan.n("emiAmount") ?: 0.0
        if (n <= 0 && e > 0 && p > 0) {
            // Older entries only have the outstanding amount and EMI: work out how many months are left.
            val r = rate / 1200.0
            n = if (r == 0.0) ceil(p / e).toInt() else {
                val x = 1 - p * r / e
                if (x <= 0) 360 else ceil(-kotlin.math.ln(x) / kotlin.math.ln(1 + r)).toInt()
            }
        }
        if (e <= 0.0 && n > 0) e = emi(p, rate, n)
        n = n.coerceIn(0, 600)
        val first = loan.l("startMillis") ?: loan.l("nextDueMillis") ?: now
        // Entries merged into a linked bank payment (EmiLink) are kept for the record but are not payments.
        val payments = txns.filter {
            live(it) && isPersonal(it) == isPersonal(loan) && type(it) == "EMI" && isPaidDue(it) && it.s("mergedInto").isBlank() &&
                it.s("loanEvent").isBlank() && !it.b("reversed") &&
                (it.s("loanId") == id(loan) || (it.s("loanId").isBlank() && it.s("loan") == loan.s("title")))
        }
        // Recorded prepayments and a closing payment (loanEvent = PREPAY / FORECLOSE). A loan with none behaves exactly as before.
        val events = txns.filter {
            live(it) && isPersonal(it) == isPersonal(loan) && isPaidDue(it) && !it.b("reversed") && it.s("loanEvent") in LOAN_EVENTS && it.s("mergedInto").isBlank() &&
                (it.s("loanId") == id(loan) || (it.s("loanId").isBlank() && it.s("loan") == loan.s("title")))
        }.sortedWith(compareBy({ it.l("dateMillis") ?: 0L }, { id(it) }))
        var nextEvent = 0
        var closedMillis: Long? = null; var prepaidPaise = 0L; var emiNow = e
        // Money paid towards each numbered instalment, in paise (several part payments add up).
        val paidByNo = HashMap<Int, Long>()
        payments.forEach { pm -> pm.n("installmentNo")?.toInt()?.let { no -> paidByNo[no] = (paidByNo[no] ?: 0L) + paiseOf(pm) } }
        var unnumbered = payments.count { it.n("installmentNo") == null }
        val r = rate / 1200.0
        var bal = p
        val today = startOfDay(now)
        val anchorDay = Calendar.getInstance().apply { timeInMillis = first }.get(Calendar.DAY_OF_MONTH)
        val dueSoFar = (1..n).count { dayOfMonth(first, anchorDay, it - 1) < today + DAY }
        val history = declaredHistory(loan.n("paidInstallments"), n, dueSoFar, e)
        // Declared history covers the earliest EMIs that have already fallen due, never a future one.
        var declared = history.count
        val list = ArrayList<Installment>(n)
        // The unrounded principal of each instalment: the outstanding principal is summed from these and rounded once, so it never
        // drifts from the true balance by the accumulated per-row rounding (LOAN-4: up to about Rs 1 on a 240-month loan).
        val exactPrincipal = ArrayList<Double>(n)
        for (i in 1..n) {
            val due = dayOfMonth(first, Calendar.getInstance().apply { timeInMillis = first }.get(Calendar.DAY_OF_MONTH), i - 1)
            // A prepayment recorded on or before this due date lowers the principal before this instalment's interest is worked out.
            while (nextEvent < events.size && (events[nextEvent].l("dateMillis") ?: 0L) <= due && closedMillis == null) {
                val ev = events[nextEvent++]
                val amt = loanLiabilityPaise(ev)
                if (ev.s("loanEvent") == "FORECLOSE" || amt >= paise(bal)) { prepaidPaise += paise(bal); bal = 0.0; closedMillis = ev.l("dateMillis") ?: due }
                else {
                    bal = rupees(paise(bal) - amt); prepaidPaise += amt
                    // Keep the months (EMI falls) or keep the EMI (loan ends sooner, handled by the balance reaching zero).
                    if (ev.s("prepayMode") == "EMI") emiNow = emi(bal, rate, n - i + 1)
                }
            }
            if (bal <= 0.004 && (closedMillis != null || prepaidPaise > 0L)) break // cleared by a closing payment, or the shortened schedule has ended
            val interest = bal * r
            var principalPart = emiNow - interest
            if (i == n || principalPart > bal) principalPart = bal
            bal = max(0.0, bal - principalPart)
            val emiHere = principalPart + interest
            val paidHere = paidByNo[i]
            // Paid in full when the payments reach the EMI (a rupee or 2% short still counts, for rounding);
            // less than that is a part payment and the instalment stays open.
            val full = paidHere != null && paidHere + max(100L, paise(emiHere * 0.02)) >= paise(emiHere)
            val paid = when {
                full -> true
                paidHere != null -> false
                declared > 0 && due < today + DAY -> { declared--; true }
                unnumbered > 0 -> { unnumbered--; true }
                else -> false
            }
            val status = when {
                paid -> "PAID"
                paidHere != null && paidHere > 0 -> "PARTIAL"
                due < today -> "OVERDUE"
                due <= today + 7 * DAY -> "DUE"
                else -> "UPCOMING"
            }
            exactPrincipal.add(principalPart)
            list.add(Installment(i, due, round2(principalPart + interest), round2(principalPart), round2(interest), round2(bal), status, paid = rupees(paidHere ?: 0L)))
        }
        // LOAN-6: a payment dated after the last scheduled due date is never reached by the walk above. It applies to what is still unpaid:
        // a closing payment (or one that covers it all) settles the loan, a part payment lowers the principal left. No interest is invented for
        // the days after maturity: the lender's own figure is what the person pays, and anything above the principal is recorded as interest.
        var lateReducePaise = 0L
        if (closedMillis == null) {
            while (nextEvent < events.size) {
                val ev = events[nextEvent++]
                val unpaid = list.indices.filter { list[it].status != "PAID" }.sumOf { exactPrincipal[it] }
                val remaining = max(0L, paise(unpaid) - lateReducePaise)
                if (remaining <= 0L) continue
                val amt = loanLiabilityPaise(ev)
                if (ev.s("loanEvent") == "FORECLOSE" || amt >= remaining) {
                    prepaidPaise += remaining; lateReducePaise += remaining; closedMillis = ev.l("dateMillis") ?: today; break
                }
                prepaidPaise += amt; lateReducePaise += amt
            }
        }
        // A closing payment settles every instalment up to it, paid on time or not: nothing stays overdue on a closed loan.
        if (closedMillis != null) list.replaceAll { if (it.status != "PAID") it.copy(status = "PAID") else it }
        val paidCount = list.count { it.status == "PAID" }
        val lastPaid = list.lastOrNull { it.status == "PAID" }
        val outstanding = if (list.isEmpty()) (if (closedMillis != null) 0.0 else p) else max(0.0, list.indices.filter { list[it].status != "PAID" }.sumOf { exactPrincipal[it] } - rupees(lateReducePaise))
        return LoanStatus(
            id(loan), loan.s("title"), p, rate, n, round2(e), paidCount, list.size - paidCount, round2(outstanding),
            round2(list.filter { it.status != "PAID" }.sumOf { it.interest }), round2(list.sumOf { it.interest }),
            list.firstOrNull { it.status != "PAID" }, list.count { it.status == "OVERDUE" || (it.status == "PARTIAL" && it.dueMillis < today) }, list,
            scheduledLeft = round2(list.filter { it.status != "PAID" }.sumOf { it.emi }),
            historyProblem = history.problem, suggestedPaidCount = history.suggestion,
            closed = closedMillis != null, closedMillis = closedMillis, prepaid = rupees(prepaidPaise)
        ).also { if (lastPaid == null && list.isEmpty()) Unit }
    }

    // ---------- dues for the month calendar ----------

    data class Due(
        /** Stable key: the same due keeps its key from month to month view. */
        val key: String,
        /** card, emi, bill, subscription, policy */
        val kind: String,
        val title: String,
        val amount: Double,
        val minAmount: Double?,
        val dueMillis: Long,
        /** PAID, UNPAID, OVERDUE */
        val status: String,
        val snoozedUntil: Long?,
        /** Where it comes from: collection and record id, or the card/loan id for generated dues. */
        val sourceCollection: String,
        val sourceId: String,
        val paidTxnId: String?,
        val category: String,
        val personal: Boolean,
        val renewalRefund: Double = 0.0
    )

    private fun monthKey(at: Long): String {
        val c = Calendar.getInstance().apply { timeInMillis = at }
        return "%04d-%02d".format(java.util.Locale.ROOT, c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1)
    }

    /**
     * [at] moved by [months], on [anchorDay] of that month (or its last day if shorter). Used when a premium is
     * paid and moves to the next period, so a due date on the 31st does not stay on the 28th after February.
     */
    fun addMonthsKeepingDay(at: Long, months: Int, anchorDay: Int): Long {
        val c = Calendar.getInstance().apply { timeInMillis = at; set(Calendar.DAY_OF_MONTH, 1); add(Calendar.MONTH, months) }
        c.set(Calendar.DAY_OF_MONTH, anchorDay.coerceIn(1, c.getActualMaximum(Calendar.DAY_OF_MONTH)))
        return c.timeInMillis
    }

    private fun addMonths(at: Long, months: Int): Long =
        Calendar.getInstance().apply { timeInMillis = at; add(Calendar.MONTH, months) }.timeInMillis

    private fun cycleMonths(cycle: String): Int = when (cycle.lowercase()) {
        "yearly", "annual", "annually" -> 12
        "half-yearly", "half yearly" -> 6
        "quarterly" -> 3
        else -> 1
    }

    /**
     * First occurrence of a repeating date on or after [from]. Each repeat is counted from [start] itself, so a
     * date on the 31st falls on the last day of shorter months and returns to the 31st (it used to drift to the
     * 28th for good after February).
     */
    fun nextOccurrence(start: Long, everyMonths: Int, from: Long): Long = occurrenceAtOrAfter(start, everyMonths, from).second

    /** (k, date): the first repeat number k (0 = [start]) whose date is on or after [from]. */
    private fun occurrenceAtOrAfter(start: Long, everyMonths: Int, from: Long): Pair<Int, Long> {
        val step = everyMonths.coerceAtLeast(1)
        var k = 0
        var d = start
        while (d < from && k < 1200) { k++; d = addMonths(start, step * k) }
        return k to d
    }

    /** True when [t] pays part of a loan instalment and the payments together are still short of the EMI. */
    private fun isPartPaidInstalment(t: Map<String, Any?>, items: List<Map<String, Any?>>, expenses: List<Map<String, Any?>>, now: Long): Boolean {
        val loanId = t.s("loanId")
        val no = t.n("installmentNo")?.toInt() ?: return false
        if (loanId.isBlank()) return false
        val loan = items.firstOrNull { it.s("type") == "loan" && live(it) && id(it) == loanId && isPersonal(it) == isPersonal(t) } ?: return false
        return loanStatus(loan, expenses, now).schedule.firstOrNull { it.no == no }?.status.let { it == "PARTIAL" }
    }

    /**
     * Everything due between [from] and [to]: unpaid and paid bills and EMIs saved in Finance,
     * card bills, loan instalments, subscription renewals and insurance premiums.
     * A generated due that was already paid, moved or skipped is represented by its saved entry instead.
     */
    fun dues(data: Map<String, List<Map<String, Any?>>>, from: Long, to: Long, now: Long): List<Due> {
        val expenses = data["expenses"].orEmpty()
        val items = data["items"].orEmpty()
        val out = ArrayList<Due>()
        val today = startOfDay(now)
        fun status(paid: Boolean, due: Long) = if (paid) "PAID" else if (due < today) "OVERDUE" else "UNPAID"

        // Saved bills and EMIs (including ones created by marking a generated due paid, moving or skipping it).
        val materialised = HashSet<Pair<Boolean, String>>()
        for (t in expenses) {
            val ty = type(t)
            if (isReversedLoanPayment(t)) continue // history stays on the loan; do not materialise a reversed due
            val dueKey = t.s("dueKey")
            // A part payment of an EMI does not settle it: the instalment stays in the calendar with the rest still to pay.
            if (ty == "EMI" && live(t) && t.s("mergedInto").isBlank() && isPaidDue(t) && isPartPaidInstalment(t, items, expenses, now)) continue
            if (dueKey.isNotBlank()) materialised.add(isPersonal(t) to dueKey)
            if (!live(t)) continue
            // Merged into the bank payment it duplicates (EmiLink): that payment shows the due instead.
            if (t.s("mergedInto").isNotBlank()) continue
            // A prepayment or closing payment is a payment of its own, not a due: it never appears as a scheduled EMI row.
            if (t.s("loanEvent") in LOAN_EVENTS) continue
            if (ty != "BILL" && ty != "EMI" && dueKey.isBlank()) continue
            val due = t.l("dueDateMillis") ?: t.l("dateMillis") ?: continue
            if (due < from || due > to) continue
            val kind = t.s("dueKind").ifBlank { if (ty == "EMI") "emi" else if (isSavedCardBill(t)) "card" else "bill" }
            val card = if (kind == "card") scopedRecord(items, t.s("cardId"), isPersonal(t)) else null
            val paidByCardPosting = card?.let { savedCardBillBalance(t, it, expenses, now)?.remaining == 0.0 } == true
            val paid = paidByCardPosting || if (ty == "BILL" || ty == "EMI") isPaidDue(t) else true
            out.add(
                Due(
                    dueKey.ifBlank { "exp:" + id(t) }, kind,
                    t.s("title"), if (paid && t.s("dueKind") == "subscription") spendAmount(t) else amount(t), t.n("minDue"), due, status(paid, due), t.l("snoozedUntilMillis"),
                    "expenses", id(t), if (paid) id(t) else null, t.s("category"), isPersonal(t),
                    if (paid && t.s("dueKind") == "subscription") rupees(paise(t.n("refundAmount") ?: 0.0)) else 0.0
                )
            )
        }
        // Card payments also settle the matching card due.
        val payments = expenses.filter { live(it) && type(it) == "CARD_PAYMENT" }

        for (card in items.filter { it.s("type") == "card" && live(it) }) {
            val st = cardStatus(card, expenses, now)
            // The bill for each statement whose due date falls in the range.
            for (k in -1..2) {
                val stAt = endOfDay(dayOfMonth(st.lastStatementMillis, statementDay(card), k))
                val due = cardDueAfter(card, stAt)
                if (due < from || due > to) continue
                val key = cardBillKey(card, due)
                if ((isPersonal(card) to key) in materialised) continue
                val isCurrent = stAt == st.lastStatementMillis
                val amountDue = if (isCurrent) st.statementAmount else if (stAt > now) st.unbilled else 0.0
                if (amountDue <= 0.0 && stAt <= now && !isCurrent) continue
                val paidAmt = payments.filter { touchesCard(it, card) && (it.l("dateMillis") ?: 0L) > stAt && (it.l("dateMillis") ?: 0L) <= due + 20 * DAY }.sumOf { paiseOf(it) }
                val paid = amountDue > 0 && paidAmt + 50 >= paise(amountDue)
                if (amountDue <= 0.0 && stAt <= now) continue
                out.add(
                    Due(key, "card", st.title + " bill", if (isCurrent) st.statementAmount else amountDue,
                        if (isCurrent) st.minDue else null, due, status(paid, due), card.l("snoozedUntilMillis"),
                        "items", id(card), null, "Credit card", isPersonal(card))
                )
            }
        }

        for (loan in items.filter { it.s("type") == "loan" && live(it) }) {
            val ls = loanStatus(loan, expenses, now)
            for (inst in ls.schedule) {
                if (inst.dueMillis < from || inst.dueMillis > to) continue
                val key = "loan:${id(loan)}:${inst.no}"
                if ((isPersonal(loan) to key) in materialised) continue
                val st = when {
                    inst.status == "PAID" -> "PAID"
                    inst.status == "OVERDUE" || (inst.status == "PARTIAL" && inst.dueMillis < startOfDay(now)) -> "OVERDUE"
                    else -> "UNPAID"
                }
                // A part payment leaves only the rest to pay (a ₹2,000 payment on a ₹20,660 EMI is not ₹20,660 due again).
                val left = if (inst.status == "PAID") inst.emi else round2(max(0.0, inst.emi - inst.paid))
                out.add(Due(key, "emi", "${ls.title} EMI ${inst.no}/${ls.tenure}", left, null, inst.dueMillis, st, null, "items", id(loan), null, "Loan & EMI", isPersonal(loan)))
            }
        }

        // Paused and cancelled subscriptions have no renewals due.
        for (sub in items.filter { it.s("type") == "subscription" && live(it) && it.s("status").let { st -> st.isBlank() || st.equals("Active", true) } }) {
            val start = sub.l("renewalMillis") ?: continue
            val every = cycleMonths(sub.s("cycle"))
            var (k, d) = occurrenceAtOrAfter(start, every, from)
            while (d <= to && k < 1200) {
                val key = subscriptionDueKey(sub, d)
                if ((isPersonal(sub) to key) !in materialised) {
                    out.add(Due(key, "subscription", sub.s("title"), sub.n("amountInr") ?: 0.0, null, d, status(false, d), sub.l("snoozedUntilMillis"), "items", id(sub), null, "Subscriptions", isPersonal(sub)))
                }
                k++
                d = addMonths(start, every.coerceAtLeast(1) * k)
            }
        }

        for (pol in items.filter { it.s("type") == "policy" && live(it) }) {
            val d = pol.l("premiumDueMillis") ?: continue
            if (d < from || d > to) continue
            val key = "policy:${id(pol)}:${monthKey(d)}"
            if ((isPersonal(pol) to key) in materialised) continue
            out.add(Due(key, "policy", pol.s("title") + " premium", pol.n("amountInr") ?: 0.0, null, d, status(false, d), pol.l("snoozedUntilMillis"), "items", id(pol), null, "Insurance", isPersonal(pol)))
        }
        return out.sortedWith(compareBy<Due> { it.dueMillis }.thenBy { it.title })
    }

    // ---------- the dashboard ----------

    data class Summary(
        val bank: Double, val cash: Double, val income: Double, val spent: Double, val savings: Double, val savingsPct: Int,
        val cardOutstanding: Double, val loanOutstanding: Double, val emisDue: Double, val cardBillsDue: Double,
        val liabilities: Double, val accounts: List<AccountBalance>, val cards: List<CardStatus>, val loans: List<LoanStatus>
    )

    /**
     * The dashboard for the accounts, cards and loans in [data]. Income and spending count the entries in [data];
     * balances, card bills and EMIs count every entry in [ledgerExpenses] (all entries on those accounts and cards,
     * whoever added them), which defaults to the same entries.
     */
    fun summary(
        data: Map<String, List<Map<String, Any?>>>, monthFrom: Long, monthTo: Long, now: Long,
        ledgerExpenses: List<Map<String, Any?>>? = null
    ): Summary {
        val expenses = data["expenses"].orEmpty()
        val all = ledgerExpenses ?: expenses
        val items = data["items"].orEmpty().filter { live(it) }
        val debit = items.filter { it.s("type") == "debit_card" }
        val accounts = items.filter { it.s("type") == "account" }.map { accountBalance(it, all, debit) }
        val cards = items.filter { it.s("type") == "card" }.map { cardStatus(it, all, now) }
        val loans = items.filter { it.s("type") == "loan" }.map { loanStatus(it, all, now) }
        val month = expenses.filter { (it.l("dateMillis") ?: 0L) in monthFrom..monthTo }
        // All totals in paise.
        val income = month.filter { isIncome(it) }.sumOf { paiseOf(it) }
        // Refunds that arrive this month (and were not merged into their purchase) lower spending.
        val refunds = month.filter { isRefund(it) }.sumOf { paiseOf(it) }
        val spent = max(0L, month.filter { isSpend(it) }.sumOf { paise(spendAmount(it)) } - refunds)
        val dues = dues(mapOf("items" to items, "expenses" to all), monthFrom, monthTo, now).filter { it.status != "PAID" }
        val emis = dues.filter { it.kind == "emi" }.sumOf { paise(it.amount) }
        val cardBills = dues.filter { it.kind == "card" }.sumOf { paise(it.amount) }
        val otherBills = dues.filter { it.kind != "emi" && it.kind != "card" }.sumOf { paise(it.amount) }
        val cash = accounts.filter { it.kind.equals("Cash", true) || it.kind.equals("Wallet", true) }.sumOf { paise(it.balance) }
        val bank = accounts.sumOf { paise(it.balance) } - cash
        val savings = income - spent
        return Summary(
            rupees(bank), rupees(cash), rupees(income), rupees(spent), rupees(savings),
            if (income > 0) Math.round(savings * 100.0 / income).toInt() else 0,
            rupees(cards.sumOf { paise(it.outstanding) }), rupees(loans.sumOf { paise(it.outstandingPrincipal) }),
            rupees(emis), rupees(cardBills), rupees(emis + cardBills + otherBills), accounts, cards, loans
        )
    }

    // ---------- duplicates across SMS, email, statements and hand entries ----------

    /**
     * True when two entries are very likely the same payment: same direction and amount, within a day,
     * and either the same reference number, the same account or card ending, or a similar merchant name.
     */
    fun sameTransaction(a: Map<String, Any?>, b: Map<String, Any?>): Boolean {
        if (id(a).isNotBlank() && id(a) == id(b)) return false
        if (type(a) == "INCOME" != (type(b) == "INCOME")) return false
        if (kotlin.math.abs(paiseOf(a) - paiseOf(b)) > 50) return false
        val ta = a.l("dateMillis") ?: return false
        val tb = b.l("dateMillis") ?: return false
        if (kotlin.math.abs(ta - tb) > DAY + DAY / 2) return false
        // A card bill payment shows up twice: debited by the bank and received by the card, with different
        // endings and references. Same amount and day is enough, unless they name different cards.
        if (type(a) == "CARD_PAYMENT" && type(b) == "CARD_PAYMENT") {
            val ca = a.s("cardId").ifBlank { a.s("card") }.takeIf { it != "None" }.orEmpty()
            val cb = b.s("cardId").ifBlank { b.s("card") }.takeIf { it != "None" }.orEmpty()
            return ca.isBlank() || cb.isBlank() || ca == cb
        }
        matchingReference(a, b, 1)?.let { return it }
        val la = a.s("last4")
        val lb = b.s("last4")
        if (la.isNotBlank() && lb.isNotBlank() && la != lb) return false
        val ma = merchantKey(a.s("merchant").ifBlank { a.s("title") })
        val mb = merchantKey(b.s("merchant").ifBlank { b.s("title") })
        if (ma.isEmpty() || mb.isEmpty()) return la.isNotBlank() && la == lb
        return ma.startsWith(mb.take(5)) || mb.startsWith(ma.take(5)) || (la.isNotBlank() && la == lb)
    }

    fun merchantKey(s: String): String =
        s.lowercase().replace(Regex("(upi|pos|ecom|neft|imps|vpa|ref|txn|payment|paid|to|at|via)"), " ")
            .filter { it.isLetter() }.take(12)

    /**
     * Groups of saved entries that are very likely one payment saved more than once (for example the SMS
     * and the email for the same purchase). Uses [sameTransaction], so two real payments of the same amount
     * on one day at different shops stay apart. Each group is sorted oldest first; groups are biggest first.
     */
    fun duplicateGroups(records: List<Map<String, Any?>>): List<List<Map<String, Any?>>> {
        val rs = records.filter {
            live(it) && it.l("dateMillis") != null && paiseOf(it) > 0 && it.s("dueKey").isBlank() && !hasRefundLink(it)
        }.sortedBy { it.l("dateMillis") }
        val parent = IntArray(rs.size) { it }
        fun find(i: Int): Int { var x = i; while (parent[x] != x) { parent[x] = parent[parent[x]]; x = parent[x] }; return x }
        for (i in rs.indices) {
            val ti = rs[i].l("dateMillis") ?: continue
            var j = i + 1
            // sameTransaction only matches within a day and a half, so the sorted list needs a short look ahead.
            while (j < rs.size && (rs[j].l("dateMillis") ?: Long.MAX_VALUE) - ti <= DAY + DAY / 2) {
                if (isPersonal(rs[i]) == isPersonal(rs[j]) && sameTransaction(rs[i], rs[j])) parent[find(j)] = find(i)
                j++
            }
        }
        return rs.indices.groupBy { find(it) }.values.filter { it.size > 1 }
            .map { g -> g.map { rs[it] } }
            .sortedWith(compareByDescending<List<Map<String, Any?>>> { it.size }.thenByDescending { it.first().l("dateMillis") })
    }

    // ---------- totals for reports, insights and the assistant ----------

    /**
     * Spending and income for a period, worked out the same way everywhere (Finance, Insights, the summary
     * card, budget alerts and the assistant). Amounts are in paise.
     * - [spent] is spending less refunds that arrived in the period (never below zero).
     * - [income] never includes refunds.
     * - [byCategory] is the spending before refunds, biggest first; [refunds] is shown beside it.
     */
    data class Totals(
        val spent: Long, val gross: Long, val refunds: Long, val income: Long, val saved: Long,
        val byCategory: List<Pair<String, Long>>, val spends: List<Map<String, Any?>>
    ) {
        val spentRupees get() = rupees(spent)
        val incomeRupees get() = rupees(income)
    }

    fun totals(
        records: List<Map<String, Any?>>, from: Long, to: Long,
        include: (Map<String, Any?>) -> Boolean = { true }
    ): Totals {
        val inPeriod = records.filter { r -> (r.l("dateMillis") ?: return@filter false) in from..to && include(r) }
        val spends = inPeriod.filter { isSpend(it) }
        val gross = spends.sumOf { paise(spendAmount(it)) }
        val refunds = inPeriod.filter { isRefund(it) }.sumOf { paiseOf(it) }
        val income = inPeriod.filter { isIncome(it) }.sumOf { paiseOf(it) }
        val saved = inPeriod.filter { live(it) && !it.b("notExpense") && type(it) == "SAVING" }.sumOf { paiseOf(it) }
        val byCategory = spends.groupBy { it.s("category").ifBlank { "Other" } }
            .map { (c, l) -> c to l.sumOf { paise(spendAmount(it)) } }
            .sortedByDescending { it.second }
        return Totals(max(0L, gross - refunds), gross, refunds, income, saved, byCategory, spends)
    }
}
