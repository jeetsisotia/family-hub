package com.familyhub.app.money

/**
 * Marks a field to be deleted from the stored record. A merge save never removes a key that is merely missing from the map,
 * so a removal must be explicit. [StoredMerge] is the pure model of what the save does to the stored document.
 */
object Removed { override fun toString() = "" }

object StoredMerge {
    /** What the stored document looks like after a merge save of [data] over [stored]. */
    fun after(stored: Map<String, Any?>, data: Map<String, Any?>): Map<String, Any?> {
        val out = HashMap(stored)
        for ((k, v) in data) if (v === Removed) out.remove(k) else out[k] = v
        return out
    }
    /**
     * The whole record written when it moves between "Family" and "Only me": the newest stored copy with the save joined into it.
     * Maps are joined key by key, as a merge save does, so a dose, a pack or a date recorded by someone else while the form was
     * open is kept and not replaced by the older map the form still holds. The shares of a split are one answer: replaced whole.
     */
    fun moved(stored: Map<String, Any?>, data: Map<String, Any?>): Map<String, Any?> {
        fun join(a: Map<*, *>, b: Map<*, *>): Map<String, Any?> {
            val out = LinkedHashMap<String, Any?>()
            for ((k, v) in a) out[k.toString()] = v
            for ((k, v) in b) {
                val key = k.toString(); val old = out[key]
                if (v === Removed) out.remove(key) else out[key] = if (old is Map<*, *> && v is Map<*, *>) join(old, v) else v
            }
            return out
        }
        return join(stored - WHOLE.filter { data[it] is Map<*, *> }.toSet(), data)
    }

    /** Who shares an expense and how much. A person left out of the new split must leave the stored one too. */
    private val WHOLE = setOf("splitSharesPaise", "splitPartyNames")

    /**
     * A merge save joins maps, so someone taken out of a split would keep the old share and the shares would add up to too much.
     * Marks each such person with [delete] in the maps of [writes], compared with the [stored] record.
     */
    fun withoutLeftOut(stored: Map<String, Any?>, writes: Map<String, Any?>, delete: Any): Map<String, Any?> {
        val out = LinkedHashMap(writes)
        for (k in WHOLE) {
            val new = writes[k] as? Map<*, *> ?: continue
            val gone = (stored[k] as? Map<*, *>).orEmpty().keys - new.keys
            if (gone.isNotEmpty()) out[k] = new + gone.associateWith { delete }
        }
        return out
    }
    /** (fields to write, keys to delete) from a save's data. */
    fun split(data: Map<String, Any?>): Pair<Map<String, Any?>, Set<String>> =
        data.filterValues { it !== Removed } to data.filterValues { it === Removed }.keys
}

/**
 * Spending in another currency (FX-1..FX-4). The rupee amount is always what the person's statement shows;
 * the foreign amount, rate, rate date and rate source sit beside it. A rate is only ever recorded when the person
 * enters it. Nothing here converts a figure by guess or rewrites a stored record.
 */
object ForeignMoney {
    class Parsed(val fields: Map<String, Any?>, val error: String? = null)

    private val CODE = Regex("^[A-Z]{3}$")
    private val INDIAN = Regex("^\\d{1,3}(,\\d{2})*,\\d{3}(\\.\\d+)?$")
    private val WESTERN = Regex("^\\d{1,3}(,\\d{3})+(\\.\\d+)?$")

    /** A typed number: digits, a dot for decimals, commas only as thousands separators. "12,50" is refused, never read as 1250. */
    fun number(text: String): Double? {
        val t = text.trim()
        if (t.isEmpty()) return null
        val plain = when {
            !t.contains(',') -> t
            INDIAN.matches(t) || WESTERN.matches(t) -> t.replace(",", "")
            else -> return null
        }
        return plain.toDoubleOrNull()
    }

