import com.familyhub.app.ui.money.LiveRecords

var failed = 0
fun check(name: String, ok: Boolean) { println((if (ok) "PASS " else "FAIL ") + name); if (!ok) failed++ }

typealias R = Map<String, Any?>
fun r(id: String, amount: Double, cat: String = "Dining", deleted: Boolean = false, extra: Map<String, Any?> = emptyMap()): R =
    mapOf("id" to id, "amountInr" to amount, "category" to cat, "isDeleted" to deleted) + extra

fun main() {
    val route = listOf(r("a", 100.0), r("b", 200.0))
    check("before the live list arrives the route's list is shown", LiveRecords.effective(route, null) == route)
    val edited = listOf(r("a", 150.0), r("b", 200.0))
    check("same count, amount changed: the live list wins", LiveRecords.effective(route, edited) == edited)
    val recat = listOf(r("a", 100.0, "Travel"), r("b", 200.0))
    check("same count, category changed: the live list wins", LiveRecords.effective(route, recat)[0]["category"] == "Travel")
    val refunded = listOf(r("a", 100.0, extra = mapOf("refundAmount" to 40.0, "refundAppliedPaise" to 4000L)), r("b", 200.0))
    check("same count, refund linked: the live list wins", LiveRecords.effective(route, refunded)[0]["refundAmount"] == 40.0)
    val deleted = listOf(r("a", 100.0))
    check("a deletion (fewer records) is shown, not hidden by the older longer list", LiveRecords.effective(route, deleted) == deleted)
    val softDeleted = listOf(r("a", 100.0, deleted = true), r("b", 200.0))
    check("a soft delete with the same count is shown", LiveRecords.effective(route, softDeleted)[0]["isDeleted"] == true)
    check("permission revoked (empty live list) empties the screen", LiveRecords.effective(route, emptyList()).isEmpty())
    val other = listOf(r("z", 5.0))
    check("another account's stream replaces the previous account's records", LiveRecords.effective(route, other) == other)
    check("an empty route list is replaced as records arrive", LiveRecords.effective(emptyList(), route) == route)
    check("an opened private (Only me) record opens the Personal list", !LiveRecords.familyViewFor(r("p", 1.0, extra = mapOf("_private" to true))))
    check("an opened shared record opens the Family list", LiveRecords.familyViewFor(r("f", 1.0)))
    check("a record with the private flag false opens the Family list", LiveRecords.familyViewFor(r("f", 1.0, extra = mapOf("_private" to false))))
    if (failed > 0) { println("FAILED $failed"); System.exit(1) }
    println("ALL PASSED (live records)")
}
