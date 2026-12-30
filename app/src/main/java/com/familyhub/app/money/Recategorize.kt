package com.familyhub.app.money

import java.util.Locale

/**
 * Moving existing transactions to another category, in plain Kotlin (no Android code), tested in
 * tools/ledger-test.
 *
 * Only the category (and the subcategory, which belongs to the old category) changes. Amount, date, account,
 * card, notes, refunds and every other field are kept, and the record keeps its id, so no entry is copied or
 * lost. Totals, budgets and Insights follow at once because they group by the category field.
 */
object Recategorize {
    /** One planned change: the record, the fields to write, and what to write back for Undo. */
    data class Change(val rec: Map<String, Any?>, val fields: Map<String, Any?>, val undo: Map<String, Any?>)

    data class Plan(
        val changes: List<Change>,
        /** Entries asked for but left alone: already in that category, deleted, or a transfer / card payment. */
        val skipped: Int
    ) {
        val count: Int get() = changes.size
    }

    /** Transfers and card-bill payments move money between your own accounts; they have no category. */
    fun categorisable(r: Map<String, Any?>): Boolean =
        Ledger.live(r) && Ledger.type(r) !in setOf("TRANSFER", "CARD_PAYMENT")

    // Android Firestore reads transaction documents sequentially. Bound each round of checks.
    const val CHECKED_BATCH = 25

    /** Advance only after a server response. An interrupted batch and its tail stay together.
     * A missing route in a successful response is a conflict, never a retry candidate. */
    class CheckedProgress(private val changes: List<Change>) {
        private var checked = 0
        private val saved = mutableListOf<Change>()
        val committed: List<Change> get() = saved
        val skipped: Int get() = checked - saved.size
        val pending: List<Change> get() = changes.drop(checked)

        inline fun applyBatches(write: (List<Change>) -> Set<String>) {
            for (batch in pending.chunked(CHECKED_BATCH)) {
                accept(batch, write(batch))
            }
        }

        @PublishedApi internal fun accept(batch: List<Change>, routes: Set<String>) {
            saved += batch.filter { Ledger.instrumentRouteKey(it.rec) in routes }
            checked += batch.size
        }
    }

    /** Fail closed on missing or changed records, even if another client did not update the timestamp. */
    fun matchesReview(reviewed: Map<String, Any?>, server: Map<String, Any?>?): Boolean =
        !(reviewed["id"] as? String).isNullOrBlank() && reviewed == server && categorisable(reviewed)

    /** Compare the scoped row and every field we wrote against the latest local snapshot.
     * Reject ambiguous routes, including duplicate listener rows during a refresh. */
    fun safeUndo(changes: List<Change>, current: List<Map<String, Any?>>, now: Long = System.currentTimeMillis()):
        List<Pair<Map<String, Any?>, Map<String, Any?>>> {
        val byRoute = current.groupBy { Ledger.instrumentRouteKey(it) }
        return changes.mapNotNull { change ->
            if ((change.rec["id"] as? String).isNullOrBlank()) return@mapNotNull null
            val row = byRoute[Ledger.instrumentRouteKey(change.rec)]?.singleOrNull() ?: return@mapNotNull null
            val stamp = change.fields["updatedAt"] as? Long ?: return@mapNotNull null
            if (!categorisable(row) || change.fields.any { (key, value) -> row[key] != value }) return@mapNotNull null
            row to (change.undo + ("updatedAt" to maxOf(now, stamp + 1)))
        }
    }

    /** Values that mean "no category" (blank, placeholders and legacy markers). "Other" is a real category. */
    private val MISSING = setOf("", "none", "null", "undefined", "uncategorised", "uncategorized", "-", "n/a", "na")

    /**
     * True for an entry that came from a bank SMS, email or statement import (not typed in by a person).
     * Imports carry the bank reference or parser confidence, and the notes they write.
     */
    fun imported(r: Map<String, Any?>): Boolean {
        val notes = (r["notes"] as? String).orEmpty()
        return r["hasStatementSource"] == true || r.containsKey("refNo") || r.containsKey("confidence") ||
            notes.startsWith("Added from bank") || notes.startsWith("From statement")
    }

    /**
     * "Other" put there by an import because no category could be worked out, and never confirmed by a person
     * (UAT of build 244: 1,191 imported bank debits sat in Other and were not offered as needing a category).
     * Choosing any category for the entry, Other included, sets "categoryConfirmed".
     */
    fun autoOther(r: Map<String, Any?>): Boolean =
        FinanceMonth.normName((r["category"] as? String).orEmpty()) == "other" && r["categoryConfirmed"] != true && imported(r)

    /**
     * True for entries with no resolved category (D02, one rule for the Accuracy check, the Transactions
     * "No category" filter and their counts): blank, a placeholder, a category that was deleted ([deletedNames],
     * normalised), or Other filled in automatically by an import and never confirmed. Other chosen by a person is a
     * real category. Unknown names (for example from an import) are kept: they still mean something to the person.
     */
    fun uncategorised(r: Map<String, Any?>, deletedNames: Set<String> = emptySet()): Boolean {
        val c = FinanceMonth.normName((r["category"] as? String).orEmpty())
        return c in MISSING || c in deletedNames || autoOther(r)
    }

