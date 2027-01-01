import com.familyhub.app.health.Achievements
import com.familyhub.app.health.Achievements.Kind
import java.util.TimeZone

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val z = TimeZone.getTimeZone("Asia/Kolkata"); val d = 86_400_000L; val now = 1_800_000_000_000L
    fun w(id: String, back: Int, min: Any? = 30.0, vararg more: Pair<String, Any?>) = mapOf("id" to id, "type" to "workout", "dateMillis" to now - back * d, "minutes" to min) + more
    fun of(vararg r: Map<String, Any?>) = Achievements.of(r.toList(), now, z)
    check("nothing saved", of().let { it.got.isEmpty() && it.next.isEmpty() })
    val one = of(w("a", 3)); check("the first", one.got.single().text == "First workout" && one.got[0].atMillis == now - 3 * d)
    check("what comes next", one.next.map { it.text } == listOf("1 of 5 workouts", "1 of 7 days with a workout", "0.5 of 5 hours active"))
    val ten = of(*(1..10).map { w("w$it", 11 - it, 60) }.toTypedArray())
    check("each step on its own day", ten.got.first { it.kind == Kind.WORKOUTS && it.step == 5 }.atMillis == now - 6 * d && ten.got.any { it.text == "10 hours active" } && ten.got.any { it.text == "7 days with a workout" })
    check("newest first", ten.got.zipWithNext().all { (a, b) -> a.atMillis >= b.atMillis })
    check("two on a day are one day", of(w("a", 1), w("b", 1)).next.first { it.kind == Kind.DAYS }.now == 1.0)
    check("a copy counts once, the newest decides", of(w("a", 1), w("a", 1, 30.0, "updatedAt" to 5L, "isDeleted" to true)).got.isEmpty())
    check("without an id each counts", of(w("", 1), w("", 1)).next.first { it.kind == Kind.WORKOUTS }.now == 2.0)
    check("tomorrow is not counted, today is", of(w("a", -1)).got.isEmpty() && of(w("a", 0)).got.size == 1)
    check("other entries are not", of(w("a", 1) + ("type" to "meal")).got.isEmpty() && of(w("a", 1) - "dateMillis").got.isEmpty())
    check("a wrong time adds no hours", listOf(-5, 5000, "x", null, Double.NaN).all { m -> of(w("a", 1, m)).next.none { it.kind == Kind.HOURS } })
    val set = { kg: Any?, r: Any? -> mapOf("exercise" to "Squat", "weight" to kg, "reps" to r) }
    val gym = of(w("g", 1, 30.0, "gymSets" to listOf(set(100.0, 10), set(50, 4), set(0.0, 20), set(-5, 3), set(Double.NaN, 3), set(5000, 5), "x")))
    check("weight moved", gym.got.any { it.text == "1,000 kg moved in the gym" } && gym.next.first { it.kind == Kind.TONNES }.text == "1,200 of 5,000 kg moved in the gym")
    check("never more than was done", of(w("a", 1, 299)).next.first { it.kind == Kind.HOURS }.text == "4.9 of 5 hours active")
    check("thirty times ten minutes are five hours", of(*(1..30).map { w("m$it", it, 10) }.toTypedArray()).got.any { it.text == "5 hours active" })
    println("Achievements: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
