import com.familyhub.app.health.MedicineSupply
import com.familyhub.app.health.MedicineSupply.Status

var failures = 0
fun check(name: String, ok: Boolean, got: Any? = null) { if (ok) println("PASS $name") else { failures++; println("FAIL $name: $got") } }

fun main() {
    val now = 1_800_000_000_000L
    val day = 24 * 60 * 60_000L
    val a = MedicineSupply.supply(5.0, 3, null, now)
    check("5 units at 3 a day is under 2 days: low", a.status == Status.LOW && a.daysLeft == 1, a)
    val b = MedicineSupply.supply(5.0, 1, null, now)
    check("5 units at 1 a day is 5 days: not yet low", b.status == Status.OK && b.daysLeft == 5, b)
    check("no stock is out", MedicineSupply.supply(0.0, 2, null, now).status == Status.OUT)
    check("stock never goes below zero days", MedicineSupply.supply(-3.0, 2, null, now).daysLeft == 0)
    val c = MedicineSupply.supply(9.0, 3, now + 2 * day, now)
    check("a course ending in 2 days (3 days incl. today) with 9 units needs no refill", c.status == Status.ENOUGH_TO_FINISH && c.unitsNeededToEnd == 9, c)
    val d = MedicineSupply.supply(6.0, 3, now + 2 * day, now)
    check("the same course with 6 units is short", d.status == Status.LOW && d.daysLeft == 2, d)
    check("a long course with plenty of stock is ok", MedicineSupply.supply(100.0, 2, now + 90 * day, now).status == Status.OK)
    check("stock unknown is unknown", MedicineSupply.supply(null, 2, null, now).status == Status.UNKNOWN)
    check("no schedule is unknown", MedicineSupply.supply(10.0, 0, null, now).status == Status.UNKNOWN)
    check("not-a-number stock is unknown", MedicineSupply.supply(Double.NaN, 2, null, now).status == Status.UNKNOWN)
    check("label out", MedicineSupply.label(MedicineSupply.supply(0.0, 1, null, now)) == "Out of stock")
    check("label low days", MedicineSupply.label(MedicineSupply.supply(4.0, 2, null, now)) == "About 2 days left")
    check("label under a day", MedicineSupply.label(MedicineSupply.supply(2.0, 3, null, now)) == "Less than a day left")
    check("no label when fine", MedicineSupply.label(MedicineSupply.supply(50.0, 2, null, now)) == null)
    // H5: days are counted on the phone's own calendar (end dates are stored as local noon), whatever the UTC date is.
    fun at(z: String, y: Int, m: Int, d: Int, h: Int) = java.util.Calendar.getInstance(java.util.TimeZone.getTimeZone(z)).apply { clear(); set(y, m - 1, d, h, 0, 0) }.timeInMillis
    val saved = java.util.TimeZone.getDefault()
    try {
        java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("Asia/Kolkata"))
        val endIst = at("Asia/Kolkata", 2026, 12, 18, 12)
        check("H5 India 02:00 on the last day: one day (3 units)", MedicineSupply.unitsNeeded(3, endIst, at("Asia/Kolkata", 2026, 12, 18, 2)) == 3)
        check("H5 India 03:00 two days before the end: 9 units", MedicineSupply.unitsNeeded(3, endIst, at("Asia/Kolkata", 2026, 12, 16, 3)) == 9)
        check("H5 India 03:00 the day after the end: 0 units", MedicineSupply.unitsNeeded(3, endIst, at("Asia/Kolkata", 2026, 12, 19, 3)) == 0)
        java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("America/New_York"))
        val endNy = at("America/New_York", 2026, 12, 18, 12)
        val sNy = MedicineSupply.supply(0.0, 3, endNy, at("America/New_York", 2026, 12, 18, 21))
        check("H5 New York 9 pm on the last day, no stock: not enough to finish", sNy.status != Status.ENOUGH_TO_FINISH && sNy.unitsNeededToEnd == 3, sNy)
    } finally { java.util.TimeZone.setDefault(saved) }
    println(if (failures == 0) "ALL PASSED" else "$failures FAILED")
    kotlin.system.exitProcess(if (failures == 0) 0 else 1)
}
