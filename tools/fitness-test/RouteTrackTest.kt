import com.familyhub.app.fitness.RouteFix
import com.familyhub.app.fitness.RouteKind
import com.familyhub.app.fitness.RouteTrack
import java.util.Random
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

// Distance from GPS positions: only what was measured. Synthetic places only. Run line: see unit-tests.yml.
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; if (fails < 25) println("FAIL $what") } }
private const val M = 1 / 111_194.93      // degrees of latitude in one metre, on the app's own globe
private fun fix(north: Double, east: Double, second: Double, acc: Double = 5.0, lat0: Double = 20.0) =
    RouteFix(lat0 + north * M, 70.0 + east * M / cos(Math.toRadians(lat0)), acc, (second * 1000).toLong() + 5_000_000L)
private fun near(a: Double, b: Double, share: Double) = abs(a - b) <= b * share

/** One position a second along [path]; the time recorded is the time passed. */
private fun run(kind: RouteKind, seconds: Int, start: RouteTrack = RouteTrack(kind), from: Int = 0, noise: Double = 0.0, seed: Long = 1, speed: ((Int) -> Double)? = null, path: (Int) -> Pair<Double, Double>): RouteTrack {
    val r = Random(seed); var n = 0.0; var e = 0.0; var t = start
    for (s in from..from + seconds) {
        // GPS errors drift: each one is close to the one before.
        n = n * 0.95 + r.nextGaussian() * noise * 0.312; e = e * 0.95 + r.nextGaussian() * noise * 0.312
        val (y, x) = path(s); t = t.add(fix(y + n, x + e, s.toDouble()).copy(speed = speed?.let { abs(it(s) + r.nextGaussian() * 0.15) }), s * 1000L)
    }
    return t
}

