import com.familyhub.app.money.TxnParser

// QA-owned adversarial acceptance tests (synthetic SMS text only) for foreign-currency parsing (Build 351, #268).
// FINDING lines are reproducible parser behaviours that the release owner should classify; they are not failures.
var failures = 0
var findings = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
// QA_STRICT=1 (set once the owner has fixed the findings) turns every FINDING into a failure, so a fixed defect cannot return.
val strict = System.getenv("QA_STRICT") == "1"
fun finding(name: String, holds: Boolean, detail: Any? = null) { if (holds) println("PASS $name") else { findings++; if (strict) failures++; println((if (strict) "FAIL " else "FINDING ") + "$name ${detail ?: ""}") } }

fun main() {
    val now = 1_764_000_000_000L
    fun p(t: String) = TxnParser.parse(t, "AD-ICICIB", now, "SMS")
    for (cur in listOf("USD", "EUR", "GBP", "AED", "SGD", "JPY", "THB")) {
        val r = p("$cur 25.00 spent on ICICI Bank Card XX4321 on 23-Nov-26 at SOME SHOP. Avl Lmt: INR 1,23,456.00. If not you, call 1800 2662")
        check("$cur spend never becomes a rupee transaction of the limit", r == null || r.amount != 123456.0, r)
    }
    for (sym in listOf("$", "€", "£")) {
        val r = p("${sym}12.50 spent on ICICI Bank Card XX4321 on 23-Nov-26 at SOME SHOP. Avl Lmt: INR 77,000.00")
        check("symbol $sym spend never becomes a rupee transaction of the limit", r == null || r.amount != 77000.0, r)
    }
    finding("compact foreign amount with no space (USD25.00) is not read as the rupee limit", p("USD25.00 spent on ICICI Bank Card XX4321 at NETFLIX. Avl Lmt INR 90,000.00").let { it == null || it.amount != 90000.0 })
    val rupeeFirst = p("INR 2,199.00 spent on ICICI Bank Card XX4321 on 23-Nov-26 at AMAZON. Avl Lmt: INR 97,801.00")
    check("ordinary rupee spend still parsed with its limit", rupeeFirst != null && rupeeFirst.amount == 2199.0 && rupeeFirst.availableLimit == 97801.0, rupeeFirst)
    val rs = p("Rs.450.00 debited from A/c XX1234 on 24-11-26 to VPA shop@icici (UPI Ref No 432112345678).")
    check("UPI rupee debit unaffected by the foreign guard", rs != null && rs.amount == 450.0 && !rs.isCredit, rs)
    val inr = p("Rs 1,500.00 debited from A/c XX1234 on 24-11-26. Info: SPOTIFY USD 4.99. Avl Bal Rs 20,000.00")
    check("rupee amount first with a foreign mention later keeps the rupee amount", inr != null && inr.amount == 1500.0, inr)
    finding("rupee limit stated BEFORE a foreign spend is not taken as the amount", p("Avl Lmt INR 1,23,456.00. USD 25.00 spent on ICICI Bank Card XX4321 at NETFLIX.COM") .let { it == null || it.amount != 123456.0 }, p("Avl Lmt INR 1,23,456.00. USD 25.00 spent on ICICI Bank Card XX4321 at NETFLIX.COM"))
    finding("a foreign refund credit is not imported as the rupee balance", p("USD 25.00 refunded to ICICI Bank Card XX4321. Avl Lmt INR 1,23,456.00").let { it == null || it.amount != 123456.0 })
    finding("a rupee spend with a currency-converted note keeps the rupee amount (INR first, 'EUR 20.00' later)", p("INR 1,850.00 spent on HDFC Bank Card XX9999 on 23-Nov-26 at BOOKING.COM (EUR 20.00). Avl Lmt INR 80,000.00").let { it != null && it.amount == 1850.0 })
    finding("a word like 'sarcasm' or a name containing 'usd' does not block a real rupee spend", p("Rs 300.00 spent on HDFC Bank Card XX9999 at MUSDAN CAFE. Avl Lmt Rs 50,000.00").let { it != null && it.amount == 300.0 })
    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures")
    if (failures != 0) kotlin.system.exitProcess(1)
}
