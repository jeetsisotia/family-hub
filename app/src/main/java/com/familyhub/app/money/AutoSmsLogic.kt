package com.familyhub.app.money

import java.util.Locale

/**
 * Pure rules for background bank-SMS tracking: what kind of payment a message was, when a notification may be shown
 * and what it may say. No Android types, so they are tested on a plain JVM (tools/autosms-test).
 */
object AutoSmsLogic {
    const val SPEND = "spend"
    const val CREDIT = "credit"
    const val SALARY = "salary"
    const val REFUND = "refund"
    const val EMI = "emi"
    const val CARD_BILL = "card_bill"
    const val TRANSFER = "transfer"
    const val UNUSUAL = "unusual"
    const val RENEWAL = "renewal"
    const val EMI_DUE = "emi_due"
    const val BILL_DUE = "bill_due"

    /** Notification categories the person can switch on or off, in display order. */
    val KINDS = listOf(SPEND, CREDIT, SALARY, REFUND, EMI, EMI_DUE, CARD_BILL, BILL_DUE, RENEWAL, UNUSUAL)
    fun label(kind: String) = when (kind) {
        SPEND -> "Payments and card spends"
        CREDIT -> "Money received"
        SALARY -> "Salary credits"
        REFUND -> "Refunds and reversals"
        EMI -> "EMI and loan payments"
        CARD_BILL -> "Card bills due and paid"
        UNUSUAL -> "Unusually large spends"
        RENEWAL -> "Subscription renewals"
        EMI_DUE -> "EMI due and overdue"
        BILL_DUE -> "Phone, power and other bills due"
        else -> kind
    }

    private val salary = Regex("""\b(salary|payroll|sal\s*cr|stipend)\b""", RegexOption.IGNORE_CASE)
    private val refund = Regex("""\b(refund|reversal|reversed|cashback\s+reversal)\b""", RegexOption.IGNORE_CASE)
    private val emi = Regex("""\b(emi|loan|instal+ment|nach)\b""", RegexOption.IGNORE_CASE)

    fun kindOf(t: ParsedTxn): String {
        val text = t.merchant + " " + t.category
        return when {
            t.isCardPayment -> CARD_BILL
            t.isTransfer -> TRANSFER
            t.isCredit && salary.containsMatchIn(text) -> SALARY
            t.isCredit && (t.isRefund || refund.containsMatchIn(text)) -> REFUND
            t.isCredit -> CREDIT
            emi.containsMatchIn(text) -> EMI
            else -> SPEND
        }
    }

    /** Minutes since midnight; the window may wrap past midnight (22:00 to 07:00). Equal ends mean "never quiet". */
    fun inQuietHours(nowMinute: Int, startMinute: Int, endMinute: Int): Boolean = when {
        startMinute == endMinute -> false
        startMinute < endMinute -> nowMinute in startMinute until endMinute
        else -> nowMinute >= startMinute || nowMinute < endMinute
    }

    fun rupees(amount: Double): String {
        val whole = amount.toLong()
        val paise = Math.round((amount - whole) * 100).toInt()
        val digits = whole.toString()
        val grouped = if (digits.length <= 3) digits else {
            val head = digits.dropLast(3).reversed().chunked(2).joinToString(",").reversed()
            "$head,${digits.takeLast(3)}"
        }
        return "₹" + grouped + if (paise > 0) String.format(Locale.ROOT, ".%02d", paise) else ""
    }

    /** What the notification says. [full] is the version shown only when the phone is unlocked; the public one hides everything. */
    data class Text(val publicTitle: String, val publicText: String, val title: String, val text: String)

