import com.familyhub.app.fitness.IntervalPlan
import com.familyhub.app.fitness.IntervalTimer
import com.familyhub.app.fitness.IntervalTimer.Cue
import com.familyhub.app.fitness.IntervalTimer.Phase
import com.familyhub.app.fitness.RunClock

// The interval timer: every second of a session, pauses, sleeping phones, sounds and what is saved. Run line: see unit-tests.yml.
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; if (fails < 20) println("FAIL $what") } }

fun main() {
    val t = IntervalTimer
    // Same presets and limits as the browser
    val web = listOf("web/interval-timer.mjs", "../../web/interval-timer.mjs").map { java.io.File(it) }.first { it.isFile }.readText()
    val inWeb = Regex("""name: "([^"]+)", work: (\d+), rest: (\d+), rounds: (\d+)""").findAll(web).map { m -> t.Preset(m) }.toList()
    check(inWeb == t.PRESETS, "presets equal the browser's: $inWeb")
    check("""["work", 600], ["rest", 600], ["rounds", 30]""" in web, "limits equal the browser's")
    for (bad in listOf("", "0", "-1", "1.5", "601", "99999", "abc", "٣")) check(t.plan(bad, "10", "8") == null && t.plan("20", bad, "8") == null && t.plan("20", "10", bad) == null, "\"$bad\" refused")
    check(t.plan("20", "10", "31") == null && t.plan("600", "600", "30") != null, "limits")

    // Every tenth of a second of every preset and of the smallest and largest plan, against a plain list of seconds
    for (p in t.PRESETS.map { it.plan } + IntervalPlan(1, 1, 1) + IntervalPlan(1, 1, 30) + IntervalPlan(600, 600, 30)) {
        val list = List(t.READY_SECONDS) { Triple(Phase.READY, 1, t.READY_SECONDS - it) } + (1..p.rounds).flatMap { r ->
            List(p.work) { Triple(Phase.WORK, r, p.work - it) } + if (r < p.rounds) List(p.rest) { Triple(Phase.REST, r, p.rest - it) } else emptyList()
        }
        check(list.size == p.seconds + t.READY_SECONDS, "length of $p")
        list.forEachIndexed { s, want -> for (ms in listOf(0, 1, 500, 999)) t.at(p, s * 1000L + ms).let {
            // The number shown is the seconds still to go, rounded up: 20.000 to 19.001 left shows 20.
            check(it.phase == want.first && it.round == want.second && it.left == want.third, "$p at $s.$ms: $it, not $want")
        } }
        check(t.at(p, list.size * 1000L).phase == Phase.DONE && t.at(p, Long.MAX_VALUE / 2).let { it.phase == Phase.DONE && it.finished == p.rounds }, "$p ends")
        // Sounds over a whole session, looked at ten times a second
        val cues = (0..list.size * 10).map { t.at(p, it * 100L) }.zipWithNext().mapNotNull { (a, b) -> t.cue(a, b) }
        check(cues.count { it == Cue.WORK } == p.rounds && cues.count { it == Cue.REST } == p.rounds - 1 && cues.count { it == Cue.DONE } == 1 && cues.last() == Cue.DONE, "$p sounds each change once")
    }
    val p = IntervalPlan(20, 10, 8)
    check((0..50).map { t.at(p, it * 100L) }.zipWithNext().mapNotNull { (a, b) -> t.cue(a, b) } == listOf(Cue.COUNT, Cue.COUNT, Cue.COUNT, Cue.WORK), "three, two, one, go")
    check(t.cue(t.at(p, 6_000), t.at(p, 300_000)) == Cue.DONE, "after a gap one sound, not all the missed ones")

    // Pause, resume, sleep
    var c = RunClock().start(1_000L)
    check(c.elapsed(6_000L) == 5_000L && c.start(3_000L) == c, "a second start changes nothing")
    c = c.pause(6_000L)
    check(!c.running && c.elapsed(900_000L) == 5_000L && c.pause(950_000L) == c, "paused time does not count")
    c = c.start(1_000_000L)
    check(c.elapsed(1_003_000L) == 8_000L, "goes on where it stopped")
    check(c.elapsed(10L) == 5_000L, "a clock that starts again (phone restarted) never goes back")

    // What is saved is what was done
    check(t.minutes(p, 24_999) == null && t.minutes(p, 25_000) == 1, "nothing to save before the first interval is complete")
    check(t.minutes(p, 5_000L + p.seconds * 1000L) == 4 && t.minutes(p, Long.MAX_VALUE / 2) == 4, "Tabata is 230 seconds, 4 minutes, however late it is saved")
    check(t.note(p, 5_000L + 65_000L) == "Intervals: 2 of 8 rounds, 20 s work and 10 s rest", "stopped early: " + t.note(p, 70_000L))

    println("IntervalTimer: $checks checks, $fails failures")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}

private fun IntervalTimer.Preset(m: MatchResult) = m.destructured.let { (n, w, r, c) -> IntervalTimer.Preset(n, IntervalPlan(w.toInt(), r.toInt(), c.toInt())) }