fun main() {
    // Straight, round and with the usual errors
    val walk = run(RouteKind.WALK, 3600) { it * 1.4 to 0.0 }
    check(near(walk.meters, 5040.0, 0.003) && walk.splits.size == 5 && walk.lostMs == 0L, "one hour walk: $walk")
    check(walk.splits.withIndex().all { (i, t) -> abs(t - (i + 1) * 1000 / 1.4 * 1000) < 3000 }, "each km at its time: ${walk.splits}")
    check(walk.paceText(3_600_000) == "11:54 per km", "pace " + walk.paceText(3_600_000))
    val ring = run(RouteKind.RUN, 1800) { s -> 60 * sin(s * 3.0 / 60) to 60 * cos(s * 3.0 / 60) }
    check(near(ring.meters, 5400.0, 0.03), "rounds on a track: ${ring.meters}")
    for (seed in 1L..40L) {
        val noisy = run(RouteKind.WALK, 3600, noise = 4.0, seed = seed) { it * 1.4 to 0.0 }
        check(near(noisy.meters, 5040.0, 0.06), "walk with errors, seed $seed: ${noisy.meters}")
        val still = run(RouteKind.WALK, 1800, noise = 4.0, seed = seed) { 0.0 to 0.0 }
        check(still.meters < 450, "half an hour on a bench without a measured speed, seed $seed: ${still.meters}")
        val bench = run(RouteKind.WALK, 1800, noise = 4.0, seed = seed, speed = { 0.0 }) { 0.0 to 0.0 }
        check(bench.meters < 40 && bench.lostMs == 0L, "half an hour on a bench, seed $seed: ${bench.meters}")
        val slow = run(RouteKind.WALK, 3600, noise = 4.0, seed = seed, speed = { 0.7 }) { it * 0.7 to 0.0 }
        check(near(slow.meters, 2520.0, 0.09), "a slow walk still counts, seed $seed: ${slow.meters}")
        // 100 seconds of walking, 40 at a crossing, again and again
        val way = { s: Int -> (s / 140 * 100 + minOf(s % 140, 100)) * 1.4 }
        val city = run(RouteKind.WALK, 3500, noise = 4.0, seed = seed, speed = { if (it % 140 < 100) 1.4 else 0.0 }) { way(it) to 0.0 }
        check(near(city.meters, way(3500), 0.06), "with stops, seed $seed: ${city.meters} of ${way(3500)}")
    }

    val round = run(RouteKind.RUN, 1800, noise = 3.0, speed = { 3.0 }) { s -> 60 * sin(s * 3.0 / 60) to 60 * cos(s * 3.0 / 60) }
    check(near(round.meters, 5400.0, 0.05), "rounds on a track with errors: ${round.meters}")
    val bike = run(RouteKind.RIDE, 3600, noise = 4.0, speed = { 6.0 }) { it * 6.0 to 0.0 }
    check(near(bike.meters, 21600.0, 0.02) && bike.splits.size == 21, "one hour on a bicycle: ${bike.meters}")

    val zero = (0..3600).fold(RouteTrack(RouteKind.WALK)) { t, s -> t.add(fix(s * 1.4, 0.0, s.toDouble()).copy(speed = 0.0), s * 1000L) }
    check(near(zero.meters, 5040.0, 0.02), "a phone that always says speed 0: ${zero.meters}")

    // Poor, wrong and missing positions
    val t0 = run(RouteKind.WALK, 100) { it * 1.4 to 0.0 }
    check(t0.add(fix(145.0, 0.0, 102.0, acc = 80.0), 102_000) == t0 && t0.add(fix(145.0, 0.0, 102.0, acc = 0.0), 102_000) == t0 && t0.add(RouteFix(Double.NaN, 1.0, 5.0, 5_102_000), 102_000) == t0, "poor positions change nothing")
    check(t0.add(fix(145.0, 0.0, 99.0), 102_000) == t0, "a late, older position changes nothing")
    val jump = run(RouteKind.WALK, 200, t0.add(fix(140.0, 900.0, 100.5), 100_500), from = 101) { it * 1.4 to 0.0 }
    check(near(jump.meters, 301 * 1.4, 0.04), "one wrong jump is not walked twice: ${jump.meters}")
    val moved = run(RouteKind.WALK, 200, t0, from = 101) { it * 1.4 to 900.0 }
    check(near(moved.meters, 300 * 1.4, 0.05), "a jump that stays is not counted, but the way after it is: ${moved.meters}")
    val tunnel = run(RouteKind.RIDE, 100, run(RouteKind.RIDE, 100) { it * 6.0 to 0.0 }, from = 400) { it * 6.0 to 0.0 }
    check(near(tunnel.meters, 1200.0, 0.03) && tunnel.lostMs == 300_000L, "five minutes without a signal are said, not guessed: ${tunnel.meters} ${tunnel.lostMs}")
    check("No GPS for 5 min" in tunnel.note(500_000) && tunnel.paceText(500_000).let { it != null && it.startsWith("21.") }, "and left out of the speed: " + tunnel.note(500_000))
    check(RouteTrack(RouteKind.WALK).add(fix(0.0, 0.0, 90.0), 90_000).let { it.meters == 0.0 && it.lostMs == 90_000L }, "waiting for the first position")

    // A pause: the bus in between is not walked
    val paused = t0.pause(100_000)
    val after = (0..100).fold(paused) { t, s -> t.add(fix(9000 + s * 1.4, 0.0, 1000.0 + s), 100_000L + s * 1000) }
    check(near(after.meters, 280.0, 0.06) && after.lostMs == 0L, "pause: ${after.meters} ${after.lostMs}")
    check(RouteTrack(RouteKind.WALK).pause(60_000).lostMs == 60_000L && RouteTrack(RouteKind.WALK).pause(60_000).pause(60_000).lostMs == 60_000L, "a minute without any position, once")

    // Kept over a restart without any place
    val again = RouteTrack.decode(walk.encode())!!
    check(again.meters == walk.meters && again.splits == walk.splits && again.lostMs == walk.lostMs && again.lastFixAt == null, "totals are kept")
    check("20." !in t0.encode() && "70." !in t0.encode() && t0.encode().split(";").size == 5, "no place in the stored text: ${t0.encode()}")
    val goesOn = run(RouteKind.WALK, 100, again, from = 3600) { 50_000 + it * 1.4 to 0.0 }
    check(near(goesOn.meters - walk.meters, 140.0, 0.12) && goesOn.lostMs == 0L, "goes on from there: ${goesOn.meters - walk.meters}, lost ${goesOn.lostMs}")
    for (bad in listOf(null, "", "WALK", "FLY;1;0;0;", "WALK;-1;0;0;", "WALK;NaN;0;0;", "WALK;1;0;0;x", "WALK;1;x;0;", "WALK;1;0;0;1;2")) check(RouteTrack.decode(bad) == null, "unreadable: $bad")

    // Texts
    check(RouteTrack(RouteKind.RUN).note(30_000) == "0.00 km in 0:30" && RouteTrack.km(999.9) == "0.99 km" && RouteTrack.clock(3_725_000) == "1:02:05", "short texts")
    check(RouteTrack(RouteKind.RUN, 2100.0, listOf(300_000, 610_000)).note(640_000) == "2.10 km in 10:40, 5:04 per km. Each km: 5:00, 5:10", RouteTrack(RouteKind.RUN, 2100.0, listOf(300_000, 610_000)).note(640_000))
    val fast = RouteTrack(RouteKind.RIDE).add(fix(0.0, 0.0, 0.0), 0).add(fix(500.0, 0.0, 25.0), 25_000).add(fix(1000.0, 0.0, 50.0), 50_000).add(fix(1500.0, 0.0, 75.0), 75_000)
    check(fast.splits == listOf(50_000L) && fast.meters > 1499, "a position every 25 seconds: $fast")

    println("RouteTrack: $checks checks, $fails failures")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
