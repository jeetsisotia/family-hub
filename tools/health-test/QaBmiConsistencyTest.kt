import com.familyhub.app.health.HealthMath
import java.io.File
import java.util.Locale

// QA-owned acceptance spec for weight/BMI (Health 2.3). OWNER DECISION (18 Dec): no BMI classification labels, no regional threshold bands,
// no medical-status colours; show the neutral number and the history only. Synthetic values only.
//
// Part A is a spec of the shared function the release owner adds to HealthMath (needs this exact API; until it exists this file does not compile and is NOT wired):
//     fun bmi(heightCm: Double?, weightKg: Double?): Double?   // height in cm, weight in kg; null for anything unusable; rounded to ONE decimal (half up)
//     fun bmiText(bmi: Double?): String                         // "24.2" (always a dot) or "—"
// Part B scans the app source for the rules that cannot be unit-run (four display places, no labels, no colours, history ownership).
// FINDING lines are reproducible gaps; QA_STRICT_BMI=1 (set by CI once the owner's decision is implemented) makes them fail.
var failures = 0; var findings = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun finding(name: String, ok: Boolean, detail: Any? = null) {
    if (ok) { println("PASS $name"); return }
    if (System.getenv("QA_STRICT_BMI") == "1") { println("FAIL $name -> $detail"); failures++ } else { println("FINDING $name -> $detail"); findings++ }
}

fun main() {
    // ---- A. calculation
    check("170 cm, 70 kg -> 24.2", HealthMath.bmi(170.0, 70.0) == 24.2)
    check("one-decimal rounding both ways: 18.56 -> 18.6, 18.54 -> 18.5", HealthMath.bmi(100.0, 18.56) == 18.6 && HealthMath.bmi(100.0, 18.54) == 18.5)
    check("exact values stay exact: 160 cm, 64 kg -> 25.0 ; 200 cm, 80 kg -> 20.0", HealthMath.bmi(160.0, 64.0) == 25.0 && HealthMath.bmi(200.0, 80.0) == 20.0)
    check("a heavier person has a higher number, a taller person a lower one", HealthMath.bmi(170.0, 80.0)!! > HealthMath.bmi(170.0, 70.0)!! && HealthMath.bmi(180.0, 70.0)!! < HealthMath.bmi(170.0, 70.0)!!)
    check("missing height or weight: no number", HealthMath.bmi(null, 70.0) == null && HealthMath.bmi(170.0, null) == null && HealthMath.bmi(null, null) == null)
    check("zero or negative input: no number", listOf(0.0 to 70.0, 170.0 to 0.0, -170.0 to 70.0, 170.0 to -70.0, -1.0 to -1.0).all { (h, w) -> HealthMath.bmi(h, w) == null })
    check("NaN and infinity: no number", listOf(Double.NaN, Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY).all { v -> HealthMath.bmi(v, 70.0) == null && HealthMath.bmi(170.0, v) == null })
    check("height in metres by mistake (1.7) or a 1 cm height: no absurd number", HealthMath.bmi(1.7, 70.0) == null && HealthMath.bmi(1.0, 70.0) == null && HealthMath.bmi(49.9, 70.0) == null)
    check("plausible limits are inclusive: height 50..275 cm, weight 2..700 kg", HealthMath.bmi(50.0, 10.0) != null && HealthMath.bmi(275.0, 100.0) != null && HealthMath.bmi(170.0, 2.0) != null && HealthMath.bmi(170.0, 700.0) != null)
    check("outside the limits: no number (276 cm, 1.9 kg, 701 kg)", HealthMath.bmi(276.0, 70.0) == null && HealthMath.bmi(170.0, 1.9) == null && HealthMath.bmi(170.0, 701.0) == null)
    val saved = Locale.getDefault()
    try {
        Locale.setDefault(Locale.GERMANY)
        check("text always uses a dot, whatever the phone's language ('24.2', never '24,2')", HealthMath.bmiText(24.2) == "24.2")
        Locale.setDefault(Locale("hi", "IN"))
        check("text in an Indian locale is the same", HealthMath.bmiText(24.2) == "24.2" && HealthMath.bmiText(20.0) == "20.0")
    } finally { Locale.setDefault(saved) }
    check("no number shows an em dash, never 0, NaN or null", HealthMath.bmiText(null) == "—")
    check("the text matches the stored number (no second rounding): bmiText(bmi(170,70)) == '24.2'", HealthMath.bmiText(HealthMath.bmi(170.0, 70.0)) == "24.2")
    check("the value carries no band: same function result for a very low and a very high input (just numbers)", HealthMath.bmi(170.0, 40.0)!! < HealthMath.bmi(170.0, 120.0)!!)

    // ---- B. source rules
    val root = listOf("../../app/src/main/java/com/familyhub/app", "app/src/main/java/com/familyhub/app").map(::File).firstOrNull { it.isDirectory }
    if (root == null) { println("FAIL source not reachable: part B not run"); failures++ }
    else {
        val kt = root.walkTopDown().filter { it.isFile && it.extension == "kt" && it.name != "HealthMath.kt" }.toList()
        fun hits(rx: Regex) = kt.flatMap { f -> f.readLines().mapIndexedNotNull { i, l -> if (rx.containsMatchIn(l) && !l.trim().startsWith("//") && !l.trim().startsWith("*")) "${f.name}:${i + 1}" else null } }
        val cmp = hits(Regex("""\bbmi\w*\s*(<=|>=|<|>)\s*\d"""))
        finding("no BMI value is compared with a number anywhere (no bands, thresholds, colours or labels)", cmp.isEmpty(), cmp)
        val words = hits(Regex("""(?i)"[^"]*\b(underweight|overweight|obese|obesity|healthy for|normal weight|asian adults|indian adults)\b[^"]*""""))
        finding("no classification wording near BMI (underweight / overweight / obese / healthy / regional adults)", words.isEmpty(), words)
        val inline = hits(Regex("""/\s*\(\(\s*\w+(\.\w+)?\s*/\s*100(\.0)?\s*\)\s*\*\s*\(\(?\s*\w+(\.\w+)?\s*/\s*100"""))
        finding("no inline BMI formula: all four display places use HealthMath.bmi", inline.isEmpty(), inline)
        val users = hits(Regex("""HealthMath\.bmi\("""))
        finding("HealthMath.bmi is called from the Health summary tile, the vitals card, the family table and the profile (>= 4 call sites)", users.size >= 4, users)
        val summary = File(root, "ui/health/HealthSummary.kt").readText()
        check("the Health summary keeps its 'not a diagnosis' note", summary.contains("not a diagnosis"))
        // history ownership and family privacy (unchanged behaviour that must stay)
        val hs = File(root, "ui/health/HealthScreen.kt").readText()
        check("the weight/vitals history reads only the person's own measurements (env.personalMeasurements)", hs.contains("env.personalMeasurements().filter { it.str(\"type\") == \"vital\" }"))
        check("the weight history still draws a trend and the change since the first reading", hs.contains("weightSeries.size >= 2") && hs.contains("weightSeries.last().second - weightSeries.first().second"))
        check("family members appear in the table only with the height and weight they chose to share (member card fields)", hs.contains("it.heightCm != null && it.weightKg != null") && hs.contains("m.heightCm") && hs.contains("m.weightKg"))
    }
    println(if (failures == 0) "ALL PASSED ($findings findings)" else "FAILURES: $failures")
    if (failures > 0) System.exit(1)
}
