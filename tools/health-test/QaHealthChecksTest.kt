import com.familyhub.app.health.calc.*
import java.math.BigDecimal

// Tests of the isolated Health calculation helpers (V-1 mixed units, V-2 impossible values, N-1 known zero vs unknown). Synthetic values only. No clinical judgement.
var failures = 0
fun check(name: String, ok: Boolean, detail: Any? = null) { println((if (ok) "PASS " else "FAIL ") + name + if (!ok && detail != null) " -> $detail" else ""); if (!ok) failures++ }
fun d(s: String) = BigDecimal(s)
fun valid(k: VitalKind, t: String?, u: String? = null) = Vitals.validate(k, t, u) is Vitals.Check.Valid
fun canon(k: VitalKind, t: String, u: String?) = (Vitals.validate(k, t, u) as Vitals.Check.Valid).canonical

fun main() {
    // V-2: three outcomes (H1). Invalid = mathematically meaningless; Unusual = real number needing confirmation (kept as typed); Valid.
    fun isInvalid(k: VitalKind, t: String?, u: String? = null) = Vitals.validate(k, t, u) is Vitals.Check.Invalid
    fun isUnusual(k: VitalKind, t: String?, u: String? = null) = Vitals.validate(k, t, u) is Vitals.Check.Unusual
    check("meaningless input is INVALID: empty, null, text, NaN, Infinity, exponent, sign, two dots, zero, negative",
        listOf("", "abc", "NaN", "Infinity", "1e2", "-5", "+5", "70.5.1", "0", "0.0").all { isInvalid(VitalKind.WEIGHT, it) } && isInvalid(VitalKind.WEIGHT, null))
    check("SpO2 150 % is mathematically impossible (a percentage): INVALID, not confirmable; 100 is valid", isInvalid(VitalKind.SPO2, "150") && valid(VitalKind.SPO2, "100") && isInvalid(VitalKind.SPO2, "100.01"))
    check("unusual-but-real numbers are UNUSUAL, not discarded: weight 99999 kg, pulse 0.001, SpO2 12 %, 29.99 %", isUnusual(VitalKind.WEIGHT, "99999") && isUnusual(VitalKind.PULSE, "0.001") && isUnusual(VitalKind.SPO2, "12") && isUnusual(VitalKind.SPO2, "29.99"))
    val un = Vitals.accept(VitalKind.WEIGHT, "99999", "kg")
    check("an unusual reading is not stored silently and not dropped: NeedsConfirmation with a reason", un is Vitals.Outcome.NeedsConfirmation && un.reason.isNotBlank())
    val conf = Vitals.accept(VitalKind.WEIGHT, " 99999 ", "kg", confirmedUnusual = true)
    check("after confirmation it is stored EXACTLY as typed (original text and unit kept) and flagged", conf is Vitals.Outcome.Stored && conf.entry.originalText == "99999" && conf.entry.originalUnit == "kg" && conf.entry.confirmedUnusual && conf.entry.canonical.compareTo(d("99999")) == 0)
    check("confirmation never rescues an invalid reading", Vitals.accept(VitalKind.SPO2, "150", "%", confirmedUnusual = true) is Vitals.Outcome.Rejected && Vitals.accept(VitalKind.WEIGHT, "abc", "kg", true) is Vitals.Outcome.Rejected)
    val ok = Vitals.accept(VitalKind.WEIGHT, "154", "lb")
    check("a valid reading keeps its ORIGINAL unit (154 lb) and carries the converted canonical value, not flagged", ok is Vitals.Outcome.Stored && ok.entry.originalUnit == "lb" && ok.entry.originalText == "154" && !ok.entry.confirmedUnusual && ok.entry.canonical.compareTo(d("69.8532")) == 0)
    check("ordinary values are accepted: 70 kg, 172.5 cm, 72 bpm, 98 %, 36.6 C, 95 mg/dL, 16 /min", valid(VitalKind.WEIGHT, "70") && valid(VitalKind.HEIGHT, "172.5") && valid(VitalKind.PULSE, "72") && valid(VitalKind.SPO2, "98") && valid(VitalKind.TEMPERATURE, "36.6", "C") && valid(VitalKind.GLUCOSE, "95", "mg/dL") && valid(VitalKind.RESP_RATE, "16"))
    check("comma decimal accepted (7,5 = 7.5); unusual-but-possible values stay valid and are NOT judged (35 bpm, 88 %)", Vitals.parse("7,5")!!.compareTo(d("7.5")) == 0 && valid(VitalKind.PULSE, "35") && valid(VitalKind.SPO2, "88"))
    check("blood pressure 120/80 valid; 20/200 and 80/120 and 120/120 need confirmation (possibly swapped), never reordered or dropped; non-numbers/zero invalid",
        Vitals.validateBp("120", "80") is Vitals.Check.Valid && Vitals.validateBp("20", "200") is Vitals.Check.Unusual && Vitals.validateBp("80", "120") is Vitals.Check.Unusual && Vitals.validateBp("120", "120") is Vitals.Check.Unusual && Vitals.validateBp("abc", "80") is Vitals.Check.Invalid && Vitals.validateBp("120", "0") is Vitals.Check.Invalid)
    val bp = Vitals.acceptBp("80", "120", "mmHg", confirmedUnusual = true)
    check("a confirmed swapped-looking pair is stored as typed '80/120'", bp is Vitals.Outcome.Stored && bp.entry.originalText == "80/120" && bp.entry.confirmedUnusual)
    check("limits are inclusive", valid(VitalKind.SPO2, "30") && !valid(VitalKind.SPO2, "29.99") && valid(VitalKind.WEIGHT, "700") && !valid(VitalKind.WEIGHT, "700.01"))
    // units
    check("154 lb = 69.8532 kg (exact factor 0.45359237)", canon(VitalKind.WEIGHT, "154", "lb").compareTo(d("69.8532")) == 0, canon(VitalKind.WEIGHT, "154", "lb"))
    check("68 in = 172.72 cm; 1.72 m = 172 cm", canon(VitalKind.HEIGHT, "68", "in").compareTo(d("172.72")) == 0 && canon(VitalKind.HEIGHT, "1.72", "m").compareTo(d("172")) == 0)
    check("98.6 F = 37 C; 32 F = 0 C is unusual (needs confirmation), not dropped", canon(VitalKind.TEMPERATURE, "98.6", "F").compareTo(d("37")) == 0 && isUnusual(VitalKind.TEMPERATURE, "32", "F"))
    check("5.5 mmol/L = 99.0858 mg/dL", canon(VitalKind.GLUCOSE, "5.5", "mmol/L").compareTo(d("99.0858")) == 0, canon(VitalKind.GLUCOSE, "5.5", "mmol/L"))
    check("wrong unit for the kind is INVALID (kg for height, mmHg for weight), unknown unit INVALID, never guessed or confirmable", isInvalid(VitalKind.HEIGHT, "70", "kg") && isInvalid(VitalKind.WEIGHT, "70", "mmHg") && isInvalid(VitalKind.WEIGHT, "70", "stone") && Vitals.accept(VitalKind.WEIGHT, "70", "stone", true) is Vitals.Outcome.Rejected)
    check("unit text is normalised (°C, ' LB ', 'MG/DL')", valid(VitalKind.TEMPERATURE, "36.6", "°C") && valid(VitalKind.WEIGHT, "154", " LB ") && valid(VitalKind.GLUCOSE, "95", "MG/DL"))
    // V-1 mixed ranges
    val same = Vitals.range(VitalKind.WEIGHT, listOf(Vitals.Reading(d("70"), "kg"), Vitals.Reading(d("72"), "kg")))
    check("single unit: range in that unit", !same.mixedUnits && same.min!!.compareTo(d("70")) == 0 && same.max!!.compareTo(d("72")) == 0)
    val mixed = Vitals.range(VitalKind.WEIGHT, listOf(Vitals.Reading(d("70"), "kg"), Vitals.Reading(d("154"), "lb")))
    check("kg + lb: converted to kg, flagged mixed, range 69.8532..70 (never 70..154)", mixed.mixedUnits && mixed.unit == "kg" && mixed.min!!.compareTo(d("69.8532")) == 0 && mixed.max!!.compareTo(d("70")) == 0, mixed)
    val unknown = Vitals.range(VitalKind.WEIGHT, listOf(Vitals.Reading(d("70"), "kg"), Vitals.Reading(d("11"), "stone")))
    check("an unconvertible unit among known ones: no range at all (null), flagged unsupported and mixed", unknown.mixedUnits && unknown.unsupportedUnit && unknown.min == null && unknown.max == null)
    check("blank unit counts as the canonical unit (old records without a unit)", !Vitals.range(VitalKind.WEIGHT, listOf(Vitals.Reading(d("70"), null), Vitals.Reading(d("71"), "kg"))).mixedUnits)
    check("empty window: nulls", Vitals.range(VitalKind.PULSE, emptyList()).min == null)
    val allStone = Vitals.range(VitalKind.WEIGHT, listOf(Vitals.Reading(d("11"), "stone"), Vitals.Reading(d("11.5"), "stone")))
    check("H3 a window where EVERY reading uses the same unsupported unit gives no range and says so (not 11..11.5 'stone')", allStone.min == null && allStone.max == null && allStone.unsupportedUnit && !allStone.mixedUnits, allStone)
    check("H3 wrong-kind unit in a window (mmHg on weight) is unsupported even if all readings agree", Vitals.range(VitalKind.WEIGHT, listOf(Vitals.Reading(d("120"), "mmHg"))).unsupportedUnit)
    val withUnusual = Vitals.range(VitalKind.WEIGHT, listOf(Vitals.Reading(d("70"), "kg"), Vitals.Reading(d("99999"), "kg")))
    check("unusual readings stay in the range and are counted, never dropped", withUnusual.max!!.compareTo(d("99999")) == 0 && withUnusual.unusualCount == 1)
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
