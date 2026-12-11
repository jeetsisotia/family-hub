import com.familyhub.app.ui.home.HomeBrief
import com.familyhub.app.ui.modules.AlertItem

private const val DAY = 86_400_000L
private fun check(ok: Boolean, msg: String) { if (!ok) { println("FAIL $msg"); kotlin.system.exitProcess(1) } else println("PASS $msg") }

fun main() {
    val now = 1_800_000_000_000L
    val none = HomeBrief.lines(emptyList(), 0, null, now)
    check(none.any { it.startsWith("No payments due") }, "no dues says so")
    check(none.last() == "Spent ₹0 this month", "spend line without comparison")

    val emi = AlertItem("KIA Seltos", "EMI due • ₹20,660", now + 3 * DAY, "due_calendar", false)
    val lines = HomeBrief.lines(listOf(emi), 2_467_400L, -12, now)
    check(lines.first() == "KIA Seltos: EMI due • ₹20,660", "a due inside 7 days is listed with its amount")
    check(lines.last() == "Spent ₹24,674 this month (down 12% on last month)", "spend matches the Money card figure and change")
    check(lines.none { it.startsWith("No payments") }, "no 'nothing due' line next to a due")

    val paidGone = HomeBrief.lines(emptyList(), 100_00L, 5, now)
    check(paidGone.none { it.contains("KIA") }, "an EMI left out of the alerts (paid) never appears in the brief")
    check(paidGone.last().endsWith("(up 5% on last month)"), "increase wording")

    val far = AlertItem("Insurance", "Premium due", now + 20 * DAY, "due_calendar", false)
    check(HomeBrief.lines(listOf(far), 0, null, now).first().startsWith("No payments due"), "dues beyond 7 days are not listed")
    val late = AlertItem("Rent", "Bill due", now - 2 * DAY, "due_calendar", true)
    check(HomeBrief.lines(listOf(late), 0, 0, now).first() == "Rent: Bill due (overdue)", "overdue is marked")
    val other = AlertItem("Dentist", "Today", now, "calendar", false)
    check(HomeBrief.lines(listOf(other), 0, null, now).first().startsWith("No payments due"), "non-money alerts are ignored")
    println("ALL PASSED (Home brief)")
}
