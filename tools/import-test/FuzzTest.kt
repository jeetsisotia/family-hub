// Deterministic fuzz of the SMS parsers (A07/2.1 P0): mutated real bank SMS and random junk must never throw
// or yield a non-finite or negative amount. 200,000 inputs were clean locally on 17 Dec 2026; CI runs 20,000.
import com.familyhub.app.money.AlertParser
import com.familyhub.app.money.TxnParser
import kotlin.random.Random

val seeds = listOf(
    "Rs.450.00 debited from A/c XX1234 on 24-11-26 to VPA swiggy@icici (UPI Ref No 432112345678). Not you? Call 18002586161 - HDFC Bank",
    "INR 2,199.00 spent on ICICI Bank Card XX4321 on 23-Nov-26 at AMAZON PAY IN. Avl Lmt: INR 97,801.00. If not you, call 1800 2662",
    "Dear Customer, Rs 25,000.00 credited to your A/c XXXXXX5678 on 25-11-2026 by NEFT from ACME PVT LTD. Avl Bal Rs 1,02,345.67 -SBI",
    "Payment of Rs 3,804.00 received towards your HDFC Bank Credit Card XX4321. Thank you.",
    "Your HDFC Bank Credit Card XX4321 statement: Total due Rs.12,345.00, Min due Rs.620.00, due by 05-01-2027.",
    "Dear customer, your Airtel postpaid bill of Rs.799.00 is due on 23-12-2026. Pay now to avoid late fees.",
    "EMI of Rs 18,500 for loan a/c XX9988 is due on 10/01/2027. Please maintain balance.",
    "Txn of Rs.900.00 on card XX1234 at FLIPKART failed. You have not been charged.",
    "Rs 1,00,00,000.99 debited ₹ ₹₹ 0.0.0 ,,, on 31-02-26 at ~!@#$%^&*()"
)
val junk = listOf("Rs", "₹", "INR", ".", ",", "0", "9", "99999999999999999999", "-", "XX", "on", "due", "debited", "credited", "at", "\n", "  ", "/", "\u0000", "Avl Bal", "1,", ".00", "e308", "NaN", "Infinity", "٣", "१२३")

fun mutate(s: String, r: Random): String {
    val sb = StringBuilder(s)
    repeat(r.nextInt(1, 8)) {
        when (r.nextInt(4)) {
            0 -> if (sb.isNotEmpty()) sb.deleteCharAt(r.nextInt(sb.length))
            1 -> sb.insert(r.nextInt(sb.length + 1), junk[r.nextInt(junk.size)])
            2 -> if (sb.length > 2) { val a = r.nextInt(sb.length); val b = minOf(sb.length, a + r.nextInt(1, 20)); sb.delete(a, b) }
            else -> sb.insert(r.nextInt(sb.length + 1), r.nextInt(0, 0x10FFFF).let { cp -> if (cp in 0xD800..0xDFFF) 'x'.code else cp }.let { String(Character.toChars(it)) })
        }
    }
    return sb.toString()
}

fun main() {
    val now = 1797400000000L
    var crashes = 0; var n = 0; var nonFinite = 0
    val first = mutableMapOf<String, String>()
    val r = Random(7)
    repeat(20_000) {
        val s = if (r.nextInt(10) == 0) (0 until r.nextInt(0, 200)).map { junk[r.nextInt(junk.size)] }.joinToString(" ") else mutate(seeds[r.nextInt(seeds.size)], r)
        n++
        for ((name, f) in listOf<Pair<String, () -> Any?>>(
            "TxnParser" to { TxnParser.parse(s, "VM-HDFCBK", now, "SMS") },
            "AlertParser" to { AlertParser.parse(s, "VM-HDFCBK", now, "SMS") })) {
            try {
                val out = f()
                val amt = when (out) { is com.familyhub.app.money.ParsedTxn -> out.amount; is com.familyhub.app.money.ParsedAlert -> out.amount; else -> null }
                if (amt != null && (!amt.isFinite() || amt < 0)) { nonFinite++; first.putIfAbsent("$name nonfinite/negative", s.take(160)) }
            } catch (t: Throwable) {
                crashes++; first.putIfAbsent("$name ${t.javaClass.simpleName}", s.take(160))
            }
        }
    }
    println("inputs=$n crashes=$crashes nonFiniteOrNegativeAmounts=$nonFinite")
    if (crashes > 0 || nonFinite > 0) { first.forEach { (k, v) -> println("FAIL  $k <- ${v.replace("\n", "\\n")}") }; System.exit(1) }
    println("ALL PASSED (SMS parser fuzz: no crash, no non-finite or negative amount)")
    return
    first.forEach { (k, v) -> println("  $k <- ${v.replace("\n", "\\n")}") }
}
