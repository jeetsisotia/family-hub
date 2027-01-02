import com.familyhub.app.core.platform.RecordTemplates as T

var bad = 0
fun check(what: String, ok: Boolean) { println((if (ok) "ok   " else "FAIL ") + what); if (!ok) bad++ }

fun main() {
    val fields = listOf(T.Field("title", true), T.Field("repeat", true), T.Field("everyDays", true), T.Field("dateMillis", false), T.Field("photo", false), T.Field("archived", true))
    val draft = mapOf<String, Any?>("title" to "Pay the maid", "repeat" to "Monthly", "dateMillis" to 1735689600000L, "photo" to "abc", "archived" to false, "everyDays" to 3.0, "visibility" to "private", "done" to true, "createdByUid" to "someone")
    val v = T.keepable(fields, draft, mapOf("everyDays" to " 30 "))
    check("keeps text, choices and the number as typed", v == mapOf("title" to "Pay the maid", "repeat" to "Monthly", "everyDays" to "30"))
    check("no date, photo, done mark, owner or other key", v.keys.none { it in setOf("dateMillis", "photo", "done", "createdByUid", "visibility") })
    check("a cleared number is not brought back from the old record", "everyDays" !in T.keepable(fields, draft, mapOf("everyDays" to "")))
    check("blank text is not kept", T.keepable(fields, mapOf("title" to "  "), emptyMap()).isEmpty())

    for (r in listOf("medicines", "vitals", "health", "transactions", "card_list", "home_vault", "documents", "emergency", "period", "loans"))
        check("never for $r", !T.allowed(r) && T.refusal(r, "x", v, emptyList()) != null)
    check("refuses codes in notes", T.refusal("notes", "Router", mapOf("title" to "Wifi", "category" to "Wifi or codes"), emptyList()) != null)
    check("refuses a journal entry", T.refusal("notes", "Day", mapOf("title" to "Day", "category" to "Journal"), emptyList()) != null)
    check("an ordinary note is fine", T.refusal("notes", "Recipe", mapOf("title" to "Dal", "category" to "Recipe"), emptyList()) == null)
    check("needs a name", T.refusal("chores", " ", v, emptyList()) != null)
    check("needs content", T.refusal("chores", "A", emptyMap(), emptyList()) != null)
    check("a long text is refused, never cut", T.refusal("notes", "A", mapOf("notes" to "x".repeat(4001)), emptyList()) != null && T.keepable(listOf(T.Field("notes", true)), mapOf("notes" to "x".repeat(4001)), emptyMap())["notes"].toString().length == 4001)

    val a = T.Template("1", "reminders", "Maid", true, v)
    check("same name in the same list is refused", T.refusal("reminders", " maid ", v, listOf(a)) != null)
    check("same name in another list is fine", T.refusal("chores", "Maid", v, listOf(a)) == null)
    val full = (1..T.MAX_PER_LIST).map { T.Template("$it", "chores", "N$it", false, v) }
    check("a full list is refused, not silently shortened", T.refusal("chores", "New", v, full) != null)

    val odd = T.Template("2", "notes", "Tab\tand\\n", false, mapOf("notes" to "line 1\nline 2\t\\t end\\", "title" to "ही 🎉", "archived" to true))
    check("everything survives writing and reading", T.read(T.write(listOf(a, odd))) == listOf(a, odd))
    check("one broken line costs one template", T.read("broken\n" + T.write(listOf(a))) == listOf(a))
    check("nothing kept reads as empty", T.read(null).isEmpty() && T.read("").isEmpty())
    check("a damaged mark counts as private", T.read(T.write(listOf(odd)).replaceFirst("\t0\t", "\t?\t")).single().private)
    check("a list that is not allowed is not read back", T.read(T.write(listOf(a.copy(route = "medicines")))).isEmpty())
    check("fields the form no longer has are left out", T.usable(a, listOf(T.Field("title", true), T.Field("repeat", false))) == mapOf("title" to "Pay the maid"))
    check("sorted by name, own list only", T.forRoute(listOf(a.copy(name = "b"), a.copy(id = "3", name = "A"), odd), "reminders").map { it.name } == listOf("A", "b"))
    if (bad > 0) { println("$bad FAILED"); kotlin.system.exitProcess(1) }
    println("ALL PASSED")
}
