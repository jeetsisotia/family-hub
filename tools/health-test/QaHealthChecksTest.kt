import com.familyhub.app.health.calc.*
import java.math.BigDecimal

// Tests of the isolated Health calculation helpers (V-1 mixed units, V-2 impossible values, N-1 known zero vs unknown). Synthetic values only. No clinical judgement.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun d(s: String) = BigDecimal(s)
fun valid(k: VitalKind, t: String?, u: String? = null) = Vitals.validate(k, t, u) is Vitals.Check.Valid
fun canon(k: VitalKind, t: String, u: String?) = (Vitals.validate(k, t, u) as Vitals.Check.Valid).canonical

fun main() {
    // V-2 impossible values
    check("impossible numbers are refused: weight 99999 kg, SpO2 150 %, pulse 0.001, 0 and negative, NaN, Infinity, exponent, empty, text",
        listOf(VitalKind.WEIGHT to "99999", VitalKind.SPO2 to "150", VitalKind.PULSE to "0.001", VitalKind.PULSE to "0", VitalKind.WEIGHT to "-5", VitalKind.WEIGHT to "NaN",
            VitalKind.WEIGHT to "Infinity", VitalKind.WEIGHT to "1e2", VitalKind.WEIGHT to "", VitalKind.WEIGHT to "abc", VitalKind.WEIGHT to "70.5.1").none { valid(it.first, it.second) })
    check("null input refused", !valid(VitalKind.WEIGHT, null))
    check("ordinary values are accepted: 70 kg, 172.5 cm, 72 bpm, 98 %, 36.6 C, 95 mg/dL, 16 /min", valid(VitalKind.WEIGHT, "70") && valid(VitalKind.HEIGHT, "172.5") && valid(VitalKind.PULSE, "72") && valid(VitalKind.SPO2, "98") && valid(VitalKind.TEMPERATURE, "36.6", "C") && valid(VitalKind.GLUCOSE, "95", "mg/dL") && valid(VitalKind.RESP_RATE, "16"))
    check("comma decimal accepted (7,5 = 7.5); both unusual-but-possible values stay valid (35 bpm, 88 % are NOT judged)", Vitals.parse("7,5")!!.compareTo(d("7.5")) == 0 && valid(VitalKind.PULSE, "35") && valid(VitalKind.SPO2, "88"))
    check("blood pressure: 20/200 refused, 120/80 accepted, top must exceed bottom, 80/120 refused", Vitals.validateBp("20", "200") is Vitals.Check.Invalid && Vitals.validateBp("120", "80") is Vitals.Check.Valid && Vitals.validateBp("80", "120") is Vitals.Check.Invalid && Vitals.validateBp("120", "120") is Vitals.Check.Invalid)
    check("bounds are inclusive", valid(VitalKind.SPO2, "100") && valid(VitalKind.SPO2, "30") && !valid(VitalKind.SPO2, "100.01") && !valid(VitalKind.SPO2, "29.99"))
    // units
    check("154 lb = 69.8532 kg (exact factor 0.45359237)", canon(VitalKind.WEIGHT, "154", "lb").compareTo(d("69.8532")) == 0, canon(VitalKind.WEIGHT, "154", "lb"))
    check("68 in = 172.72 cm; 1.72 m = 172 cm", canon(VitalKind.HEIGHT, "68", "in").compareTo(d("172.72")) == 0 && canon(VitalKind.HEIGHT, "1.72", "m").compareTo(d("172")) == 0)
    check("98.6 F = 37 C; 32 F = 0 -> refused as impossible (0 C is below 20 C entry limit); 37 C accepted", canon(VitalKind.TEMPERATURE, "98.6", "F").compareTo(d("37")) == 0 && !valid(VitalKind.TEMPERATURE, "32", "F"))
    check("5.5 mmol/L = 99.0858 mg/dL", canon(VitalKind.GLUCOSE, "5.5", "mmol/L").compareTo(d("99.0858")) == 0, canon(VitalKind.GLUCOSE, "5.5", "mmol/L"))
    check("wrong unit for the kind is refused (kg for height, mmHg for weight), unknown unit refused, never guessed", !valid(VitalKind.HEIGHT, "70", "kg") && !valid(VitalKind.WEIGHT, "70", "mmHg") && !valid(VitalKind.WEIGHT, "70", "stone"))
    check("unit text is normalised (°C, ' LB ', 'MG/DL')", valid(VitalKind.TEMPERATURE, "36.6", "°C") && valid(VitalKind.WEIGHT, "154", " LB ") && valid(VitalKind.GLUCOSE, "95", "MG/DL"))
    // V-1 mixed ranges
    val same = Vitals.range(VitalKind.WEIGHT, listOf(Vitals.Reading(d("70"), "kg"), Vitals.Reading(d("72"), "kg")))
    check("single unit: range in that unit", !same.mixedUnits && same.min!!.compareTo(d("70")) == 0 && same.max!!.compareTo(d("72")) == 0)
    val mixed = Vitals.range(VitalKind.WEIGHT, listOf(Vitals.Reading(d("70"), "kg"), Vitals.Reading(d("154"), "lb")))
    check("kg + lb: converted to kg, flagged mixed, range 69.8532..70 (never 70..154)", mixed.mixedUnits && mixed.unit == "kg" && mixed.min!!.compareTo(d("69.8532")) == 0 && mixed.max!!.compareTo(d("70")) == 0, mixed)
    val unknown = Vitals.range(VitalKind.WEIGHT, listOf(Vitals.Reading(d("70"), "kg"), Vitals.Reading(d("11"), "stone")))
    check("an unconvertible unit in the window: no range at all (null), flagged", unknown.mixedUnits && unknown.min == null && unknown.max == null)
    check("blank unit counts as the canonical unit (old records without a unit)", !Vitals.range(VitalKind.WEIGHT, listOf(Vitals.Reading(d("70"), null), Vitals.Reading(d("71"), "kg"))).mixedUnits)
    check("empty window: nulls", Vitals.range(VitalKind.PULSE, emptyList()).min == null)
    // N-1 nutrition
    check("Kcal.of: 0 is a KNOWN zero; blank/null/negative/NaN/text are unknown", Kcal.of("0") == Kcal.Known(d("0")) && Kcal.of(0) is Kcal.Known && listOf<Any?>(null, "", "  ", -1, "-5", Double.NaN, Double.POSITIVE_INFINITY, "abc", true).all { Kcal.of(it) == Kcal.Unknown })
    val entries = listOf(Nutrition.Entry(1, Kcal.of(250)), Nutrition.Entry(1, Kcal.of(0)), Nutrition.Entry(1, Kcal.of(null)), Nutrition.Entry(1, Kcal.of(-3)))
    val day = Nutrition.day(1, entries)
    check("day: total 250 from 2 known entries (one known zero), 2 unknown; the zero is NOT counted as without calories (N-1)", day.knownTotal.compareTo(d("250")) == 0 && day.known == 2 && day.knownZero == 1 && day.unknown == 2, day)
    val sum = Nutrition.summarize(listOf(1, 2, 3), entries + Nutrition.Entry(2, Kcal.of(null)) + Nutrition.Entry(3, Kcal.of(201)) + Nutrition.Entry(3, Kcal.of(0)))
    check("week average: day 2 holds only unknown entries so it is excluded, not counted as 0: (250 + 201) / 2 = 226 (HALF_UP)", sum.weekAverage!!.compareTo(d("226")) == 0 && sum.daysWithKnown == 2, sum)
    check("a day with only known zeros is a real 0-kcal day and IS averaged: (0 + 300) / 2 = 150", Nutrition.summarize(listOf(1, 2), listOf(Nutrition.Entry(1, Kcal.of(0)), Nutrition.Entry(2, Kcal.of(300)))).weekAverage!!.compareTo(d("150")) == 0)
    check("no entries at all: average unknown (null), not 0", Nutrition.summarize(listOf(1, 2), emptyList()).weekAverage == null)
    check("exact decimal totals (0.1 + 0.2 = 0.3, no floating drift)", Nutrition.day(1, listOf(Nutrition.Entry(1, Kcal.of("0.1")), Nutrition.Entry(1, Kcal.of("0.2")))).knownTotal.compareTo(d("0.3")) == 0)
    println(if (failures == 0) "ALL PASSED" else "FAILURES: $failures"); if (failures > 0) System.exit(1)
}
