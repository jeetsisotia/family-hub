import com.familyhub.app.core.platform.FocusTimer
import com.familyhub.app.core.platform.FocusTimer.MIN
import com.familyhub.app.core.platform.FocusTimer.Phase

var failed = 0
fun check(name: String, ok: Boolean) { println((if (ok) "PASS " else "FAIL ") + name); if (!ok) failed++ }
fun main() {
    val t = 1_798_700_000_000L
    val s = FocusTimer.start(Phase.FOCUS, 25, t)
    check("runs for its length", s.left(t) == 25 * MIN && !s.over(t + 25 * MIN - 1) && s.over(t + 25 * MIN))
    val p = FocusTimer.pause(s, t + 10 * MIN)
    check("paused time does not pass", p.paused && p.left(t + 500 * MIN) == 15 * MIN && !p.over(t + 500 * MIN))
    val r = FocusTimer.resume(p, t + 100 * MIN)
    check("goes on with what was left", r.endAt == t + 115 * MIN)
    check("pausing twice and going on twice change nothing", FocusTimer.pause(p, t) == p && FocusTimer.resume(r, t) == r)
    val done = FocusTimer.finish(s, t + 400 * MIN)
    check("finished late counts its own length, at its own end", done.state.phase == Phase.NONE && done.worked == FocusTimer.Worked(t + 25 * MIN, 25, true))
    check("finishing twice counts once", FocusTimer.finish(done.state, t + 400 * MIN).worked == null)
    check("finishing early does nothing", FocusTimer.finish(s, t + MIN).let { it.state == s && it.worked == null })
    check("stopped: whole minutes count, as not finished", FocusTimer.stop(s, t + 7 * MIN + 30_000).worked == FocusTimer.Worked(t + 7 * MIN + 30_000, 7, false))
    check("stopped while paused counts only the work", FocusTimer.stop(p, t + 90 * MIN).worked?.minutes == 10)
    check("under a minute counts nothing", FocusTimer.stop(s, t + 59_000).worked == null)
    check("a break never counts", FocusTimer.start(Phase.BREAK, 5, t).let { FocusTimer.stop(it, t + 3 * MIN).worked == null && FocusTimer.finish(it, t + 9 * MIN).worked == null })
    check("a clock set back never shows more than the length", s.left(t - 600 * MIN) == 25 * MIN)
    check("kept and read back", listOf(s, p, FocusTimer.State()).all { FocusTimer.decode(FocusTimer.encode(it)) == it })
    check("unreadable = no timer", listOf(null, "", "x", "FOCUS|1|2", "FOCUS|1|0|9999", "NONE|5|5|5").all { FocusTimer.decode(it) == FocusTimer.State() })
    val log = FocusTimer.add(FocusTimer.add(emptyMap(), "20270101", done.worked!!), "20270101", FocusTimer.Worked(t, 7, false))
    check("the day adds up", log == mapOf("20270101" to (32 to 1)) && FocusTimer.decodeLog(FocusTimer.encodeLog(log)) == log)
    check("only the newest days are kept", (1..9).fold(emptyMap<String, Pair<Int, Int>>()) { l, i -> FocusTimer.add(l, "2027010$i", FocusTimer.Worked(t, 1, true), 3) }.keys.toList() == listOf("20270107", "20270108", "20270109"))
    check("clock text", FocusTimer.clock(25 * MIN) == "25:00" && FocusTimer.clock(61_000) == "1:01" && FocusTimer.clock(0) == "0:00")
    println(if (failed == 0) "ALL PASSED" else "FAILED: $failed"); if (failed != 0) kotlin.system.exitProcess(1)
}
