package com.familyhub.app.money

/**
 * Spending in another currency (FX-1..FX-4). The rupee amount is always what the person's statement shows;
 * the foreign amount, rate, rate date and rate source sit beside it. A rate is only ever recorded when the person
 * enters it. Nothing here converts a figure by guess or rewrites a stored record.
 */
object ForeignMoney {
    class Parsed(val fields: Map<String, Any?>, val error: String? = null)

    private val CODE = Regex("^[A-Z]{3}$")

    /** Fields for the form. All blank means "not a foreign spend" and the foreign keys are removed on save. */
    fun fields(currency: String, amountText: String, rateText: String, rateDateMillis: Long?, rateSource: String): Parsed {
        val cur = currency.trim().uppercase()
        val amtT = amountText.replace(",", "").trim()
        val rateT = rateText.replace(",", "").trim()
        if (cur.isEmpty() && amtT.isEmpty() && rateT.isEmpty()) return Parsed(emptyMap())
        if (!CODE.matches(cur)) return Parsed(emptyMap(), "Enter the currency as a 3-letter code, for example USD.")
        if (cur == "INR") return Parsed(emptyMap(), "Rupee spending needs no foreign amount. Clear the currency fields.")
        val amt = amtT.toDoubleOrNull()
        if (amt == null || !amt.isFinite() || amt <= 0.0) return Parsed(emptyMap(), "Enter the amount in $cur above zero.")
        val m = HashMap<String, Any?>()
        m["foreignCurrency"] = cur
        m["foreignAmount"] = amt
        if (rateT.isNotEmpty()) {
            val rate = rateT.toDoubleOrNull()
            if (rate == null || !rate.isFinite() || rate <= 0.0) return Parsed(emptyMap(), "Enter the exchange rate (rupees for 1 $cur) above zero, or leave it blank.")
            if (rateDateMillis == null) return Parsed(emptyMap(), "Choose the date of the exchange rate.")
            m["fxRate"] = rate
            m["fxRateDateMillis"] = rateDateMillis
            m["fxRateSource"] = rateSource.trim().ifBlank { "Entered by you" }.take(60)
        }
        return Parsed(m)
    }

    /** What the rate implies, shown as a hint only. The saved rupee amount stays what the person typed. */
    fun impliedInr(foreignAmount: Double, rate: Double): Double = Ledger.rupees(Ledger.paise(foreignAmount * rate))

    /** The keys a save must remove when the person clears the foreign section. */
    val KEYS = listOf("foreignCurrency", "foreignAmount", "fxRate", "fxRateDateMillis", "fxRateSource")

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
        data.remove("rupeeAmountMissing")
        data["rupeeAmountConfirmed"] = true
        if (hasSource(data)) data.remove("sourceReviewRequired")
    }

    /** Foreign totals per currency for the given spending records, never mixed into a rupee figure. */
    fun perCurrency(spends: List<Map<String, Any?>>): Map<String, Double> {
        val out = java.util.TreeMap<String, Double>()
        for (t in spends) {
            if (t["isDeleted"] == true) continue
            val c = (t["foreignCurrency"] as? String).orEmpty()
            val a = (t["foreignAmount"] as? Number)?.toDouble() ?: continue
            if (c.isBlank() || !a.isFinite()) continue
            val sign = if (t["isRefund"] == true) -1.0 else 1.0
            out[c] = (out[c] ?: 0.0) + sign * a
        }
        return out
    }

    /** Foreign spends whose rupee amount is still unknown. */
    fun needsRupeeAmount(t: Map<String, Any?>): Boolean = t["isDeleted"] != true && t["rupeeAmountMissing"] == true
}
