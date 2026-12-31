package com.familyhub.app.money

import java.util.Calendar

/**
 * Guided reconciliation (2.2): compares a balance or available limit that the bank or card issuer reported on a date
 * with what the app calculates for that same date, and explains the difference with evidence from the ledger — it never
 * changes anything itself. An adjustment is only previewed here (amount, date, reason, balance before and after); the
 * screen asks for confirmation and the existing adjustment rules (one per report, kept apart from income and spending)
 * save it. Plain Kotlin, unit-tested in tools/ledger-test.
 */
object Reconciliation {
    data class Cause(
        /** Stable kind for the screen: opening, before_opening, gap, exact, duplicates, unlinked, card_unlinked, limit, payments. */
        val kind: String,
        val title: String,
        val detail: String,
        val evidence: List<Map<String, Any?>> = emptyList()
    )

    data class Report(
        val reportedPaise: Long,
        val reportedAt: Long,
        val calculatedPaise: Long,
        /** Reported − calculated. */
        val differencePaise: Long,
        /** Entries of this account or card near the reported date (± a week), newest first. */
        val relevant: List<Map<String, Any?>>,
        val causes: List<Cause>
    ) {
        val matches get() = differencePaise == 0L
    }

    private fun Map<String, Any?>.s(k: String) = (this[k] as? String).orEmpty()
    private fun Map<String, Any?>.n(k: String) = (this[k] as? Number)?.toDouble()
    private fun Map<String, Any?>.l(k: String) = (this[k] as? Number)?.toLong()
    private fun at(r: Map<String, Any?>) = r.l("dateMillis") ?: 0L
    private fun rs(p: Long) = "₹" + "%,.2f".format(java.util.Locale("en", "IN"), p / 100.0).removeSuffix(".00")

    private fun monthKey(t: Long): Int { val c = Calendar.getInstance().apply { timeInMillis = t }; return c.get(Calendar.YEAR) * 12 + c.get(Calendar.MONTH) }
    private fun monthLabel(k: Int): String {
        val c = Calendar.getInstance().apply { clear(); set(k / 12, k % 12, 1) }
        return java.text.SimpleDateFormat("MMM yyyy", java.util.Locale.ENGLISH).format(c.time)
    }

    /** Spending or income not tied to any account, card, cash, wallet or FASTag: "missing payment source". */
    fun unlinked(t: Map<String, Any?>): Boolean {
        if (!Ledger.isPosted(t) || Ledger.type(t) in setOf("TRANSFER", "CARD_PAYMENT", "ADJUSTMENT")) return false
        val method = t.s("paymentMethod").trim().lowercase()
        if (method in setOf("cash", "wallet", "fastag")) return false
        return listOf("account", "accountId", "card", "cardId", "last4").all { t.s(it).isBlank() || t.s(it).equals("None", true) }
    }

    private fun possibleDuplicates(rows: List<Map<String, Any?>>): List<Map<String, Any?>> =
        rows.groupBy { Triple(Ledger.paiseOf(it), Ledger.startOfDay(at(it)), Ledger.type(it)) }.values.filter { it.size > 1 }.flatten()

    /** Bank account: reported balance on [reportedAt] against the calculated balance at the same cut-off. */
    fun account(account: Map<String, Any?>, txns: List<Map<String, Any?>>, debitCards: List<Map<String, Any?>>, reported: Double, reportedAt: Long): Report {
        val cutoff = Ledger.reportCutoff(account, reportedAt)
        val calc = Ledger.paise(Ledger.accountBalance(account, txns, debitCards, cutoff).balance)
        val rep = Ledger.paise(reported)
        val diff = rep - calc
        val mine = txns.filter { Ledger.live(it) && (Ledger.touchesAccount(it, account, debitCards) || Ledger.isTransferDestination(it, account)) }
        val week = 7L * 86_400_000L
        val relevant = mine.filter { at(it) in (reportedAt - week)..(reportedAt + week) }.sortedByDescending(::at)
        val causes = ArrayList<Cause>()
        if (diff != 0L) {
            val openingAt = account.l("openingDateMillis")?.let(Ledger::startOfDay)
            val opening = account.n("openingBalance")
            val first = mine.filter { Ledger.isPosted(it) }.minOfOrNull(::at)
            if (opening == null || opening == 0.0) causes += Cause("opening", "No opening balance",
                "The balance starts from ₹0" + (first?.let { " and counts only entries from ${java.text.SimpleDateFormat("d MMM yyyy", java.util.Locale.ENGLISH).format(java.util.Date(it))}" } ?: "") +
                    ". If the account had money before that, set its opening balance and date (Edit).")
            if (openingAt != null) {
                val before = mine.filter { at(it) < openingAt && Ledger.isPosted(it) }
                if (before.isNotEmpty()) causes += Cause("before_opening", "${before.size} entr${if (before.size == 1) "y is" else "ies are"} before the opening date",
                    "Entries before the opening date are not counted. Check the opening date and balance.", before.sortedByDescending(::at).take(20))
            }
            if (first != null) {
                val have = mine.filter { Ledger.isPosted(it) && at(it) <= cutoff }.map { monthKey(at(it)) }.toSet()
                val gaps = (monthKey(first)..monthKey(reportedAt)).filter { it !in have }
                if (gaps.isNotEmpty()) causes += Cause("gap", "No entries in ${gaps.size} month${if (gaps.size == 1) "" else "s"}",
                    "Nothing is recorded for ${gaps.take(6).joinToString(", ") { monthLabel(it) }}${if (gaps.size > 6) " and more" else ""}. Messages or statements for those months may be missing: import the statement.")
            }
            val absDiff = kotlin.math.abs(diff)
            val exact = (mine + txns.filter(::unlinked)).distinct().filter { Ledger.isPosted(it) && at(it) <= cutoff && Ledger.paiseOf(it) == absDiff }
            if (exact.isNotEmpty()) causes += Cause("exact", "An entry equals the difference (${rs(absDiff)})",
                "Check whether it belongs to this account, is counted the wrong way (money in versus money out), or is missing its account.", exact.sortedByDescending(::at).take(10))
            val dups = possibleDuplicates(mine.filter { Ledger.isPosted(it) && at(it) <= cutoff })
            if (dups.isNotEmpty()) causes += Cause("duplicates", "${dups.size} entries may be duplicates",
                "Entries with the same amount on the same day can be one payment saved twice. Open Check for mistakes → Duplicates to review them.", dups.sortedByDescending(::at).take(20))
            val loose = txns.filter { unlinked(it) && at(it) <= cutoff }
            if (loose.isNotEmpty()) causes += Cause("unlinked", "${loose.size} entr${if (loose.size == 1) "y has" else "ies have"} no account or card",
                "They are not counted in any account. Some may belong to this one: set the account (payment source) on them.", loose.sortedByDescending(::at).take(20))
        }
        return Report(rep, reportedAt, calc, diff, relevant, causes)
    }

