import com.familyhub.app.money.ForeignMoney
import com.familyhub.app.money.Removed
import com.familyhub.app.money.StoredMerge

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
    check("FX-3: entering the rupee amount marks the missing-amount flag for removal", fixed["rupeeAmountMissing"] === Removed && fixed["rupeeAmountConfirmed"] == true)
    check("FX-3: source review stays until a funding source is set", fixed["sourceReviewRequired"] == true)
    val withSource = HashMap(imported).also { it["amountInr"] = 2085.5; it["accountId"] = "a1"; ForeignMoney.settle(imported, it) }
    check("FX-3: source review is marked for removal once a funding source is set", withSource["sourceReviewRequired"] === Removed)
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

    // FX-3b / FX-1b: judged on the STORED document after a merge save, not on the map handed to the save
    val stored = HashMap(imported).also { it["accountId"] = "" }
    val saveData = HashMap(stored).also { it["amountInr"] = 2085.5; it["accountId"] = "a1"; ForeignMoney.settle(stored, it) }
    val after = StoredMerge.after(stored, saveData)
    check("FX-3b: after saving, the stored record no longer carries the missing-rupee or source-review flags", !after.containsKey("rupeeAmountMissing") && !after.containsKey("sourceReviewRequired"))
    check("FX-3b: and keeps the foreign amount, currency and the confirmed marker", after["foreignCurrency"] == "USD" && after["foreignAmount"] == 25.0 && after["rupeeAmountConfirmed"] == true && after["amountInr"] == 2085.5)
    val cleared = HashMap(stored).also { it["fxRate"] = 83.0; it["fxRateSource"] = "x" }
    val clearData = HashMap(cleared).also { d -> ForeignMoney.KEYS.forEach { d.remove(it) }; d.putAll(ForeignMoney.removals(cleared)) }
    val clearedAfter = StoredMerge.after(cleared, clearData)
    check("FX-1b: clearing the foreign section removes every foreign key from the stored record", ForeignMoney.KEYS.none { clearedAfter.containsKey(it) })
    check("FX-1b: only keys the record has are marked, so a new record gets none", ForeignMoney.removals(null).isEmpty() && ForeignMoney.removals(mapOf("amountInr" to 1.0)).isEmpty())
    check("a plain merge without markers would have kept the old flags (why the markers exist)", HashMap(stored).also { it.putAll(HashMap(stored).also { d -> d.remove("rupeeAmountMissing") }) }.containsKey("rupeeAmountMissing"))
    StoredMerge.split(mapOf("a" to 1, "b" to Removed)).let { check("split separates writes from deletions", it.first == mapOf<String, Any?>("a" to 1) && it.second == setOf("b")) }
    check("Removed prints as empty text so a reader never shows it", Removed.toString() == "")
    // FX-1c: decimal commas are refused, never read as thousands
    check("FX-1c: 12,50 is refused", ForeignMoney.fields("USD", "12,50", "", null, "").error != null)
    check("FX-1c: 1,000.50 and 1,00,000 are thousands separators", ForeignMoney.number("1,000.50") == 1000.5 && ForeignMoney.number("1,00,000") == 100000.0 && ForeignMoney.number("12.50") == 12.5)
    check("FX-1c: 1,2,3 and 1,0000 are refused", ForeignMoney.number("1,2,3") == null && ForeignMoney.number("1,0000") == null)
    // FX-4a: exact totals
    check("FX-4a: ten entries of 0.10 total exactly 1.0", ForeignMoney.perCurrency(List(10) { mapOf<String, Any?>("foreignCurrency" to "USD", "foreignAmount" to 0.10) })["USD"] == 1.0)
    // FX-4 report
    fun sp(c: String, f: Double, inr: Double?, rate: Double? = null, fee: Double? = null, refund: Boolean = false, missing: Boolean = false) =
        HashMap<String, Any?>().apply { put("foreignCurrency", c); put("foreignAmount", f); if (inr != null) put("amountInr", inr); if (rate != null) put("fxRate", rate); if (fee != null) put("fxFeeInr", fee); if (refund) put("isRefund", true); if (missing) put("rupeeAmountMissing", true) }
    val rep = ForeignMoney.report(listOf(
        sp("USD", 10.0, 842.0, 83.0, 15.0), sp("USD", 5.5, 460.0, 83.0), sp("USD", 2.0, 170.0, refund = true),
        sp("EUR", 7.0, 700.0, 100.0), sp("EUR", 4.0, 25.0, missing = true), sp("GBP", 3.0, null)
    ) + listOf(HashMap<String, Any?>(sp("USD", 99.0, 1.0)).also { it["isDeleted"] = true }))
    val usd = rep.lines.first { it.currency == "USD" }; val eur = rep.lines.first { it.currency == "EUR" }
    check("FX-4: one line per currency, deleted ignored", rep.lines.map { it.currency } == listOf("EUR", "GBP", "USD"))
    check("FX-4: original total exact, refund subtracts (10 + 5.5 - 2 = 13.5)", usd.foreignTotal == 13.5 && usd.entries == 3)
    check("FX-4: rupees settled sums only known amounts, refund subtracts (842 + 460 - 170 = 1132)", usd.settledPaise == 113_200L)
    check("FX-4: markup = settled minus original x your rate (842-830 + 460-456.5 = 15.50)", usd.markupPaise == 1_550L && usd.markupEntries == 2)
    check("FX-4: fees are summed as entered", usd.feesPaise == 1_500L)
    check("FX-4: an entry without a rupee amount is counted, never estimated", eur.missingRupee == 1 && eur.settledPaise == 70_000L)
    check("FX-4: a currency with no rupee amount at all reports zero settled and one missing", rep.lines.first { it.currency == "GBP" }.let { it.settledPaise == 0L && it.missingRupee == 1 })
    check("FX-4: consolidated rupees equal the sum of the lines (1132 + 700 = 1832)", rep.settledPaise == 183_200L && rep.missingRupee == 2)
    val csv = ForeignMoney.csv(rep)
    check("FX-4: CSV has header, one row per currency and the consolidated row", csv.trim().lines().size == 5 && csv.contains("USD,3,13.50,1132.00,0,2,15.50,15.00") && csv.contains("All currencies (rupees settled),"))
    // FX-4b: a refunded foreign purchase is shown as refunded, never silently counted in full
    val buy = mapOf<String, Any?>("id" to "p1", "foreignCurrency" to "USD", "foreignAmount" to 10.0, "amountInr" to 842.0)
    val credit = mapOf<String, Any?>("id" to "c1", "refundOf" to "p1", "isRefund" to true, "amountInr" to 300.0)
    val deletedCredit = mapOf<String, Any?>("id" to "c2", "refundOf" to "p1", "amountInr" to 50.0, "isDeleted" to true)
    val unrelated = mapOf<String, Any?>("id" to "c3", "refundOf" to "other", "amountInr" to 99.0)
    val withRefund = ForeignMoney.report(listOf(buy), listOf(credit, deletedCredit, unrelated)).lines.single()
    check("FX-4b: a linked refund is counted once and the purchase total is left alone", withRefund.refundedEntries == 1 && withRefund.refundedPaise == 30_000L && withRefund.settledPaise == 84_200L && withRefund.netSettledPaise == 54_200L)
    check("FX-4b: deleted and unrelated credits are ignored", ForeignMoney.report(listOf(buy), listOf(deletedCredit, unrelated)).lines.single().refundedEntries == 0)
    check("FX-4b: the report without credits is unchanged", ForeignMoney.report(listOf(buy)).lines.single().let { it.refundedEntries == 0 && it.netSettledPaise == it.settledPaise })
    check("FX-4b: the CSV carries the refunded columns", ForeignMoney.csv(ForeignMoney.report(listOf(buy), listOf(credit))).contains("USD,1,10.00,842.00,0,0,0.00,0.00,1,300.00"))
    val feeF = ForeignMoney.fields("USD", "10", "", null, "", "15")
    check("FX-4: bank fee is stored when entered and refused when negative", feeF.fields["fxFeeInr"] == 15.0 && ForeignMoney.fields("USD", "10", "", null, "", "-1").error != null)

    // Rate priority
    val settled = ForeignMoney.rateUsed(mapOf("foreignAmount" to 10.0, "amountInr" to 842.0, "fxRate" to 80.0, "fxRefRate" to 79.0))
    check("rate: the statement's settled rupees outrank your rate and a reference (842 / 10 = 84.2)", settled.kind == ForeignMoney.RateKind.SETTLED && settled.rate == 84.2)
    val own = ForeignMoney.rateUsed(mapOf("foreignAmount" to 10.0, "rupeeAmountMissing" to true, "amountInr" to 10.0, "fxRate" to 80.0, "fxRateDateMillis" to 5L, "fxRateSource" to "Card app", "fxRefRate" to 79.0))
    check("rate: with no settled rupees your own rate is used, with its date and source", own.kind == ForeignMoney.RateKind.ENTERED && own.rate == 80.0 && own.dateMillis == 5L && own.source == "Card app")
    val ref = ForeignMoney.rateUsed(mapOf("foreignAmount" to 10.0, "rupeeAmountMissing" to true, "fxRefRate" to 79.0, "fxRefRateDateMillis" to 9L, "fxRefSource" to "ECB"))
    check("rate: a reference rate is used only when nothing else exists, labelled as an estimate", ref.kind == ForeignMoney.RateKind.REFERENCE && ref.rate == 79.0 && ref.kind.label.contains("estimate"))
    check("rate: nothing known means no rate, never a guess", ForeignMoney.rateUsed(mapOf("foreignAmount" to 10.0, "rupeeAmountMissing" to true)).kind == ForeignMoney.RateKind.NONE)
    val rf = ForeignMoney.referenceFields("79.5", 7L, "ECB")
    check("reference rate is stored under its own keys, never in the transaction's own rate", rf.fields.keys == setOf("fxRefRate", "fxRefRateDateMillis", "fxRefSource") && !rf.fields.containsKey("fxRate"))
    check("reference rate needs a date and a positive number", ForeignMoney.referenceFields("79.5", null, "").error != null && ForeignMoney.referenceFields("-1", 1L, "").error != null && ForeignMoney.referenceFields("", null, "").fields.isEmpty())

    // A record moved between "Family" and "Only me" while someone else changed it
    val newest = mapOf("title" to "Syrup", "stock" to 9.0, "taken" to mapOf("a" to true, "b" to true), "ledger" to mapOf("e1" to mapOf("k" to "take"), "e2" to mapOf("k" to "take")), "note" to "old")
    val moved = StoredMerge.moved(newest, mapOf("title" to "Syrup 2", "visibility" to "Only me", "ledger" to mapOf("e1" to mapOf("k" to "take")), "note" to Removed))
    check("a move keeps what was recorded meanwhile", moved["stock"] == 9.0 && moved["taken"] == newest["taken"] && moved["ledger"] == newest["ledger"])
    check("a move still saves the form and clears what was cleared", moved["title"] == "Syrup 2" && moved["visibility"] == "Only me" && "note" !in moved)

    // Bala leaves a split and Chitra joins
    val split = mapOf("amountInr" to 1000.0, "splitSharesPaise" to mapOf("asha" to 50_000L, "bala" to 50_000L), "splitPartyNames" to mapOf("asha" to "Asha", "bala" to "Bala"))
    val changed = mapOf("splitSharesPaise" to mapOf("asha" to 50_000L, "chitra" to 50_000L), "splitPartyNames" to mapOf("asha" to "Asha", "chitra" to "Chitra"))
    check("a moved expense has only the new shares", StoredMerge.moved(split, changed).let { it["splitSharesPaise"] == changed["splitSharesPaise"] && it["splitPartyNames"] == changed["splitPartyNames"] && it["amountInr"] == 1000.0 })
    check("a move that does not touch the split keeps it", StoredMerge.moved(split, mapOf("notes" to "x"))["splitSharesPaise"] == split["splitSharesPaise"])
    val w = StoredMerge.withoutLeftOut(split, changed, Removed)
    check("an ordinary save removes who left the split", (w["splitSharesPaise"] as Map<*, *>)["bala"] === Removed && (w["splitPartyNames"] as Map<*, *>)["bala"] === Removed && (w["splitSharesPaise"] as Map<*, *>)["chitra"] == 50_000L)
    check("nothing is added when nobody left", StoredMerge.withoutLeftOut(split, mapOf("splitSharesPaise" to split["splitSharesPaise"], "notes" to "x"), Removed) == mapOf("splitSharesPaise" to split["splitSharesPaise"], "notes" to "x"))

    println(if (fails == 0) "ALL PASSED ($n checks)" else "FAILURES: $fails")
    if (fails > 0) System.exit(1)
}
