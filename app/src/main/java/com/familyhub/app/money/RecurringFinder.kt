package com.familyhub.app.money

import com.familyhub.app.money.Ledger.n
import java.text.Normalizer
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.Locale
import kotlin.math.abs

/** Finds possible recurring payments without changing any records. */
object RecurringFinder {
    enum class Frequency(val label: String, val months: Long, val minGap: Int, val maxGap: Int, val minCount: Int) {
        WEEKLY("Weekly", 0, 5, 9, 4), MONTHLY("Monthly", 1, 25, 36, 3),
        QUARTERLY("Quarterly", 3, 80, 100, 3), YEARLY("Yearly", 12, 340, 390, 2)
    }

    data class Suggestion(
        /** Stable for a merchant and frequency within a privacy space. */
        val key: String,
        val payee: String,
        val amount: Double,
        val frequency: Frequency,
        val count: Int,
        val lastMillis: Long,
        val nextMillis: Long,
        val category: String,
        val confidence: Double,
        val ids: List<String>,
        val personal: Boolean
    ) {
        val scopedKey: String get() = "${if (personal) "private" else "family"}:$key"
    }

    private val noise = "upi imps neft rtgs pos ecom payment paid to via ref txn no order bill recharge autopay mandate si".split(" ").toSet()
    private val nonLetters = Regex("[^\\p{L}\\p{M}]+")
    private val unconfirmed = setOf("pending", "failed", "declined", "void", "cancelled", "canceled", "reversed")
    private val trackedTypes = setOf("subscription", "reminder", "bill")

    fun payeeKey(title: String): String =
        Normalizer.normalize(title.lowercase(Locale.ROOT), Normalizer.Form.NFC).split(nonLetters)
            .filter { it.length >= 3 && it !in noise }.take(2).joinToString(" ")

    private fun median(values: List<Double>): Double = values.sorted().let {
        (it[(it.size - 1) / 2] + it[it.size / 2]) / 2
    }

    private data class Payment(val record: Map<String, Any?>, val date: LocalDate, val millis: Long, val net: Double)

    fun findScoped(
        records: List<Map<String, Any?>>,
        items: List<Map<String, Any?>>,
        dismissed: Map<Boolean, Set<String>> = emptyMap()
    ): List<Suggestion> = listOf(false, true).flatMap { personal ->
        val tracked = items.filter { Ledger.live(it) && it["type"] in trackedTypes && (it["_private"] == true) == personal }
        val keys = tracked.flatMap {
            val source = Ledger.run { it.s("sourceKey") }
            listOf(payeeKey(Ledger.run { it.s("title") }), source.takeIf { s -> s.startsWith("recurring:") }
                ?.removePrefix("recurring:")?.substringBefore('|').orEmpty())
        }.filter(String::isNotBlank).toSet()
        val subscriptionIds = tracked.filter { it["type"] == "subscription" }.map(Ledger::id).filter(String::isNotBlank).toSet()
        val expenses = records.filter { record ->
            (record["_private"] == true) == personal && record["subscriptionId"] !in subscriptionIds
        }
        findInSpace(expenses, keys, dismissed[personal].orEmpty(), personal)
    }.sortedWith(compareByDescending<Suggestion> { it.confidence }.thenBy { it.scopedKey })

    /** Use for an already isolated set of payments and tracked payees. */
    fun find(
        records: List<Map<String, Any?>>,
        alreadyTracked: Set<String> = emptySet(),
        dismissed: Set<String> = emptySet()
    ): List<Suggestion> {
        val personal = records.firstOrNull()?.get("_private") == true
        require(records.all { (it["_private"] == true) == personal }) { "Provide records in a single privacy space." }
        return findInSpace(records, alreadyTracked, dismissed, personal)
    }

    fun nextDate(lastMillis: Long, frequency: Frequency, zone: ZoneId = ZoneId.systemDefault()): Long? {
        val lastDate = Instant.ofEpochMilli(lastMillis).atZone(zone).toLocalDate()
        val date = if (frequency == Frequency.WEEKLY) lastDate.plusWeeks(1) else lastDate.plusMonths(frequency.months)
        return date.takeIf { it.year <= 9999 }?.atTime(12, 0)?.atZone(zone)?.toInstant()?.toEpochMilli()
    }

    private fun findInSpace(
        records: List<Map<String, Any?>>, tracked: Set<String>, dismissed: Set<String>, personal: Boolean
    ): List<Suggestion> {
        val zone = ZoneId.systemDefault()
        val payments = records.mapNotNull { record ->
            if (!Ledger.isSpend(record) || Ledger.type(record) != "EXPENSE" || record["isPaid"] == false ||
                record["isRefund"] == true || Ledger.run { record.s("refundOf") }.isNotBlank() ||
                (record["status"] as? String).orEmpty().trim().lowercase(Locale.ROOT) in unconfirmed) return@mapNotNull null
            val millis = (record["dateMillis"] as? Number)?.toDouble() ?: return@mapNotNull null
            if (millis !in 1.0..253402300799999.0 || millis != millis.toLong().toDouble()) return@mapNotNull null
            val amount = record.n("amountInr") ?: return@mapNotNull null
            val refund = if (record["refundAmount"] == null) 0.0 else record.n("refundAmount") ?: return@mapNotNull null
            if (amount !in 0.0..90_071_992_547_409.0 || refund !in 0.0..amount) return@mapNotNull null
            val net = Ledger.spendAmount(record)
            if (net <= 0.0) return@mapNotNull null
            Payment(record, Instant.ofEpochMilli(millis.toLong()).atZone(zone).toLocalDate(), millis.toLong(), net)
        }
        val suggestions = ArrayList<Suggestion>()
        for ((key, group) in payments.groupBy { payeeKey(Ledger.run { it.record.s("title") }) }) {
            if (key.isBlank() || tracked.any { it == key || key.startsWith("$it ") || it.startsWith("$key ") }) continue
            val byDay = group.sortedWith(compareBy<Payment> { it.millis }.thenBy { Ledger.id(it.record) }).distinctBy { it.date }
            if (byDay.size < 2) continue
            val mid = median(byDay.map { it.net })
            val similar = byDay.filter { abs(it.net - mid) <= mid * 0.15 }
            if (similar.size < 2) continue
            val gaps = similar.zipWithNext { a, b -> (b.date.toEpochDay() - a.date.toEpochDay()).toDouble() }
            val gap = median(gaps)
            val freq = Frequency.values().firstOrNull { gap >= it.minGap && gap <= it.maxGap } ?: continue
            if (similar.size < freq.minCount) continue
            val regular = gaps.count { it >= freq.minGap && it <= freq.maxGap }.toDouble() / gaps.size
            if (regular < 0.75) continue
            val suggestionKey = "$key|${freq.name}"
            if (suggestionKey in dismissed) continue
            val spread = (similar.maxOf { it.net } - similar.minOf { it.net }) / mid
            val confidence = regular * 0.6 + (1 - spread.coerceAtMost(1.0)) * 0.3 + (similar.size.coerceAtMost(6) / 6.0) * 0.1
            val last = similar.last()
            val next = nextDate(last.millis, freq, zone) ?: continue
            suggestions += Suggestion(
                suggestionKey, Ledger.run { last.record.s("title") }.trim(), Ledger.rupees(Ledger.paise(mid)),
                freq, similar.size, last.millis, next,
                Ledger.run { last.record.s("category") }, confidence, similar.mapNotNull { Ledger.id(it.record).ifBlank { null } }, personal
            )
        }
        return suggestions.sortedWith(compareByDescending<Suggestion> { it.confidence }.thenBy { it.scopedKey })
    }
}
