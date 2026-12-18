import com.familyhub.app.ui.common.Numerals
import com.familyhub.app.ui.common.DateRules
import com.familyhub.app.ui.common.asciiDigits

private var failures = 0; private var checks = 0
private fun check(n: String, ok: Boolean) { checks++; if (!ok) { failures++; println("FAIL $n") } else println("PASS $n") }

fun main() {
    check("NUM-1 Devanagari amount", Numerals.amount("५००") == "500")
    check("NUM-1 Arabic-Indic decimal", Numerals.amount("١٢.٥") == "12.5")
    check("NUM-1 second dot dropped", Numerals.amount("1.2.3") == "1.23")
    check("NUM-1 letters dropped", Numerals.amount("a1b2") == "12")
    check("NUM-1 ascii untouched, same instance", "123".let { it.asciiDigits() === it })
    check("NUM-1 converted amount parses", Numerals.amount("५००").toDoubleOrNull() == 500.0)
    check("NUM-1 blank message", Numerals.amountProblem("") == "Enter an amount")
    check("NUM-1 zero message", Numerals.amountProblem("0") == "The amount must be more than zero")
    check("NUM-1 bad message", Numerals.amountProblem("1.2.3") == "That is not a valid amount")
    check("NUM-1 ok", Numerals.amountProblem("५००") == null)
    val day = 86_400_000L
    val lab = { k: String -> if (k.startsWith("end")) "Last day (leave empty if ongoing)" else "Start date" }
    check("DATE-1 end before start refused", DateRules.orderProblem(mapOf("startMillis" to 10 * day, "endMillis" to 5 * day), lab)?.startsWith("Last day is before start date") == true)
    check("DATE-1 same day allowed", DateRules.orderProblem(mapOf("startDateMillis" to 10 * day + 5, "endDateMillis" to 10 * day + 900), lab) == null)
    check("DATE-1 later end allowed", DateRules.orderProblem(mapOf("startMillis" to 5 * day, "endMillis" to 9 * day), lab) == null)
    check("DATE-1 empty end allowed", DateRules.orderProblem(mapOf("startMillis" to 5 * day, "endMillis" to null), lab) == null)
    check("DATE-1 unrelated keys ignored", DateRules.orderProblem(mapOf("dueMillis" to 1L), lab) == null)
    println(if (failures == 0) "ALL PASSED ($checks checks)" else "$failures FAILED")
    if (failures > 0) System.exit(1)
}
