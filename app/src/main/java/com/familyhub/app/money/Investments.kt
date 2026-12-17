package com.familyhub.app.money

/**
 * Manual investment tracking on the one ledger (2.2): a holding is an item of type "investment"; its money in and out
 * are ordinary ledger entries that carry `investmentId` and `investmentFlow` ("contribution" or "withdrawal"). Only
 * real dated entries are used. Each flow says where it came from: VERIFIED when it was imported from the person's own
 * bank SMS or statement (a source key, or added automatically), MANUAL when typed in. The current value is always
 * the person's own figure with its date (no prices are fetched), so returns say so.
 */
object Investments {
    const val TYPE = "investment"
    const val FLOW_KEY = "investmentFlow"
    const val ID_KEY = "investmentId"
    const val CONTRIBUTION = "contribution"
    const val WITHDRAWAL = "withdrawal"
    val KINDS = listOf("Mutual fund / SIP", "Stocks", "Fixed deposit", "Recurring deposit", "PPF", "NPS", "EPF", "Gold", "Bonds", "Other")

    enum class Source { VERIFIED, MANUAL }

    data class Entry(val id: String, val atMillis: Long, val paise: Long, val withdrawal: Boolean, val source: Source, val title: String)

    data class Summary(
        val holdingId: String,
        val entries: List<Entry>,
        val investedPaise: Long,
        val withdrawnPaise: Long,
        /** The person's own current value and its date, if entered. */
        val valuePaise: Long?,
        val valueAtMillis: Long?,
        /** Value + withdrawn − invested; null without a current value. */
        val gainPaise: Long?,
        /** Yearly rate from the dated entries and the dated value; null when it cannot be worked out honestly. */
        val xirr: Double?,
        val verifiedCount: Int,
        val manualCount: Int
    )

    private fun Map<String, Any?>.s(k: String) = (this[k] as? String).orEmpty()
    private fun Map<String, Any?>.n(k: String) = (this[k] as? Number)?.toDouble()
    private fun Map<String, Any?>.l(k: String) = (this[k] as? Number)?.toLong()

    fun isHolding(r: Map<String, Any?>) = r.s("type") == TYPE && r["isDeleted"] != true

    fun sourceOf(r: Map<String, Any?>): Source =
        if (r.s("sourceKey").isNotBlank() || r["addedAutomatically"] == true) Source.VERIFIED else Source.MANUAL

    /** Ledger entries of one holding, oldest first. Deleted, unposted (failed/pending) and undated entries do not count. */
    fun entries(holdingId: String, ledger: List<Map<String, Any?>>): List<Entry> = ledger.asSequence()
        .filter { it.s(ID_KEY) == holdingId && it.s(FLOW_KEY) in setOf(CONTRIBUTION, WITHDRAWAL) && Ledger.live(it) && Ledger.isPosted(it) }
        .mapNotNull { r ->
            val at = r.l("dateMillis")?.takeIf { it > 0 } ?: return@mapNotNull null
            val amt = r.n("amountInr")?.takeIf { it.isFinite() && it > 0 } ?: return@mapNotNull null
            Entry(r.s("id"), at, Ledger.paise(amt), r.s(FLOW_KEY) == WITHDRAWAL, sourceOf(r), r.s("title"))
        }
        .sortedBy { it.atMillis }.toList()

    fun summary(holding: Map<String, Any?>, ledger: List<Map<String, Any?>>): Summary {
        val id = holding.s("id")
        val es = entries(id, ledger)
        val value = holding.n("currentValueInr")?.takeIf { it.isFinite() && it >= 0 }?.let(Ledger::paise)
        val valueAt = holding.l("valueDateMillis")?.takeIf { it > 0 }
        val invested = es.filter { !it.withdrawal }.sumOf { it.paise }
        val withdrawn = es.filter { it.withdrawal }.sumOf { it.paise }
        // XIRR needs the value's date to be on or after every entry; otherwise the figure would be invented.
        val xirr = if (value != null && valueAt != null && es.isNotEmpty() && es.last().atMillis <= valueAt)
            Xirr.xirr(es.map { Xirr.Flow(it.atMillis, if (it.withdrawal) it.paise else -it.paise) } + Xirr.Flow(valueAt, value))
        else null
        return Summary(id, es, invested, withdrawn, value, valueAt, value?.let { it + withdrawn - invested }, xirr,
            es.count { it.source == Source.VERIFIED }, es.count { it.source == Source.MANUAL })
    }

    /** Current value by kind, largest first, from holdings with a value (paise). */
    fun allocation(holdings: List<Map<String, Any?>>): List<Pair<String, Long>> = holdings.filter(::isHolding)
        .mapNotNull { h -> h.n("currentValueInr")?.takeIf { it.isFinite() && it > 0 }?.let { h.s("kind").ifBlank { "Other" } to Ledger.paise(it) } }
        .groupBy({ it.first }, { it.second }).map { (k, v) -> k to v.sum() }.sortedByDescending { it.second }

    /**
     * Fields for a new manual ledger entry of a holding. A contribution is money put aside (SAVING: not spending);
     * a withdrawal moves money back (TRANSFER: not income). Typed in, so it carries no source key.
     */
    fun manualEntry(holding: Map<String, Any?>, withdrawal: Boolean, amount: Double, atMillis: Long, uid: String, name: String, now: Long): Map<String, Any?> = mapOf(
        "type" to if (withdrawal) "TRANSFER" else "SAVING",
        "title" to holding.s("title").ifBlank { "Investment" } + if (withdrawal) " withdrawal" else " contribution",
        "amountInr" to amount, "dateMillis" to atMillis, "category" to "Investments", "isPaid" to true, "isDeleted" to false,
        ID_KEY to holding.s("id"), FLOW_KEY to if (withdrawal) WITHDRAWAL else CONTRIBUTION,
        "notes" to "Entered by you", "memberUid" to uid, "memberName" to name, "createdAt" to now, "updatedAt" to now
    )

    /** Fields that link an existing (for example SMS-imported SIP) debit to a holding as a contribution. */
    fun linkFields(holding: Map<String, Any?>, now: Long): Map<String, Any?> =
        mapOf(ID_KEY to holding.s("id"), FLOW_KEY to CONTRIBUTION, "type" to "SAVING", "category" to "Investments", "updatedAt" to now)

    /** Ledger debits that could be this holding's contribution: live outgoing entries not linked to any holding. */
    fun linkCandidates(holding: Map<String, Any?>, ledger: List<Map<String, Any?>>): List<Map<String, Any?>> {
        val words = holding.s("title").lowercase().split(Regex("[^a-z0-9]+")).filter { it.length >= 3 }
        return ledger.filter { r ->
            Ledger.live(r) && Ledger.isPosted(r) && r.s(ID_KEY).isBlank() && r.s("type").uppercase() in setOf("EXPENSE", "SAVING", "TRANSFER") &&
                (r.n("amountInr") ?: 0.0) > 0 && r.l("dateMillis") != null
        }.sortedWith(compareByDescending<Map<String, Any?>> { r ->
            val t = (r.s("title") + " " + r.s("merchant") + " " + r.s("notes")).lowercase()
            (if (words.any { it in t }) 2 else 0) + (if (Regex("\\b(sip|mutual|fund|nps|ppf|invest|deposit|rd|fd)\\b").containsMatchIn(t)) 1 else 0)
        }.thenByDescending { it.l("dateMillis") ?: 0L })
    }
}
