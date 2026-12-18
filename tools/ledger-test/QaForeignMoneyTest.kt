// QA-owned independent checks of ForeignMoney (candidate med-redesign). FINDINGs are report-only unless QA_STRICT_FX=1. Synthetic data only.
import com.familyhub.app.money.ForeignMoney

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
        check("comma thousands accepted", it["foreignAmount"] == 1234.5); check("blank source is labelled as entered by the person", it["fxRateSource"] == "Entered by you"); check("rate date kept", it["fxRateDateMillis"] == D) }
    check("long source text is bounded", (ForeignMoney.fields("USD", "1", "80", D, "x".repeat(500)).fields["fxRateSource"] as String).length <= 60)
    // settlement clears review only once a different rupee amount is saved
    val imported = mapOf<String, Any?>("amountInr" to 0.0, "rupeeAmountMissing" to true, "sourceReviewRequired" to true, "foreignCurrency" to "USD")
    // Mirrors FinanceHome.save(): data starts as a copy of the existing record, then the edited fields are put over it.
    fun settled(existing: Map<String, Any?>?, extra: Map<String, Any?>): Map<String, Any?> { val d = HashMap<String, Any?>(); if (existing != null) d.putAll(existing); d.putAll(extra); ForeignMoney.settle(existing, d); return d }
    check("new rupee amount clears rupeeAmountMissing", !settled(imported, mapOf("amountInr" to 8350.0)).containsKey("rupeeAmountMissing"))
    check("...and records it was confirmed", settled(imported, mapOf("amountInr" to 8350.0))["rupeeAmountConfirmed"] == true)
    check("source review stays until a funding source is set", settled(imported, mapOf("amountInr" to 8350.0)).containsKey("sourceReviewRequired"))
    check("source review clears when an account is set", !settled(imported, mapOf("amountInr" to 8350.0, "accountId" to "a1")).containsKey("sourceReviewRequired"))
    check("same amount does not clear", settled(imported, mapOf("amountInr" to 0.0)).containsKey("rupeeAmountMissing"))
    check("zero or negative does not clear", settled(imported, mapOf("amountInr" to -5.0)).containsKey("rupeeAmountMissing"))
    check("editing something else does not clear", settled(imported, mapOf("title" to "x")).containsKey("rupeeAmountMissing"))
    check("a new entry (no existing) is untouched", settled(null, mapOf("amountInr" to 5.0)).let { !it.containsKey("rupeeAmountConfirmed") })
    check("no flag, no change", settled(mapOf("amountInr" to 1.0), mapOf("amountInr" to 2.0)).keys == setOf("amountInr"))
    // What is STORED. The ordinary edit save is RecordRepository.saveScoped: ref.set(clean(data), SetOptions.merge()). A merge-set writes only the keys
    // present in the map; a key removed from the map stays on the stored document. Modelled here (no Firestore in this test).
    fun stored(existing: Map<String, Any?>, written: Map<String, Any?>): Map<String, Any?> = HashMap(existing).apply { putAll(written) }
    val after = stored(imported, settled(imported, mapOf("amountInr" to 8350.0, "accountId" to "a1")))
    finding("FX-3b: after the rupee amount is saved, the STORED record no longer says the rupee amount is missing (merge-set cannot delete a removed key)", after["rupeeAmountMissing"] != true, "stored rupeeAmountMissing=${after["rupeeAmountMissing"]}")
    finding("FX-3b: after funding source is set, the STORED record no longer requires source review", after["sourceReviewRequired"] != true, "stored sourceReviewRequired=${after["sourceReviewRequired"]}")
    val withFx = mapOf<String, Any?>("foreignCurrency" to "USD", "foreignAmount" to 10.0, "fxRate" to 83.0, "fxRateDateMillis" to D, "fxRateSource" to "x", "amountInr" to 830.0)
    val cleared = HashMap<String, Any?>(withFx); ForeignMoney.KEYS.forEach { cleared.remove(it) }; cleared.putAll(ForeignMoney.fields("", "", "", null, "").fields)
    finding("FX-1b: clearing the foreign section removes the foreign fields from the STORED record", ForeignMoney.KEYS.none { stored(withFx, cleared).containsKey(it) }, "still stored: ${ForeignMoney.KEYS.filter { stored(withFx, cleared).containsKey(it) }}")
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
    finding("per-currency totals are exact in minor units (ten entries of 0.10 add to 1.00)", ForeignMoney.perCurrency(tenth)["USD"] == 1.0, "got ${ForeignMoney.perCurrency(tenth)["USD"]}")
    val many = List(1000) { mapOf<String, Any?>("foreignCurrency" to "USD", "foreignAmount" to 19.99) }
    finding("1000 entries of 19.99 add to 19990.00", Math.abs((ForeignMoney.perCurrency(many)["USD"] ?: 0.0) - 19990.0) == 0.0, "got ${ForeignMoney.perCurrency(many)["USD"]}")
    // a refund of a foreign purchase that carries no foreign amount of its own
    val purchase = mapOf<String, Any?>("id" to "p1", "foreignCurrency" to "USD", "foreignAmount" to 100.0, "amountInr" to 8300.0)
    val refund = mapOf<String, Any?>("id" to "r1", "isRefund" to true, "refundOf" to "p1", "amountInr" to 8300.0, "type" to "INCOME")
    finding("a fully refunded foreign purchase nets to 0 USD in the per-currency total", (ForeignMoney.perCurrency(listOf(purchase, refund))["USD"] ?: 0.0) == 0.0, "got ${ForeignMoney.perCurrency(listOf(purchase, refund))["USD"]}")
    // comma handling
    check("European decimal comma is not silently read as a smaller number: '12,50' becomes 1250 (documented behaviour)", ForeignMoney.fields("USD", "12,50", "", null, "").fields["foreignAmount"] == 1250.0)
    val strict = System.getenv("QA_STRICT_FX") == "1"
    println(if (fails == 0 && findings == 0) "ALL PASSED ($n checks)" else "FAILED $fails, FINDINGS $findings of $n" + if (strict) "" else " (findings are report-only; QA_STRICT_FX=1 to fail)")
    if (fails > 0 || (strict && findings > 0)) System.exit(1)
}
