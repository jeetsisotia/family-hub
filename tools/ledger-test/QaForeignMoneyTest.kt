// QA-owned independent checks of ForeignMoney (candidate med-redesign). FINDINGs are report-only unless QA_STRICT_FX=1. Synthetic data only.
import com.familyhub.app.money.ForeignMoney
import com.familyhub.app.money.Removed
import com.familyhub.app.money.StoredMerge

private var fails = 0; private var n = 0; private var findings = 0
private fun check(name: String, ok: Boolean, d: String = "") { n++; if (!ok) { fails++; println("FAIL $name $d") } }
private fun finding(name: String, ok: Boolean, d: String = "") { n++; if (ok) println("PASS $name") else { findings++; println("FINDING $name $d") } }

fun main() {
    val D = 1_800_000_000_000L
    // entry validation: never guessed
    check("blank form = not foreign, nothing written", ForeignMoney.fields("", "", "", null, "").let { it.error == null && it.fields.isEmpty() })
    check("currency must be 3 letters", ForeignMoney.fields("US", "10", "", null, "").error != null && ForeignMoney.fields("USDD", "10", "", null, "").error != null && ForeignMoney.fields("12$", "10", "", null, "").error != null)
    check("lower case code accepted and stored upper", ForeignMoney.fields("usd", "10", "", null, "").fields["foreignCurrency"] == "USD")
    check("INR is not foreign", ForeignMoney.fields("INR", "10", "", null, "").error != null)
    for (bad in listOf("0", "-5", "abc", "", "NaN", "Infinity", "1e400")) check("amount '$bad' refused", ForeignMoney.fields("USD", bad, "", null, "").error != null)
    check("no rate entered: no rate stored (never guessed)", ForeignMoney.fields("USD", "10", "", null, "").fields.keys.none { it.startsWith("fx") })
    check("rate needs a date", ForeignMoney.fields("USD", "10", "83.5", null, "").error != null)
    check("rate must be above zero", listOf("0", "-1", "x").all { ForeignMoney.fields("USD", "10", it, D, "").error != null })
    ForeignMoney.fields("USD", "1,234.50", "83.25", D, "  ").fields.let {
        check("comma thousands accepted (Western 1,234.50)", it["foreignAmount"] == 1234.5); check("blank source is labelled as entered by the person", it["fxRateSource"] == "Entered by you"); check("rate date kept", it["fxRateDateMillis"] == D) }
    check("long source text is bounded", (ForeignMoney.fields("USD", "1", "80", D, "x".repeat(500)).fields["fxRateSource"] as String).length <= 60)
    // settlement clears review only once a different rupee amount is saved
    val imported = mapOf<String, Any?>("amountInr" to 0.0, "rupeeAmountMissing" to true, "sourceReviewRequired" to true, "foreignCurrency" to "USD")
    fun has(m: Map<String, Any?>, k: String) = m.containsKey(k) && m[k] !== Removed
    // Mirrors FinanceHome.save(): data starts as a copy of the existing record, then the edited fields are put over it.
    fun settled(existing: Map<String, Any?>?, extra: Map<String, Any?>): Map<String, Any?> { val d = HashMap<String, Any?>(); if (existing != null) d.putAll(existing); d.putAll(extra); ForeignMoney.settle(existing, d); return d }
    check("new rupee amount clears rupeeAmountMissing", !settled(imported, mapOf("amountInr" to 8350.0)).let { has(it, "rupeeAmountMissing") })
    check("...and records it was confirmed", settled(imported, mapOf("amountInr" to 8350.0))["rupeeAmountConfirmed"] == true)
    check("source review stays until a funding source is set", settled(imported, mapOf("amountInr" to 8350.0)).let { has(it, "sourceReviewRequired") })
    check("source review clears when an account is set", !settled(imported, mapOf("amountInr" to 8350.0, "accountId" to "a1")).let { has(it, "sourceReviewRequired") })
    check("same amount does not clear", settled(imported, mapOf("amountInr" to 0.0)).let { has(it, "rupeeAmountMissing") })
    check("zero or negative does not clear", settled(imported, mapOf("amountInr" to -5.0)).let { has(it, "rupeeAmountMissing") })
    check("editing something else does not clear", settled(imported, mapOf("title" to "x")).let { has(it, "rupeeAmountMissing") })
    check("a new entry (no existing) is untouched", settled(null, mapOf("amountInr" to 5.0)).let { !it.containsKey("rupeeAmountConfirmed") })
    check("no flag, no change", settled(mapOf("amountInr" to 1.0), mapOf("amountInr" to 2.0)).keys == setOf("amountInr"))
    // What is STORED. The ordinary edit save is RecordRepository.saveScoped: ref.set(clean(data), SetOptions.merge()). A merge-set writes only the keys
    // present in the map; a key removed from the map stays on the stored document. Modelled here (no Firestore in this test).
    fun stored(existing: Map<String, Any?>, written: Map<String, Any?>): Map<String, Any?> = StoredMerge.after(existing, written)
    val after = stored(imported, settled(imported, mapOf("amountInr" to 8350.0, "accountId" to "a1")))
    check("FX-3b: after the rupee amount is saved, the STORED record no longer says the rupee amount is missing", after["rupeeAmountMissing"] != true, "stored rupeeAmountMissing=${after["rupeeAmountMissing"]}")
    check("FX-3b: after funding source is set, the STORED record no longer requires source review", after["sourceReviewRequired"] != true, "stored sourceReviewRequired=${after["sourceReviewRequired"]}")
    val withFx = mapOf<String, Any?>("foreignCurrency" to "USD", "foreignAmount" to 10.0, "fxRate" to 83.0, "fxRateDateMillis" to D, "fxRateSource" to "x", "amountInr" to 830.0)
    val cleared = HashMap<String, Any?>(withFx); ForeignMoney.KEYS.forEach { cleared.remove(it) }; cleared.putAll(ForeignMoney.removals(withFx)); cleared.putAll(ForeignMoney.fields("", "", "", null, "").fields)
    check("FX-1b: clearing the foreign section removes the foreign fields from the STORED record", ForeignMoney.KEYS.none { stored(withFx, cleared).containsKey(it) }, "still stored: ${ForeignMoney.KEYS.filter { stored(withFx, cleared).containsKey(it) }}")
    // implied rupees is a hint at paise precision
    check("implied rupees rounds to the paisa", ForeignMoney.impliedInr(10.0, 83.337) == 833.37 && ForeignMoney.impliedInr(0.01, 83.0) == 0.83)
    // per-currency totals
    val spends = listOf(mapOf<String, Any?>("foreignCurrency" to "USD", "foreignAmount" to 10.0), mapOf("foreignCurrency" to "EUR", "foreignAmount" to 5.0),
        mapOf("foreignCurrency" to "USD", "foreignAmount" to 2.5, "isDeleted" to true), mapOf("foreignCurrency" to "USD", "foreignAmount" to 4.0, "isRefund" to true), mapOf("title" to "rupee only"))
    val t = ForeignMoney.perCurrency(spends)
    check("per-currency totals separate and skip deleted / rupee-only", t == mapOf("EUR" to 5.0, "USD" to 6.0), "$t")
    check("currencies are never mixed into one number", t.size == 2)
    // exactness (acceptance C.5: per-currency totals exact in minor units)
    val tenth = List(10) { mapOf<String, Any?>("foreignCurrency" to "USD", "foreignAmount" to 0.1) }
    check("FX-4a per-currency totals are exact (ten entries of 0.10 add to 1.00)", ForeignMoney.perCurrency(tenth)["USD"] == 1.0, "got ${ForeignMoney.perCurrency(tenth)["USD"]}")
    val many = List(1000) { mapOf<String, Any?>("foreignCurrency" to "USD", "foreignAmount" to 19.99) }
    check("FX-4a 1000 entries of 19.99 add to 19990.00", Math.abs((ForeignMoney.perCurrency(many)["USD"] ?: 0.0) - 19990.0) == 0.0, "got ${ForeignMoney.perCurrency(many)["USD"]}")
    // a refund of a foreign purchase that carries no foreign amount of its own
    val purchase = mapOf<String, Any?>("id" to "p1", "foreignCurrency" to "USD", "foreignAmount" to 100.0, "amountInr" to 8300.0)
    val refund = mapOf<String, Any?>("id" to "r1", "isRefund" to true, "refundOf" to "p1", "amountInr" to 8300.0, "type" to "INCOME")
    finding("a fully refunded foreign purchase nets to 0 USD in the per-currency total", (ForeignMoney.perCurrency(listOf(purchase, refund))["USD"] ?: 0.0) == 0.0, "got ${ForeignMoney.perCurrency(listOf(purchase, refund))["USD"]}")
    // comma handling
    // FX-1c: a comma that is not a thousands separator is refused, never read as 1250
    check("FX-1c '12,50' is refused", ForeignMoney.fields("USD", "12,50", "", null, "").error != null)
    check("FX-1c '1,23,456.78' (Indian grouping) accepted", ForeignMoney.fields("USD", "1,23,456.78", "", null, "").fields["foreignAmount"] == 123456.78)
    check("FX-1c '1,234,567' accepted", ForeignMoney.fields("USD", "1,234,567", "", null, "").fields["foreignAmount"] == 1234567.0)
    for (bad in listOf("1,2", "12,5", "1,2345", ",50", "1,,000", "1.234,56", "12,50.5", "1,23,45")) check("FX-1c '$bad' refused", ForeignMoney.fields("USD", bad, "", null, "").error != null, bad)
    check("FX-1c rate '83,25' refused", ForeignMoney.fields("USD", "10", "83,25", D, "").error != null)
    val strict = System.getenv("QA_STRICT_FX") == "1"
    println(if (fails == 0 && findings == 0) "ALL PASSED ($n checks)" else "FAILED $fails, FINDINGS $findings of $n" + if (strict) "" else " (findings are report-only; QA_STRICT_FX=1 to fail)")
    if (fails > 0 || (strict && findings > 0)) System.exit(1)
}
