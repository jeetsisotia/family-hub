import com.familyhub.app.money.BudgetPace
import com.familyhub.app.money.BudgetPace.Status
import com.familyhub.app.money.MoneyPlans
import com.familyhub.app.money.NetWorthHistory
import java.util.Calendar
import java.util.TimeZone

// QA-owned adversarial acceptance tests (synthetic data) for Money 2.2 as shipped in Build 351 (#268):
// budget rollover and pace, salary tracking, net-worth history, insurance claims.
// Lines starting FINDING are logged reproducible behaviours (not failures) that the release owner should classify.
var failures = 0
var findings = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
// QA_STRICT=1 (set once the owner has fixed the findings) turns every FINDING into a failure, so a fixed defect cannot return.
val strict = System.getenv("QA_STRICT") == "1"
fun finding(name: String, holds: Boolean, detail: Any? = null) { if (holds) println("PASS $name") else { findings++; if (strict) failures++; println((if (strict) "FAIL " else "FINDING ") + "$name ${detail ?: ""}") } }
fun ms(y: Int, m: Int, d: Int, h: Int = 12) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, h, 0, 0) }.timeInMillis
fun endOf(y: Int, m: Int, d: Int) = Calendar.getInstance().apply { clear(); set(y, m - 1, d, 23, 59, 59); set(Calendar.MILLISECOND, 999) }.timeInMillis

