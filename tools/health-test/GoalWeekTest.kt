import com.familyhub.app.health.GoalWeek
import com.familyhub.app.health.GoalWeek.Mark

// Reached goals over the last days: a day without a record is never called missed. Run line: see unit-tests.yml.
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; if (fails < 20) println("FAIL $what") } }

fun main() {
    val w = GoalWeek(8000, listOf(8000, 7999, null, 9000, 12000, 8001, 3000))
    check(w.marks == listOf(Mark.REACHED, Mark.BELOW, Mark.NONE, Mark.REACHED, Mark.REACHED, Mark.REACHED, Mark.TODAY_OPEN), "marks ${w.marks}")
    check(w.text() == "4 of 7 days, 3 in a row. Nothing recorded on 1 day", w.text())
    check(GoalWeek(8000, listOf(8000, null, 8000)).inARow == 1, "a day without a record ends the row")
    check(GoalWeek(8, listOf(8, 8, null)).let { it.inARow == 2 && it.missing == 0 }, "nothing yet today is still open, not missing")
    check(GoalWeek(8, listOf(8, 8, 8)).inARow == 3 && GoalWeek(8, listOf(8, 7, 2)).inARow == 0, "today counts once reached")
    check(GoalWeek(8, List(7) { null }).text() == "0 of 7 days. Nothing recorded on 6 days", "nothing at all")
    check(GoalWeek(8, emptyList()).let { it.reached == 0 && it.inARow == 0 } && GoalWeek(0, listOf(0, 0)).reached == 0, "empty and a goal of 0")
    // Every pattern of seven days, against a plain count
    val values = listOf<Long?>(null, 0L, 7L, 8L)
    for (code in 0 until 16384) {
        val days = List(7) { values[(code shr (2 * it)) and 3] }
        val g = GoalWeek(8, days)
        var row = 0; var i = if (days[6] == 8L) 6 else 5
        while (i >= 0 && days[i] == 8L) { row++; i-- }
        check(g.reached == days.count { it == 8L } && g.missing == days.take(6).count { it == null } && g.inARow == row, "$days: ${g.text()}")
    }
    // Sleep: the phone's own reading first, then what was written down; nothing known stays nothing
    check(GoalWeek.sleepMinutes(450, 6.0) == 450L && GoalWeek.sleepMinutes(null, 7.5) == 450L && GoalWeek.sleepMinutes(0, 7.0) == 420L, "sleep sources")
    check(GoalWeek.sleepMinutes(null, null) == null && GoalWeek.sleepMinutes(0, 0.0) == null && GoalWeek.sleepMinutes(null, 30.0) == null, "no sleep recorded")
    check(GoalWeek(480, listOf(450L, 480L, null, 500L)).text() == "2 of 4 days. Nothing recorded on 1 day", "a sleep goal of 8 hours")
    println("GoalWeek: $checks checks, $fails failures")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
