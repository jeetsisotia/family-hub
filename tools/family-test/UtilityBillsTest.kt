import com.familyhub.app.money.UtilityBills
import java.time.LocalDate
import java.time.ZoneId

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val zone = ZoneId.of("Asia/Kolkata"); val today = LocalDate.parse("2027-01-20")
    fun e(id: String, title: String, day: String, inr: Double, vararg more: Pair<String, Any?>) = mapOf("id" to id, "type" to "BILL", "category" to "Utilities", "title" to title,
        "amountInr" to inr, "dateMillis" to LocalDate.parse(day).atTime(10, 0).atZone(zone).toInstant().toEpochMilli()) + more
    val power = listOf(e("a", "BESCOM bill", "2027-01-05", 1840.5), e("b", "Bescom", "2026-12-04", 1500.25), e("c", "BESCOM bill", "2026-01-28", 1700.0), e("d", "BESCOM bill", "2025-11-05", 900.0))
    val b = UtilityBills.billers(power.shuffled(), today, zone).single()
    check("one biller, newest first", b.bills.map { it.id } == listOf("a", "b", "c", "d") && b.name == "BESCOM bill")
    check("beside the one before", b.change == 340.25)
    check("same month a year ago, whatever the day", b.yearAgo == 1700.0)
    check("12 months", b.year == 5040.75)
    check("no entry a year ago: nothing is said", UtilityBills.billers(power.take(2), today, zone).single().yearAgo == null)
    check("one payment compares with nothing", UtilityBills.billers(power.take(1), today, zone).isEmpty())
    fun out(vararg change: Pair<String, Any?>) = UtilityBills.billers(listOf(power[0], power[1] + change), today, zone).isEmpty()
    check("unpaid, deleted, pending, other category, left out of spending, no date, in the future", out("isPaid" to false) && out("isDeleted" to true) && out("status" to "PENDING") && out("category" to "Rent") &&
        out("notExpense" to true) && out("dateMillis" to null) && out("type" to "INCOME") && UtilityBills.billers(listOf(power[0], power[1]), LocalDate.parse("2026-12-31"), zone).isEmpty())
    val mixed = UtilityBills.billers(power + power.map { it + ("_private" to true) } + e("x", "Airtel broadband", "2027-01-10", 999.0) + e("y", "Airtel broadband", "2026-12-10", 999.0), today, zone)
    check("family and Only me stay apart; the latest payment first", mixed.size == 3 && mixed[0].name == "Airtel broadband" && mixed[0].change == 0.0 && mixed.count { it.personal } == 1 && mixed.map { it.key }.distinct().size == 3)
    println("UtilityBills: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
