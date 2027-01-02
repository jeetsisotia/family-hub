import com.familyhub.app.health.HealthMath.HealthInterval
import com.familyhub.app.health.SleepTimes
import com.familyhub.app.health.SleepTimes.Night
import java.time.LocalDate

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val h = 3_600_000L; val d = LocalDate.of(2027, 1, 1)
    check("the longest sleep is the main one", SleepTimes.main(listOf(HealthInterval(0, h), HealthInterval(5 * h, 11 * h))) == HealthInterval(5 * h, 11 * h))
    check("a nap is no night", SleepTimes.main(listOf(HealthInterval(0, 2 * h))) == null && SleepTimes.main(emptyList()) == null)
    val t = SleepTimes.around(listOf(23 * 60 + 50, 10, 23 * 60 + 30))!!
    check("across midnight", t == SleepTimes.Times(23 * 60 + 50, 23 * 60 + 30, 10) && t.spread == 40)
    check("all after midnight", SleepTimes.around(listOf(60, 30, 90)) == SleepTimes.Times(60, 30, 90))
    check("sleep in the daytime", SleepTimes.around(listOf(8 * 60, 9 * 60, 8 * 60 + 30)) == SleepTimes.Times(8 * 60 + 30, 8 * 60, 9 * 60))
    check("always the same", SleepTimes.around(listOf(60, 60, 60)) == SleepTimes.Times(60, 60, 60) && SleepTimes.around(listOf(60))!!.spread == 0)
    check("the order of the list does not matter", listOf(5, 1430, 1400, 20).let { l -> (l.indices).map { SleepTimes.around(l.drop(it) + l.take(it)) }.distinct() } == listOf(SleepTimes.Times(1430, 1400, 20)))
    check("nothing", SleepTimes.around(emptyList()) == null)
    val two = listOf(Night(d.minusDays(1), 1380, 400), Night(d, 1390, 410))
    check("two nights are listed, not summed up", SleepTimes.summary(two).let { it.nights.map { x -> x.date } == listOf(d, d.minusDays(1)) && it.start == null && it.end == null })
    check("three are", SleepTimes.summary(two + Night(d.minusDays(2), 10, 420)).let { it.start == SleepTimes.Times(1390, 1380, 10) && it.end == SleepTimes.Times(410, 400, 420) })
    check("an impossible time is left out", SleepTimes.summary(two + Night(d.minusDays(2), 1440, 420)).nights.size == 2)
    check("what the person entered wins over a watch; other days stay", SleepTimes.joined(listOf(Night(d, 1390, 410), Night(d.minusDays(1), 1380, 400)), listOf(Night(d, 1, 480, own = true), Night(d.minusDays(1), 5, 6, true), Night(d.minusDays(2), 7, 8, true)))
        .sortedByDescending { it.date } == listOf(Night(d, 1, 480, own = true), Night(d.minusDays(1), 1380, 400), Night(d.minusDays(2), 7, 8, true)))
    check("a watch wins over phone use", SleepTimes.joined(listOf(Night(d, 1390, 410)), listOf(Night(d, 1, 2, true), Night(d.minusDays(1), 1380, 400, true))) == listOf(Night(d, 1390, 410), Night(d.minusDays(1), 1380, 400, true)))
    check("words", SleepTimes.clock(5) == "00:05" && SleepTimes.clock(1430) == "23:50" && SleepTimes.length(40) == "40 min" && SleepTimes.length(60) == "1 h" && SleepTimes.length(95) == "1 h 35 min")
    println("SleepTimes: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
