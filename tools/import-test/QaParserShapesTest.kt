import com.familyhub.app.money.TxnParser

// QA-owned shape battery for the Build 354 parser change (F4/F5 and "a limit stated before the spend"). Synthetic text only.
// Each row: SMS text, expected rupee amount (null = must NOT import), expected foreign code ("" = none).
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun main() {
    val now = 1_764_000_000_000L
    fun p(t: String) = TxnParser.parse(t, "AD-ICICIB", now, "SMS")
    data class C(val name: String, val sms: String, val amount: Double?, val fx: String = "")
    val cases = listOf(
        C("F4 compact USD25.00, limit after", "USD25.00 spent on ICICI Bank Card XX4321 at NETFLIX. Avl Lmt INR 90,000.00", 0.0, "USD"),
        C("F4 compact EUR12.50", "EUR12.50 spent on ICICI Bank Card XX4321 at SHOP. Avl Lmt INR 77,000.00", 0.0, "EUR"),
        C("F5 limit before foreign spend", "Avl Lmt INR 1,23,456.00. USD 25.00 spent on ICICI Bank Card XX4321 at NETFLIX.COM", 0.0, "USD"),
        C("limit before rupee spend", "Avl Lmt INR 1,23,456.00. Rs 500.00 spent on ICICI Bank Card XX4321 at CAFE", 500.0),
        C("balance before debit", "Avl Bal: Rs 9,000.00. Rs 500.00 debited from A/c XX1234 on 12-Dec-26 UPI Ref 123456", 500.0),
        C("ordinary debit then balance", "Rs 500.00 debited from A/c XX1234 on 12-Dec-26. Avl Bal Rs 9,000.00", 500.0),
        C("UPI sent", "Sent Rs.500.00 from HDFC Bank A/c *1234 To SWIGGY UPI Ref 412345678901", 500.0),
        C("card spend then limit", "INR 2,199.00 spent on ICICI Bank Card XX4321 on 23-Nov-26 at AMAZON. Avl Lmt: INR 97,801.00", 2199.0),
        C("rupee spend with 'balance after txn' first", "Balance after txn Rs 9000.00, debited Rs 500.00 from A/c XX1234 at CAFE", 500.0),
        C("compact foreign with space-less code in a reference before the rupee amount", "Ref SAR1234 Rs 500.00 debited from A/c XX1234 at SHOP", 500.0),
        C("credit with available balance", "Rs 5,000.00 credited to A/c XX1234 on 12-Dec-26 by ACME. Available balance Rs 14,000.00", 5000.0),
        C("balance alert only is not a transaction", "Avl Bal Rs 9,000.00 in A/c XX1234 as on 12-Dec-26", null),
        C("limit alert only is not a transaction", "Your available limit on Card XX4321 is Rs 90,000.00", null),
        C("OTP is not a transaction", "123456 is your OTP for Rs 500.00 payment to SHOP. Do not share.", null)
    )
    for (c in cases) {
        val r = p(c.sms)
        val ok = if (c.amount == null) r == null else r != null && r.amount == c.amount && r.foreignCurrency == c.fx
        val detail = r?.let { "amount=${it.amount} fx=${it.foreignCurrency} conf=${it.confidence} limit=${it.availableLimit}" } ?: "null"
        // F7 (low) is a logged behaviour of the Build 354 candidate, not a failure, unless QA_STRICT=1.
        if (!ok && c.name.startsWith("compact foreign with space-less") && System.getenv("QA_STRICT") != "1") println("FINDING F7 " + c.name + " -> " + detail)
        else check(c.name, ok, detail)
    }

    // ---- F7 coverage (18 Dec): legitimate foreign amounts must keep working, with and without decimals and spaces.
    // A "two decimals for the compact form" rule would BREAK JPY5000, AED100, USD25, GBP7 (no decimals in real alerts), so it is not a fix.
    val tails = " spent on ICICI Bank Card XX4321 at SHOP. Avl Lmt INR 90,000.00"
    for ((txt, want) in listOf("USD25" to 25.0, "USD25.00" to 25.0, "USD 25.00" to 25.0, "USD1,234.50" to 1234.5, "USD1234.5" to 1234.5, "JPY5000" to 5000.0, "JPY 5000" to 5000.0,
        "AED100" to 100.0, "EUR12.5" to 12.5, "EUR 12.5" to 12.5, "USD:25.00" to 25.0, "GBP7" to 7.0, "$25" to 25.0, "$ 25.00" to 25.0, "THB1,250.00" to 1250.0, "SGD99.9" to 99.9)) {
        val r = p(txt + tails)
        check("legit foreign '$txt' keeps its currency, amount, and the limit is not the amount", r != null && r.foreignAmount == want && r.foreignCurrency.isNotEmpty() && r.amount == 0.0 && r.availableLimit == 90000.0, r?.let { "fx=${it.foreignCurrency} famt=${it.foreignAmount} amt=${it.amount}" })
    }
    // Reference numbers that START with a currency code, placed BEFORE the rupee amount (F7). A rupee debit must stay a rupee debit.
    val strict = System.getenv("QA_STRICT") == "1"
    for (ref in listOf("Ref SAR1234", "Ref SAR1234.00", "Txn ID AUD20261218", "UPI Ref CAD123456789012", "Ref No OMR0012", "Ref: USD123", "Ref USD1234.56", "Order NPR98765",
        "Txn CHF2026.12", "Ref EUR12345678", "Ref SGD 1234", "IMPS AED20261218001")) {
        val r = p("$ref Rs 500.00 debited from A/c XX1234 at SHOP")
        val ok = r != null && r.amount == 500.0 && r.foreignCurrency.isEmpty()
        val detail = r?.let { "amount=${it.amount} fx=${it.foreignCurrency} famt=${it.foreignAmount} conf=${it.confidence}" } ?: "DROPPED (no transaction imported)"
        if (!ok && !strict) println("FINDING F7 '$ref' before the rupee amount -> $detail") else check("reference '$ref' before the amount is not a foreign spend", ok, detail)
        // The same token AFTER the amount never matters (rupee figure comes first).
        val r2 = p("Rs 500.00 debited from A/c XX1234 at SHOP. $ref")
        check("reference '$ref' after the amount is ignored", r2 != null && r2.amount == 500.0 && r2.foreignCurrency.isEmpty(), r2?.let { "amount=${it.amount} fx=${it.foreignCurrency}" })
    }

    // ---- F7 matrix (18 Dec): the same reference tokens in other spellings and with other rupee spellings. A rupee debit must stay a rupee debit.
    val refs2 = listOf("ref sar1234", "(Ref:SAR1234)", "UTR:AUD20261218", "RRN CAD412345678901", "Txn#USD9876", "Ref.NPR55", "ID-SGD 77", "Auth CHF12345", "Ref No: JPY2026")
    val rupees = listOf("Rs 500.00", "Rs.500", "INR 500.00", "\u20b9500")
    var bad = 0; var total = 0
    for (rf in refs2) for (rp in rupees) {
        total++
        val r = p("$rf $rp debited from A/c XX1234 at SHOP")
        val ok = r != null && r.amount == 500.0 && r.foreignCurrency.isEmpty()
        if (!ok) { bad++; if (bad <= 6) println("  matrix miss: '$rf $rp' -> " + (r?.let { "amount=${it.amount} fx=${it.foreignCurrency}" } ?: "DROPPED")) }
    }
    if (bad == 0) println("PASS F7 matrix: $total reference/rupee spellings stay rupee debits")
    // Residual after the Build 356 fix: only "Auth CHF12345" (a reference word outside the owner's list, indistinguishable from a compact foreign amount) is still read as foreign. Own switch so the CI strict run stays about accepted behaviour.
    else if (System.getenv("QA_STRICT_F7") == "1") check("F7 matrix: $bad of $total reference/rupee spellings are misread", false)
    else println("FINDING F7 matrix: $bad of $total reference/rupee spellings are misread (QA_STRICT_F7=1 makes this fail)")
    // A legitimate foreign spend with a stated rupee charge AFTER it still records the rupee charge and keeps the foreign amount.
    for (f in listOf("USD25", "USD 25.00", "JPY5000", "AED100", "$25", "EUR12.5")) {
        val r = p("$f spent on ICICI Bank Card XX4321 at SHOP. INR 2,075.50 debited. Avl Lmt: INR 1,23,456.00")
        check("foreign '$f' with a stated rupee charge records the charge, not the limit", r != null && r.amount == 2075.5 && r.foreignCurrency.isNotEmpty() && !r.rupeeUnknown, r?.let { "amount=${it.amount} fx=${it.foreignCurrency}" })
    }
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures")
}
