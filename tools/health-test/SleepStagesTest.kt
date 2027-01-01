import com.familyhub.app.health.HealthMath.HealthInterval
import com.familyhub.app.health.SleepStages
import com.familyhub.app.health.SleepStages.Kind.*
import com.familyhub.app.health.SleepStages.Part

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val m = 60_000L; val night = HealthInterval(100 * m, 500 * m)
    fun p(k: SleepStages.Kind, a: Int, b: Int) = Part(k, a * m, b * m)
    val watch = listOf(p(LIGHT, 100, 300), p(DEEP, 300, 380), p(AWAKE, 380, 390), p(REM, 390, 480), p(OTHER, 480, 500))
    check("each stage is added up", SleepStages.of(night, listOf(watch)) == SleepStages(80, 200, 90, 10, 20))
    check("two devices are not mixed", SleepStages.of(night, listOf(listOf(p(DEEP, 100, 200)), watch)) == SleepStages(80, 200, 90, 10, 20))
    check("only what lies within the night", SleepStages.of(night, listOf(listOf(p(LIGHT, 0, 160), p(REM, 490, 600), p(DEEP, 600, 700)))) == SleepStages(0, 60, 10, 0))
    check("sleep without stages shows none", SleepStages.of(night, listOf(listOf(p(OTHER, 100, 490), p(AWAKE, 490, 500)))) == null && SleepStages.of(night, emptyList()) == null && SleepStages.of(night, listOf(emptyList())) == null)
    check("a longer record without stages does not hide the stages", SleepStages.of(night, listOf(listOf(p(OTHER, 100, 500)), listOf(p(DEEP, 100, 200)))) == SleepStages(100, 0, 0, 0))
    val s = SleepStages(80, 200, 90, 10, 20)
    check("kept and read again", SleepStages.read(s.kept()) == s)
    check("what cannot be read", listOf(null, "", "1;2", "1;2;3;4;x", "0;0;0;5;5", "-1;2;3;4;5", "1;2;3;4;5;6", "9999;1;1;1;1").all { SleepStages.read(it) == null })
    check("words", s.text() == "Deep 1 h 20 min, Light 3 h 20 min, REM 1 h 30 min, No stage 20 min, Awake 10 min" && SleepStages(5, 0, 0, 0).text() == "Deep 5 min")
    check("average from three nights on", SleepStages.average(listOf(s, s)) == null && SleepStages.average(listOf(s, s, SleepStages(50, 200, 90, 40, 20))) == SleepStages(70, 200, 90, 20, 20))
    check("less than the goal", SleepStages.besideGoal(480, listOf(420, null, 480, 400, null)) == "Sleep on the 3 recorded days together: 2 h 20 min less than your goal.")
    check("more, and the same", SleepStages.besideGoal(480, listOf(500, 480, 480)) == "Sleep on the 3 recorded days together: 20 min more than your goal." && SleepStages.besideGoal(480, listOf(470, 490, 480)) == "Sleep on the 3 recorded days together: exactly your goal.")
    check("too few days or no goal", SleepStages.besideGoal(480, listOf(400, 400, null)) == null && SleepStages.besideGoal(0, listOf(1, 1, 1)) == null)
    println("SleepStages: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
