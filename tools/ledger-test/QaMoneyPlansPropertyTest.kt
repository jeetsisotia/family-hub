package com.familyhub.app.money
import java.util.Calendar
import kotlin.random.Random
var fails = 0
fun check(n: String, ok: Boolean, d: String = "") { println((if (ok) "PASS " else "FINDING ") + n + (if (!ok && d.isNotEmpty()) " [$d]" else "")); if (!ok) fails++ }
fun at(y: Int, m: Int, d: Int, h: Int = 12, mi: Int = 0, s: Int = 0, ms: Int = 0) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, h, mi, s); set(Calendar.MILLISECOND, ms) }.timeInMillis
fun main() {
    val fy = MoneyPlans.financialYear(2026)
    check("FY 2026-27 label", fy.label == "FY 2026-27", fy.label)
    check("FY starts 1 Apr 00:00 and ends 31 Mar 23:59:59.999", fy.from == at(2026, 4, 1, 0) && fy.to == at(2027, 3, 31, 23, 59, 59, 999), "${fy.from} ${fy.to}")
    check("31 Mar 23:59:59.999 belongs to the OLD FY, 1 Apr 00:00 to the new", MoneyPlans.financialYearOf(at(2027, 3, 31, 23, 59, 59, 999)).label == "FY 2026-27" && MoneyPlans.financialYearOf(at(2027, 4, 1, 0)).label == "FY 2027-28")
    check("Jan-Mar belong to the FY that started the previous April", MoneyPlans.financialYearOf(at(2027, 1, 15)).label == "FY 2026-27")
    check("FY labels at century and single-digit ends: 2008-09, 2099-00", MoneyPlans.financialYear(2008).label == "FY 2008-09" && MoneyPlans.financialYear(2099).label == "FY 2099-00", "${MoneyPlans.financialYear(2008).label} ${MoneyPlans.financialYear(2099).label}")
    check("consecutive FYs tile with no gap and no overlap", (2020..2040).all { MoneyPlans.financialYear(it).to + 1 == MoneyPlans.financialYear(it + 1).from })
    val cy = MoneyPlans.calendarYear(2026); check("calendar year 2026 spans Jan 1 to Dec 31 end", cy.from == at(2026, 1, 1, 0) && cy.to == at(2026, 12, 31, 23, 59, 59, 999))
    // summary: an expense on 31 Mar 23:59 counts in the old FY only
    val e = { id: String, d: Long, a: Double -> mapOf<String, Any?>("id" to id, "type" to "EXPENSE", "amountInr" to a, "dateMillis" to d, "isDeleted" to false, "title" to id, "category" to "Groceries") }
    val led = listOf(e("a", at(2027, 3, 31, 23, 59), 100.0), e("b", at(2027, 4, 1, 0, 1), 200.0))
    check("boundary expenses land in exactly one FY, totals add up", MoneyPlans.summary(led, fy).spentPaise == 100_00L && MoneyPlans.summary(led, MoneyPlans.financialYear(2027)).spentPaise == 200_00L)
    check("FY summary has 12 monthly buckets that sum to the spend", MoneyPlans.summary(led, fy).let { it.byMonth.size == 12 && it.byMonth.sumOf { m -> m.second } == it.spentPaise })
    // reimbursements
    val r = { id: String, amt: Double, back: Double, status: String -> mapOf<String, Any?>("id" to id, "type" to "EXPENSE", "amountInr" to amt, "refundAmount" to back, "reimbursable" to true, "reimburseFrom" to "Employer", "claimStatus" to status, "dateMillis" to at(2026, 12, 1), "isDeleted" to false, "title" to id) }
    val rs = MoneyPlans.reimbursements(listOf(r("1", 1000.0, 400.0, ""), r("2", 500.0, 900.0, ""), r("3", 700.0, 0.0, "Rejected")))
    check("outstanding = amount - received", rs.first { it.id == "1" }.outstandingPaise == 600_00L)
    check("money back larger than the spend is clamped (never negative outstanding)", rs.first { it.id == "2" }.let { it.receivedPaise == 500_00L && it.outstandingPaise == 0L && it.settled })
    check("rejected claim is not money still to come", rs.first { it.id == "3" }.let { it.outstandingPaise == 0L && it.rejected })
    check("totals count only open items", MoneyPlans.reimbursementTotals(rs).let { it.outstandingPaise == 600_00L && it.openCount == 1 })
    // lending conservation
    val len = { id: String, who: String, flow: String, a: Double -> MoneyPlans.lendingEntry(who, flow, a, at(2026, 12, 2), "u", "n", 1L) + ("id" to id) }
    val lb = MoneyPlans.lendingBalances(listOf(len("1", "Ravi", MoneyPlans.LENT, 1000.0), len("2", "ravi ", MoneyPlans.REPAID_TO_ME, 400.0), len("3", "Asha", MoneyPlans.BORROWED, 300.0), len("4", "Asha", MoneyPlans.REPAID_BY_ME, 300.0)))
    check("Ravi owes 600 (case/space-insensitive name), Asha fully settled and left out", lb.size == 1 && lb[0].person == "Ravi" && lb[0].owedToMePaise == 600_00L, "$lb")
    check("borrowed makes the balance negative (you owe them)", MoneyPlans.lendingBalances(listOf(len("1", "Dev", MoneyPlans.BORROWED, 50.0)))[0].owedToMePaise == -50_00L)
    check("lending is a TRANSFER: neither spending nor income", MoneyPlans.lendingEntry("x", MoneyPlans.LENT, 5.0, 1L, "u", "n", 1L)["type"] == "TRANSFER")
    check("unknown flow is refused", runCatching { MoneyPlans.lendingEntry("x", "gift", 5.0, 1L, "u", "n", 1L) }.isFailure)
    // sinking
    val now = at(2026, 12, 18); val target = at(2027, 6, 18)
    val s = MoneyPlans.sinking(60_000.0, 0.0, null, target, now)
    check("sinking: 6 months, 60,000 -> 10,000 a month", s.monthsLeft == 6 && s.monthlyPaise == 10_000_00L, "${s.monthsLeft} ${s.monthlyPaise}")
    check("sinking: monthly x months always covers what is left (rounded up)", (1..300).all { i -> val rnd = Random(i); val tg = rnd.nextDouble(100.0, 1e6); val sv = rnd.nextDouble(0.0, tg); val x = MoneyPlans.sinking(tg, sv, null, now + rnd.nextLong(1, 900) * 86_400_000L, now); x.reached || x.monthlyPaise * maxOf(1, x.monthsLeft) >= x.targetPaise - x.savedPaise })
    check("sinking: reached when saved >= target; monthly 0", MoneyPlans.sinking(100.0, 150.0, null, target, now).let { it.reached && it.monthlyPaise == 0L })
    check("sinking: past target date and short -> overdue", MoneyPlans.sinking(100.0, 10.0, null, now - 86_400_000L, now).overdue)
    check("sinking: negative inputs are clamped to 0", MoneyPlans.sinking(-5.0, -1.0, null, target, now).let { it.targetPaise == 0L && it.reached })
    check("sinking: behind schedule when saved < even share", MoneyPlans.sinking(12_000.0, 100.0, at(2026, 6, 18), at(2027, 6, 18), now).onTrack == false)
    println(if (fails == 0) "ALL PASSED (0 findings)" else "FINDINGS: $fails")
}
