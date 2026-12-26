import com.familyhub.app.fitness.Breathing
import com.familyhub.app.fitness.Breathing.Step

// The breathing pace at every tenth of a second. Run line: see unit-tests.yml.
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; if (fails < 20) println("FAIL $what") } }

fun main() {
    for (p in Breathing.PATTERNS) {
        check(p.holdFull <= 4 && p.holdEmpty <= 4 && p.breatheIn >= 3 && p.breatheOut >= p.breatheIn, "${p.name}: no long holds, never faster out than in")
        for (m in Breathing.MINUTES) {
            val n = Breathing.breaths(p, m); val total = n * p.seconds
            check(Math.abs(total - m * 60) <= p.seconds / 2, "${p.name} $m min takes $total s")
            val want = List(n) { b -> p.steps.flatMap { (s, len) -> List(len) { Triple(s, len - it, b + 1) } } }.flatten()
            check(want.size == total, "length")
            var last = 0f
            for (i in 0 until total * 10) {
                val s = Breathing.at(p, n, i * 100L); val w = want[i / 10]
                check(s.step == w.first && s.left == w.second && s.breath == w.third && s.fill in 0f..1f, "${p.name} at ${i / 10.0}: $s, not $w")
                check(Math.abs(s.fill - last) <= 0.05f, "${p.name} at ${i / 10.0}: the circle jumps from $last to ${s.fill}")
                last = s.fill
            }
            check(Breathing.at(p, n, total * 1000L).step == null && Breathing.at(p, n, Long.MAX_VALUE / 2).step == null, "ends after whole breaths")
        }
    }
    check(Breathing.PATTERNS.map { it.name }.distinct().size == Breathing.PATTERNS.size, "names")
    check(Breathing.at(Breathing.PATTERNS[0], 5, -50L).step == Step.IN, "never before the start")
    println("Breathing: $checks checks, $fails failures")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
