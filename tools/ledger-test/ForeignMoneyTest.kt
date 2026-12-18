import com.familyhub.app.money.ForeignMoney

private var fails = 0; private var n = 0
private fun check(name: String, ok: Boolean) { n++; if (ok) println("PASS $name") else { fails++; println("FAIL $name") } }

fun main() {
    val blank = ForeignMoney.fields("", "", "", null, "")
    check("FX-1: blank foreign section is not a foreign spend", blank.error == null && blank.fields.isEmpty())
    val ok = ForeignMoney.fields("usd", "12.50", "", null, "")
    check("FX-1: currency is upper-cased and amount kept", ok.error == null && ok.fields["foreignCurrency"] == "USD" && ok.fields["foreignAmount"] == 12.5)
    check("FX-1: no rate invented when none entered", !ok.fields.containsKey("fxRate"))
    check("FX-1: bad currency code refused", ForeignMoney.fields("US", "5", "", null, "").error != null)
    check("FX-1: INR refused as a foreign currency", ForeignMoney.fields("INR", "5", "", null, "").error != null)
    check("FX-1: zero amount refused", ForeignMoney.fields("USD", "0", "", null, "").error != null)
    check("FX-1: currency without amount refused", ForeignMoney.fields("USD", "", "", null, "").error != null)
    val r = ForeignMoney.fields("EUR", "1,000.00", "90.25", 1_766_000_000_000L, "Card statement")
    check("FX-2: rate, date and source stored", r.error == null && r.fields["fxRate"] == 90.25 && r.fields["fxRateDateMillis"] == 1_766_000_000_000L && r.fields["fxRateSource"] == "Card statement")
    check("FX-2: a rate without a date is refused", ForeignMoney.fields("EUR", "10", "90", null, "").error != null)
    check("FX-2: a bad rate is refused", ForeignMoney.fields("EUR", "10", "abc", 1L, "").error != null)
    check("FX-2: default source says it was entered by the person", ForeignMoney.fields("EUR", "10", "90", 1L, " ").fields["fxRateSource"] == "Entered by you")
    check("FX-2: implied rupees is a hint only (12.5 x 83.2 = 1040.00)", ForeignMoney.impliedInr(12.5, 83.2) == 1040.0)

    val imported = mapOf<String, Any?>("id" to "t1", "amountInr" to 25.0, "foreignCurrency" to "USD", "foreignAmount" to 25.0, "rupeeAmountMissing" to true, "sourceReviewRequired" to true)
    val keep = HashMap(imported).also { ForeignMoney.settle(imported, it) }
    check("FX-3: saving without changing the rupee amount keeps the review", keep["rupeeAmountMissing"] == true && keep["sourceReviewRequired"] == true)
    val fixed = HashMap(imported).also { it["amountInr"] = 2085.5; ForeignMoney.settle(imported, it) }
    check("FX-3: entering the rupee amount clears the missing-amount flag", !fixed.containsKey("rupeeAmountMissing") && fixed["rupeeAmountConfirmed"] == true)
    check("FX-3: source review stays until a funding source is set", fixed["sourceReviewRequired"] == true)
    val withSource = HashMap(imported).also { it["amountInr"] = 2085.5; it["accountId"] = "a1"; ForeignMoney.settle(imported, it) }
    check("FX-3: source review clears once a funding source is set", !withSource.containsKey("sourceReviewRequired"))
    check("FX-3: foreign amount and currency stay on the record", withSource["foreignCurrency"] == "USD" && withSource["foreignAmount"] == 25.0)
    val plain = mutableMapOf<String, Any?>("amountInr" to 10.0)
    ForeignMoney.settle(mapOf("amountInr" to 5.0), plain)
    check("FX-3: an ordinary record is untouched", plain["amountInr"] == 10.0 && plain.size == 1)
    check("FX-3: new entry (no existing record) is untouched", mutableMapOf<String, Any?>("amountInr" to 1.0).also { ForeignMoney.settle(null, it) }.size == 1)

    val spends = listOf(
        mapOf<String, Any?>("foreignCurrency" to "USD", "foreignAmount" to 10.0),
        mapOf<String, Any?>("foreignCurrency" to "USD", "foreignAmount" to 5.5),
        mapOf<String, Any?>("foreignCurrency" to "USD", "foreignAmount" to 2.0, "isRefund" to true),
        mapOf<String, Any?>("foreignCurrency" to "EUR", "foreignAmount" to 7.0),
        mapOf<String, Any?>("foreignCurrency" to "EUR", "foreignAmount" to 99.0, "isDeleted" to true),
        mapOf<String, Any?>("amountInr" to 500.0)
    )
    val pc = ForeignMoney.perCurrency(spends)
    check("FX-4: totals per currency, refunds subtract, deleted and rupee-only rows ignored", pc["USD"] == 13.5 && pc["EUR"] == 7.0 && pc.size == 2)
    check("FX-4: a missing-rupee spend is listed for review", ForeignMoney.needsRupeeAmount(imported) && !ForeignMoney.needsRupeeAmount(fixed))

    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILURES: $fails")
    if (fails > 0) System.exit(1)
}
