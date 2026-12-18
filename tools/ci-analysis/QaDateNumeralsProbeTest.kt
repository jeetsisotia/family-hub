import com.familyhub.app.ui.common.*
var fails = 0
fun check(n: String, ok: Boolean, d: String = "") { println((if (ok) "PASS " else "FAIL ") + n + (if (!ok && d.isNotEmpty()) " [$d]" else "")); if (!ok) fails++ }
fun main() {
    val D = 86_400_000L; val lab = { k: String -> k }
    check("DATE-1 end before start refused", DateRules.orderProblem(mapOf("startDateMillis" to 10 * D, "endDateMillis" to 9 * D), lab) != null)
    check("DATE-1 same day allowed (even with different times)", DateRules.orderProblem(mapOf("startMillis" to 10 * D + 5, "endMillis" to 10 * D + 50_000), lab) == null)
    check("DATE-1 end after start allowed", DateRules.orderProblem(mapOf("startDateMillis" to 1 * D, "endDateMillis" to 3 * D), lab) == null)
    check("DATE-1 missing end is not this rule's business", DateRules.orderProblem(mapOf("startDateMillis" to 1 * D), lab) == null)
    check("DATE-1 negative (pre-1970) epoch days compare correctly", DateRules.orderProblem(mapOf("startDateMillis" to -1 * D, "endDateMillis" to -2 * D), lab) != null)
    check("DATE-1 second pair also checked", DateRules.orderProblem(mapOf("startDateMillis" to 1 * D, "endDateMillis" to 2 * D, "startMillis" to 9 * D, "endMillis" to 1 * D), lab) != null)
    check("DATE-1 message names the end field and says before", DateRules.orderProblem(mapOf("startDateMillis" to 5 * D, "endDateMillis" to 1 * D), { if (it.startsWith("end")) "End date" else "Start date" })?.let { it.startsWith("End date is before start date") } == true)
    check("NUM-1 Devanagari 500 reads as 500", "५००".asciiDigits() == "500" && Numerals.amount("५००") == "500" && Numerals.amountProblem("५००") == null)
    check("NUM-1 Arabic-Indic and Bengali digits", "٣٢١".asciiDigits() == "321" && "১২.৫".asciiDigits() == "12.5")
    check("NUM-1 mixed script with a decimal point", Numerals.amount("१२.५०") == "12.50")
    check("NUM-1 second dot and letters dropped", Numerals.amount("1.2.3abc") == "1.23")
    check("NUM-1 plain ASCII untouched (same instance)", "123".let { it.asciiDigits() === it })
    check("NUM-1 blank, zero, negative, garbage messages", Numerals.amountProblem("") != null && Numerals.amountProblem("0") != null && Numerals.amountProblem("0", true) == null && Numerals.amountProblem("-5") != null && Numerals.amountProblem("abc") != null)
    check("NUM-1 full-width digits", "５００".asciiDigits() == "500")
    check("NUM-1 non-digit non-ASCII letters kept (not mangled)", "é५".asciiDigits() == "é5")
    println(if (fails == 0) "ALL PASSED" else "FAILURES: $fails"); if (fails > 0) kotlin.system.exitProcess(1)
}
