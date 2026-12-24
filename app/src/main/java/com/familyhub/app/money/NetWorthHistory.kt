package com.familyhub.app.money

import java.util.Calendar

/**
 * Money 2.2 net-worth history. Past balances cannot be rebuilt honestly from the ledger, so the app records what it
 * calculated: one private ("Only me") snapshot per calendar month, under a fixed id (nw_YYYYMM), updated while the month
 * runs and left alone afterwards. The history therefore starts on the first month the person opens Financial health.
 */
object NetWorthHistory {
    const val TYPE = "networth_snapshot"

    data class Point(val year: Int, val month: Int, val netPaise: Long, val assetsPaise: Long, val debtsPaise: Long, val atMillis: Long)

    private fun ym(at: Long): Pair<Int, Int> = Calendar.getInstance().apply { timeInMillis = at }.let { it.get(Calendar.YEAR) to it.get(Calendar.MONTH) }

    fun id(at: Long): String = ym(at).let { (y, m) -> "nw_%04d%02d".format(y, m + 1) }

    fun data(assets: Double, debts: Double, at: Long, pendingCredits: Double = 0.0): Map<String, Any?> {
        val (y, m) = ym(at)
        val a = Ledger.paise(assets); val d = Ledger.paise(debts)
        val pending = Ledger.paise(pendingCredits)
        return mapOf("type" to TYPE, "title" to "Net worth", "year" to y.toLong(), "month" to m.toLong(),
            "assetsPaise" to a, "debtsPaise" to d, "pendingCreditPaise" to pending, "netPaise" to a - d - pending, "updatedAt" to at, "isDeleted" to false)
    }

    /** Write only when the month's snapshot is missing or its figures changed (keeps writes to about one a month). */
    fun needsWrite(existing: Map<String, Any?>?, fresh: Map<String, Any?>): Boolean =
        existing == null || existing["isDeleted"] == true ||
            ((existing["pendingCreditPaise"] as? Number)?.toLong() ?: 0L) != ((fresh["pendingCreditPaise"] as? Number)?.toLong() ?: 0L) ||
            listOf("assetsPaise", "debtsPaise", "netPaise").any { (existing[it] as? Number)?.toLong() != (fresh[it] as? Number)?.toLong() }

    /** Snapshots oldest first, one per month. */
    fun series(items: List<Map<String, Any?>>): List<Point> = items
        .filter { it["type"] == TYPE && it["isDeleted"] != true }
        .mapNotNull { r ->
            val y = (r["year"] as? Number)?.toInt() ?: return@mapNotNull null
            val m = (r["month"] as? Number)?.toInt() ?: return@mapNotNull null
            Point(y, m, (r["netPaise"] as? Number)?.toLong() ?: 0L, (r["assetsPaise"] as? Number)?.toLong() ?: 0L,
                (r["debtsPaise"] as? Number)?.toLong() ?: 0L, (r["updatedAt"] as? Number)?.toLong() ?: 0L)
        }
        .groupBy { it.year * 12 + it.month }.map { (_, l) -> l.maxBy { it.atMillis } }
        .sortedBy { it.year * 12 + it.month }
}
