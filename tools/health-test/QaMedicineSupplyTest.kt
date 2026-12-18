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

/** Runs one case with the JVM default zone set to [z] (the app counts days on the phone's own calendar), and always restores the original. */
fun <T> inZone(z: String, f: () -> T): T {
    val saved = TimeZone.getDefault()
    try { TimeZone.setDefault(TimeZone.getTimeZone(z)); return f() } finally { TimeZone.setDefault(saved) }
}

fun main() {
    val startZone = TimeZone.getDefault().id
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
    val needIst = inZone(ist) { MedicineSupply.unitsNeeded(3, endIst, nowIst) }
    finding("India 02:00 on the last day: 3 doses a day need 3 units (one day), not 6", needIst == 3, "units needed = $needIst (UTC date of 'now' is the 17th)")
    // Same, mid-morning: both instants fall on the 18th in UTC and IST -> correct.
    check("India 10:00 on the last day: 3 units", inZone(ist) { MedicineSupply.unitsNeeded(3, endIst, at(ist, 2026, 12, 18, 10)) } == 3)
    // Two days before, early morning.
    finding("India 03:00 two days before the end: 3 days of doses (3 x 3 = 9)", inZone(ist) { MedicineSupply.unitsNeeded(3, endIst, at(ist, 2026, 12, 16, 3)) } == 9, "units needed = ${inZone(ist) { MedicineSupply.unitsNeeded(3, endIst, at(ist, 2026, 12, 16, 3)) }}")
    // Western zone: evening of the last day is already the next UTC day -> zero days needed -> "enough to finish" even with no stock.
    val endNy = at(nyc, 2026, 12, 18, 12); val nowNy = at(nyc, 2026, 12, 18, 21)
    val s = inZone(nyc) { MedicineSupply.supply(0.0, 3, endNy, nowNy) }
    finding("New York 9 pm on the last day, stock 0: not 'enough to finish'", s.status != MedicineSupply.Status.ENOUGH_TO_FINISH, "status=${s.status}, units needed=${s.unitsNeededToEnd}")
    // After the last day (India, 03:00 on the 19th, still the 18th in UTC): course is over but 1 day still counted.
    finding("India 03:00 the day after the last day: nothing left to take (0 units)", inZone(ist) { MedicineSupply.unitsNeeded(3, endIst, at(ist, 2026, 12, 19, 3)) } == 0, "units needed = ${inZone(ist) { MedicineSupply.unitsNeeded(3, endIst, at(ist, 2026, 12, 19, 3)) }}")


    // ---- H5 matrix (18 Dec): expected = whole LOCAL calendar days from today to the last day, both included (0 after the last day).
    fun localDays(z: String, end: Long, now: Long): Int {
        val tz = TimeZone.getTimeZone(z)
        fun d(m: Long) = Calendar.getInstance(tz).apply { timeInMillis = m }.let { java.time.LocalDate.of(it.get(Calendar.YEAR), it.get(Calendar.MONTH) + 1, it.get(Calendar.DAY_OF_MONTH)) }
        return (java.time.temporal.ChronoUnit.DAYS.between(d(now), d(end)) + 1).coerceAtLeast(0).toInt()
    }
    data class P(val label: String, val zone: String, val end: Long, val now: Long)
    val pts = listOf(
        P("India 00:00:01 on the last day", ist, endIst, at(ist, 2026, 12, 18, 0, 0).plus(1000)),
        P("India 04:59 on the last day", ist, endIst, at(ist, 2026, 12, 18, 4, 59)),
        P("India 05:31 on the last day (UTC date has rolled)", ist, endIst, at(ist, 2026, 12, 18, 5, 31)),
        P("India 23:59 on the last day", ist, endIst, at(ist, 2026, 12, 18, 23, 59)),
        P("India 00:00:01 the day after", ist, endIst, at(ist, 2026, 12, 19, 0, 0).plus(1000)),
        P("India 05:31 the day after", ist, endIst, at(ist, 2026, 12, 19, 5, 31)),
        P("India 3 days out, 01:00", ist, endIst, at(ist, 2026, 12, 15, 1)),
        P("New York 20:00 on the last day", nyc, endNy, at(nyc, 2026, 12, 18, 20)),
        P("New York 10:00 on the last day", nyc, endNy, at(nyc, 2026, 12, 18, 10)),
        P("New York clock goes back (1 Nov 2026), 00:30 EDT, ends 3 Nov", nyc, at(nyc, 2026, 11, 3, 12), at(nyc, 2026, 11, 1, 0, 30)),
        P("New York after the clock went back, 23:30 EST on 1 Nov, ends 3 Nov", nyc, at(nyc, 2026, 11, 3, 12), at(nyc, 2026, 11, 1, 23, 30)),
        P("New York clock goes forward (8 Mar 2026), 23:30 EST on 7 Mar, ends 9 Mar", nyc, at(nyc, 2026, 3, 9, 12), at(nyc, 2026, 3, 7, 23, 30)),
        P("Auckland 13:00 on the last day (UTC date is the 18th, local is the 18th)", "Pacific/Auckland", at("Pacific/Auckland", 2026, 12, 18, 12), at("Pacific/Auckland", 2026, 12, 18, 13)),
        P("Auckland 02:00 on the last day", "Pacific/Auckland", at("Pacific/Auckland", 2026, 12, 18, 12), at("Pacific/Auckland", 2026, 12, 18, 2))
    )
    var miss = 0
    for (pt in pts) {
        val want = localDays(pt.zone, pt.end, pt.now) * 3
        val got = inZone(pt.zone) { MedicineSupply.unitsNeeded(3, pt.end, pt.now) }
        if (got != want) { miss++; println("  H5 miss: ${pt.label}: units needed $got, local-calendar expectation $want") }
    }
    finding("H5 matrix: units needed follow local calendar days at every boundary", miss == 0, "$miss of ${pts.size} points differ")
    // Last-day stock exhaustion (India, mid-morning so the arithmetic is unambiguous).
    val m10 = at(ist, 2026, 12, 18, 10)
    check("last day, stock 3 of 3 needed: enough to finish", inZone(ist) { MedicineSupply.supply(3.0, 3, endIst, m10) }.status == MedicineSupply.Status.ENOUGH_TO_FINISH)
    check("last day, stock 2 of 3 needed: low, 'Less than a day left'", inZone(ist) { MedicineSupply.supply(2.0, 3, endIst, m10) }.let { it.status == MedicineSupply.Status.LOW && MedicineSupply.label(it) == "Less than a day left" })
    check("last day, stock 0: out of stock", inZone(ist) { MedicineSupply.supply(0.0, 3, endIst, m10) }.status == MedicineSupply.Status.OUT)
    check("the day after the last day, stock 0 (mid-morning): the course is over, so nothing is needed", inZone(ist) { MedicineSupply.unitsNeeded(3, endIst, at(ist, 2026, 12, 19, 10)) } == 0)
    check("the default time zone was restored after every case", TimeZone.getDefault().id == startZone)
    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures")
    if (failures > 0) System.exit(1)
}
