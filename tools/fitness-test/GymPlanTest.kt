import com.familyhub.app.fitness.GymDraft
import com.familyhub.app.fitness.GymPlan

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val empty = GymPlan("", "", emptyList())
    check("no name", empty.problem == "Give the plan a name."); check("blank name", empty.named("   ").problem == "Give the plan a name.")
    check("no exercise", empty.named("Legs").problem == "Add at least one exercise.")
    var p = empty.named("My legs").add("Squat").add(" Leg press ").add("squat").add("").add("Calf raise")
    check("added once, trimmed", p.exercises.map { it.name } == listOf("Squat", "Leg press", "Calf raise") && p.problem == null)
    p = p.target(0, "4×6–8").up(2); check("moved up", p.exercises.map { it.name } == listOf("Squat", "Calf raise", "Leg press"))
    check("first cannot move", p.up(0) == p && p.up(9) == p); check("removed", p.remove(1).exercises.size == 2)
    check("line breaks cannot break the kept text", GymPlan.read(p.named("A\nB").target(1, "3\n×10").write()) == p.named("AB").target(1, "3×10"))
    check("kept while typing, also without exercises", GymPlan.read(empty.named("x ").write()) == empty.named("x "))
    check("unreadable", GymPlan.read("") == null && GymPlan.read("a\nb\nc") == null)
    val saved = p.fields(5) + ("id" to "gp1"); val back = GymPlan.of(saved)
    check("saved and read", back == p.copy(id = "gp1")); check("start of a workout", GymDraft.start(1, back!!.name, back.items).exercises == p.exercises)
    val q = p.join(1).join(2)
    check("superset kept and saved", GymPlan.read(q.write()) == q && GymPlan.of(q.fields(5) + ("id" to "x")) == q.copy(id = "x") && q.joined == setOf("Calf raise", "Leg press"))
    check("and started", GymDraft.start(1, q.name, q.items, q.joined).exercises == q.exercises)
    check("without its first one the rest stays together", q.remove(0).exercises.map { it.joined } == listOf(false, true)); check("the middle one goes", q.remove(1).exercises.map { it.joined } == listOf(false, true))
    check("does not join a stranger", p.join(2).remove(1).exercises.none { it.joined }); check("moving parts them", q.up(2).exercises.none { it.joined })
    check("deleted or other entries are no plan", GymPlan.of(saved + ("isDeleted" to true)) == null && GymPlan.of(saved + ("type" to "workout")) == null && GymPlan.of(saved + ("exercises" to "x")) == null)
    check("many exercises stop at the limit", (1..60).fold(empty) { a, i -> a.add("E$i") }.exercises.size == GymPlan.MAX)
    fun s(e: String, r: Any?) = mapOf("exercise" to e, "weight" to 40.0, "reps" to r)
    val w = GymPlan.fromSets("Push", listOf(s("Bench press", 8L), s("Dip", 10L), s("Bench press", 8L), s("Bench press", 6L), s("Dip", 10L), s("Plank", null), s("", 3L)))
    check("from a workout", w.items == listOf("Bench press" to "3×6–8", "Dip" to "2×10", "Plank" to "1 set"))
    check("a workout gives a new plan", w.id == "" && w.name == "Push")
    println("GymPlan: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
