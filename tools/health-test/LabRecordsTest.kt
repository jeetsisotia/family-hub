import com.familyhub.app.health.inventory.*
import com.familyhub.app.health.labs.*
import java.time.LocalDate
import java.time.ZoneId

// Lab results and pack expiry as read from saved records. Synthetic data only. Run line: see unit-tests.yml.
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; println("FAIL $what") } }
private val zone = ZoneId.of("Asia/Kolkata")
private fun noon(d: String) = LocalDate.parse(d).atTime(12, 0).atZone(zone).toInstant().toEpochMilli()
private fun lab(id: String, test: String, v: String, u: String, lo: String, hi: String, on: String, who: String = "Asha", at: Long = 1) = mapOf<String, Any?>(
    "id" to id, "type" to "health", "category" to "Medical report", "title" to test, "memberName" to who,
    "labValue" to v, "labUnit" to u, "labLow" to lo, "labHigh" to hi, "labDateMillis" to noon(on), "updatedAt" to at)

fun main() {
    val ok = lab("1", "LDL", "131", "mg/dL", "", "130", "2026-12-01")

    // Numbers: exact, any keyboard's digits, never guessed
    check(LabRecords.number("5.80")!!.toPlainString() == "5.80", "typed decimals kept")
    check(LabRecords.number(" ५.८ ")!!.toPlainString() == "5.8", "Hindi digits")
    for (bad in listOf("", "1,200", "5,8", "<0.5", "120/80", "-1", "5.", ".5", "1e5", "5.8 mg", "NaN", "1.2.3")) check(LabRecords.number(bad) == null, "refuse '$bad'")

    // Saving
    check(LabRecords.problem(ok) == null, "complete result accepted")
    check(LabRecords.problem(mapOf("category" to "Medical report", "title" to "X-ray")) == null, "a plain report needs no result")
    check(LabRecords.problem(mapOf("category" to "Medical report", "labDateMillis" to noon("2026-12-01"))) == null, "a date alone is a plain report")
    check(LabRecords.problem(ok + ("category" to "Appointment") + ("labValue" to "junk")) == null, "hidden fields of another kind are not checked")
    check(LabRecords.problem(ok + ("labValue" to ""))!!.contains("result"), "range without a result")
    check(LabRecords.problem(ok + ("labValue" to "<5"))!!.startsWith("Result"), "unreadable result")
    check(LabRecords.problem(ok + ("labUnit" to " "))!!.contains("unit"), "unit needed")
    check(LabRecords.problem(ok + ("labLow" to "x"))!!.startsWith("Range from"), "unreadable low")
    check(LabRecords.problem(ok + ("labHigh" to "x"))!!.startsWith("Range to"), "unreadable high")
    check(LabRecords.problem(ok + ("labLow" to "131"))!!.contains("starts above"), "reversed range")
    check(LabRecords.problem(ok + ("labLow" to "130")) == null, "a one-point range is allowed")
    check(LabRecords.problem(ok + ("labDateMillis" to null))!!.contains("date"), "date needed")

    // Reading
    val r = LabRecords.from(ok, zone)!!
    check(r.on == LocalDate.parse("2026-12-01") && r.refLow == null && r.refHigh!!.toInt() == 130, "read back")
    check(LabRecords.from(ok + ("isDeleted" to true), zone) == null, "deleted records are not shown")
    check(LabRecords.from(ok + ("type" to "vital"), zone) == null, "only health records")
    check(LabRecords.from(ok + ("category" to "Vaccination"), zone) == null, "only medical reports")
    check(LabRecords.from(ok + ("labValue" to 131.0), zone) == null, "a value of another shape is not guessed")
    check(LabRecords.from(ok + ("labUnit" to ""), zone) == null, "incomplete result is not shown")

    // Lines: newest result per person and test
    val docs = listOf(ok, lab("2", " ldl ", "120", "mg/dL", "", "130", "2026-06-01"),
        lab("3", "LDL", "90", "mg/dL", "", "100", "2026-12-05", who = "Ravi"),
        lab("4", "Glucose", "5.1", "mmol/L", "3.9", "5.6", "2026-11-01"), lab("5", "Glucose", "95", "mg/dL", "70", "100", "2026-10-01"),
        lab("6", "Glucose", "5.4", "mmol/L", "3.9", "5.6", "2026-09-01"))
    val lines = LabRecords.lines(docs, zone)
    check(lines.map { it.latest.id } == listOf("3", "1", "4"), "newest first, one per person and test: ${lines.map { it.latest.id }}")
    val asha = lines[1]
    check(asha.previous?.id == "2" && asha.flag == LabFlag.HIGH && LabRecords.change(asha) == "Up from 120 mg/dL", "compared with own earlier result")
    check(lines[0].previous == null && LabRecords.change(lines[0]) == null, "another person's result is never the comparison")
    check(lines[2].previous?.id == "6" && LabRecords.change(lines[2]) == "Down from 5.4 mmol/L", "the text names the result that was compared, in the same unit")
    check(LabRecords.lines(docs.shuffled(), zone) == lines, "record order does not matter")
    check(LabRecords.lines(listOf(ok, ok + ("id" to "9") + ("updatedAt" to 5L) + ("labValue" to "125")), zone).single().latest.id == "9", "same day: the latest saved")
    check(LabRecords.lines(listOf(ok, lab("7", "LDL", "131.0", "MG/DL", "", "130", "2026-12-09")), zone).single().let { LabRecords.change(it) } == "Same as last time", "131.0 equals 131")
    check(LabRecords.range(r) == "up to 130" && LabRecords.range(r.copy(refLow = r.value)) == "131 – 130" && LabRecords.range(r.copy(refLow = r.value, refHigh = null)) == "from 131" && LabRecords.range(r.copy(refHigh = null)) == null, "range text")
    // Time zone: a test saved at local noon stays on its own day
    check(LabRecords.from(ok, ZoneId.of("Asia/Dubai"))!!.on == LocalDate.parse("2026-12-01"), "day stable nearby")

    // Expiry on the pack in use
    val today = LocalDate.parse("2026-12-25")
    for (good in listOf(null, "", "  ", "08/2027", "8-2027", "2027-08-15")) check(MedicineExpiry.problem(good) == null, "expiry accepted: $good")
    for (bad in listOf("08/27", "13/2027", "Aug 2027", "2027")) check(MedicineExpiry.problem(bad)!!.contains("month/year"), "expiry refused: $bad")
    check(MedicineExpiry.of(emptyMap(), today) == ExpiryState.UNKNOWN && MedicineExpiry.message(ExpiryState.UNKNOWN) == null, "older medicines stay silent")
    check(MedicineExpiry.of(mapOf("expiry" to "11/2026"), today) == ExpiryState.EXPIRED, "last month is past")
    check(MedicineExpiry.of(mapOf("expiry" to "12/2026"), today) == ExpiryState.EXPIRES_SOON, "this month still runs to its last day")
    check(MedicineExpiry.of(mapOf("expiry" to "02/2027"), today) == ExpiryState.OK, "later is quiet")

    // Records saved by earlier versions: nothing new is shown, asked for or changed
    val oldReport = mapOf<String, Any?>("id" to "o", "type" to "health", "category" to "Medical report", "title" to "Blood test", "memberName" to "Asha", "dateMillis" to noon("2025-05-01"), "notes" to "HbA1c 5.8")
    check(LabRecords.problem(oldReport) == null && LabRecords.from(oldReport, zone) == null && LabRecords.lines(listOf(oldReport), zone).isEmpty(), "an older report still saves and is never read as a result, even with numbers in its notes")
    check(LabRecords.problem(oldReport + LabRecords.TEXT_FIELDS.associateWith { "" } + (LabRecords.DATE to null)) == null, "an older report edited in the new form needs nothing more")

    // Health set to None: results and pack dates are ordinary Health records, so the app never loads them
    val none = mapOf("health" to "none"); val perm = com.familyhub.app.family.Permissions
    for (t in listOf(r.let { ok["type"] as String }, "medicine")) {
        check(perm.sectionOf("items", t) == "health", "$t belongs to Health")
        check(!perm.canSee(none, perm.sectionOf("items", t), false) && t !in perm.visibleItemTypes(none, false), "$t is not loaded for a member with Health set to None")
    }
    check(perm.restricted(none, false), "such a member loads records by kind, never everything")
    val rules = listOf("firebase/firestore.rules", "../../firebase/firestore.rules").map { java.io.File(it) }.first { it.isFile }.readText()
    check(Regex("function healthTypes\\(\\) \\{ return \\[[^\\]]*'health', 'medicine'").containsMatchIn(rules), "the server rules hold both kinds in the Health section")

    println("LabRecords: $checks checks, $fails failures")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
