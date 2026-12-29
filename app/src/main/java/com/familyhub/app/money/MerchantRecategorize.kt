package com.familyhub.app.money

/**
 * One categorisation engine for "use this category for this merchant" (2.2): the detail sheet, Edit details and bulk
 * review all use it. It lists every transaction of the same merchant (same direction, money moves excluded) in the
 * scope the caller passes, says which are already right, which were chosen by a person (protected unless selected),
 * and which still need a category; picks the default selection for each choice; and plans the writes, which are
 * applied in batches so any number of transactions can be changed with progress and a precise failure count.
 * Plain Kotlin, unit-tested in tools/ledger-test.
 */
object MerchantRecategorize {
    enum class Mode { ONLY_THIS, UNCATEGORISED, ALL_ELIGIBLE, SELECTED }

    data class Row(
        val rec: Map<String, Any?>,
        /** Already in the new category (nothing to write). */
        val alreadyCorrect: Boolean,
        /** A person chose its current category: kept unless it is selected by hand. */
        val manual: Boolean,
        val uncategorised: Boolean
    ) {
        val id: String get() = (rec["id"] as? String).orEmpty()
        val key: String get() = Ledger.instrumentRouteKey(rec)
    }

    private fun type(r: Map<String, Any?>) = ((r["type"] as? String).orEmpty()).uppercase().ifBlank { "EXPENSE" }

    /** Can this entry take a merchant-wide category at all (a named merchant, not a money move)? */
    fun eligible(rec: Map<String, Any?>): Boolean =
        Recategorize.categorisable(rec) && MerchantRules.key(MerchantRules.merchantOf(rec)).isNotBlank()

    /**
     * Every other live transaction from the same merchant and direction, newest first, with its status for [category].
     * [deletedNames] are categories that were deleted (their entries count as uncategorised).
     */
    fun rows(rec: Map<String, Any?>, all: List<Map<String, Any?>>, category: String, deletedNames: Set<String> = emptySet()): List<Row> {
        if (!eligible(rec)) return emptyList()
        val merchant = MerchantRules.merchantOf(rec)
        val income = type(rec) == "INCOME"
        val self = Ledger.instrumentRouteKey(rec)
        val target = FinanceMonth.normName(category)
        return all.asSequence()
            .filter { r -> Recategorize.categorisable(r) && Ledger.instrumentRouteKey(r) != self && (type(r) == "INCOME") == income &&
                MerchantRules.same(merchant, MerchantRules.merchantOf(r)) }
            .distinctBy { Ledger.instrumentRouteKey(it) }
            .map { r ->
                val unc = Recategorize.uncategorised(r, deletedNames)
                val correct = !unc && FinanceMonth.normName(FinanceMonth.categoryOf(r)) == target
                Row(r, correct, !unc && r["categoryConfirmed"] == true, unc)
            }
            .sortedByDescending { (it.rec["dateMillis"] as? Number)?.toLong() ?: 0L }
            .toList()
    }

    /** The rows a choice selects by default (scoped keys). Already-correct rows are never selected: nothing to write. */
    fun defaultSelection(rows: List<Row>, mode: Mode): Set<String> = when (mode) {
        Mode.ONLY_THIS, Mode.SELECTED -> emptySet()
        Mode.UNCATEGORISED -> rows.filter { it.uncategorised }.map { it.key }.toSet()
        Mode.ALL_ELIGIBLE -> rows.filter { !it.alreadyCorrect && !it.manual }.map { it.key }.toSet()
    }

    data class Totals(val count: Int, val paise: Long)

    fun totals(rows: List<Row>, selected: Set<String>): Totals {
        val sel = rows.filter { it.key in selected && !it.alreadyCorrect }
        return Totals(sel.size, sel.sumOf { Ledger.paiseOf(it.rec) })
    }

    /**
     * The writes: the original entry (unless [originalSaved]) and every selected row that is not already right.
     * Only category fields change; each change carries its own Undo values (see [Recategorize.Change]).
     */
    fun plan(original: Map<String, Any?>, originalSaved: Boolean, rows: List<Row>, selected: Set<String>, category: String,
             now: Long = System.currentTimeMillis()): Recategorize.Plan {
        val recs = (if (originalSaved) emptyList() else listOf(original)) + rows.filter { it.key in selected && !it.alreadyCorrect }.map { it.rec }
        val byKey = recs.associateBy { Ledger.instrumentRouteKey(it) }
        // forIds works on ids; scoped keys keep a private and a family entry with the same id apart.
        val changes = byKey.values.flatMap { r -> Recategorize.forIds(listOf(r), setOf((r["id"] as? String).orEmpty()), category, now).changes }
        return Recategorize.Plan(changes, recs.size - changes.size)
    }

    /** Batches for writing (each one atomic in the database), so progress and partial failures are exact. */
    fun batches(plan: Recategorize.Plan, size: Int = 200): List<List<Recategorize.Change>> = plan.changes.chunked(size.coerceIn(1, 450))

    /** Only retry the exact scoped records reviewed. A newer edit must not inherit an old write or Undo. */
    fun remaining(plan: Recategorize.Plan, fresh: List<Map<String, Any?>>, category: String): List<Recategorize.Change> {
        val now = fresh.associateBy { Ledger.instrumentRouteKey(it) }
        val target = FinanceMonth.normName(category)
        return plan.changes.filter { c ->
            val cur = now[Ledger.instrumentRouteKey(c.rec)] ?: return@filter false
            if (cur != c.rec || !Recategorize.categorisable(cur)) return@filter false
            !(cur["categoryConfirmed"] == true && FinanceMonth.normName(FinanceMonth.categoryOf(cur)) == target)
        }
    }
}