    fun text(kind: String, amount: Double, merchant: String, last4: String, foreign: String = ""): Text {
        val m = merchant.trim().take(40)
        val acct = if (last4.length == 4) " (••$last4)" else ""
        val a = if (amount <= 0.0 && foreign.isNotBlank()) foreign else rupees(amount)
        val (title, line) = when (kind) {
            SALARY -> "Salary credited" to "$a credited$acct"
            REFUND -> "Refund received" to "$a refunded" + (if (m.isNotBlank()) " by $m" else "") + acct
            CREDIT -> "Money received" to "$a received" + (if (m.isNotBlank()) " from $m" else "") + acct
            EMI -> "EMI paid" to "$a paid" + (if (m.isNotBlank()) " to $m" else "") + acct
            CARD_BILL -> "Card bill paid" to "$a paid towards a card bill$acct"
            else -> "Payment added" to "$a spent" + (if (m.isNotBlank()) " at $m" else "") + acct +
                if (amount <= 0.0 && foreign.isNotBlank()) ". Add the rupee amount" else ""
        }
        return Text("Bank transaction added", "Unlock to see the details.", title, line)
    }

    fun summary(added: Int, review: Int): String {
        val parts = ArrayList<String>()
        if (added > 0) parts.add(if (added == 1) "1 transaction added" else "$added transactions added")
        if (review > 0) parts.add(if (review == 1) "1 needs review" else "$review need review")
        return parts.joinToString(", ")
    }

    /**
     * A spend is unusual only with enough history to judge: at least 5 earlier spends in the same category in the last
     * 90 days, and this one at least 3x their median and at least ₹2,000. Otherwise nothing is claimed.
     */
    fun isUnusual(amount: Double, earlierSameCategory: List<Double>): Boolean {
        if (earlierSameCategory.size < 5 || amount < 2000.0) return false
        val sorted = earlierSameCategory.sorted()
        val mid = sorted.size / 2
        val median = if (sorted.size % 2 == 1) sorted[mid] else (sorted[mid - 1] + sorted[mid]) / 2
        return median > 0 && amount >= 3 * median
    }


    private fun norm(t: String) = t.lowercase(Locale.ROOT).replace(Regex("[^a-z0-9]+"), " ").trim()

    /**
     * The one saved, live subscription a renewal notice is about: its name must contain the notice's service name (or
     * the reverse) and exactly one subscription may match. A generic "Subscription" notice, or two candidates, match none.
     */
    fun renewalMatch(noticeTitle: String, subscriptions: List<Map<String, Any?>>): Map<String, Any?>? {
        val n = norm(noticeTitle)
        if (n.length < 3 || n == "subscription") return null
        return subscriptions.filter {
            it["type"] == "subscription" && it["isDeleted"] != true && norm((it["title"] as? String).orEmpty()).let { t -> t.isNotBlank() && (t.contains(n) || n.contains(t)) }
        }.singleOrNull()
    }

    enum class Dup { NEW, SKIP, REVIEW }

    /**
     * A new SMS against records that look like the same payment ([matchKeys] = their source keys). A record from email,
     * a statement or typed in is the same payment seen elsewhere: skip. Another, different bank SMS may be a second
     * genuine identical purchase (two coffees), so it is never dropped silently: it goes to review.
     */
    fun duplicateOutcome(key: String, matchKeys: List<String>): Dup = when {
        matchKeys.isEmpty() -> Dup.NEW
        matchKeys.any { it == key } -> Dup.SKIP
        matchKeys.all { it.startsWith("sms-") } -> Dup.REVIEW
        else -> Dup.SKIP
    }

    /**
     * The one saved, live loan an EMI notice is about: same lender (bank name) and an EMI within ₹1 of the notice's
     * amount. Exactly one must match; otherwise the notice waits for review.
     */
    fun loanMatch(bank: String, amount: Double?, loans: List<Map<String, Any?>>, bankOf: (String) -> String): Map<String, Any?>? {
        if (bank.isBlank() || amount == null || amount <= 0) return null
        return loans.filter {
            it["type"] == "loan" && it["isDeleted"] != true &&
                bankOf((it["lender"] as? String).orEmpty().ifBlank { (it["title"] as? String).orEmpty() }).equals(bank, ignoreCase = true) &&
                ((it["emiAmount"] as? Number)?.toDouble())?.let { e -> kotlin.math.abs(e - amount) <= 1.0 } == true
        }.singleOrNull()
    }