    /** Fields to write when a person picks [category] for an entry: it then counts as categorised (even as Other). */
    fun chosen(category: String, now: Long = System.currentTimeMillis()): Map<String, Any?> =
        mapOf("category" to category, "categoryConfirmed" to true, "updatedAt" to now)

    /** Names of deleted custom categories that no live category still uses (normalised). */
    fun deletedCategoryNames(items: List<Map<String, Any?>>): Set<String> {
        val cats = items.filter { it["type"] == "category" }
        val live = cats.filter { it["isDeleted"] != true }.map { FinanceMonth.normName((it["title"] as? String).orEmpty()) }.toSet()
        return cats.filter { it["isDeleted"] == true }.map { FinanceMonth.normName((it["title"] as? String).orEmpty()) }
            .filter { it.isNotEmpty() && it !in live && it != "other" }.toSet()
    }

    /**
     * True for money not linked to any saved account or card (D04), the same rule for the Accuracy check and the
     * Transactions "Not tagged" filter: not paid by cash, wallet or FASTag, and no saved account, debit card or credit
     * card matches it.
     * With no accounts or cards saved, nothing can be linked, so nothing is "not tagged".
     */
    fun untagged(t: Map<String, Any?>, items: List<Map<String, Any?>>): Boolean {
        val live = items.filter { Ledger.live(it) }
        val accounts = live.filter { it["type"] == "account" }
        val cards = live.filter { it["type"] == "card" }
        if (accounts.isEmpty() && cards.isEmpty()) return false
        val debit = live.filter { it["type"] == "debit_card" }
        // Cash, a wallet or FASTag chosen as the way it was paid is a payment source too (UAT build 244, D04).
        val method = (t["paymentMethod"] as? String).orEmpty().trim()
        if (method.equals("Cash", true) || method.equals("Wallet", true) || method.equals("FASTag", true)) return false
        return accounts.none { Ledger.touchesAccount(t, it, debit) } && cards.none { Ledger.touchesCard(t, it) }
    }

    private fun id(r: Map<String, Any?>): String? = r["id"] as? String

    private fun change(r: Map<String, Any?>, category: String, now: Long): Change =
        Change(
            rec = r,
            fields = mapOf("category" to category, "subcategory" to "None", "categoryConfirmed" to true, "updatedAt" to maxOf(now, ((r["updatedAt"] as? Long) ?: 0L) + 1)),
            undo = mapOf(
                "category" to (r["category"] as? String),
                "subcategory" to (r["subcategory"] as? String),
                "categoryConfirmed" to r["categoryConfirmed"],
                "updatedAt" to now
            )
        )

    /** Personal and family documents may share an ID. Never substitute one for a missing selection. */
    fun forRoutes(records: List<Map<String, Any?>>, routes: Set<String>, category: String, now: Long = System.currentTimeMillis()): Plan {
        val scoped = records.groupBy { Ledger.instrumentRouteKey(it) }
        val changes = routes.mapNotNull { route ->
            val row = scoped[route]?.singleOrNull() ?: return@mapNotNull null
            val key = id(row)?.takeIf { it.isNotBlank() } ?: return@mapNotNull null
            forIds(listOf(row), setOf(key), category, now).changes.singleOrNull()
        }
        return Plan(changes, routes.size - changes.size)
    }

    /** Moves the chosen entries ([ids]) to [category]. */
    fun forIds(records: List<Map<String, Any?>>, ids: Set<String>, category: String, now: Long = System.currentTimeMillis()): Plan {
        val target = category.trim()
        val chosen = records.filter { id(it) in ids }.distinctBy { id(it) }
        val out = ArrayList<Change>()
        var skipped = 0
        for (r in chosen) {
            // Confirming an automatic Other as Other is a real change (it stops needing a category).
            val already = (r["category"] as? String).orEmpty().isNotBlank() && !autoOther(r) &&
                FinanceMonth.normName(FinanceMonth.categoryOf(r)) == FinanceMonth.normName(target)
            if (target.isEmpty() || !categorisable(r) || already) { skipped++; continue }
            out += change(r, target, now)
        }
        // Ids that were asked for but are not in the list (for example deleted since) count as skipped too.
        skipped += ids.size - chosen.size
        return Plan(out, skipped)
    }

    /** Renaming a category: every live entry using [oldName] gets [newName]. */
    fun rename(records: List<Map<String, Any?>>, oldName: String, newName: String, now: Long = System.currentTimeMillis()): Plan {
        val o = FinanceMonth.normName(oldName)
        val n = newName.trim()
        if (o.isEmpty() || n.isEmpty() || o == FinanceMonth.normName(n) && oldName.trim() == n) return Plan(emptyList(), 0)
        val changes = records.filter { categorisable(it) && FinanceMonth.normName((it["category"] as? String).orEmpty()) == o }
            .distinctBy { id(it) }
            .map { change(it, n, now) }
        return Plan(changes, 0)
    }

