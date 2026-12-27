import com.familyhub.app.health.HealthDiary
import com.familyhub.app.health.HealthDiary.Entry
import com.familyhub.app.health.HealthDiary.Symptom
import java.time.LocalDate
import java.time.ZoneId

// The diary of symptoms and mood: private only, nothing lost, nothing judged. Synthetic entries only. Run line: see unit-tests.yml.
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; println("FAIL $what") } }
private val zone = ZoneId.of("Asia/Kolkata")
private fun ms(d: String, h: Int = 12, min: Int = 0) = LocalDate.parse(d).atTime(h, min).atZone(zone).toInstant().toEpochMilli()

fun main() {
    val now = ms("2026-12-26", 20)
    val e = Entry("a", ms("2026-12-26", 9, 5), "Low", listOf(Symptom("Headache", "Strong"), Symptom("Tired")), "  slept badly\nnoise outside ")
    fun stored(x: Entry) = HealthDiary.fields(x, "me") + mapOf("id" to x.id, "_private" to true, "createdByUid" to "me")
    val r = stored(e)

    // What is written is read back
    check(HealthDiary.entries(listOf(r)) == listOf(e.copy(notes = "slept badly\nnoise outside")), "saved and read back: ${HealthDiary.entries(listOf(r))}")
    check(r["title"] == "Mood: Low, Headache (Strong), Tired" && Entry("b", 0, "", emptyList(), "x").text == "Note", "readable on older versions: ${r["title"]}")
    // What keeps it private on every version
    check(r["type"] == "health" && r["memberUid"] == "me" && "memberName" !in r && "dateMillis" !in r && "labValue" !in r, "a health record, named by account, never due")
    check(HealthDiary.entries(listOf(r - "_private", r + ("_private" to false), r + ("isDeleted" to true), r + ("category" to "Appointment"), r + ("type" to "vital"), r - HealthDiary.AT)).isEmpty(), "shared, deleted and other records are not the diary")
    // Taking things out in an edit really clears them
    val cleared = r + HealthDiary.fields(e.copy(mood = "", symptoms = emptyList(), notes = "only words"), "me")
    check(HealthDiary.entries(listOf(cleared)).single().let { it.mood == "" && it.symptoms.isEmpty() && it.notes == "only words" }, "an edit clears")

    // Typed symptoms
    val typed = HealthDiary.add(HealthDiary.add(HealthDiary.add(emptyList(), " left   knee|hurts\n"), "LEFT KNEE HURTS"), "headache")
    check(typed == listOf(Symptom("left knee hurts"), Symptom("Headache")), "own words, once: $typed")
    check(HealthDiary.add(typed, "  | ") == typed && HealthDiary.add(emptyList(), "x".repeat(90)).single().name.length == 40, "empty and long names")
    check((1..20).fold(emptyList<Symptom>()) { l, n -> HealthDiary.add(l, "s$n") }.size == HealthDiary.MAX_SYMPTOMS, "a limit")
    check(HealthDiary.entries(listOf(r + (HealthDiary.SYMPTOMS to listOf("Cough|Mild", "cough", 5, null, "", "|Mild", "Rash|Terrible", "Fever")))).single().symptoms == listOf(Symptom("Cough", "Mild"), Symptom("Rash"), Symptom("Fever")), "damaged lists")
    check(HealthDiary.entries(listOf(r + mapOf(HealthDiary.SYMPTOMS to "x", HealthDiary.MOOD to 3, "notes" to null))).single().text == "Note", "damaged fields")
    check(HealthDiary.entries(listOf(r + (HealthDiary.MOOD to "Hopeful"))).single().mood == "Hopeful", "a mood of a later version stays as written")

    // Saving
    check(HealthDiary.problem(e, now) == null && HealthDiary.problem(e.copy(at = now + 1), now) != null, "not in the future")
    check(HealthDiary.problem(Entry("a", now, "", emptyList(), "  "), now) != null && HealthDiary.problem(Entry("a", now, "", emptyList(), "ok"), now) == null && HealthDiary.problem(Entry("a", now, "Good", emptyList(), ""), now) == null, "one of the three is enough")
    check(HealthDiary.problem(e.copy(notes = "x".repeat(2001)), now) != null, "long notes are refused, never cut")

    // Counts are days, not entries
    fun at(d: String, h: Int, mood: String, vararg s: String) = Entry(d + h, ms(d, h), mood, s.map { Symptom(it) }, "")
    val c = HealthDiary.counts(listOf(at("2026-12-26", 9, "Low", "Headache"), at("2026-12-26", 21, "Good", "headache", "Cough"), at("2026-12-20", 9, "Good", "Headache"),
        at("2026-11-27", 0, "", "Rash"), at("2026-11-26", 23, "Okay", "Fever"), at("2026-12-27", 1, "Okay", "Fever")), LocalDate.parse("2026-12-26"), zone)
    check(c.daysWithEntry == 3 && c.symptoms.map { it.first.lowercase() to it.second } == listOf("headache" to 2, "cough" to 1, "rash" to 1) && c.moods == listOf("Good" to 2, "Low" to 1), "last 30 days: $c")
    check(HealthDiary.counts(emptyList(), LocalDate.parse("2026-12-26"), zone).let { it.daysWithEntry == 0 && it.symptoms.isEmpty() }, "nothing written")
    check(HealthDiary.entries(listOf(stored(at("2026-12-01", 9, "Good")), stored(at("2026-12-05", 9, "Good")))).map { it.at } == listOf(ms("2026-12-05", 9), ms("2026-12-01", 9)), "newest first")

    println("HealthDiary: $checks checks, $fails failures")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
