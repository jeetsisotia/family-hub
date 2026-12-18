import com.familyhub.app.money.TaxRecords as T
import com.familyhub.app.money.TaxRecords.Category

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean) { n++; if (ok) println("PASS $name") else { fails++; println("FAIL $name") } }
private fun d(y: Int, m: Int, day: Int, h: Int = 12, min: Int = 0, s: Int = 0) = java.util.Calendar.getInstance().apply { clear(); set(y, m - 1, day, h, min, s) }.timeInMillis
private fun e(id: String, y: Int, m: Int, day: Int, rupees: Long, c: Category, section: String = "", doc: String = "") = T.Entry(id, d(y, m, day), rupees * 100, c, section, "", doc)

fun main() {
    check("31 March 23:59 is the old year", T.fyStartYear(d(2027, 3, 31, 23, 59, 59)) == 2026)
    check("1 April 00:00 is the new year", T.fyStartYear(d(2027, 4, 1, 0, 0, 0)) == 2027)
    check("1 January belongs to the year that began the April before", T.fyStartYear(d(2027, 1, 1)) == 2026)
    check("29 Feb in a leap year is in the right year (FY 2023-24)", T.fyStartYear(d(2024, 2, 29)) == 2023)
    check("label", T.label(2026) == "FY 2026-27" && T.label(2099) == "FY 2099-00")
    check("year range runs 1 April to the last millisecond of 31 March", T.startMillis(2026) == d(2026, 4, 1, 0) && T.endMillis(2026) == d(2027, 3, 31, 23, 59, 59) + 999)

    val rows = listOf(
        e("1", 2026, 4, 1, 100_000, Category.INCOME, "salary", "form16"), e("2", 2027, 3, 31, 100_000, Category.INCOME, "salary"),
        e("3", 2027, 4, 1, 100_000, Category.INCOME, "salary"),                       // next year
        e("4", 2026, 8, 10, 12_000, Category.TDS, "salary", "26as"), e("5", 2026, 12, 15, 5_000, Category.ADVANCE_TAX),
        e("6", 2027, 2, 1, 150_000, Category.INVESTMENT, "80C", "receipt"), e("7", 2027, 3, 1, 25_000, Category.DEDUCTION, "80D"),
        e("8", 2026, 9, 1, 3_000, Category.SELF_ASSESSMENT, doc = "challan"), e("9", 2027, 1, 20, 7_000, Category.REFUND))
    val t = T.totals(rows, 2026)
    check("year switch: 1 April 2027 belongs to the next year, not this one", t.entries == 8 && T.totals(rows, 2027).entries == 1)
    check("income total for the year (1,00,000 + 1,00,000)", t.of(Category.INCOME) == 20_000_000L)
    check("tax paid = TDS + advance + self-assessment (12,000 + 5,000 + 3,000)", t.taxPaidPaise == 2_000_000L)
    check("refund is kept apart from tax paid", t.of(Category.REFUND) == 700_000L && t.taxPaidPaise == 2_000_000L)
    check("totals by section", t.bySection[Category.INVESTMENT to "80C"] == 15_000_000L && t.bySection[Category.DEDUCTION to "80D"] == 2_500_000L)
    check("entries without a document are counted where one is expected (advance tax, 80D)", t.withoutProof == 2)
    check("position needs a figure from the person", T.position(t, null) == null)
    check("position: paid 20,000 against tax of 15,000 = refund 5,000", T.position(t, 1_500_000L) == 500_000L)
    check("position: paid 20,000 against tax of 25,000 = 5,000 still to pay", T.position(t, 2_500_000L) == -500_000L)
    check("compare with 26AS: matching", T.compare(1_200_000, 1_200_000).matches)
    T.compare(1_200_000, 1_150_000).let { check("compare with 26AS: gap shown, nothing changed", !it.matches && it.differencePaise == -50_000L && it.recordedPaise == 1_200_000L) }
    check("near the year boundary: the 1 April and 31 March entries are flagged", T.nearBoundary(rows, 2026).map { it.id } == listOf("1", "2"))

    val csv = T.csv(rows, 2026)
    check("CSV states it is records only", csv.startsWith("# FY 2026-27: records only, not a tax computation"))
    check("CSV has a row per entry of the year, none from the next year", csv.lines().count { it.matches(Regex("^20\\d\\d-\\d\\d-\\d\\d,.*")) } == 8 && !csv.contains("2027-04-01"))
    check("CSV figures equal the totals exactly", csv.contains("Income,200000.00") && csv.contains("Tax already paid or deducted (TDS + advance + self-assessment),20000.00") && csv.contains("Tax-saving investment,150000.00"))
    check("CSV quotes text with a comma", T.csv(listOf(T.Entry("x", d(2026, 5, 1), 100, Category.INCOME, note = "a, b")), 2026).contains("\"a, b\""))
    check("empty year: totals are zero and export has only headers", T.totals(emptyList(), 2026).taxPaidPaise == 0L && T.csv(emptyList(), 2026).lines().count { it.startsWith("20") } == 0)

    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILURES: $fails")
    if (fails > 0) System.exit(1)
}
