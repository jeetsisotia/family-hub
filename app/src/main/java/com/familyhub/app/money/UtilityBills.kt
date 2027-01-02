package com.familyhub.app.money

import java.time.Instant
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId

/**
 * What each electricity, gas, water, phone or internet biller was paid over time (pure Kotlin, tested by UtilityBillsTest). It reads the
 * entries that are there in the category Utilities and compares them. It never says why a bill rose and never guesses a missing month.
 */
object UtilityBills {
    const val CATEGORY = "Utilities"

    data class Bill(val id: String, val at: Long, val amount: Double)
    /** [bills] newest first. [yearAgo] = what was paid in the same calendar month a year before the last bill. */
    data class Biller(val key: String, val name: String, val personal: Boolean, val bills: List<Bill>, val yearAgo: Double?, val year: Double) {
        val last: Bill get() = bills[0]
        val before: Bill get() = bills[1]
        /** More than the bill before, or less when negative. */
        val change: Double get() = (Ledger.paise(last.amount) - Ledger.paise(before.amount)) / 100.0
    }

    /** Billers with at least two payments, the latest payment first. Family and "Only me" entries are never put together. */
    fun billers(entries: Collection<Map<String, Any?>>, today: LocalDate, zone: ZoneId): List<Biller> {
        fun day(b: Bill) = Instant.ofEpochMilli(b.at).atZone(zone).toLocalDate()
        fun sum(l: List<Bill>) = l.sumOf { Ledger.paise(it.amount) } / 100.0
        return entries.filter { Ledger.isSpend(it) && (it["category"] as? String)?.trim().equals(CATEGORY, true) }.mapNotNull { r ->
            val at = (r["dateMillis"] as? Number)?.toLong() ?: return@mapNotNull null
            val amount = Ledger.spendAmount(r).takeIf { it > 0 } ?: return@mapNotNull null
            val title = (r["title"] as? String).orEmpty().trim()
            val key = RecurringFinder.payeeKey(title).ifBlank { title.lowercase() }.ifBlank { return@mapNotNull null }
            Triple((r["_private"] == true) to key, title, Bill(r["id"] as? String ?: "", at, amount)).takeIf { !day(it.third).isAfter(today) }
        }.groupBy { it.first }.mapNotNull { (k, rows) ->
            val sorted = rows.sortedByDescending { it.third.at }; val bills = sorted.map { it.third }
            if (bills.size < 2) return@mapNotNull null
            val month = YearMonth.from(day(bills[0])).minusYears(1)
            Biller((if (k.first) "private:" else "family:") + k.second, sorted[0].second, k.first, bills,
                bills.filter { YearMonth.from(day(it)) == month }.takeIf { it.isNotEmpty() }?.let(::sum), sum(bills.filter { day(it).isAfter(today.minusYears(1)) }))
        }.sortedByDescending { it.last.at }
    }
}
