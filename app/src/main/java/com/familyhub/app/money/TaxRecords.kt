package com.familyhub.app.money

/**
 * Financial-year tax records (v2.2). Records are grouped by the Indian financial year (1 April to 31 March, local dates).
 * This module keeps, totals, reconciles and exports what the person recorded. It does NOT compute tax and gives no advice:
 * a computation needs verified rules for that year and is a separate, clearly labelled step. Money is in paise.
 */
object TaxRecords {
    enum class Category(val label: String) {
        INCOME("Income"), DEDUCTION("Deduction"), INVESTMENT("Tax-saving investment"), CAPITAL_GAIN("Capital gain"),
        TDS("TDS deducted"), ADVANCE_TAX("Advance tax paid"), SELF_ASSESSMENT("Self-assessment tax paid"), REFUND("Refund received"), PROOF("Proof or document")
    }

    /** [section] is free text the person chooses (for example "80C", "salary"). [documentRef] points at Form 16, AIS, 26AS, a receipt... */
    class Entry(
        val id: String, val dateMillis: Long, val amountPaise: Long, val category: Category,
        val section: String = "", val source: String = "", val documentRef: String = "", val note: String = ""
    )

    /** A stored record as an entry, or null when it is deleted, has no date or no usable amount: such a row is listed but never added up. */
    fun entryOf(r: Map<String, Any?>): Entry? {
        if (r["isDeleted"] == true) return null
        fun text(k: String) = (r[k] as? String).orEmpty().trim()
        val date = (r["dateMillis"] as? Number)?.toLong() ?: return null
        val amount = (r["amountInr"] as? Number)?.toDouble()
        val category = Category.entries.firstOrNull { it.label == text("category") } ?: return null
        // A document has no amount of its own; money without an amount is a gap, not a zero.
        if (amount == null && category != Category.PROOF) return null
        if (amount != null && (!amount.isFinite() || amount < 0)) return null
        return Entry(text("id"), date, Ledger.paise(amount ?: 0.0), category, text("section"), text("title"), text("documentRef").ifBlank { if (text("receiptPhoto").isNotBlank()) "Photo in the app" else "" }, text("notes"))
    }

    /** Years with records, newest first; always holds the year [now] falls in. */
    fun years(entries: List<Entry>, now: Long): List<Int> = (entries.map { fyStartYear(it.dateMillis) } + fyStartYear(now)).distinct().sortedDescending()

    /** The financial year a date falls in, as its starting calendar year (1 Apr 2026 to 31 Mar 2027 -> 2026). */
    fun fyStartYear(millis: Long): Int {
        val c = java.util.Calendar.getInstance().apply { timeInMillis = millis }
        return if (c.get(java.util.Calendar.MONTH) >= java.util.Calendar.APRIL) c.get(java.util.Calendar.YEAR) else c.get(java.util.Calendar.YEAR) - 1
    }
    fun label(startYear: Int): String = "FY $startYear-${"%02d".format((startYear + 1) % 100)}"
    fun startMillis(startYear: Int): Long = java.util.Calendar.getInstance().apply { clear(); set(startYear, java.util.Calendar.APRIL, 1, 0, 0, 0) }.timeInMillis
    /** Last millisecond of 31 March. */
    fun endMillis(startYear: Int): Long = startMillis(startYear + 1) - 1

    fun inYear(entries: List<Entry>, startYear: Int): List<Entry> = entries.filter { fyStartYear(it.dateMillis) == startYear }.sortedWith(compareBy({ it.dateMillis }, { it.id }))

    class Totals(val byCategory: Map<Category, Long>, val bySection: Map<Pair<Category, String>, Long>, val entries: Int, val withoutProof: Int) {
        fun of(c: Category): Long = byCategory[c] ?: 0L
        /** Tax already paid or held for the year: TDS + advance + self-assessment. Refunds are separate. */
        val taxPaidPaise: Long get() = of(Category.TDS) + of(Category.ADVANCE_TAX) + of(Category.SELF_ASSESSMENT)
    }

    fun totals(entries: List<Entry>, startYear: Int): Totals {
        val rows = inYear(entries, startYear)
        val cat = java.util.EnumMap<Category, Long>(Category::class.java)
        val sec = java.util.TreeMap<Pair<Category, String>, Long>(compareBy({ it.first.ordinal }, { it.second }))
        for (e in rows) {
            cat[e.category] = (cat[e.category] ?: 0L) + e.amountPaise
            val k = e.category to e.section.trim()
            sec[k] = (sec[k] ?: 0L) + e.amountPaise
        }
        val needProof = setOf(Category.DEDUCTION, Category.INVESTMENT, Category.TDS, Category.ADVANCE_TAX, Category.SELF_ASSESSMENT)
        return Totals(cat, sec, rows.size, rows.count { it.category in needProof && it.documentRef.isBlank() })
    }

    /** Compare what you recorded with a figure from a statement (for example the TDS total in Form 26AS). A gap is shown, nothing is changed. */
    class Match(val recordedPaise: Long, val statementPaise: Long, val differencePaise: Long) { val matches: Boolean get() = differencePaise == 0L }
    fun compare(recordedPaise: Long, statementPaise: Long) = Match(recordedPaise, statementPaise, statementPaise - recordedPaise)

    /**
     * Paid so far against the tax on the return the person enters (arithmetic only; where the figure comes from is theirs to supply).
     * Positive = refund expected, negative = still to pay. Null until a figure is entered.
     */
    fun position(totals: Totals, taxOnReturnPaise: Long?): Long? = taxOnReturnPaise?.let { totals.taxPaidPaise - it }

    /** Entries the person should look at before filing: no document attached where one is expected, and dates on the year boundary. */
    fun nearBoundary(entries: List<Entry>, startYear: Int, days: Int = 3): List<Entry> {
        val s = startMillis(startYear); val e = endMillis(startYear); val w = days * 86_400_000L
        return inYear(entries, startYear).filter { it.dateMillis - s < w || e - it.dateMillis < w }
    }

    private fun rupees(p: Long) = String.format(java.util.Locale.US, "%s%d.%02d", if (p < 0) "-" else "", Math.abs(p) / 100, Math.abs(p) % 100)
    /** Text that a spreadsheet would run as a formula gets a leading apostrophe, so it stays text. */
    private fun csvText(raw: String): String {
        val s = if (raw.firstOrNull() in setOf('=', '+', '-', '@', '\t', '\r')) "'" + raw else raw
        return if (s.any { it == ',' || it == '"' || it == '\n' || it == '\r' }) "\"" + s.replace("\"", "\"\"") + "\"" else s
    }

    /** The year's records as CSV, same figures as the screen: one row per entry, then totals per category. */
    fun csv(entries: List<Entry>, startYear: Int): String {
        val sb = StringBuilder("# ${label(startYear)}: records only, not a tax computation\nDate,Category,Section,Source,Amount (rupees),Document,Note\n")
        val fmt = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US)
        for (e in inYear(entries, startYear)) sb.append("${fmt.format(java.util.Date(e.dateMillis))},${csvText(e.category.label)},${csvText(e.section)},${csvText(e.source)},${rupees(e.amountPaise)},${csvText(e.documentRef)},${csvText(e.note)}\n")
        val t = totals(entries, startYear)
        sb.append("\nTotals by category\n")
        Category.entries.filter { it in t.byCategory }.forEach { sb.append("${csvText(it.label)},${rupees(t.of(it))}\n") }
        sb.append("Tax already paid or deducted (TDS + advance + self-assessment),${rupees(t.taxPaidPaise)}\n")
        return sb.toString()
    }
}