    /** Fields for the form. All blank means "not a foreign spend" and the foreign keys are removed on save. */
    fun fields(currency: String, amountText: String, rateText: String, rateDateMillis: Long?, rateSource: String, feeText: String = ""): Parsed {
        val cur = currency.trim().uppercase()
        val amtT = amountText.trim()
        val rateT = rateText.trim()
        if (cur.isEmpty() && amtT.isEmpty() && rateT.isEmpty()) return Parsed(emptyMap())
        if (!CODE.matches(cur)) return Parsed(emptyMap(), "Enter the currency as a 3-letter code, for example USD.")
        if (cur == "INR") return Parsed(emptyMap(), "Rupee spending needs no foreign amount. Clear the currency fields.")
        val amt = number(amtT)
        if (amt == null || !amt.isFinite() || amt <= 0.0) return Parsed(emptyMap(), "Enter the amount in $cur above zero. Use a dot for decimals (12.50).")
        val m = HashMap<String, Any?>()
        m["foreignCurrency"] = cur
        m["foreignAmount"] = amt
        if (rateT.isNotEmpty()) {
            val rate = number(rateT)
            if (rate == null || !rate.isFinite() || rate <= 0.0) return Parsed(emptyMap(), "Enter the exchange rate (rupees for 1 $cur) above zero, or leave it blank.")
            if (rateDateMillis == null) return Parsed(emptyMap(), "Choose the date of the exchange rate.")
            m["fxRate"] = rate
            m["fxRateDateMillis"] = rateDateMillis
            m["fxRateSource"] = rateSource.trim().ifBlank { "Entered by you" }.take(60)
        }
        val feeT = feeText.replace(",", "").trim()
        if (feeT.isNotEmpty()) {
            val fee = feeT.toDoubleOrNull()
            if (fee == null || !fee.isFinite() || fee < 0.0) return Parsed(emptyMap(), "Enter the bank fee in rupees (zero or more), or leave it blank.")
            if (fee > 0.0) m["fxFeeInr"] = fee
        }
        return Parsed(m)
    }

    /** What the rate implies, shown as a hint only. The saved rupee amount stays what the person typed. */
    fun impliedInr(foreignAmount: Double, rate: Double): Double = Ledger.rupees(Ledger.paise(foreignAmount * rate))

    /** The keys a save must remove when the person clears the foreign section. */
    val KEYS = listOf("foreignCurrency", "foreignAmount", "fxRate", "fxRateDateMillis", "fxRateSource", "fxFeeInr")
    /** Reference-rate keys. They are separate from the transaction's own rate and are never copied into it. */
    val REF_KEYS = listOf("fxRefRate", "fxRefRateDateMillis", "fxRefSource")

    fun hasSource(r: Map<String, Any?>): Boolean =
        listOf("accountId", "cardId", "paymentMethod").any { (r[it] as? String).orEmpty().isNotBlank() }

    /**
     * Clears the "rupee amount missing" review once the person has saved a different rupee amount (FX-3).
     * The wider "source review" flag is cleared only when a funding source is also set.
     */
    fun settle(existing: Map<String, Any?>?, data: MutableMap<String, Any?>) {
        if (existing == null || existing["rupeeAmountMissing"] != true) return
        val before = (existing["amountInr"] as? Number)?.toDouble()
        val now = (data["amountInr"] as? Number)?.toDouble()
        if (now == null || now <= 0.0 || before == now) return
        data["rupeeAmountMissing"] = Removed
        data["rupeeAmountConfirmed"] = true
        if (hasSource(data)) data["sourceReviewRequired"] = Removed
    }

    /** Removal markers for the keys the person cleared, only for keys the stored record actually has. */
    fun removals(existing: Map<String, Any?>?, keys: List<String> = KEYS): Map<String, Any?> =
        keys.filter { existing != null && existing.containsKey(it) }.associateWith { Removed }

    /** Foreign totals per currency for the given spending records, never mixed into a rupee figure. */
    fun perCurrency(spends: List<Map<String, Any?>>): Map<String, Double> {
        val cents = java.util.TreeMap<String, Long>()
        for (t in spends) {
            if (t["isDeleted"] == true) continue
            val c = (t["foreignCurrency"] as? String).orEmpty()
            val a = (t["foreignAmount"] as? Number)?.toDouble() ?: continue
            if (c.isBlank() || !a.isFinite()) continue
            val sign = if (t["isRefund"] == true) -1L else 1L
            cents[c] = (cents[c] ?: 0L) + sign * Math.round(a * 100.0)   // whole hundredths, so ten x 0.10 is exactly 1.00
        }
        return cents.mapValues { it.value / 100.0 }
    }

