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
    fun fields(currency: String, amountText: String, rateText: String, rateDateMillis: Long?, rateSource: String): Parsed {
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
}
