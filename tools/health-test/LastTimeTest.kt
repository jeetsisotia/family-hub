import com.familyhub.app.health.LastTime

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    fun s(e: String, w: Any?, r: Any?) = mapOf("exercise" to e, "weight" to w, "reps" to r)
    fun w(id: String, day: Long, saved: Long, name: String, volume: Double?, vararg sets: Map<String, Any?>) =
        mapOf("id" to id, "dateMillis" to day, "createdAt" to saved, "notes" to "$name: x", "volumeKg" to volume, "gymSets" to sets.toList())
    val a = w("a", 100, 1, "Push", 320.0, s("Bench press", 40.0, 8L)); val b = w("b", 200, 2, "Push", 410.0, s("Bench  press", 42.5, 8L), s("Dip", 0L, 10L), s("bench press", 42.5, 6L))
    val c = w("c", 200, 3, "Legs", 900.0, s("Squat", 60.0, 5L)); val own = listOf(c, a, b)
    check("the newest workout that had it", LastTime.of(own, "Bench press", "", 999) == LastTime.Sets(200, listOf(42.5 to 8, 42.5 to 6)))
    check("body weight is a real set", LastTime.of(own, "Dip", "", 999)?.sets == listOf(0.0 to 10))
    check("never done before", LastTime.of(own, "Plank", "", 999) == null)
    check("the one going on is not last time", LastTime.of(own, "Bench press", "b", 999)?.atMillis == 100L)
    check("a future day is not last time", LastTime.of(own, "Bench press", "", 150)?.atMillis == 100L)
    check("deleted is not last time", LastTime.of(listOf(a, b + ("isDeleted" to true)), "Bench press", "", 999)?.atMillis == 100L)
    check("two on one day: the later saved", LastTime.of(listOf(w("z", 200, 9, "P", 1.0, s("Squat", 70.0, 3L)), c), "Squat", "", 999)?.sets == listOf(70.0 to 3))
    val broken = w("x", 300, 4, "P", 1.0, s("Squat", Double.NaN, 5L), s("Squat", -1.0, 5L), s("Squat", 50.0, 0L), s("Squat", 50.0, 2.5), s("Squat", null, 5L))
    check("unreadable sets are passed over", LastTime.of(listOf(c, broken), "Squat", "", 999)?.atMillis == 200L)
    check("no date", LastTime.of(listOf(a - "dateMillis"), "Bench press", "", 999) == null)
    check("volume of the one before with that name", LastTime.volumeBefore(own, b) == 320.0)
    check("the first has none before", LastTime.volumeBefore(own, a) == null && LastTime.volumeBefore(own, c) == null)
    val u1 = w("u", 10, 1, "Workout", 5.0); val u2 = w("v", 20, 2, "Workout", 6.0)
    check("unnamed workouts are not compared", LastTime.volumeBefore(listOf(u1, u2), u2) == null && LastTime.volumeBefore(own, b - "notes") == null)
    check("no volume", LastTime.volumeBefore(listOf(a - "volumeKg", b), b) == null)
    println("LastTime: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
