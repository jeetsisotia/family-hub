import com.familyhub.app.family.FuelLog
import com.familyhub.app.family.FuelLog.Fill
import com.familyhub.app.family.Maintenance

// Fuel, mileage and running cost. Synthetic data only.
var failed = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failed++ }
const val D = 86_400_000L
const val T = 1_798_700_000_000L
fun near(a: Double?, b: Double) = a != null && Math.abs(a - b) < 1e-6
fun f(id: String, day: Int, km: Double?, qty: Double, inr: Double = qty * 100, full: Boolean = true, missed: Boolean = false) = Fill(id, T + day * D, km, qty, inr, full, missed)

fun main() {
    val a = f("a", 0, 1000.0, 30.0); val b = f("b", 10, 1500.0, 25.0); val c = f("c", 20, 1900.0, 20.0)
    check("one full tank says nothing yet", FuelLog.stretches(listOf(a)).isEmpty() && FuelLog.average(emptyList()) == null)
    check("full to full: the first fill's own fuel does not count", near(FuelLog.stretches(listOf(a, b)).single().perUnit, 20.0))
    check("the average weighs by distance, not by fill", near(FuelLog.average(FuelLog.stretches(listOf(a, b, c))), 900.0 / 45.0))
    val part = f("p", 5, 1250.0, 10.0, full = false)
    check("a part fill in between is added up", near(FuelLog.stretches(listOf(a, part, b)).single().amount, 35.0))
    check("a part fill ends nothing", FuelLog.stretches(listOf(a, part)).isEmpty())
    val noMeter = f("n", 5, null, 10.0)
    check("a full tank without a reading stays in the stretch", near(FuelLog.stretches(listOf(a, noMeter, b)).single().amount, 35.0))
    val gap = f("g", 15, 1700.0, 22.0, missed = true)
    check("after a forgotten fill the count starts again", FuelLog.stretches(listOf(a, gap, c)).map { it.km } == listOf(200.0))
    check("a meter that did not move gives no mileage", FuelLog.stretches(listOf(a, f("s", 1, 1000.0, 2.0))).isEmpty())

    val log = listOf(Maintenance.Log(T + 12 * D, 900.0, "", ""), Maintenance.Log(T - 5 * D, 5000.0, "", ""), Maintenance.Log(T + 25 * D, 7000.0, "", ""))
    val run = FuelLog.running(listOf(a, b, c), log, 0L)
    check("running cost: fuel of whole stretches and the services between them", run != null && near(run.fuelInr, 4500.0) && near(run.serviceInr, 900.0) && near(run.perKm, 6.0), run)
    check("running cost since a day uses only stretches that end after it", near(FuelLog.running(listOf(a, b, c), emptyList(), T + 11 * D)?.km, 400.0))
    check("no stretch, no running cost", FuelLog.running(listOf(a), log, 0L) == null)
    check("spent counts every fill", near(FuelLog.spent(listOf(a, b, c), T + 5 * D), 4500.0))

    val now = T + 30 * D
    check("a good fill is accepted", FuelLog.problem(f("x", 25, 2100.0, 12.0), listOf(a, b, c), now) == null)
    check("a meter going back is refused", FuelLog.problem(f("x", 25, 1800.0, 12.0), listOf(a, b, c), now) != null)
    check("a reading beyond a later day is refused", FuelLog.problem(f("x", 5, 1600.0, 12.0), listOf(a, b, c), now) != null)
    check("the same day may have two fills in any order", FuelLog.problem(f("x", 20, 1890.0, 12.0), listOf(c), now) == null)
    check("no amount, no price, too much and a future day are refused",
        listOf(f("x", 1, null, 0.0), f("x", 1, null, 5.0, 0.0), f("x", 1, null, 900.0), f("x", 40, null, 5.0)).all { FuelLog.problem(it, emptyList(), now) != null })
    check("a fill without a reading may be saved", FuelLog.problem(f("x", 1, null, 5.0), listOf(a), now) == null)

    val rec = mapOf<String, Any?>("fuelUnit" to "kg", "fuel" to mapOf("b" to FuelLog.fields(b), "a" to FuelLog.fields(a), "n" to FuelLog.fields(noMeter), "bad" to mapOf("at" to 5L), "odd" to "x"))
    check("read back in order, unreadable entries left out", FuelLog.fills(rec) == listOf(a, noMeter, b), FuelLog.fills(rec))
    check("unit: CNG by the kilogram, litres when nothing is set", FuelLog.unit(rec) == FuelLog.Unit.KG && FuelLog.unit(emptyMap()) == FuelLog.Unit.LITRE)
    check("only the oldest are dropped when there are too many", FuelLog.tooOld((0 until 403).map { f("i$it", it, null, 1.0) }) == listOf("i0", "i1", "i2"))
    println(if (failed == 0) "ALL PASSED" else "FAILED: $failed"); if (failed != 0) kotlin.system.exitProcess(1)
}
