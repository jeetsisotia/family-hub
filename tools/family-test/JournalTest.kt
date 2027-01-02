import com.familyhub.app.family.Journal
import com.familyhub.app.family.Journal.Entry
import java.time.LocalDate
import java.time.ZoneId

fun main() {
    var n = 0; var bad = 0
    fun check(what: String, ok: Boolean) { n++; if (!ok) { bad++; println("FAIL $what") } }
    val zone = ZoneId.of("Asia/Kolkata")
    fun ms(d: String) = LocalDate.parse(d).atTime(21, 0).atZone(zone).toInstant().toEpochMilli()
    fun stored(e: Entry) = Journal.fields(e, zone) + mapOf("id" to e.id, "_private" to true, "createdAt" to 5L)
    val e = Entry("a", ms("2027-01-02"), "Good", "Long walk\nwith Mum")
    val r = stored(e)
    check("saved and read back", Journal.entries(listOf(r)) == listOf(e))
    check("an old version and the browser can show it", r["type"] == "note" && r["title"] == "2027-01-02: Long walk" && r["notes"] == "Long walk\nwith Mum" && r["visibility"] == "Only me")
    check("only the own, private entries", Journal.entries(listOf(r - "_private", r + ("_private" to false), r + ("isDeleted" to true), r + ("category" to "Idea"), r + ("type" to "health"))).isEmpty())
    check("no readable time: the time it was made", Journal.entries(listOf(r + (Journal.AT to "x"))).single().at == 5L)
    check("an edit clears the mood", Journal.entries(listOf(r + Journal.fields(e.copy(mood = ""), zone))).single().mood == "")
    val now = ms("2027-01-03")
    check("only a mood, or only words", Journal.problem(e.copy(text = " "), now) == null && Journal.problem(e.copy(mood = ""), now) == null && Journal.problem(Entry("a", now, "", " \n"), now) != null)
    check("not in the future, not too long", Journal.problem(e.copy(at = now + 1), now) != null && Journal.problem(e.copy(text = "x".repeat(10_001)), now) != null)
    check("the same words on two days have two titles", stored(e)["title"] != stored(e.copy(at = ms("2027-01-01")))["title"])
    check("first words", Journal.start(Entry("a", 1, "Low", " ")) == "Mood: Low" && Journal.start(Entry("a", 1, "", "\n  " + "ab ".repeat(40))).let { it.length <= 60 && it.endsWith("…") })
    val all = listOf(e, Entry("b", ms("2026-01-02"), "", "Snow"), Entry("c", ms("2024-01-02"), "Low", "Exam"), Entry("d", ms("2026-01-03"), "", "walk"))
    check("search", Journal.search(all, " MUM walk").map { it.id } == listOf("a") && Journal.search(all, "low").map { it.id } == listOf("c") && Journal.search(all, " ").size == 4 && Journal.search(all, "zzz").isEmpty())
    check("on this day", Journal.onThisDay(all, LocalDate.parse("2027-01-02"), zone).map { (y, x) -> y to x.id } == listOf(1 to "b", 3 to "c"))
    check("newest first", Journal.entries(all.reversed().map(::stored)).map { it.id } == listOf("a", "d", "b", "c"))
    // What keeps an entry away from the assistant and the timeline: both leave out every note.
    val base = "app/src/main/java/com/familyhub/app/"
    for (f in listOf("core/ai/AiContext.kt", "family/Timeline.kt")) check("$f leaves out notes", "\"note\"" in java.io.File(base + f).readText())
    check("the general list of notes leaves the journal out", "Journal.isJournal(r)" in java.io.File(base + "ui/modules/ModuleDefs.kt").readText())
    check("SARAH never offers a journal entry as a duplicate to delete", "Journal.isJournal(r)) return null" in java.io.File(base + "ui/ai/AppCommands.kt").readText())
    println("Journal: $n checks, $bad failures"); if (bad > 0) kotlin.system.exitProcess(1); println("ALL PASSED")
}
