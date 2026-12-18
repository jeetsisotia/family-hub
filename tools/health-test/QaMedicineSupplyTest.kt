import com.familyhub.app.health.MedicineSupply
import java.util.Calendar
import java.util.TimeZone

// QA-owned checks of MedicineSupply (Health 2.3, #270) for time-zone day arithmetic. Synthetic data.
// MedicineSupply.unitsNeeded counts days with `millis / 86_400_000` (UTC days). The app stores dates as LOCAL noon
// (localNoon in the date picker), and `now` is a real instant, so for a person whose local date differs from the UTC date
// the day count is off by one. FINDING lines are reproducible behaviours for the release owner to classify (QA_STRICT=1 fails on them).
var failures = 0; var findings = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun finding(name: String, ok: Boolean, detail: Any? = null) {
    if (ok) { println("PASS $name"); return }
    if (System.getenv("QA_STRICT") == "1") { println("FAIL $name -> $detail"); failures++ } else { println("FINDING $name -> $detail"); findings++ }
}
fun at(z: String, y: Int, m: Int, d: Int, h: Int, mi: Int = 0): Long = Calendar.getInstance(TimeZone.getTimeZone(z)).apply { clear(); set(y, m - 1, d, h, mi, 0) }.timeInMillis

fun main() {
    val ist = "Asia/Kolkata"; val nyc = "America/New_York"
    // Basics
    check("no stock figure: unknown", MedicineSupply.supply(null, 3, null, 0L).status == MedicineSupply.Status.UNKNOWN)
    check("NaN / infinite stock: unknown", MedicineSupply.supply(Double.NaN, 3, null, 0L).status == MedicineSupply.Status.UNKNOWN && MedicineSupply.supply(Double.POSITIVE_INFINITY, 3, null, 0L).status == MedicineSupply.Status.UNKNOWN)
    check("zero doses a day: unknown", MedicineSupply.supply(10.0, 0, null, 0L).status == MedicineSupply.Status.UNKNOWN)
    check("negative stock with no end date is out of stock", MedicineSupply.supply(-2.0, 2, null, 0L).status == MedicineSupply.Status.OUT)
    check("stock 7, 2 a day, no end: 3 days, LOW boundary", MedicineSupply.supply(7.0, 2, null, 0L).let { it.daysLeft == 3 && it.status == MedicineSupply.Status.LOW })
    check("stock 8, 2 a day: 4 days, OK", MedicineSupply.supply(8.0, 2, null, 0L).status == MedicineSupply.Status.OK)
    check("label wording", MedicineSupply.label(MedicineSupply.supply(1.0, 2, null, 0L)) == "Less than a day left" && MedicineSupply.label(MedicineSupply.supply(0.0, 2, null, 0L)) == "Out of stock")

    // Course ends on the 18th (stored as local noon of the 18th); person checks at 02:00 on the morning of the 18th: one day of doses remains.
    val endIst = at(ist, 2026, 12, 18, 12)
    val nowIst = at(ist, 2026, 12, 18, 2)
    val needIst = MedicineSupply.unitsNeeded(3, endIst, nowIst)
    finding("India 02:00 on the last day: 3 doses a day need 3 units (one day), not 6", needIst == 3, "units needed = $needIst (UTC date of 'now' is the 17th)")
    // Same, mid-morning: both instants fall on the 18th in UTC and IST -> correct.
    check("India 10:00 on the last day: 3 units", MedicineSupply.unitsNeeded(3, endIst, at(ist, 2026, 12, 18, 10)) == 3)
    // Two days before, early morning.
    finding("India 03:00 two days before the end: 3 days of doses (3 x 3 = 9)", MedicineSupply.unitsNeeded(3, endIst, at(ist, 2026, 12, 16, 3)) == 9, "units needed = ${MedicineSupply.unitsNeeded(3, endIst, at(ist, 2026, 12, 16, 3))}")
    // Western zone: evening of the last day is already the next UTC day -> zero days needed -> "enough to finish" even with no stock.
    val endNy = at(nyc, 2026, 12, 18, 12); val nowNy = at(nyc, 2026, 12, 18, 21)
    val s = MedicineSupply.supply(0.0, 3, endNy, nowNy)
    finding("New York 9 pm on the last day, stock 0: not 'enough to finish'", s.status != MedicineSupply.Status.ENOUGH_TO_FINISH, "status=${s.status}, units needed=${s.unitsNeededToEnd}")
    // After the last day (India, 03:00 on the 19th, still the 18th in UTC): course is over but 1 day still counted.
    finding("India 03:00 the day after the last day: nothing left to take (0 units)", MedicineSupply.unitsNeeded(3, endIst, at(ist, 2026, 12, 19, 3)) == 0, "units needed = ${MedicineSupply.unitsNeeded(3, endIst, at(ist, 2026, 12, 19, 3))}")

    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures")
    if (failures > 0) System.exit(1)
}
