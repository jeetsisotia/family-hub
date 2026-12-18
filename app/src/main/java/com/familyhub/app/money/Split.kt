package com.familyhub.app.money

import kotlin.math.abs
import kotlin.math.roundToLong

/**
 * Shared-expense splitting (Settle up and trips). Pure, unit-tested in tools/split-test.
 * All sums work in paise (whole numbers) so shares always add up exactly to the amount.
 */
object Split {
    const val EQUAL = "Equally"
    const val EXACT = "Exact amounts"
    const val PERCENT = "Percentages"
    const val SHARES = "Shares"
    val MODES = listOf(EQUAL, EXACT, PERCENT, SHARES)
    private const val MAX_SAFE_PAISE = 9_007_199_254_740_991L

    data class Expense(
        val id: String,
        val amount: Double,
        val paidBy: String,
        /** Who shares it; empty means everyone in [Split.balances]'s people list. */
        val with: List<String> = emptyList(),
        val mode: String = EQUAL,
        /** For Exact / Percentages / Shares: "Asha 500, Ravi 300" (name then number). */
        val detail: String = "",
        val group: String = "",
        val storedShares: Map<String, Long>? = null,
        val payment: Boolean = false
    )

    data class Transfer(val from: String, val to: String, val amount: Double)

    /** Names separated by commas (or "and"); blank parts dropped, matched to [people] ignoring case. */
    fun names(text: String, people: List<String> = emptyList()): List<String> =
        text.split(',', ';', '\n').flatMap { it.split(Regex("\\s+and\\s+", RegexOption.IGNORE_CASE)) }
            .map { it.trim() }.filter { it.isNotBlank() }
            .map { n -> people.firstOrNull { it.equals(n, ignoreCase = true) } ?: n }
            .distinctBy { it.lowercase() }

    /** "Asha 500, Ravi: 300, Dadi=2" → name to number. */
    fun parseDetail(text: String, people: List<String> = emptyList()): Map<String, Double> {
        val out = LinkedHashMap<String, Double>()
        // A comma between two digits is a thousands separator (1,200 or 1,20,000), not a new person.
        for (part in text.split(Regex("(?<!\\d),|,(?!\\d)|[;\\n]"))) {
            val m = Regex("^\\s*(.+?)\\s*[:=]?\\s*₹?\\s*(-?[0-9][0-9,]*(?:\\.[0-9]+)?)\\s*[%x×]?\\s*$").find(part) ?: continue
            val raw = m.groupValues[1].trim()
            val name = people.firstOrNull { it.equals(raw, ignoreCase = true) } ?: raw
            val v = m.groupValues[2].replace(",", "").toDoubleOrNull() ?: continue
            out[name] = (out[name] ?: 0.0) + v
        }
        return out
    }

    private fun paise(x: Double) = (x * 100).roundToLong()

    /** Splits [total] paise by [weights]; leftover paise go one each to the largest remainders (fair and exact). */
    private fun byWeights(total: Long, weights: Map<String, Double>): Map<String, Long>? {
        val sum = weights.values.sum()
        if (weights.isEmpty() || !sum.isFinite() || sum <= 0 || weights.values.any { !it.isFinite() || it < 0 }) return null
        val raw = weights.mapValues { total * (it.value / sum) }
        val floor = raw.mapValues { kotlin.math.floor(it.value).toLong() }.toMutableMap()
        var left = total - floor.values.sum()
        if (left !in 0L..weights.size.toLong()) return null
        for (k in raw.keys.sortedByDescending { raw.getValue(it) - floor.getValue(it) }) {
            if (left <= 0) break
            floor[k] = floor.getValue(k) + 1; left--
        }
        return floor
    }