    /** Credit card: issuer-reported available limit against limit − calculated outstanding on the same date. */
    fun cardAvailable(card: Map<String, Any?>, txns: List<Map<String, Any?>>, reportedAvailable: Double, reportedAt: Long): Report? {
        val limit = card.n("limitInr")?.takeIf { it.isFinite() && it > 0 } ?: return null
        val status = Ledger.cardStatus(card, txns, reportedAt)
        val calc = Ledger.paise(limit) - Ledger.paise(status.outstanding)
        val rep = Ledger.paise(reportedAvailable)
        val diff = rep - calc
        val mine = txns.filter { Ledger.live(it) && Ledger.touchesCard(it, card) }
        val week = 7L * 86_400_000L
        val causes = ArrayList<Cause>()
        if (diff != 0L) {
            if (mine.none { Ledger.isPosted(it) && at(it) <= Ledger.endOfDay(reportedAt) })
                causes += Cause("card_unlinked", "No purchases are linked to this card",
                    "The app counts nothing owed on it, so the available limit equals the full limit. Link card purchases to this card (payment source).")
            val loose = txns.filter { unlinked(it) && at(it) <= Ledger.endOfDay(reportedAt) && it.s("paymentMethod").equals("Credit card", true) }
            if (loose.isNotEmpty()) causes += Cause("unlinked", "${loose.size} credit card entr${if (loose.size == 1) "y has" else "ies have"} no card set",
                "They are not counted on any card. Set the card on the ones paid with this card.", loose.sortedByDescending(::at).take(20))
            if (diff < 0) causes += Cause("limit", "Limit or unpaid purchases",
                "The issuer shows ${rs(-diff)} less available than the app. Either purchases or charges are missing here, or the card's limit is not ${rs(Ledger.paise(limit))} (Edit the card).")
            else causes += Cause("payments", "Payments or refunds",
                "The issuer shows ${rs(diff)} more available. A card payment or refund may be missing here, or a purchase was saved twice.")
            val absDiff = kotlin.math.abs(diff)
            val exact = (mine + txns.filter(::unlinked)).distinct().filter { Ledger.isPosted(it) && Ledger.paiseOf(it) == absDiff }
            if (exact.isNotEmpty()) causes += Cause("exact", "An entry equals the difference (${rs(absDiff)})",
                "Check whether it belongs to this card or is counted the wrong way.", exact.sortedByDescending(::at).take(10))
        }
        return Report(rep, reportedAt, calc, diff,
            mine.filter { at(it) in (reportedAt - week)..(reportedAt + week) }.sortedByDescending(::at), causes)
    }

    data class AdjustmentPreview(val amountPaise: Long, val dateMillis: Long, val reason: String, val beforePaise: Long, val afterPaise: Long, val documentId: String)

    /**
     * What a balance adjustment would do, for the confirmation screen. Null when nothing needs adjusting. Uses the same
     * rules (and the same duplicate-proof id) as saving it, so a confirmed adjustment is exactly what was shown.
     */
    fun adjustmentPreview(account: Map<String, Any?>, report: Report, now: Long, statementWord: String = "bank"): AdjustmentPreview? {
        val adj = Ledger.accountAdjustment(account, report.calculatedPaise / 100.0, report.reportedPaise / 100.0, now, report.reportedAt) ?: return null
        return AdjustmentPreview(Ledger.paise(adj.amount), adj.dateMillis,
            "Matches the $statementWord balance of ${rs(report.reportedPaise)} on ${java.text.SimpleDateFormat("d MMM yyyy", java.util.Locale.ENGLISH).format(java.util.Date(report.reportedAt))}. Not income or spending.",
            report.calculatedPaise, report.reportedPaise, adj.documentId)
    }
}
