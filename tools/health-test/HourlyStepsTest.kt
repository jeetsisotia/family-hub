import com.familyhub.app.health.HourlySteps
import java.io.File

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val min = 60_000L
    check("same hour", HourlySteps.hourOf(9, 9, 50 * min) == 9)
    check("minutes apart over the hour", HourlySteps.hourOf(9, 10, 3 * min) == 10)
    check("long gap over the hour is not guessed", HourlySteps.hourOf(9, 12, 170 * min) == null)
    check("just over ten minutes", HourlySteps.hourOf(9, 10, 10 * min + 1) == null)
    check("clock set back", HourlySteps.hourOf(9, 8, -5 * min) == null)
    var d = HourlySteps.add(null, 7, 120)
    d = HourlySteps.add(d, 18, 300); d = HourlySteps.add(d, null, 40); d = HourlySteps.add(d, 18, 0); d = HourlySteps.add(d, 7, -5); d = HourlySteps.add(d, 24, 1)
    check("sums", d.known == 420L && d.unknown == 41L && d.hours[7] == 120L && d.hours[18] == 300L)
    check("busiest and walked", d.busiest == 18 && d.walked == 2)
    check("round trip", HourlySteps.parse(HourlySteps.text(d)) == d)
    check("nothing walked has no busiest hour", HourlySteps.add(null, null, 5).busiest == null)
    for (t in listOf(null, "", "1,2,3", "a" + ",0".repeat(24), "-1" + ",0".repeat(24), "0" + ",0".repeat(25))) check("unreadable: $t", HourlySteps.parse(t) == null)
    val tracker = File(System.getenv("A") ?: "app/src/main/java/com/familyhub/app", "health/StepTracker.kt").readText()
    check("hours are saved together with the day's total", tracker.substringAfter("fun record(").substringBefore("private fun publish").let {
        "putString(KEY_HOURS" in it && it.indexOf("putString(KEY_HOURS") > it.indexOf("putString(KEY_HISTORY") && it.indexOf(".apply()") > it.indexOf("putString(KEY_HOURS") })
    println("HourlySteps: $n checks, $bad failures")
    if (bad > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
