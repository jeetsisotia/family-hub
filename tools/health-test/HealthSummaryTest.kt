import com.familyhub.app.health.export.HealthSummaryText
import com.familyhub.app.health.export.HealthSummaryText.Own
import com.familyhub.app.health.export.HealthSummaryText.Part
import com.familyhub.app.health.export.HealthSummaryText.Request
import com.familyhub.app.health.export.HealthSummaryText.Whose
import java.time.LocalDate
import java.time.ZoneId

// The summary for a doctor: one person, copied as entered, nothing dropped without a word. Synthetic data only. Run line: see unit-tests.yml.
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; println("FAIL $what") } }

fun main() {
    val zone = ZoneId.of("Asia/Kolkata"); val today = LocalDate.parse("2026-12-26")
    fun ms(d: String) = LocalDate.parse(d).atTime(12, 0).atZone(zone).toInstant().toEpochMilli()
    val medicine = mapOf<String, Any?>("type" to "medicine", "title" to "Synthetic A", "memberName" to "Sita Rao", "times" to "08:00, 20:00", "doseQty" to "1, 0.5",
        "doseFood" to "After food, ", "unit" to "tablet", "startMillis" to ms("2026-12-01"), "notes" to "secret note")
    val lab = mapOf<String, Any?>("id" to "lab1", "type" to "health", "category" to "Medical report", "title" to "HbA1c", "memberName" to "sita  rao", "labValue" to "7.1", "labUnit" to "%",
        "labLow" to "4.0", "labHigh" to "5.6", "labDateMillis" to ms("2026-12-20"))
    val records = listOf(
        medicine, lab,
        medicine + mapOf("title" to "Paused B", "status" to "Paused", "times" to "09:00", "doseQty" to "", "doseFood" to ""),
        medicine + mapOf("title" to "Finished C", "endMillis" to ms("2026-12-25")),
        medicine + mapOf("title" to "Stopped D", "status" to "Discontinued"),
        medicine + mapOf("title" to "Last day E", "endMillis" to ms("2026-12-26"), "frequency" to "As needed", "times" to ""),
        medicine + mapOf("title" to "Deleted F", "isDeleted" to true),
        medicine + mapOf("title" to "Ravi only", "memberName" to "Ravi Rao"),
        medicine + mapOf("title" to "Nobody G", "memberName" to ""),
        mapOf("type" to "vital", "kind" to "Blood pressure", "value" to "120/80", "memberName" to "Sita Rao", "dateMillis" to ms("2026-12-24")),
        mapOf("type" to "vital", "kind" to "Weight (kg)", "value" to "60", "memberName" to "Sita Rao", "dateMillis" to ms("2026-01-05")),
        lab + mapOf("title" to "Culture", "labValue" to "<0.5", "dateMillis" to ms("2027-03-10")),
        mapOf("type" to "health", "category" to "Vaccination", "title" to "Flu shot", "memberName" to "Sita Rao", "dateMillis" to ms("2026-11-02")),
        mapOf("type" to "period", "title" to "Period", "memberName" to "Sita Rao", "startMillis" to ms("2026-12-02")),
        mapOf("type" to "document", "title" to "Passport", "memberName" to "Sita Rao"),
    )
    val all = Part.entries.toSet(); val q = Request("Sita Rao", all, null)
    val t = HealthSummaryText.build(records, q, zone, today)
    println(t)

    check(HealthSummaryText.people(records) == listOf("Ravi Rao", "Sita Rao") && HealthSummaryText.unnamed(records) == 1, "people")
    // One person only
    check("Ravi only" !in t && "Nobody G" !in t && "1 record that does not say whose it is" in t, "nobody else's records; the unnamed one is mentioned")
    check("Nobody G" in HealthSummaryText.build(records, q.copy(withUnnamed = true), zone, today).lines().single { "does not say whose" in it }, "an unnamed record is marked when added")
    check(HealthSummaryText.build(records, q.copy(person = "Rao"), zone, today).let { "Synthetic A" !in it && "Ravi only" !in it }, "part of a name is not that person")
    // Never included
    for (x in listOf("Period", "Passport", "Deleted F")) check(x !in t, "$x stays out")
    check("secret note" !in t && Regex("Not included:.*notes").containsMatchIn(t) && "secret note" in HealthSummaryText.build(records, q.copy(withNotes = true), zone, today), "notes only when asked")
    // Medicines
    check("- Synthetic A, every day, at 08:00 1 tablet after food, 20:00 0.5 tablet, since 1 Dec 2026" in t, "schedule as entered")
    check("Paused B" in t && "PAUSED" in t && "Last day E, as needed" in t, "paused is marked; the last day still counts")
    check("Finished C" !in t && "Stopped D" !in t && "2 finished or stopped medicines" in t, "finished ones are counted, not hidden")
    check("times as typed: whenever" in HealthSummaryText.build(listOf(medicine + ("times" to "whenever")), q, zone, today), "unreadable times are shown as typed")
    // Readings and results
    check(t.indexOf("24 Dec 2026: Blood pressure 120/80") in 1 until t.indexOf("5 Jan 2026: Weight (kg) 60"), "newest first, as typed")
    check("20 Dec 2026: HbA1c 7.1 % (range on the report: 4.0 – 5.6), above that range\n" in t && "your doctor" !in t, "result with its own range")
    check("20 Dec 2026, Medical report: Culture, result as typed: <0.5 %" in t, "an unreadable result is not dropped and keeps the day of its test")
    val recent = HealthSummaryText.build(records, q.copy(from = LocalDate.parse("2026-12-24")), zone, today)
    check("Blood pressure" in recent && "Weight" !in recent && "HbA1c" !in recent && "Synthetic A" in recent && "since 24 Dec 2026" in recent, "the time limit is said and keeps medicines")
    check("None entered for this time." in recent, "an empty part says so")
    val few = HealthSummaryText.build(records, q.copy(parts = setOf(Part.LABS)), zone, today)
    check("MEDICINES" !in few && "Not included: medicines; readings; visits, vaccines and reports" in few, "parts left out are named")
    // An allergy is never missing without a word: every choice of parts, dates and notes
    val profile = mapOf<String, Any?>("type" to "health", "category" to "Health profile", "title" to "Basics", "memberName" to "Sita Rao", "dateMillis" to ms("2025-12-26"), "notes" to "Allergic to penicillin, B+")
    val shot = mapOf<String, Any?>("type" to "health", "category" to "Vaccination", "title" to "Old shot", "memberName" to "Sita Rao", "dateMillis" to ms("2024-01-01"))
    val withProfile = records + profile + shot
    for (from in listOf(null, LocalDate.parse("2026-06-26"), LocalDate.parse("2026-11-26"))) for (n in listOf(true, false)) for (bits in 0 until 16) {
        val parts = Part.entries.filterIndexed { i, _ -> bits shr i and 1 == 1 }.toSet()
        val s = HealthSummaryText.build(withProfile, q.copy(parts = parts, from = from, withNotes = n), zone, today)
        check(s.split("Allergic to penicillin, B+").size == 2 && HealthSummaryText.ALLERGY_LINE in s, "the allergy, once: from $from, notes $n, $parts")
        val missing = s.substringAfter("Not included:", "")
        check("Old shot" in s || "older visit" in missing || "visits, vaccines and reports" in missing, "an old vaccination is shown or counted: from $from, $parts")
        check(!n || "notes" !in missing, "notes are not called missing when they are there")
    }
    val half = HealthSummaryText.build(withProfile, q.copy(from = LocalDate.parse("2026-06-26")), zone, today)
    check("1 older reading;" in half && "1 older visit, vaccine or report" in half, "what the date limit left out is counted: " + half.lines().last { it.startsWith("Not") })
    check(HealthSummaryText.ALLERGY_LINE in t && "older" !in t, "the allergy line is there without a profile; nothing older without a limit")
    check("penicillin" !in HealthSummaryText.build(withProfile, q.copy(person = "Ravi Rao"), zone, today), "never on another person's summary")
    check("penicillin" in HealthSummaryText.build(listOf(profile + ("category" to " health  Profile")), q, zone, today), "however the category is written")
    check("result as typed: AB?" in HealthSummaryText.build(listOf(profile + mapOf("labValue" to "AB?")), q, zone, today), "a result typed on a profile stays too")
    val lost = HealthSummaryText.build(listOf(profile + ("memberName" to "")), q, zone, today)
    check("penicillin" !in lost && "1 record that does not say whose it is" in lost, "an unnamed profile is not guessed, but is mentioned")

    // The signed-in person's own allergies: on their own summary, with the source, and on nobody else's
    val family = listOf("Sita Rao", "Ravi Rao")
    fun whose(person: String, me: List<String> = listOf("Sita Rao", ""), members: List<String> = family - "Sita Rao") = HealthSummaryText.whose(person, me, members)
    check(whose(" sita  RAO") == Whose.MINE && whose("Ravi Rao") == Whose.SOMEONE_ELSE && whose("Sita") == Whose.SOMEONE_ELSE && whose("Rao") == Whose.SOMEONE_ELSE, "only the whole name")
    check(whose("") == Whose.SOMEONE_ELSE && whose("Sita Rao", me = listOf("", "")) == Whose.SOMEONE_ELSE, "no name is nobody")
    check(whose("Sita Rao", members = family + "sita rao") == Whose.UNCLEAR && whose("Sita Rao", members = emptyList()) == Whose.MINE, "two of the same name are unclear")
    check(whose("Ravi", me = listOf("Ravi K", "Ravi"), members = listOf("Ravi")) == Whose.UNCLEAR && whose("Ravi K", me = listOf("Ravi K", "Ravi"), members = listOf("Ravi")) == Whose.MINE, "my other name belongs to another member: never mine")
    // The diary never goes into a summary, whoever it names and whatever is ticked
    for (extra in listOf(mapOf("memberUid" to "me"), mapOf("memberName" to "Sita Rao"), emptyMap()))
        for (flag in listOf(true, false)) {
            val diary = mapOf<String, Any?>("id" to "d", "type" to "health", "category" to "Diary", "title" to "Mood: Very low", "notes" to "secret words", "_private" to true, "diaryAtMillis" to 1766000000000) + extra
            val with = HealthSummaryText.build(records + diary, q.copy(withUnnamed = flag, withNotes = flag), zone, today)
            check(with == HealthSummaryText.build(records, q.copy(withUnnamed = flag, withNotes = flag), zone, today) && HealthSummaryText.unnamed(listOf(diary)) == 0 && HealthSummaryText.people(listOf(diary)).isEmpty(), "no trace of the diary")
        }
    for (w in Whose.entries) for (own in listOf("", "  ", "Latex", "Peanuts\n- Fake line")) {
        val s = HealthSummaryText.build(withProfile, q.copy(own = Own(w, own), parts = setOf(Part.READINGS), from = LocalDate.parse("2026-12-20")), zone, today)
        val seen = own.trim().replace(Regex("\\s+"), " ")
        check(seen.isEmpty() || (seen in s) == (w == Whose.MINE), "$w, $seen: shown only on the person's own summary")
        check(("from the person's own profile" in s) == (w == Whose.MINE && seen.isNotEmpty()), "$w, $seen: with its source")
        check(("two family members have this name" in s) == (w == Whose.UNCLEAR && seen.isNotEmpty()), "$w, $seen: said when unclear")
        check(s.lines().none { it == "- Fake line" } && "Allergic to penicillin" in s && HealthSummaryText.ALLERGY_LINE in s, "one line; the record and the fixed line stay")
    }
    check(HealthSummaryText.build(emptyList(), q.copy(own = Own(Whose.MINE, "Latex")), zone, today).lines().count { it == "None entered." } == 4, "with an own allergy the part is not called empty")

    // Safety of the words, and the same days abroad
    check(!Regex("(?i)\\b(normal|abnormal|good|bad|danger|should|safe|diagnos)").containsMatchIn(t), "no judgement or advice")
    check(HealthSummaryText.build(records, q, ZoneId.of("America/Los_Angeles"), today) == t, "the same summary on a phone in Los Angeles")
    check(HealthSummaryText.build(emptyList(), q, zone, today).lines().count { it == "None entered." } == 5, "no records")
    check(HealthSummaryText.build(listOf(mapOf("type" to "vital", "memberName" to "Sita Rao", "value" to 5, "dateMillis" to "x"), mapOf("type" to "medicine", "memberName" to "Sita Rao", "times" to 7)), q, zone, today).isNotEmpty(), "damaged records do not stop it")
    check("a b" in HealthSummaryText.build(listOf(medicine + ("title" to "a\n\nb")), q, zone, today), "a line break in a name cannot fake a line")

    println("HealthSummary: $checks checks, $fails failures")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