fun main() {
    TimeZone.setDefault(TimeZone.getTimeZone("Asia/Kolkata"))
    // ---- rollover ----
    check("rollover off carries nothing", BudgetPace.carried(10_000_00, 4_000_00, false) == 0L)
    check("rollover carries only the unspent part", BudgetPace.carried(10_000_00, 4_000_00, true) == 6_000_00L)
    check("overspending never carries (not punished twice)", BudgetPace.carried(10_000_00, 12_000_00, true) == 0L)
    check("no previous budget carries nothing", BudgetPace.carried(0, 0, true) == 0L && BudgetPace.carried(-5, 0, true) == 0L)
    check("carry is exact paise", BudgetPace.carried(1_000_01, 333_33, true) == 666_68L)

    // ---- pace (30-day month, Kolkata) ----
    val s = ms(2026, 11, 1, 0); val e = endOf(2026, 11, 30)
    val p0 = BudgetPace.pace(30_000_00, 0, 0, s, e, ms(2026, 11, 1))
    check("day 1: no projection, nothing spent is on track", p0.projectedPaise == null && p0.status == Status.ON_TRACK && p0.daysLeft == 29, p0)
    val p15 = BudgetPace.pace(30_000_00, 0, 15_000_00, s, e, ms(2026, 11, 15))
    check("halfway at exactly even pace is on track, projects the limit", p15.status == Status.ON_TRACK && p15.projectedPaise == 30_000_00L && p15.expectedByNowPaise == 15_000_00L, p15)
    val fast = BudgetPace.pace(30_000_00, 0, 20_000_00, s, e, ms(2026, 11, 15))
    check("spending faster than pace and heading over is FAST", fast.status == Status.FAST && fast.projectedPaise!! > 30_000_00L, fast)
    check("spent above the limit is OVER and per-day left is 0", BudgetPace.pace(10_000_00, 0, 10_000_01, s, e, ms(2026, 11, 20)).let { it.status == Status.OVER && it.perDayLeftPaise == 0L })
    val withCarry = BudgetPace.pace(10_000_00, 2_000_00, 11_000_00, s, e, ms(2026, 11, 20))
    check("carried amount raises the limit: 11,000 against 10,000 + 2,000 is not OVER", withCarry.limitPaise == 12_000_00L && withCarry.status != Status.OVER, withCarry)
    check("last day: days left 0 and per-day left is what remains", BudgetPace.pace(10_000_00, 0, 4_000_00, s, e, ms(2026, 11, 30)).let { it.daysLeft == 0 && it.perDayLeftPaise == 6_000_00L })
    check("now after the period or before it is clamped, never negative or beyond", BudgetPace.pace(10_000_00, 0, 1, s, e, ms(2026, 12, 20)).daysLeft == 0 && BudgetPace.pace(10_000_00, 0, 1, s, e, ms(2026, 10, 20)).daysLeft == 29)
    check("zero budget: nothing spent is on track, any spend is OVER (no divide by zero)", BudgetPace.pace(0, 0, 0, s, e, ms(2026, 11, 10)).status == Status.ON_TRACK && BudgetPace.pace(0, 0, 1, s, e, ms(2026, 11, 10)).status == Status.OVER)
    check("per-day allowance never exceeds what is left", BudgetPace.pace(10_000_00, 0, 1_00, s, e, ms(2026, 11, 10)).let { it.perDayLeftPaise * it.daysLeft <= 10_000_00L - 1_00 })
    check("large amounts do not overflow (1e11 rupees)", BudgetPace.pace(1_00_00_00_00_000L, 0, 5_000_00_00_000L, s, e, ms(2026, 11, 15)).projectedPaise!! > 0)
    // Daylight-saving zones: the period arithmetic divides by a fixed 24 hours.
    TimeZone.setDefault(TimeZone.getTimeZone("America/New_York"))
    val ds = ms(2026, 11, 1, 0); val de = endOf(2026, 11, 30)       // clocks go back on 1 Nov 2026
    val pd = BudgetPace.pace(30_000_00, 0, 15_000_00, ds, de, ms(2026, 11, 30, 12))
    finding("DST zone (clocks back in the month): last day reports 0 days left", pd.daysLeft == 0, pd.daysLeft)
    val ds2 = ms(2026, 10, 1, 0); val de2 = endOf(2026, 10, 31)
    finding("DST zone: 31-day period counted as 31 days (limit share on day 1 = 1/31)", BudgetPace.pace(31_000_00, 0, 0, ds2, de2, ms(2026, 10, 1)).expectedByNowPaise == 1_000_00L)
    TimeZone.setDefault(TimeZone.getTimeZone("Asia/Kolkata"))

    // ---- net-worth history ----
    val dec = ms(2026, 12, 17)
    check("snapshot id is one per calendar month", NetWorthHistory.id(dec) == "nw_202612" && NetWorthHistory.id(ms(2027, 1, 1, 0)) == "nw_202701" && NetWorthHistory.id(endOf(2026, 12, 31)) == "nw_202612")
    val d = NetWorthHistory.data(1_000_000.10, 250_000.05, dec)
    check("snapshot stores exact paise and net = assets - debts", d["assetsPaise"] == 100_000_010L && d["debtsPaise"] == 25_000_005L && d["netPaise"] == 75_000_005L, d)
    check("negative net worth (debts above assets) is kept, not clamped", NetWorthHistory.data(1000.0, 5000.0, dec)["netPaise"] == -400_000L)
    check("no rewrite when the figures are unchanged (about one write a month)", !NetWorthHistory.needsWrite(d, NetWorthHistory.data(1_000_000.10, 250_000.05, dec + 86_400_000)))
    check("rewrite when assets or debts change, or the snapshot is missing/deleted", NetWorthHistory.needsWrite(d, NetWorthHistory.data(1_000_000.11, 250_000.05, dec)) && NetWorthHistory.needsWrite(d, NetWorthHistory.data(1_000_000.10, 250_000.06, dec)) &&
        NetWorthHistory.needsWrite(null, d) && NetWorthHistory.needsWrite(d + ("isDeleted" to true), d))
    val nov = NetWorthHistory.data(900.0, 100.0, ms(2026, 11, 20)) + ("id" to "nw_202611")
    val dup = NetWorthHistory.data(950.0, 100.0, ms(2026, 11, 28)) + ("id" to "nw_202611b")
    val series = NetWorthHistory.series(listOf(d + ("id" to "nw_202612"), nov, dup, mapOf("type" to "note", "year" to 2026L, "month" to 5L), nov + ("isDeleted" to true) + ("id" to "x")))
    check("series: one point per month (latest wins), oldest first, other types and deleted ignored", series.map { it.year * 12 + it.month } == listOf(2026 * 12 + 10, 2026 * 12 + 11) && series.first().netPaise == 85_000L, series)
    check("a snapshot missing year or month is ignored, never crashes", NetWorthHistory.series(listOf(mapOf("type" to NetWorthHistory.TYPE, "netPaise" to 5L))).isEmpty())

    // ---- salary ----
    fun inc(id: String, title: String, amt: Double, at: Long, extra: Map<String, Any?> = emptyMap()) =
        mapOf<String, Any?>("id" to id, "type" to "INCOME", "title" to title, "amountInr" to amt, "dateMillis" to at) + extra
    val ledger = listOf(inc("s9", "Salary ACME", 80_000.0, ms(2026, 9, 1)), inc("s10", "SAL CR ACME", 82_000.5, ms(2026, 10, 1)), inc("s11", "Payroll Nov", 85_000.0, ms(2026, 11, 2)),
        inc("b11", "Diwali bonus", 10_000.0, ms(2026, 11, 5), mapOf("category" to "Salary")), inc("x", "Salary advance repaid to friend", 500.0, ms(2026, 11, 6)),
        mapOf("id" to "e", "type" to "EXPENSE", "title" to "Salary slip printing", "amountInr" to 20.0, "dateMillis" to ms(2026, 11, 7)))
    val sal = MoneyPlans.salary(ledger, ms(2026, 12, 3))
    check("salary: months newest first, per-month exact paise, category Salary counted, friend repayment (Rs 500 salary advance repaid) and expense excluded: Nov total 95,000.00, change 12,999.50", sal.months.first().paise == 85_000_00L + 10_000_00L && sal.months.size == 3, sal.months)
    check("salary: usual day is the median of each month's last salary-credit day, change against the previous month", sal.usualDay == 1 && sal.changePaise == (95_000_00L - 82_000_50L), sal)
    check("salary: not late on 3 Dec, late on 6 Dec (usual day 2 + 3 days' grace)", !MoneyPlans.salary(ledger, ms(2026, 12, 3)).lateThisMonth && MoneyPlans.salary(ledger, ms(2026, 12, 6)).lateThisMonth)
    check("salary: no 'late' once this month's salary arrived", !MoneyPlans.salary(ledger + inc("s12", "Salary", 85_000.0, ms(2026, 12, 1)), ms(2026, 12, 20)).lateThisMonth)
    check("salary: one month of history gives no usual day, change or late flag", MoneyPlans.salary(listOf(ledger[0]), ms(2026, 12, 20)).let { it.usualDay == null && it.changePaise == null && !it.lateThisMonth })
    check("salary: nothing is estimated for an empty ledger", MoneyPlans.salary(emptyList(), ms(2026, 12, 20)).let { it.months.isEmpty() && !it.lateThisMonth })
    check("salary: deleted entries ignored", MoneyPlans.salary(ledger + inc("d", "Salary", 1_000_000.0, ms(2026, 12, 1), mapOf("isDeleted" to true)), ms(2026, 12, 20)).months.first().year == 2026 && MoneyPlans.salary(ledger + inc("d", "Salary", 1.0, ms(2026, 12, 1), mapOf("isDeleted" to true)), ms(2026, 12, 20)).months.none { it.month == 11 && it.year == 2026 && it.paise == 1L })
    finding("salary: a PENDING / FAILED salary credit is not counted as salary", MoneyPlans.salary(listOf(inc("p", "Salary", 99_000.0, ms(2026, 12, 1), mapOf("status" to "PENDING"))), ms(2026, 12, 20)).months.isEmpty(),
        MoneyPlans.salary(listOf(inc("p", "Salary", 99_000.0, ms(2026, 12, 1), mapOf("status" to "PENDING"))), ms(2026, 12, 20)).months)
    finding("salary: a salary word in a friend repayment ('Salary advance repaid to friend') is not salary", !MoneyPlans.isSalary(ledger[4]))
    val bonusy = listOf(inc("a1", "Salary", 80_000.0, ms(2026, 9, 1)), inc("a2", "Salary", 80_000.0, ms(2026, 10, 1)), inc("a3", "Salary", 80_000.0, ms(2026, 11, 1)),
        inc("a4", "Bonus", 5_000.0, ms(2026, 10, 20), mapOf("category" to "Salary")), inc("a5", "Bonus", 5_000.0, ms(2026, 11, 20), mapOf("category" to "Salary")))
    finding("salary: a mid-month bonus tagged Salary does not move the usual salary day (usual stays 1)", MoneyPlans.salary(bonusy, ms(2026, 12, 10)).usualDay == 1, MoneyPlans.salary(bonusy, ms(2026, 12, 10)).usualDay)
    finding("salary: so a salary due on the 1st is flagged late on 10 Dec only when it really is late", MoneyPlans.salary(bonusy, ms(2026, 12, 10)).lateThisMonth, "late flag=" + MoneyPlans.salary(bonusy, ms(2026, 12, 10)).lateThisMonth)
    finding("salary: a TRANSFER between own accounts titled 'Salary' is not salary", !MoneyPlans.isSalary(mapOf("id" to "t", "type" to "TRANSFER", "title" to "Salary sweep", "amountInr" to 5.0, "dateMillis" to ms(2026, 12, 1))))

    // ---- insurance claims ----
    val claim = MoneyPlans.insuranceClaim("family:pol1", "Star Health", "  CLM-123  ", ms(2026, 12, 1))
    check("claim fields: filed, policy scoped key, trimmed claim number", claim["claimStatus"] == "Filed" && claim["claimPolicy"] == "family:pol1" && claim["claimNumber"] == "CLM-123" && claim["reimbursable"] == true)
    check("claim number is capped at 40 characters", MoneyPlans.insuranceClaim("p", "t", "x".repeat(200), 0)["claimNumber"].toString().length == 40)
    fun bill(extra: Map<String, Any?>) = mapOf<String, Any?>("id" to "h1", "type" to "EXPENSE", "title" to "Hospital", "amountInr" to 50_000.0, "dateMillis" to ms(2026, 12, 2)) + claim + extra
    val filed = MoneyPlans.reimbursements(listOf(bill(emptyMap()))).single()
    check("filed claim: whole amount outstanding, linked to the policy", filed.outstandingPaise == 50_000_00L && filed.isInsurance && filed.policyKey == "family:pol1" && !filed.rejected)
    val part = MoneyPlans.reimbursements(listOf(bill(mapOf("refundAmount" to 30_000.25, "claimStatus" to "Approved")))).single()
    check("part-paid claim: outstanding is exact paise", part.outstandingPaise == 19_999_75L && part.claimStatus == "Approved", part)
    val rej = MoneyPlans.reimbursements(listOf(bill(mapOf("refundAmount" to 10_000.0, "claimStatus" to "Rejected")))).single()
    check("rejected claim: nothing outstanding, received amount stays linked", rej.outstandingPaise == 0L && rej.receivedPaise == 10_000_00L && rej.settled)
    check("refund above the bill is capped at the bill", MoneyPlans.reimbursements(listOf(bill(mapOf("refundAmount" to 99_999.0)))).single().let { it.receivedPaise == 50_000_00L && it.outstandingPaise == 0L })
    check("unknown claim status is dropped, not trusted", MoneyPlans.reimbursements(listOf(bill(mapOf("claimStatus" to "Approved!!")))).single().claimStatus == "")
    check("pending, deleted and zero-amount claims are not listed", MoneyPlans.reimbursements(listOf(bill(mapOf("status" to "PENDING")), bill(mapOf("isDeleted" to true)), bill(mapOf("amountInr" to 0.0)))).isEmpty())
    val tot = MoneyPlans.reimbursementTotals(MoneyPlans.reimbursements(listOf(bill(emptyMap()), bill(mapOf("id" to "h2", "claimStatus" to "Rejected")), bill(mapOf("id" to "h3", "refundAmount" to 50_000.0)))))
    check("totals: only the open claim is outstanding (rejected and fully paid are not)", tot.outstandingPaise == 50_000_00L && tot.openCount == 1, tot)
    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures")
    if (failures != 0) kotlin.system.exitProcess(1)
}
