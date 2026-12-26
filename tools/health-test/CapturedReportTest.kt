import com.familyhub.app.health.capture.CapturedLabResult
import com.familyhub.app.health.capture.CapturedLabResult.Companion.Reading
import com.familyhub.app.health.labs.LabRecords
import java.time.ZoneId

// A value read from a report is never saved until a person confirmed it. Synthetic data only. Run line: see unit-tests.yml.
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; println("FAIL $what") } }

fun main() {
    val zone = ZoneId.of("Asia/Kolkata")
    val line = "HbA1c 7.1 % 4.0 - 5.6"
    val found = mapOf(
        "title" to listOf(Reading("HbA1c", line)), "labValue" to listOf(Reading("7.1", line)), "labUnit" to listOf(Reading("%", line)),
        "labLow" to listOf(Reading("4.0", line)), "labHigh" to listOf(Reading("5.6", line)), "labDateMillis" to listOf(Reading("2026-12-20", "Collected 20/12/2026")),
    )
    val draft = CapturedLabResult.of("cap-1", "Mrs. Sita Rao", found)
    fun CapturedLabResult.confirmAll() = fields.fold(this) { d, f -> d.confirm(f.key, f.value) }

    // Every order of the last missing step: never saved early
    check(draft.record(zone) == null && draft.fields.none { it.confirmed }, "a fresh reading confirms nothing and saves nothing")
    check(draft.fields.all { it.source.isNotEmpty() }, "each value carries its source text")
    val named = draft.choosePerson("Sita Rao")
    check(!named.nameDiffers, "titles and dots do not make a different name")
    for (left in draft.fields) {
        val d = named.fields.filter { it.key != left.key }.fold(named) { d, f -> d.confirm(f.key, f.value) }
        check(d.record(zone) == null && d.problem(zone) == "Check ${left.label.lowercase()}", "not saved while ${left.key} is unconfirmed")
        check(d.confirm(left.key, left.value).record(zone) != null, "saved once ${left.key} is confirmed")
    }
    check(draft.confirmAll().let { it.record(zone) == null && it.problem(zone) == "Choose whose report this is" }, "the person must be chosen")

    // What is saved
    val saved = named.confirmAll().record(zone)!!
    check(saved.keys == setOf("type", "category", "title", "labValue", "labUnit", "labLow", "labHigh", "labDateMillis", "memberName"), "only record fields, no text of the report: ${saved.keys}")
    check(saved["type"] == "health" && saved["memberName"] == "Sita Rao" && saved["labValue"] == "7.1", "values as confirmed")
    val read = LabRecords.from(saved + ("id" to "cap-1"), zone)
    check(read != null && read.on.toString() == "2026-12-20" && read.value.toPlainString() == "7.1", "the app reads the record it saved")

    // Editing and stale screens
    val edited = named.confirmAll().edit("labValue", "7.4")
    check(edited.record(zone) == null && edited.field("labValue")!!.let { it.typed && it.open }, "a corrected value must be confirmed again")
    check(edited.confirm("labValue", "7.1").record(zone) == null, "confirming what an older screen showed confirms nothing")
    check(edited.confirm("labValue", "7.4").record(zone)!!["labValue"] == "7.4", "the corrected value is saved")
    check(named.confirmAll().edit("labValue", " 7.1 ").record(zone) != null, "an unchanged edit keeps the confirmation")

    // Whose report
    val other = draft.confirmAll().choosePerson("Ravi Rao")
    check(other.nameDiffers && other.record(zone) == null && other.problem(zone)!!.contains("Mrs. Sita Rao"), "another name on the report stops the save")
    check(other.acceptName().record(zone)!!["memberName"] == "Ravi Rao", "accepted knowingly")
    check(other.acceptName().choosePerson("Asha").record(zone) == null, "accepting covers only that person")
    check(!CapturedLabResult.sameName("S Rao", "Sita Rao") && CapturedLabResult.sameName("RAO SITA", "Sita Rao") && !CapturedLabResult.sameName("", ""), "names")
    check(CapturedLabResult.sameName("श्याम कुमार", "श्याम  कुमार") && !CapturedLabResult.sameName("राम", "श्याम"), "Hindi names")
    check(CapturedLabResult.of("c", "", found).choosePerson("Asha").let { !it.nameDiffers && it.confirmAll().record(zone) != null }, "no name read: only the choice")

    // A reader cannot add what the report does not show
    fun value(v: String, src: String) = CapturedLabResult.of("c", "", mapOf("labValue" to listOf(Reading(v, src)))).field("labValue")!!.value
    for ((v, src) in listOf("5" to "15", "5" to "5.8", "8" to "5.8", "5" to "1,500", "500" to "1,500", "5" to "<5", "5" to "≥5", "5" to "-5", "120" to "120/80", "80" to "120/80", "9" to "Sugar 7", "5" to ""))
        check(value(v, src) == "", "\"$v\" is not shown by \"$src\"")
    for ((v, src) in listOf("5.8" to "5.8%", "5.8" to "5.8 mmol/L", "5" to "Result: 5.", "7.1" to "17.1 then 7.1", "40" to "HDL 40mg/dL"))
        check(value(v, src) == v, "\"$v\" is shown by \"$src\"")
    check(CapturedLabResult.of("c", "", mapOf("labDateMillis" to listOf(Reading("2026-02-30", "30/02/2026")))).field("labDateMillis")!!.value == "", "an impossible date is dropped")

    // Two candidates: the person chooses
    val two = CapturedLabResult.of("c", "", found + ("labValue" to listOf(Reading("7.1", line), Reading("1.1", "HbA1c 1.1 %")))).choosePerson("Asha")
    val f = two.field("labValue")!!
    check(f.value == "" && f.options == listOf("7.1", "1.1") && f.source.lines().size == 2, "two readings are offered, none picked")
    check(two.confirmAll().let { it.record(zone) == null && it.problem(zone) == "Enter the result" }, "confirming an empty result does not save it")
    check(two.edit("labValue", "7.1").confirmAll().record(zone) != null, "chosen and confirmed")

    // An empty range still needs a look, then saves without one
    val noRange = CapturedLabResult.of("c", "", found - "labLow" - "labHigh").choosePerson("Asha")
    check(noRange.fields.filter { it.key != "labLow" }.fold(noRange) { d, x -> d.confirm(x.key, x.value) }.record(zone) == null, "a missing range is checked, not assumed")
    check(noRange.confirmAll().record(zone)!!["labLow"] == "", "saved without a range")

    // The existing lab rules still decide
    check(named.edit("labLow", "9").confirmAll().problem(zone)!!.contains("range starts above"), "reversed range")
    check(named.edit("labUnit", "").confirmAll().record(zone) == null, "a result needs its unit")
    check(named.edit("labDateMillis", "20/12/2026").confirmAll().problem(zone)!!.contains("year-month-day"), "unreadable date")
    check(named.edit("title", "").confirmAll().problem(zone) == "Enter the name of the test", "a result needs its test")

    // Reading the photo again
    val second = CapturedLabResult.of("cap-2", "Someone", found + ("labValue" to listOf(Reading("1.1", "1.1"))) + ("labHigh" to listOf(Reading("6.6", "6.6"))))
    val again = named.confirm("labValue", "7.1").edit("labLow", "4.1").readAgain(second)
    check(again.id == "cap-1" && again.nameOnReport == "Mrs. Sita Rao" && again.person == "Sita Rao", "same draft")
    check(again.field("labValue")!!.let { it.value == "7.1" && it.confirmed } && again.field("labLow")!!.value == "4.1", "confirmed and typed values are kept")
    check(again.field("labHigh")!!.let { it.value == "6.6" && it.open }, "the rest is refreshed and unconfirmed")

    println("CapturedReport: $checks checks, $fails failures")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