    /** Foreign spends whose rupee amount is still unknown. */
    fun needsRupeeAmount(t: Map<String, Any?>): Boolean = t["isDeleted"] != true && t["rupeeAmountMissing"] == true

    /** One currency's line in the report. Money is in paise and minor units so sums are exact. */
    class Line(
        val currency: String, val entries: Int, val foreignTotal: Double,
        /** Rupees actually settled, only for entries whose rupee amount is known. */
        val settledPaise: Long, val settledEntries: Int,
        /** Entries still waiting for the rupee amount from the statement. */
        val missingRupee: Int,
        /** Entries that carry the person's own rate. */
        val withRate: Int,
        /** Settled rupees minus foreign amount x the person's rate, only where both exist (positive = paid more than the rate). */
        val markupPaise: Long, val markupEntries: Int,
        val feesPaise: Long,
        /** Purchases in this currency that have a refund credit linked to them (refundOf), and the rupees those credits returned. */
        val refundedEntries: Int = 0, val refundedPaise: Long = 0L
    ) {
        /** Rupees settled minus what linked refunds returned; never below what the statement shows, only shown beside it. */
        val netSettledPaise: Long get() = settledPaise - refundedPaise
    }

    class Report(val lines: List<Line>) {
        /** Consolidated rupees: only what the statement actually settled. Never an estimate. */
        val settledPaise: Long get() = lines.sumOf { it.settledPaise }
        val missingRupee: Int get() = lines.sumOf { it.missingRupee }
        val feesPaise: Long get() = lines.sumOf { it.feesPaise }
        val refundedPaise: Long get() = lines.sumOf { it.refundedPaise }
        val refundedEntries: Int get() = lines.sumOf { it.refundedEntries }
        val netSettledPaise: Long get() = settledPaise - refundedPaise
        val markupPaise: Long get() = lines.sumOf { it.markupPaise }
    }

    /** The currency-wise and consolidated report (FX-4) for the given spending records. */
    fun report(spends: List<Map<String, Any?>>, credits: List<Map<String, Any?>> = emptyList()): Report {
        // A refund credit points at its purchase with refundOf. Count each purchase's linked credits once, so a refunded foreign purchase
        // is shown as refunded instead of silently counting in full (QA FX-4b). The purchase itself is never edited.
        val refundsBy = HashMap<String, MutableList<Map<String, Any?>>>()
        for (c in credits) {
            if (c["isDeleted"] == true) continue
            val link = (c["refundOf"] as? String).orEmpty()
            if (link.isNotBlank() && (c["amountInr"] as? Number)?.toDouble()?.let { it > 0.0 } == true) refundsBy.getOrPut(link) { ArrayList() }.add(c)
        }
        class Acc { var refundedN = 0; var refunded = 0L; var n = 0; var foreign = 0L; var settled = 0L; var settledN = 0; var missing = 0; var rated = 0; var markup = 0L; var markupN = 0; var fees = 0L }
        val acc = java.util.TreeMap<String, Acc>()
        for (t in spends) {
            if (t["isDeleted"] == true) continue
            val cur = (t["foreignCurrency"] as? String).orEmpty()
            val fa = (t["foreignAmount"] as? Number)?.toDouble() ?: continue
            if (cur.isBlank() || !fa.isFinite()) continue
            val sign = if (t["isRefund"] == true) -1 else 1
            val a = acc.getOrPut(cur) { Acc() }
            a.n++
            a.foreign += sign * Math.round(fa * 100.0)
            val missing = t["rupeeAmountMissing"] == true
            val inr = (t["amountInr"] as? Number)?.toDouble()
            if (missing || inr == null || inr <= 0.0) a.missing++ else { a.settled += sign * Ledger.paise(inr); a.settledN++ }
            val rate = (t["fxRate"] as? Number)?.toDouble()
            if (rate != null && rate > 0.0) {
                a.rated++
                if (!missing && inr != null && inr > 0.0) { a.markup += sign * (Ledger.paise(inr) - Ledger.paise(fa * rate)); a.markupN++ }
            }
            val fee = (t["fxFeeInr"] as? Number)?.toDouble()
            if (fee != null && fee > 0.0) a.fees += sign * Ledger.paise(fee)
            val back = refundsBy[(t["id"] as? String).orEmpty()].orEmpty().filter { it["id"] != t["id"] }
            if (sign == 1 && back.isNotEmpty()) { a.refundedN++; a.refunded += back.sumOf { Ledger.paise((it["amountInr"] as Number).toDouble()) } }
        }
        return Report(acc.map { (c, a) -> Line(c, a.n, a.foreign / 100.0, a.settled, a.settledN, a.missing, a.rated, a.markup, a.markupN, a.fees, a.refundedN, a.refunded) })
    }

