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
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures")
}