    /**
     * Suppress a due reminder only for a posted installment payment of this saved loan, in the same space.
     * Preserve the existing amount tolerance and date window; an equal unrelated debit is not payment evidence.
     */
    fun emiAlreadyPaid(
        loan: Map<String, Any?>, amount: Double, dueMillis: Long,
        history: List<Map<String, Any?>>, savedLoans: List<Map<String, Any?>>
    ): Boolean {
        val loanId = Ledger.id(loan)
        val title = (loan["title"] as? String).orEmpty()
        val personal = Ledger.isPersonal(loan)
        if (loanId.isBlank() || !amount.isFinite() || amount <= 0.0) return false
        // Older EMI entries may use the loan title instead of its id. Only accept that link when unambiguous.
        val legacyTitleMatch = title.isNotBlank() && savedLoans.singleOrNull {
            Ledger.live(it) && Ledger.type(it) == "LOAN" && Ledger.isPersonal(it) == personal && it["title"] == title
        }?.let(Ledger::id) == loanId
        return history.any { payment ->
            val linkedId = (payment["loanId"] as? String).orEmpty()
            val sameLoan = if (linkedId.isNotBlank()) linkedId == loanId
                else legacyTitleMatch && payment["loan"] == title
            val at = (payment["dateMillis"] as? Number)?.toLong() ?: return@any false
            sameLoan && Ledger.isPersonal(payment) == personal && Ledger.type(payment) == "EMI" &&
                Ledger.isPosted(payment) && (payment["mergedInto"] as? String).isNullOrBlank() &&
                (payment["loanEvent"] as? String).isNullOrBlank() && payment["isRefund"] != true &&
                kotlin.math.abs(Ledger.amount(payment) - amount) <= 1.0 &&
                at in (dueMillis - 25L * 86_400_000L)..(dueMillis + 5L * 86_400_000L)
        }
    }

    /** A queued SMS notice is suppressed only by linked posted payment proof for its real due date.
     * An overdue SMS with no due date may still warn, but today's date cannot establish its installment.
     */
    fun shouldNotifyEmiDue(loan: Map<String, Any?>, amount: Double, knownDueMillis: Long?,
                           persistedHistory: List<Map<String, Any?>>, savedLoans: List<Map<String, Any?>>): Boolean =
        knownDueMillis == null || !emiAlreadyPaid(loan, amount, knownDueMillis, persistedHistory, savedLoans)

    fun emiNotificationId(loanId: String) = ("emi_due_" + loanId).hashCode()

    /**
     * A utility/phone/broadband bill notice is saved by itself only when it names the biller (not just "bill"), has an
     * amount and a due date that has not passed, and no unpaid bill with the same name is already due within 3 days.
     */
    fun billDueAccept(title: String, amount: Double?, dueMillis: Long?, now: Long, existing: List<Map<String, Any?>>): Boolean {
        if (amount == null || amount <= 0 || dueMillis == null || dueMillis < now - 86_400_000L) return false
        val t = norm(title)
        if (t.isBlank() || t == "bill" || t.split(' ').size < 2) return false
        return existing.none {
            it["type"] == "BILL" && it["isDeleted"] != true && it["isPaid"] != true && norm((it["title"] as? String).orEmpty()) == t &&
                ((it["dueDateMillis"] as? Number)?.toLong() ?: 0L).let { d -> kotlin.math.abs(d - dueMillis) <= 3L * 86_400_000L }
        }
    }

    /** The notification id a card bill reminder uses, so a matching card payment can clear it. */
    fun billNotificationId(last4: String) = ("bill_card_" + last4).hashCode()

    /** More than this many new messages at once (first scan, reboot catch-up) collapse into one summary. */
    const val INDIVIDUAL_LIMIT = 3

    /** A payment this old is history, not news: it is added silently. */
    fun isFresh(dateMillis: Long, now: Long) = now - dateMillis in -3_600_000L..36L * 3_600_000L
}
