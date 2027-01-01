import com.familyhub.app.fitness.GymDraft
import java.io.File

var fails = 0; var n = 0
fun check(what: String, ok: Boolean, got: Any? = null) { n++; if (!ok) { fails++; println("FAIL $what ${got ?: ""}") } }

fun main() {
    val t = 1_800_000_000_000L; val min = 60_000L
    val d = GymDraft.start(t, "Push", listOf("Bench press" to "4×6–8", "Dips" to "", "Bench press" to "again"))
    check("a plan listing an exercise twice shows it once", d.exercises.map { it.name } == listOf("Bench press", "Dips") && d.exercises[0].target == "4×6–8")
    val s = d.log("Bench press", 22.5, 8, t + 2 * min).log("Dips", 0.0, 10, t + 5 * min).log("Bench press", 25.0, 6, t + 9 * min)
    check("written and read back the same", GymDraft.read(s.write()) == s, GymDraft.read(s.write()))
    check("an exercise added once", s.add("Plank").add("Plank").exercises.size == 3 && s.add("  ") == s)

    check("remove takes the shown set of that exercise", s.remove("Bench press", 1).sets.map { it.weight } == listOf(22.5, 0.0) && s.remove("Bench press", 0).sets.map { it.weight } == listOf(0.0, 25.0))
    check("removing what is not there changes nothing", s.remove("Bench press", 5) == s && s.remove("Plank", 0) == s && s.remove("Dips", -1) == s)

    check("minutes while training", s.minutes(t + 40 * min) == 40 && !s.leftOpen(t + 40 * min))
    check("left open: the time ends at the last set", s.leftOpen(t + 20 * 60 * min) && s.minutes(t + 20 * 60 * min) == 9)
    check("exactly an hour is still training", !s.leftOpen(t + 69 * min) && s.minutes(t + 69 * min) == 69)
    check("clock set back", s.minutes(t - 5 * min) == 1 && s.duration(t - 5 * min) == 0L)

    val j = s.add("Row").join(1)
    check("a superset is kept", GymDraft.read(j.write()) == j && j.exercises.map { it.joined } == listOf(false, true, false), j)
    check("the rest comes after the last one", j.straightAfter("Bench press") == "Dips" && j.straightAfter("Dips") == null && j.straightAfter("Row") == null && j.straightAfter("?") == null)
    check("three in a row", j.join(2).let { it.straightAfter("Dips") == "Row" && it.straightAfter("Row") == null }); check("parted again", j.join(1) == s.add("Row"))
    check("the first has none above it", j.join(0) == j && j.join(9) == j && GymDraft.start(t, "A", listOf("X" to "", "Y" to ""), setOf("X", "Y")).exercises.map { it.joined } == listOf(false, true))

    for ((typed, want) in listOf("22,5" to 22.5, "22.5" to 22.5, " 60 " to 60.0, "" to 0.0, "0" to 0.0, ".5" to 0.5, "60." to 60.0)) check("weight $typed", GymDraft.weight(typed) == want, GymDraft.weight(typed))
    for (bad in listOf("abc", "-5", "1,2,3", "1e3", "NaN", "Infinity", "20kg", "999999", ",")) check("not a weight, and not 0: $bad", GymDraft.weight(bad) == null, GymDraft.weight(bad))
    check("reps", GymDraft.reps("8") == 8 && listOf("", "0", "-1", "8.5", "1001", "x").all { GymDraft.reps(it) == null })

    for (bad in listOf("", "x", "gym1\t0\tA", "gym1\tabc\tA", "gym2\t5\tA", "gym1\t5")) check("not a workout file: $bad", GymDraft.read(bad) == null)
    val damaged = GymDraft.read("gym1\t$t\tPull\nE\tRow\t3×8\nS\tRow\tNaN\t8\t$t\nS\tRow\t40.0\t0\t$t\nS\tRow\t40.0\t8\nS\tCurl\t10.0\t12\t$t\nS\tRo")!!
    check("lines that cannot be read are counted", damaged.unreadable == 4 && damaged.sets.size == 1, damaged)
    check("a set without its exercise line still shows", damaged.exercises.map { it.name } == listOf("Row", "Curl"))
    val odd = GymDraft.start(t, "A\tB\nC", listOf("X\nS\tY" to "a\tb"))
    check("odd names cannot break the file", GymDraft.read(odd.write()) == odd && odd.unreadable == 0, odd)

    // A save without signal ends late: what was logged since must stay.
    val more = s.log("Dips", 0.0, 9, t + 12 * min)
    check("saved as it is: may close", s.mayClose(GymDraft.read(s.write()), s, true))
    check("more sets since: stays", !s.mayClose(more, more, true) && !s.mayClose(more, s, true) && !s.mayClose(more, more, false))
    check("another workout since: stays", !s.mayClose(GymDraft.start(t + 1, "Pull", emptyList()).log("Row", 5.0, 5, t), null, true))
    check("a set removed since: stays", !s.mayClose(s.remove("Dips", 0), null, true))
    check("already gone: nothing to close", !s.mayClose(null, s, true))
    check("the phone could not keep it: the page decides", s.mayClose(null, s, false) && !s.mayClose(null, more, false))
    check("lines that could not be read do not keep it open", damaged.mayClose(GymDraft.read(damaged.write()), null, true))

    val store = File("app/src/main/java/com/familyhub/app/fitness/GymDraftStore.kt").readText()
    check("private to the phone, one file for each account, no backup", "noBackupFilesDir" in store && "AccountScope.key(uid)" in store)
    val ui = File("app/src/main/java/com/familyhub/app/ui/fitness/GymScreens.kt").readText()
    check("a weight that cannot be read is never saved as 0", "toDoubleOrNull() ?: 0.0" !in ui)
    val finish = ui.substringAfter("\"id\" to \"gym_\${draft.started}\"")
    check("the kept workout goes only after it was saved", finish.indexOf("done()") in 0..finish.indexOf("catch"))
    check("and only when it is the one that was saved", "going.mayClose(GymDraftStore.load(gymContext, env.uid), draft, kept)" in ui)
    println("GymDraft: $n checks, $fails failures")
    if (fails == 0) println("ALL PASSED") else kotlin.system.exitProcess(1)
}