    /**
     * Each person's share of one expense, in rupees. Null when the split cannot be worked out
     * (exact amounts that do not add up, percentages that are not 100, nobody to split with).
     */
    fun shares(e: Expense, people: List<String>): Map<String, Double>? {
        if (!e.amount.isFinite()) return null
        val total = paise(e.amount)
        if (total !in 1..MAX_SAFE_PAISE) return null
        e.storedShares?.let { stored ->
            if (stored.isEmpty() || stored.values.any { it < 0 || it > total } || stored.values.sum() != total) return null
            return stored.filterValues { it != 0L }.mapValues { it.value / 100.0 }
        }
        val with = names(e.with.joinToString(","), people).ifEmpty { people }
        val p = when (e.mode) {
            EXACT -> {
                val parsed = parseDetail(e.detail, people)
                if (parsed.values.any { !it.isFinite() || it < 0 || paise(it) > total }) return null
                val d = parsed.mapValues { paise(it.value) }
                if (d.isEmpty() || d.values.sum() != total || d.values.any { it < 0 }) null else d
            }
            PERCENT -> {
                val d = parseDetail(e.detail, people)
                // Within one hundredth of a percent of 100: three people at 33.33% (99.99) is a valid split, not an error.
                if (d.isEmpty() || abs(Math.round(d.values.sum() * 100) - 10_000L) > 1L) null else byWeights(total, d)
            }
            SHARES -> byWeights(total, parseDetail(e.detail, people))
            else -> if (with.isEmpty()) null else byWeights(total, with.associateWith { 1.0 })
        } ?: return null
        return p.filterValues { it != 0L }.mapValues { it.value / 100.0 }
    }

    /** What each person is owed (+) or owes (−) over open expenses. Expenses that cannot be split are listed in [skipped]. */
    data class Balances(val net: Map<String, Double>, val total: Double, val skipped: List<String>)

    fun balances(expenses: List<Expense>, people: List<String>): Balances {
        val net = LinkedHashMap<String, Long>()
        var total = 0L
        val skipped = mutableListOf<String>()
        for (e in expenses) {
            val s = shares(e, people)
            if (s == null || e.paidBy.isBlank()) { skipped += e.id; continue }
            val payer = people.firstOrNull { it.equals(e.paidBy, ignoreCase = true) } ?: e.paidBy
            if (!e.payment) total += paise(e.amount)
            net[payer] = (net[payer] ?: 0L) + paise(e.amount)
            s.forEach { (who, amt) -> net[who] = (net[who] ?: 0L) - paise(amt) }
        }
        return Balances(net.filterValues { it != 0L }.mapValues { it.value / 100.0 }, total / 100.0, skipped)
    }

    /** The fewest simple payments that settle everyone (largest debtor pays largest creditor first). */
    fun settlements(net: Map<String, Double>): List<Transfer> {
        val rank = compareByDescending<Pair<String, Long>> { it.second }.thenBy { it.first }
        val cred = net.filter { it.value > 0.004 }.map { it.key to paise(it.value) }.sortedWith(rank).toMutableList()
        val debt = net.filter { it.value < -0.004 }.map { it.key to -paise(it.value) }.sortedWith(rank).toMutableList()
        val out = mutableListOf<Transfer>()
        var i = 0; var j = 0
        while (i < debt.size && j < cred.size) {
            val pay = minOf(debt[i].second, cred[j].second)
            if (pay > 0) out += Transfer(debt[i].first, cred[j].first, pay / 100.0)
            debt[i] = debt[i].first to debt[i].second - pay
            cred[j] = cred[j].first to cred[j].second - pay
            if (debt[i].second == 0L) i++
            if (cred[j].second == 0L) j++
        }
        return out
    }

    /** A payment from one person to another, recorded as an expense paid by [from] and owed entirely by [to]. */
    fun payment(id: String, t: Transfer) = Expense(id, t.amount, t.from, listOf(t.to), EXACT, "${t.to} ${t.amount}", payment = true)

    data class Party(val uid: String, val name: String)

    private fun label(name: String) = name.trim().lowercase(java.util.Locale.ROOT)

    /** Disambiguate repeated display names while keeping the UID as the accounting identity. */
    fun parties(members: List<Party>): List<Party> {
        val sorted = members.filter { it.uid.isNotBlank() && it.name.isNotBlank() }.distinctBy { it.uid }.sortedBy { it.uid }
        val groups = sorted.groupBy { label(it.name) }
        return sorted.map { person ->
            val same = groups.getValue(label(person.name))
            if (same.size == 1) person else person.copy(name = "${person.name} (member ${same.indexOf(person) + 1})")
        }
    }

    private fun memberKey(id: String) = "member:$id"

