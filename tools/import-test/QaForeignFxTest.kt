import com.familyhub.app.money.TxnParser

// QA-owned regression assertions for the foreign-currency fix in PR #269 / Build 352 (needs its ParsedTxn fields
// foreignCurrency, foreignAmount, rupeeUnknown). Not added to CI until that build is on main. Synthetic SMS text only.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun main() {
    val now = 1_764_000_000_000L
    fun p(t: String) = TxnParser.parse(t, "AD-ICICIB", now, "SMS")
    val a = p("USD 25.00 spent on ICICI Bank Card XX4321 on 23-Nov-26 at NETFLIX.COM. Avl Lmt: INR 1,23,456.00. If not you, call 1800 2662")
    check("foreign spend keeps its currency and amount", a != null && a.foreignCurrency == "USD" && a.foreignAmount == 25.0 && a.foreignText() == "USD 25.00", a)
    check("the limit is never the rupee amount; it stays 0 and flagged", a != null && a.amount == 0.0 && a.rupeeUnknown && a.confidence == "LOW" && a.availableLimit == 123456.0, a)
    val b = p("USD 25.00 spent on ICICI Bank Card XX4321 at NETFLIX.COM. INR 2,075.50 debited. Avl Lmt: INR 1,23,456.00")
    check("a stated rupee charge after the foreign amount is used (not the limit)", b != null && b.amount == 2075.5 && !b.rupeeUnknown, b)
    for (sym in listOf("$" to "USD", "€" to "EUR", "£" to "GBP")) {
        val c = p("${sym.first}12.50 spent on ICICI Bank Card XX4321 at SHOP. Avl Lmt: INR 77,000.00")
        check("symbol ${sym.first} maps to ${sym.second}", c != null && c.foreignCurrency == sym.second && c.foreignAmount == 12.5 && c.amount == 0.0, c)
    }
    val d = p("USD25.00 spent on ICICI Bank Card XX4321 at NETFLIX. Avl Lmt INR 90,000.00")
    check("F4: compact USD25.00 is foreign and the limit is not the amount", d == null || d.amount != 90000.0, d)
    val e = p("Avl Lmt INR 1,23,456.00. USD 25.00 spent on ICICI Bank Card XX4321 at NETFLIX.COM")
    check("F5: limit stated before the foreign spend is not the amount", e == null || e.amount != 123456.0, e)
    val f = p("INR 2,199.00 spent on ICICI Bank Card XX4321 on 23-Nov-26 at AMAZON. Avl Lmt: INR 97,801.00")
    check("ordinary rupee spend: no foreign fields, amount and limit as before", f != null && f.foreignCurrency == "" && f.amount == 2199.0 && f.availableLimit == 97801.0 && !f.rupeeUnknown, f)
    val g1 = p("USD 25.00 spent on ICICI Bank Card XX4321 at NETFLIX.COM. Avl Lmt: INR 1,23,456.00 on 23-Nov-26")
    val g2 = p("USD 25.00 spent on ICICI Bank Card XX4321 at NETFLIX.COM. Avl Lmt: INR 1,23,456.00 on 23-Nov-26")
    check("the same foreign SMS keeps one stable duplicate key", g1?.key == g2?.key && g1?.key?.endsWith("USD") == true, g1?.key)
    val h = p("USD 25.00 spent on ICICI Bank Card XX4321 at NETFLIX.COM")
    val i = p("USD 26.00 spent on ICICI Bank Card XX4321 at NETFLIX.COM")
    check("two different foreign amounts at the same minute do not share a key", h?.key != i?.key, listOf(h?.key, i?.key))
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures")
    if (failures != 0) kotlin.system.exitProcess(1)
}
