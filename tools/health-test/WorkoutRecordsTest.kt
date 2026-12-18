import com.familyhub.app.health.WorkoutRecords
import java.util.Calendar
import java.util.TimeZone

// Independent regression tests (synthetic data) for WorkoutRecords: records, progression, de-duplication, bad input.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) {
    if (ok) println("PASS $name") else { failures++; println("FAIL $name" + (if (detail != null) " -> $detail" else "")) }
}

val IST = TimeZone.getTimeZone("Asia/Kolkata")
val NYC = TimeZone.getTimeZone("America/New_York")
fun ms(z: TimeZone, y: Int, m: Int, d: Int, h: Int = 18): Long = Calendar.getInstance(z).apply { clear(); set(y, m - 1, d, h, 0, 0) }.timeInMillis
fun set(ex: String, w: Number, reps: Number) = mapOf<String, Any?>("exercise" to ex, "weight" to w, "reps" to reps)
fun wk(id: String, at: Long, vararg sets: Map<String, Any?>, extra: Map<String, Any?> = emptyMap()): Map<String, Any?> =
    mapOf<String, Any?>("id" to id, "type" to "workout", "dateMillis" to at, "gymSets" to sets.toList()) + extra

fun main() {
    fun r(vararg recs: Map<String, Any?>, z: TimeZone = IST) = WorkoutRecords.compute(recs.toList(), z)
    fun ex(res: WorkoutRecords.Result, n: String) = res.exercises.first { it.name == n }

    // ---- basic records
    val a = wk("g1", ms(IST, 2026, 12, 1), set("Squat", 100.0, 5L), set("Squat", 110.0, 3L), set("Bench press", 60.0, 8L))
    val b = wk("g2", ms(IST, 2026, 12, 8), set("Squat", 105.0, 5L), set("Squat", 110.0, 4L), set("Bench press", 62.5, 6L))
    val res = r(a, b)
    val sq = ex(res, "Squat")
    check("heaviest set: more reps breaks a weight tie", sq.heaviest.weight == 110.0 && sq.heaviest.reps == 4 && sq.heaviest.recordId == "g2", sq.heaviest)
    check("best set volume (weight x reps)", sq.bestSetVolume.weight * sq.bestSetVolume.reps == 525.0, sq.bestSetVolume)       // 105x5 = 525 > 110x4 = 440
    check("best session volume and which workout", sq.bestSessionVolume == 105.0 * 5 + 110.0 * 4 && sq.bestSessionRecordId == "g2", sq)
    check("best estimated one-rep max (Epley)", Math.abs(sq.bestOneRepMax - maxOf(100.0 * (1 + 5 / 30.0), 110.0 * (1 + 3 / 30.0), 105.0 * (1 + 5 / 30.0), 110.0 * (1 + 4 / 30.0))) < 1e-9, sq.bestOneRepMax)
    check("one rep: the weight itself", WorkoutRecords.oneRepMax(140.0, 1) == 140.0 && WorkoutRecords.oneRepMax(80.0, 10) == 80.0 * (1 + 10 / 30.0))
    check("exercises are listed A to Z, counts are exact", res.exercises.map { it.name } == listOf("Bench press", "Squat") && sq.totalSets == 4 && res.workouts == 2 && res.skippedSets == 0)

    // ---- progression
    check("progression: one point per workout day, oldest first", sq.progression.map { it.topWeight } == listOf(110.0, 110.0) && sq.progression[0].dayKey == 20261201 && sq.progression[1].dayKey == 20261208, sq.progression)
    check("progression volume and set count per day", sq.progression[0].volume == 100.0 * 5 + 110.0 * 3 && sq.progression[0].sets == 2, sq.progression[0])
    val bp = ex(res, "Bench press")
    check("new heaviest in the latest workout", bp.newHeaviestInLatestWorkout && !sq.newHeaviestInLatestWorkout, listOf(bp.newHeaviestInLatestWorkout, sq.newHeaviestInLatestWorkout))
    check("a single workout is not a 'new record' (nothing earlier to beat)", !ex(r(a), "Squat").newHeaviestInLatestWorkout)
    val twoSame = r(wk("x1", ms(IST, 2026, 12, 1), set("Row", 50, 10)), wk("x2", ms(IST, 2026, 12, 8), set("Row", 50, 10)))
    check("matching an earlier weight is not a new heaviest", !ex(twoSame, "Row").newHeaviestInLatestWorkout)
    check("two workouts on one day are one progression point", ex(r(wk("p", ms(IST, 2026, 12, 1, 7), set("Row", 40, 10)), wk("q", ms(IST, 2026, 12, 1, 19), set("Row", 45, 8))), "Row").progression.let { it.size == 1 && it[0].topWeight == 45.0 && it[0].sets == 2 })

    // ---- de-duplication
    val copy = a + mapOf("updatedAt" to 10L)
    val older = a + mapOf("updatedAt" to 5L)
    check("the same workout passed twice counts once", ex(r(a, a), "Squat").totalSets == 2 && r(a, a).workouts == 1)
    val edited = wk("g1", ms(IST, 2026, 12, 1), set("Squat", 100.0, 5L), extra = mapOf("updatedAt" to 20L))
    check("copies of one id: the latest edit wins (either order)", ex(r(copy.plus("gymSets" to edited["gymSets"]), older), "Squat").totalSets == 1 && ex(r(older, copy.plus("gymSets" to edited["gymSets"])), "Squat").totalSets == 1)
    check("two different workouts with identical sets are NOT merged", ex(r(wk("m1", ms(IST, 2026, 12, 1), set("Row", 50, 10)), wk("m2", ms(IST, 2026, 12, 1), set("Row", 50, 10))), "Row").totalSets == 2)
    check("order of records does not change the result", r(a, b) == r(b, a))

    // ---- exercise names
    val names = r(wk("n1", ms(IST, 2026, 12, 1), set("squat", 90, 5)), wk("n2", ms(IST, 2026, 12, 8), set("  Squat ", 100, 5), set("SQUAT", 95, 5)))
    check("names are matched ignoring case and spaces; first spelling shown", names.exercises.size == 1 && names.exercises[0].name == "squat" && names.exercises[0].totalSets == 3, names.exercises.map { it.name })

    // ---- bad input
    val bad = r(wk("bad", ms(IST, 2026, 12, 1), set("Squat", -5, 5), set("Squat", 100, 0), set("Squat", Double.NaN, 5), set("Squat", 100, 2.5),
        set("Squat", Double.POSITIVE_INFINITY, 1), set("", 50, 5), set("Squat", 100, 1_000_000), set("Squat", 100, 5), mapOf("weight" to 5, "reps" to 5)))
    check("invalid sets are dropped and counted, valid ones kept", ex(bad, "Squat").totalSets == 1 && bad.skippedSets == 8, bad.skippedSets)
    val bw = r(wk("bw", ms(IST, 2026, 12, 1), set("Pull-up", 0, 8), set("Pull-up", 0, 10)))
    check("bodyweight (weight 0) sets are kept; best is more reps", ex(bw, "Pull-up").heaviest.reps == 10 && ex(bw, "Pull-up").bestSessionVolume == 0.0)
    check("deleted workout is ignored", r(a + mapOf("isDeleted" to true)).exercises.isEmpty() && r(a + mapOf("isDeleted" to true)).skippedSets == 0)
    check("non-gym workouts and other types are ignored", r(mapOf("id" to "w", "type" to "workout", "minutes" to 30, "dateMillis" to 1L), mapOf("id" to "v", "type" to "vital", "gymSets" to listOf(set("Squat", 1, 1)))).exercises.isEmpty())
    check("a workout with no usable date is not guessed at", r(mapOf("id" to "nd", "type" to "workout", "gymSets" to listOf(set("Squat", 100, 5)))).let { it.exercises.isEmpty() && it.skippedSets == 1 })
    check("empty input", r().let { it.exercises.isEmpty() && it.workouts == 0 })
    val ownerOnly = WorkoutRecords.compute(listOf(a + mapOf("memberUid" to "u1"), b + mapOf("memberUid" to "u2")), IST) { it["memberUid"] == "u1" }
    check("the caller's include() decides whose workouts count", ex(ownerOnly, "Squat").totalSets == 2 && ownerOnly.workouts == 1)

    // ---- time zones
    val late = wk("t1", ms(IST, 2026, 12, 1, 23), set("Row", 50, 10)); val early = wk("t2", ms(IST, 2026, 12, 2, 1), set("Row", 55, 10))
    check("11 pm and 1 am (next day) are separate days in India", ex(r(late, early), "Row").progression.size == 2)
    check("clock change (New York 1 Nov 2026): consecutive days stay separate", ex(r(wk("c1", ms(NYC, 2026, 10, 31, 23), set("Row", 50, 10)), wk("c2", ms(NYC, 2026, 11, 1, 23), set("Row", 50, 10)), wk("c3", ms(NYC, 2026, 11, 2, 23), set("Row", 50, 10)), z = NYC), "Row").progression.map { it.dayKey } == listOf(20261031, 20261101, 20261102))
    check("same instant is a different day in another zone", WorkoutRecords.dayKey(ms(IST, 2026, 12, 1, 1), IST) == 20261201 && WorkoutRecords.dayKey(ms(IST, 2026, 12, 1, 1), NYC) == 20261130)

    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures")
    if (failures > 0) System.exit(1)
}
