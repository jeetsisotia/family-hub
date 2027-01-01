import com.familyhub.app.health.HealthMath
import com.familyhub.app.health.HealthMath.HealthInterval
import com.familyhub.app.health.OwnReadings
import com.familyhub.app.health.OwnReadings.Kind
import java.io.File

fun main() {
    var n = 0; var fails = 0
    fun check(name: String, ok: Boolean) { n++; if (!ok) { fails++; println("FAIL $name") } }
    val day = 86_400_000L; val now = 1_798_000_000_000L
    fun v(kind: String, value: Any?, at: Long = now - day, vararg more: Pair<String, Any?>) = mapOf("type" to "vital", "kind" to kind, "value" to value, "dateMillis" to at) + more
    fun weight(x: Any?) = OwnReadings.latest(listOf(v("Weight (kg)", x)), Kind.WEIGHT_KG, now)?.number
    fun near(a: Double?, b: Double) = a != null && kotlin.math.abs(a - b) < 0.01

    check("plain, comma and with the unit", weight("72.5") == 72.5 && weight("72,5") == 72.5 && weight("72.5 kg") == 72.5 && weight(72.5) == 72.5)
    check("pounds become kilograms, not 154 kg", near(weight("154 lb"), 69.85) && near(weight("154 lbs"), 69.85))
    check("Hindi digits", weight("७२.५") == 72.5)
    check("an unknown unit, words or an impossible number are left out", listOf("11 st", "about 70", "99999", "70/72", "", null).all { weight(it) == null })
    fun sleep(x: String) = OwnReadings.latest(listOf(v("Sleep (hours)", x)), Kind.SLEEP_HOURS, now)?.number
    check("sleep in hours", sleep("7.5") == 7.5 && sleep("7 hours") == 7.0 && sleep("7:30") == null && sleep("730") == null && sleep("450 min") == null)
    check("heart rate", OwnReadings.latest(listOf(v("Heart rate", "64")), Kind.HEART_RATE, now)?.number == 64.0 && OwnReadings.latest(listOf(v("Heart rate", "120/80")), Kind.HEART_RATE, now) == null)

    val list = listOf(v("Weight (kg)", "70", now - 5 * day), v("Weight (kg)", "nonsense", now - day), v("Weight (kg)", "71", now - 3 * day), v("Heart rate", "60"),
        v("Weight (kg)", "50", now - 2 * day, "isDeleted" to true), v("Weight (kg)", "40", now + 9 * day))
    check("newest readable first; deleted, future and other kinds left out", OwnReadings.all(list, Kind.WEIGHT_KG, now).map { it.number } == listOf(71.0, 70.0))
    check("only since the asked time", OwnReadings.latest(list, Kind.WEIGHT_KG, now, now - 2 * day) == null)

    val h = 3_600_000L; val night = HealthInterval(0, 8 * h)
    check("no stages: the whole session", HealthMath.asleepMillis(night, emptyList()) == 8 * h)
    check("awake parts are not sleep", HealthMath.asleepMillis(night, listOf(HealthInterval(h, 2 * h), HealthInterval(5 * h, 5 * h + h / 2))) == 6 * h + h / 2)
    check("the same awake hour from two devices counts once", HealthMath.asleepMillis(night, listOf(HealthInterval(h, 2 * h), HealthInterval(h + h / 2, 2 * h + h / 2))) == 6 * h + h / 2)
    check("awake parts outside this night do not count", HealthMath.asleepMillis(night, listOf(HealthInterval(-2 * h, h), HealthInterval(9 * h, 10 * h))) == 7 * h)
    check("awake all night is zero, never less", HealthMath.asleepMillis(night, listOf(HealthInterval(-h, 9 * h))) == 0L)

    val src = File("app/src/main/java/com/familyhub/app")
    val sync = File(src, "health/HealthConnectSync.kt").readText()
    check("sleep kept on the phone is put back when it cannot be read", sync.indexOf("val sleepBefore") in 0 until sync.indexOf("store.remove(day.key)") &&
        sync.substringAfter("SleepSessionRecord::class,").substringAfter("catch (_: Exception)").substringBefore("val weight").let { "for ((key, old) in sleepBefore)" in it && "listOf(\"sleep\", \"bed\", \"wake\")" in it && "store.put(key, o)" in it })
    val ui = File(src, "ui").walkTopDown().filter { it.extension == "kt" }.joinToString("\n") { it.readText() }
    check("no screen strips a reading down to its digits", !Regex("""str\("value"\)[^\n]*filter \{ it\.isDigit""").containsMatchIn(ui))
    check("one weight behind both BMI values on the Health page", Regex("""HealthMath\.bmi\(heightCm, env\.currentWeight\(""").containsMatchIn(ui) && "val weight = env.currentWeight(" in ui)
    println("OwnReadings: $n checks, $fails failures")
    if (fails == 0) println("ALL PASSED") else kotlin.system.exitProcess(1)
}