    /** CSV that matches the screen exactly (header, one row per currency, consolidated row). */
    fun csv(r: Report): String {
        fun inr(p: Long) = String.format(java.util.Locale.US, "%d.%02d", p / 100, Math.abs(p % 100)).let { if (p < 0 && p / 100 == 0L) "-$it" else it }
        val sb = StringBuilder("Currency,Entries,Original total,Rupees settled,Entries without rupee amount,Entries with your rate,Paid above or below your rate (rupees),Fees (rupees),Purchases refunded,Refunded (rupees)\n")
        for (l in r.lines) sb.append("${l.currency},${l.entries},${String.format(java.util.Locale.US, "%.2f", l.foreignTotal)},${inr(l.settledPaise)},${l.missingRupee},${l.withRate},${inr(l.markupPaise)},${inr(l.feesPaise)},${l.refundedEntries},${inr(l.refundedPaise)}\n")
        sb.append("All currencies (rupees settled),${r.lines.sumOf { it.entries }},,${inr(r.settledPaise)},${r.missingRupee},${r.lines.sumOf { it.withRate }},${inr(r.markupPaise)},${inr(r.feesPaise)},${r.refundedEntries},${inr(r.refundedPaise)}\n")
        return sb.toString()
    }

    enum class RateKind(val label: String) { SETTLED("Settled by your statement"), ENTERED("Rate you entered"), REFERENCE("Reference rate (estimate)"), NONE("No rate") }
    class RateUsed(val rate: Double?, val kind: RateKind, val dateMillis: Long?, val source: String)

    /**
     * Which rate describes a foreign spend. The rupees your statement actually settled come first (rate = rupees / foreign amount),
     * then the rate you entered for that transaction, then, only if you chose to save one, a reference rate, labelled as an estimate.
     * A later reference rate never replaces a transaction's own rate.
     */
    fun rateUsed(t: Map<String, Any?>): RateUsed {
        val fa = (t["foreignAmount"] as? Number)?.toDouble()
        val inr = (t["amountInr"] as? Number)?.toDouble()
        if (fa != null && fa > 0.0 && inr != null && inr > 0.0 && t["rupeeAmountMissing"] != true)
            return RateUsed(Math.round(inr / fa * 1_000_000.0) / 1_000_000.0, RateKind.SETTLED, null, "Statement")
        val own = (t["fxRate"] as? Number)?.toDouble()
        if (own != null && own > 0.0) return RateUsed(own, RateKind.ENTERED, (t["fxRateDateMillis"] as? Number)?.toLong(), (t["fxRateSource"] as? String).orEmpty())
        val ref = (t["fxRefRate"] as? Number)?.toDouble()
        if (ref != null && ref > 0.0) return RateUsed(ref, RateKind.REFERENCE, (t["fxRefRateDateMillis"] as? Number)?.toLong(), (t["fxRefSource"] as? String).orEmpty())
        return RateUsed(null, RateKind.NONE, null, "")
    }

    /** Fields to store a reference rate beside (not instead of) the transaction's own rate. Blank clears it. */
    fun referenceFields(rateText: String, dateMillis: Long?, source: String): Parsed {
        val t = rateText.replace(",", "").trim()
        if (t.isEmpty()) return Parsed(emptyMap())
        val r = t.toDoubleOrNull()
        if (r == null || !r.isFinite() || r <= 0.0) return Parsed(emptyMap(), "Enter the reference rate above zero, or leave it blank.")
        if (dateMillis == null) return Parsed(emptyMap(), "Choose the date of the reference rate.")
        return Parsed(mapOf("fxRefRate" to r, "fxRefRateDateMillis" to dateMillis, "fxRefSource" to source.trim().ifBlank { "Reference rate" }.take(60)))
    }
}
