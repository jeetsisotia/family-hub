import com.familyhub.app.health.VisitQuestions
import java.time.LocalDate
import java.time.ZoneId

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val z = ZoneId.of("Asia/Kolkata"); val today = LocalDate.of(2027, 1, 1); val now = today.atTime(12, 0).atZone(z).toInstant().toEpochMilli()
    fun visit(id: String, days: Long, vararg more: Pair<String, Any?>) = mapOf("type" to "health", "category" to "Appointment", "id" to id, "title" to id, "memberName" to "Jeet", "_private" to true,
        "dateMillis" to today.plusDays(days).atTime(12, 0).atZone(z).toInstant().toEpochMilli()) + more
    val all = listOf(visit("old", -15), visit("past", -14), visit("yesterday", -1), visit("later", 9), visit("today", 0), visit("gone", 2, "isDeleted" to true), visit("report", 2, "category" to "Medical report"), visit("nodate", 2) - "dateMillis")
    check("next first, then the last two weeks", VisitQuestions.visits(all, z, now).map { it.title } == listOf("today", "later", "yesterday", "past"))
    val q = mapOf("b" to mapOf("text" to "Second", "asked" to true, "answer" to "Yes", "at" to 2L), "a" to mapOf("text" to "First", "at" to 1L), "c" to mapOf("text" to " "), "d" to "x")
    val v = VisitQuestions.visits(listOf(visit("v", 1, VisitQuestions.FIELD to q)), z, now).single()
    check("in the order they were written, unreadable ones left out", v.questions.map { it.text } == listOf("First", "Second")); check("answer and tick", v.questions[1].let { it.asked && it.answer == "Yes" } && !v.questions[0].asked)
    check("same id shared and private are two visits", VisitQuestions.visits(listOf(visit("v", 1), visit("v", 1, "_private" to false)), z, now).map { it.key }.distinct().size == 2)
    check("nothing typed", VisitQuestions.add("x1", "  \n", now) == null)
    check("add writes one entry", VisitQuestions.add("x1", " Is it ok? ", 7) == mapOf("visitQuestions.x1" to mapOf("text" to "Is it ok?", "asked" to false, "answer" to "", "at" to 7L), "updatedAt" to 7L))
    check("long text is cut", ((VisitQuestions.add("x1", "a".repeat(900), 7)!!["visitQuestions.x1"] as Map<*, *>)["text"] as String).length == VisitQuestions.MAX_TEXT)
    check("tick touches the tick only", VisitQuestions.tick("x1", true, 7).keys == setOf("visitQuestions.x1.asked", "updatedAt"))
    val first = v.questions[0]
    check("an answer ticks it, and only the change is written", VisitQuestions.edit(first, "First", "Take rest", 7) == mapOf("visitQuestions.a.answer" to "Take rest", "visitQuestions.a.asked" to true, "updatedAt" to 7L))
    check("an emptied answer leaves the tick", VisitQuestions.edit(v.questions[1], "Second", "", 7) == mapOf("visitQuestions.b.answer" to "", "updatedAt" to 7L))
    check("nothing changed writes nothing", VisitQuestions.edit(first, "First ", "", 7)!!.isEmpty()); check("an emptied question is refused", VisitQuestions.edit(first, " ", "x", 7) == null)
    check("an id cannot reach another field", runCatching { VisitQuestions.removePath("a.b") }.isFailure && runCatching { VisitQuestions.tick("", true, 1) }.isFailure)
    println("VisitQuestions: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
