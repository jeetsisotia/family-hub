import com.familyhub.app.health.BmiHistory
import com.familyhub.app.health.VitalsTrend

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    fun w(day: Int, kg: Double, unit: String? = "kg") = VitalsTrend.Point(day, day.toLong(), kg, null, unit, "")
    val p = BmiHistory.points(listOf(w(20261220, 72.0), w(20261105, 80.0), w(20261201, 75.0)), 170.0)
    check("oldest first, worked out", p.map { it.dayKey to it.bmi } == listOf(20261105 to 27.7, 20261201 to 26.0, 20261220 to 24.9))
    check("pounds", BmiHistory.points(listOf(w(20270101, 160.0, "lb")), 170.0).single().let { Math.abs(it.kg - 72.57) < 0.01 && it.bmi == 25.1 })
    check("an unknown unit and an impossible weight are left out", BmiHistory.points(listOf(w(1, 12.0, "st"), w(2, 900.0)), 170.0).isEmpty())
    check("no height, no BMI", BmiHistory.points(listOf(w(1, 70.0)), null).isEmpty() && BmiHistory.points(listOf(w(1, 70.0)), 20.0).isEmpty())
    check("the last of each month, newest first", BmiHistory.months(p).map { it.dayKey } == listOf(20261220, 20261105))
    val many = (1..200).map { BmiHistory.Point(it, it.toLong(), 70.0, 24.0) }
    check("drawn with both ends", BmiHistory.drawn(many).let { it.size == 30 && it.first().dayKey == 1 && it.last().dayKey == 200 && it.distinct().size == 30 } && BmiHistory.drawn(p) == p)
    println("BmiHistory: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