    /**
     * Records that name a category and must follow when it is renamed, merged or deleted, so nothing keeps pointing at a
     * name that no longer exists: merchant rules (they would keep filing new transactions under it) and subcategories
     * (their "Inside category"). [newName] null means deleted without a replacement: its rules are turned off (kept, so
     * the person can see and fix them) and its subcategories become main categories. Returns (record, fields) pairs.
     */
    fun dependents(items: List<Map<String, Any?>>, oldName: String, newName: String?, now: Long = System.currentTimeMillis()): List<Pair<Map<String, Any?>, Map<String, Any?>>> {
        val o = FinanceMonth.normName(oldName)
        val n = newName?.trim()
        if (o.isEmpty() || (n != null && (n.isEmpty() || n == oldName.trim()))) return emptyList()
        val live = items.filter { it["isDeleted"] != true && it["id"] is String }
        val rules = live.filter { it["type"] == MerchantRules.TYPE && FinanceMonth.normName((it["category"] as? String).orEmpty()) == o }
            .map { it to (if (n == null) mapOf("disabled" to true, "updatedAt" to now) else mapOf("category" to n, "updatedAt" to now)) }
        val children = live.filter { it["type"] == "category" && FinanceMonth.normName((it["parent"] as? String).orEmpty()) == o }
            // A subcategory is never moved inside itself (merging a main category into one of its own subcategories).
            .filter { n == null || FinanceMonth.normName((it["title"] as? String).orEmpty()) != FinanceMonth.normName(n) }
            .map { it to mapOf("parent" to (n ?: "None"), "updatedAt" to now) }
        return rules + children
    }

    /** Deleting a category: its entries move to [moveTo] (for example "Other"). */
    fun moveAll(records: List<Map<String, Any?>>, fromName: String, moveTo: String, now: Long = System.currentTimeMillis()): Plan =
        rename(records, fromName, moveTo, now)

    /** Merging [fromName] into [intoName]: every entry moves (undoable from Recent changes), then the old category is removed. */
    fun merge(records: List<Map<String, Any?>>, fromName: String, intoName: String, now: Long = System.currentTimeMillis()): Plan? =
        if (FinanceMonth.normName(fromName) == FinanceMonth.normName(intoName) || intoName.isBlank()) null
        else rename(records, fromName, intoName, now)

    /**
     * Moving the category at [index] up (delta -1) or down (+1) in [names] (the order shown). Returns the new
     * "order" value for each category whose position changed, so only those records are written.
     */
    fun reorder(names: List<String>, index: Int, delta: Int): Map<String, Int> {
        val to = index + delta
        if (index !in names.indices || to !in names.indices || delta == 0) return emptyMap()
        val moved = names.toMutableList().also { val x = it.removeAt(index); it.add(to, x) }
        return moved.withIndex().filter { (i, n) -> names.indexOf(n) != i }.associate { (i, n) -> n to (i + 1) * 10 }
    }

    /** How many live entries use a category (for the confirmations). */
    fun usage(records: List<Map<String, Any?>>, name: String): Int {
        val n = FinanceMonth.normName(name)
        return records.count { categorisable(it) && FinanceMonth.normName((it["category"] as? String).orEmpty()) == n }
    }

    /**
     * Entries offered by "Apply to existing transactions": spending or income (by [kind]) in the period,
     * optionally only uncategorised ones, matching the search text. Newest first.
     */
    fun eligible(
        records: List<Map<String, Any?>>, kind: FinanceMonth.Kind, from: Long, to: Long,
        query: String = "", onlyUncategorised: Boolean = false, exclude: String = ""
    ): List<Map<String, Any?>> =
        FinanceMonth.list(records, kind, from, to, query).filter { r ->
            categorisable(r) && (!onlyUncategorised || uncategorised(r)) &&
                (exclude.isBlank() || FinanceMonth.normName(FinanceMonth.categoryOf(r)) != FinanceMonth.normName(exclude))
        }

    /** The account or card an entry used, for the Transactions filter ("" when neither is set). */
    fun sourceOf(r: Map<String, Any?>): String {
        fun s(k: String) = (r[k] as? String).orEmpty().trim().takeIf { it.isNotEmpty() && !it.equals("None", true) }
        return s("card") ?: s("account") ?: ""
    }

    /** The accounts and cards used in a list, most used first. */
    fun sources(list: List<Map<String, Any?>>): List<String> =
        list.map { sourceOf(it) }.filter { it.isNotEmpty() }
            .groupingBy { it.lowercase(Locale.ROOT) }.eachCount().entries
            .sortedByDescending { it.value }
            .map { e -> list.first { sourceOf(it).lowercase(Locale.ROOT) == e.key }.let { sourceOf(it) } }
}