    private fun readShares(value: Any?): Map<String, Long>? {
        val raw = value as? Map<*, *> ?: return null
        val result = mutableMapOf<String, Long>()
        for ((key, valueAtKey) in raw) {
            val id = key as? String ?: return null
            val amount = (valueAtKey as? Number)?.toDouble() ?: return null
            if (id.isBlank() || !amount.isFinite() || amount != amount.toLong().toDouble()) return null
            result[if (id.startsWith("guest:")) id else memberKey(id)] = amount.toLong()
        }
        return result
    }

    fun fromRecord(record: Map<String, Any?>, active: List<Party>, confirmEveryone: Boolean = false): Expense? {
        fun text(field: String) = (record[field] as? String).orEmpty()
        val amount = (record["amountInr"] as? Number)?.toDouble() ?: return null
        val row = Expense(text("id"), amount, text("paidBy"), names(text("splitWith")),
            text("splitMode").ifBlank { EQUAL }, text("splitDetail"), text("trip"), payment = record["isPayment"] == true)
        val payer = text("paidByUid")
        if (record.containsKey("splitSharesPaise") || payer.isNotBlank()) {
            if (payer.isBlank()) return null
            return row.copy(paidBy = memberKey(payer), storedShares = readShares(record["splitSharesPaise"]) ?: return null)
        }
        if (row.mode == EQUAL && row.with.isEmpty() && !confirmEveryone) return null
        val roster = parties(active)
        val sourceNames = active.filter { it.uid.isNotBlank() && it.name.isNotBlank() }.distinctBy { it.uid }
        val resolved = shares(row, roster.map { it.name }) ?: return null
        fun resolve(name: String): String? {
            val clean = label(name)
            if (clean.isBlank()) return null
            val named = sourceNames.filter { label(it.name) == clean }
            if (named.size > 1) return null
            val party = named.singleOrNull() ?: roster.singleOrNull { label(it.name) == clean }
            return party?.let { memberKey(it.uid) } ?: "guest:$clean"
        }
        val split = mutableMapOf<String, Long>()
        for ((person, share) in resolved) {
            val key = resolve(person) ?: return null
            split[key] = (split[key] ?: 0L) + paise(share)
        }
        return row.copy(paidBy = resolve(row.paidBy) ?: return null, storedShares = split)
    }

    /** Save the exact allocation so changes to family membership cannot change past balances. */
    fun memberFields(row: Map<String, Any?>, members: List<Party>): Map<String, Any?>? {
        val parties = parties(members)
        val payer = parties.singleOrNull { label(it.name) == label(row["paidBy"] as? String ?: "") } ?: return null
        val expense = fromRecord(row - listOf("paidByUid", "splitSharesPaise"), members, confirmEveryone = true) ?: return null
        val allocations = expense.storedShares.orEmpty()
        if (shares(expense, emptyList()) == null) return null
        val memberShares = allocations.mapKeys { it.key.removePrefix("member:") }
        return mapOf("paidByUid" to payer.uid, "splitSharesPaise" to memberShares,
            "splitPartyNames" to parties.filter { it.uid == payer.uid || it.uid in memberShares }.associate { it.uid to it.name })
    }

    fun partyName(key: String, members: List<Party>, rows: List<Map<String, Any?>>): String {
        if (!key.startsWith("member:")) return key.removePrefix("guest:")
        val id = key.removePrefix("member:")
        return parties(members).firstOrNull { it.uid == id }?.name
            ?: rows.firstNotNullOfOrNull { (it["splitPartyNames"] as? Map<*, *>)?.get(id) as? String }
            ?: "Former member"
    }

    fun paymentIdentity(transfer: Transfer, rows: List<Map<String, Any?>>): String {
        val parts = listOf(transfer.from, transfer.to, paise(transfer.amount).toString()) +
            rows.sortedBy { it["id"] as? String ?: "" }.flatMap {
                listOf((it["id"] as? String).orEmpty(), ((it["updatedAt"] as? Number)?.toLong() ?: 0L).toString())
            }
        val input = parts.joinToString("") { "${it.length}:$it" }
        val digest = java.security.MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
        return "split_pay_" + digest.joinToString("") { "%02x".format(it) }
    }
}
