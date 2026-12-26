import com.familyhub.app.health.capture.CapturedLabResult
import com.familyhub.app.health.capture.LabReportText
import com.familyhub.app.health.labs.LabRecords
import java.time.LocalDate
import java.time.ZoneId

// Results found in the text of a report: strict, and unclear things stay open. Synthetic reports only. Run line: see unit-tests.yml.
private var checks = 0
private var fails = 0
private fun check(ok: Boolean, what: String) { checks++; if (!ok) { fails++; println("FAIL $what") } }
private val today = LocalDate.parse("2026-12-26")
private val zone = ZoneId.of("Asia/Kolkata")

private fun fields(line: String, head: String = ""): List<String>? {
    val report = LabReportText.read("$head\n$line", today)
    val row = report.rows.singleOrNull() ?: return null
    val d = LabReportText.draft("x", report, row)
    return listOf("title", "labValue", "labUnit", "labLow", "labHigh").map { k -> d.field(k)!!.let { if (it.options.isNotEmpty()) it.options.joinToString("|", "?") else it.value } }
}

fun main() {
    // Usual layouts
    for ((line, want) in listOf(
        "HbA1c 7.1 % 4.0 - 5.6" to listOf("HbA1c", "7.1", "%", "4.0", "5.6"),
        "HbA1c 7.1% 4.0-5.6" to listOf("HbA1c", "7.1", "%", "4.0", "5.6"),
        "Haemoglobin : 13.2 g/dL 13.0 – 17.0" to listOf("Haemoglobin", "13.2", "g/dL", "13.0", "17.0"),
        "Haemoglobin 11.2 L 13.0 - 17.0 g/dL" to listOf("Haemoglobin", "11.2", "g/dL", "13.0", "17.0"),
        "Glucose, Fasting H 126 mg/dL 70 - 100" to listOf("Glucose, Fasting", "126", "mg/dL", "70", "100"),
        "Vitamin B12 210 pg/mL 187 to 883" to listOf("Vitamin B12", "210", "pg/mL", "187", "883"),
        "Total WBC Count 7.4 10^3/µL 4.0-10.0 Impedance" to listOf("Total WBC Count", "7.4", "10^3/µL", "4.0", "10.0"),
        "LDL Cholesterol 131 mg/dL < 130" to listOf("LDL Cholesterol", "131", "mg/dL", "", "130"),
        "HDL Cholesterol 38 mg/dL > 40" to listOf("HDL Cholesterol", "38", "mg/dL", "40", ""),
        "Triglycerides 140 mg/dL Up to 150" to listOf("Triglycerides", "140", "mg/dL", "", "150"),
        "TSH 2.5 µIU/mL" to listOf("TSH", "2.5", "µIU/mL", "", ""),
        "A/G Ratio 1.4 1.1 - 2.2" to listOf("A/G Ratio", "1.4", "", "1.1", "2.2"),
    )) check(fields(line) == want, "$line -> ${fields(line)}")

    // Unclear stays open, with the choices
    check(fields("LDL Cholesterol 131 mg/dL <130") == listOf("LDL Cholesterol", "131", "mg/dL", "", "") && LabReportText.row("LDL 131 mg/dL <130")!!.limitToType, "\"<130\" is left for the person")
    check(fields("Glucose 5.8 mmol/L 104 mg/dL 70 - 100")!!.let { it[1] == "?5.8|104" && it[2] == "?mmol/L|mg/dL" }, "two numbers with units: the person chooses " + fields("Glucose 5.8 mmol/L 104 mg/dL 70 - 100"))
    check(fields("Platelet Count 1,50,000 /cumm 150000-450000") == listOf("Platelet Count", "1,50,000", "/cumm", "150000", "450000"), "a unit that starts with /, and commas are never taken out silently")
    for (line in listOf("LDL 130 mg/dL < 100 Optimal 100 - 129 Near optimal", "LDL 130 mg/dL 100 - 129 Near optimal > 190 Very high", "Vitamin D 32 ng/mL 20 - 29 low, above 30 enough"))
        check(fields(line)!!.let { it[3] == "" && it[4] == "" }, "steps are not one range: $line -> ${fields(line)}")
    check(LabReportText.row("LDL 130 mg/dL < 100 Optimal 100 - 129 Near optimal")!!.limitToType && !LabReportText.row("LDL 131 mg/dL < 130")!!.limitToType, "the note about limits, only when none was taken")
    check(fields("Base Excess - 2.5 mmol/L") == null && fields("Base Excess 2.5 mmol/L")?.get(1) == "2.5" && fields("Hemoglobin - 13.5 g/dL")?.get(1) == "13.5", "a dash that can be a minus")
    check(fields("ESR 12 mm/1st hr 0 - 20") == listOf("ESR", "12", "mm/1st hr", "0", "20"), "the whole unit: " + fields("ESR 12 mm/1st hr 0 - 20"))
    // An older result beside the current one: never one of them alone
    for ((line, name, value) in listOf(
        Triple("Glucose 110 95 mg/dL 70-100", "?Glucose|Glucose 110", "?110|95"),
        Triple("Glucose (12/11/2026) 110 95 mg/dL", "Glucose", "?110|95"),
        Triple("Glucose 12/11/2026 110 H 95 mg/dL 70 - 100", "Glucose", "?110|95"),
        Triple("Glucose 110 95 70 - 100", "?Glucose|Glucose 110", "?110|95"),
        Triple("Glucose 110 95 102 mg/dL", "?Glucose|Glucose 110|Glucose 110 95", "?110|95|102"),
        Triple("Glucose 110 (95) mg/dL", "?Glucose|Glucose 110", "?110|95"),
        Triple("Glucose 110 mg/dL 70 - 100 95", "Glucose", "?110|95"),
        Triple("Glucose 110 mg/dL 70 - 100 95 GOD-POD", "Glucose", "?110|95"),
        Triple("Glucose 110 mg/dL 95 mg/dL", "Glucose", "?110|95"),
        Triple("CA 125 12 U/mL", "?CA|CA 125", "?125|12"),
        Triple("CA 125 12 U/mL 0 - 35", "?CA|CA 125", "?125|12"),
    )) check(fields(line)?.let { it[0] == name && it[1] == value } == true, "$line -> ${fields(line)}")
    check(fields("Glucose 110 mg/dL 12/11/2026")?.get(1) == "110" && fields("T3 1.2 ng/mL")?.get(0) == "T3", "a date is no older result, T3 is a name")
    check(fields("CRP <0.5 1.2 mg/L") == null && fields("CRP < 0.5 1.2 mg/L 0 - 5") == null, "after \"<0.5\" the plain number is not offered alone " + fields("CRP < 0.5 1.2 mg/L 0 - 5"))
    // The factor stays in the unit
    for ((unit, want) in listOf("x 10^3/uL" to "10^3/uL", "x10^3/uL" to "10^3/uL", "x 10³/µL" to "10³/µL", "* 10^3 /uL" to "10^3 /uL", "x 1000/cumm" to "1000/cumm", "10*3/uL" to "10*3/uL", "X 10^9/L" to "10^9/L"))
        check(fields("Platelets 150 $unit 150-450") == listOf("Platelets", "150", want, "150", "450"), "$unit -> ${fields("Platelets 150 $unit 150-450")}")
    check(fields("Platelets 150 150-450 x 10^3/uL")?.get(2) == "10^3/uL", "the factor after the range")
    check(fields("Platelets 1.5 lakh /cumm") == null && fields("Platelets 150 x 10^3") == null, "a factor that is not understood gives no number")
    // Vitamin D 25 OH: the 25 belongs to the name
    check(fields("Vitamin D 25 OH 30.1 ng/mL 30 - 100") == listOf("Vitamin D 25 OH", "30.1", "ng/mL", "30", "100"), "a number in the name " + fields("Vitamin D 25 OH 30.1 ng/mL 30 - 100"))

    // Not a result
    for (line in listOf("Page 1 of 3", "Age 45 Years", "Sita Rao 45 /F", "Sita Rao 45 /Female", "Pus Cells 2-3 /HPF", "Prediabetes 5.7 - 6.4 %", "Blood Pressure 120/80 mmHg", "CRP <0.5 mg/L", "Culture Negative", "Mobile 98200 - 12345", "Sample ID 12345 mg/dL",
        "Reported 20/12/2026 10:30", "Remarks: repeat after 3 months", "4.0 - 5.6 %", "7.1 %", "", "Glucose", "Ref 4 mg/dL"))
        check(LabReportText.read(line, today).rows.isEmpty(), "\"$line\" is not a result: ${LabReportText.read(line, today).rows}")
    check(LabReportText.row("x".repeat(180) + " 5 mg/dL 4 - 6 and more text here") == null, "long text is not a result")

    // Name of the patient
    fun name(t: String) = LabReportText.read(t, today).name
    check(name("Patient Name : Mrs. Sita Rao Age : 45 Sex : F") == "Mrs. Sita Rao" && name("Name: Sita Rao (45/F)") == "Sita Rao", "name " + name("Patient Name : Mrs. Sita Rao Age : 45 Sex : F"))
    check(name("Test Name : HbA1c\nDoctor Name: Dr Shah") == "" && name("Patient Name: Sita Rao\nPatient Name: MRS SITA RAO") == "Sita Rao", "other names are not the patient's")
    check(name("Patient Name: Sita Rao\nPatient Name: Ravi Rao") == "Sita Rao / Ravi Rao", "two patients stay visible")

    // Dates
    fun dates(t: String) = LabReportText.read(t, today).dates.map { it.value }
    check(dates("Collected : 20/12/2026 08:30 Reported : 21/12/2026 10:00") == listOf("2026-12-20"), "the day of the sample " + dates("Collected : 20/12/2026 08:30 Reported : 21/12/2026 10:00"))
    check(dates("Reported on 21-Dec-2026") == listOf("2026-12-21") && dates("Sample Date: 2026-12-19") == listOf("2026-12-19") && dates("Collected 5 Jan 26") == listOf("2026-01-05"), "other ways to write it")
    check(dates("Collected 03/04/2026") == listOf("2026-04-03", "2026-03-04"), "day or month first is asked")
    check(dates("Collected 03/04/2026\nReported 13/04/2026") == listOf("2026-04-03"), "another date shows the order")
    check(dates("DOB 01/02/1980") == emptyList<String>() && dates("Collected 20/12/2027") == emptyList<String>() && dates("Collected 31/02/2026") == emptyList<String>(), "birthday, future and impossible days are not offered")

    // From report to record: nothing without the person
    val text = "City Lab\nPatient Name : Mrs. Sita Rao Age : 45\nCollected : 20/12/2026\nTest Result Unit Range\nHbA1c 7.1 % 4.0 - 5.6\nLDL Cholesterol 131 mg/dL <130\nPage 1 of 1"
    val report = LabReportText.read(text, today)
    check(report.rows.map { it.name } == listOf("HbA1c", "LDL Cholesterol"), "two results")
    val draft = LabReportText.draft("lab_1", report, report.rows[0]).choosePerson("Sita Rao")
    check(draft.record(zone) == null, "nothing to save before each value is confirmed")
    val ready = draft.fields.fold(draft) { d, f -> d.confirm(f.key, f.value) }
    val record = ready.record(zone)!!
    check(record["labValue"] == "7.1" && record["memberName"] == "Sita Rao" && LabRecords.from(record + ("id" to "lab_1"), zone)?.on == LocalDate.parse("2026-12-20"), "the record")
    check(record.values.none { "City Lab" in it.toString() }, "no other text of the report is saved")
    check(LabReportText.alreadySaved(listOf(record + ("id" to "old")), ready, zone) && !LabReportText.alreadySaved(listOf(record + ("id" to "lab_1")), ready, zone), "a second copy is noticed, the same record is not a copy")
    check(!LabReportText.alreadySaved(listOf(record + mapOf("id" to "o", "memberName" to "Ravi Rao")), ready, zone) && !LabReportText.alreadySaved(listOf(record + mapOf("id" to "o", "isDeleted" to true)), ready, zone) && !LabReportText.alreadySaved(listOf(record), draft, zone), "another person's or a deleted one is no copy")

    // Damaged and hostile text ends quickly
    val start = System.nanoTime()
    for (t in listOf("9".repeat(20000), "1 ".repeat(20000), ("a 1 mg/dL " .repeat(19) + "\n").repeat(3000), "Patient Name:".repeat(3000), "-".repeat(50000), "\u0000\uFFFF\n\n", "1-1-".repeat(9000)))
        check(LabReportText.read(t, today).rows.size <= 200, "at most 200 results")
    val ms = (System.nanoTime() - start) / 1_000_000
    check(ms < 8000, "strange files do not hang the reader ($ms ms)")

    println("LabReportText: $checks checks, $fails failures ($ms ms for strange files)")
    if (fails > 0) kotlin.system.exitProcess(1)
    println("ALL PASSED")
}
