package com.familyhub.app.health.calc

import java.math.BigDecimal
import java.math.RoundingMode

// Isolated Health calculation helpers (QA-developed package, pure Kotlin, no Android/Firebase/network). Not wired into any screen: integration with
// VitalsTrend / HealthMath / entry forms is owned by the release owner. They address findings V-1 (mixed units), V-2 (impossible values), N-1 (known zero).
//
// SOURCE CONTRACT (revision 2, after independent review of 74ddc009)
//  H1  Three outcomes, never a silent discard: INVALID (mathematically meaningless: not a plain number, zero/negative, a percentage above 100, an unsupported or
//      wrong-kind unit); UNUSUAL (a real number outside what is usually possible or a swapped blood-pressure pair: it is NOT stored until the person confirms, then
//      it is stored exactly as typed with the flag [Entry.confirmedUnusual]); VALID. The original text and unit are always kept in [Entry].
//  H2  The "usual" limits are entry-confirmation prompts, not clinical ranges: nothing here says a reading is normal, high or low, there is no classification or
//      colour, and nothing inside the limits is judged. Limits are named constants for the owner to tune.
//  H3  Units are validated for EVERY reading, including a window where every reading uses the same unsupported unit (no range is produced; the window says so).
//  H4  Mixed supported units are converted with exact factors only for display of a range and flagged as mixed; unknown units never mix with known ones.

enum class VitalKind { WEIGHT, HEIGHT, PULSE, SPO2, TEMPERATURE, GLUCOSE, BP_SYSTOLIC, BP_DIASTOLIC, RESP_RATE }

data class Bounds(val min: BigDecimal, val max: BigDecimal)

object Vitals {
    private fun b(a: String, z: String) = Bounds(BigDecimal(a), BigDecimal(z))
    /** Canonical unit per kind (lower-case): kg, cm, bpm, %, °C, glucose in mg/dL, mmHg, breaths per minute. */
    val CANONICAL = mapOf(VitalKind.WEIGHT to "kg", VitalKind.HEIGHT to "cm", VitalKind.PULSE to "bpm", VitalKind.SPO2 to "%", VitalKind.TEMPERATURE to "c",
        VitalKind.GLUCOSE to "mg/dl", VitalKind.BP_SYSTOLIC to "mmhg", VitalKind.BP_DIASTOLIC to "mmhg", VitalKind.RESP_RATE to "/min")
    /** Entry-confirmation limits in the CANONICAL unit (usual-possibility prompt, not clinical ranges). Outside them the reading needs confirmation. */
    val LIMITS = mapOf(VitalKind.WEIGHT to b("0.2", "700"), VitalKind.HEIGHT to b("20", "275"), VitalKind.PULSE to b("10", "350"), VitalKind.SPO2 to b("30", "100"),
        VitalKind.TEMPERATURE to b("20", "45"), VitalKind.GLUCOSE to b("5", "2000"), VitalKind.BP_SYSTOLIC to b("30", "350"), VitalKind.BP_DIASTOLIC to b("10", "250"),
        VitalKind.RESP_RATE to b("1", "120"))

    private val LB = BigDecimal("0.45359237")        // exact by definition
    private val IN = BigDecimal("2.54")              // exact by definition
    private val GLU = BigDecimal("18.0156")          // mg/dL per mmol/L: the usual glucose conversion factor (18.0156, molar mass 180.156 g/mol)

    fun normUnit(u: String?): String = (u ?: "").trim().lowercase().replace("°", "").replace(" ", "")

    sealed class Conv { data class Ok(val value: BigDecimal) : Conv(); data class Bad(val reason: String) : Conv() }

    /** Parses a number typed by a person: digits with optional '.' or ',' decimal; rejects empty, signs, exponents, NaN, Infinity, several separators. */
    fun parse(text: String?): BigDecimal? {
        val t = text?.trim()?.replace(',', '.') ?: return null
        if (!Regex("^\\d{1,9}(\\.\\d{1,4})?$").matches(t)) return null
        return BigDecimal(t)
    }

    /** Converts to the canonical unit with exact factors. Unknown or incompatible units are refused, never guessed. */
    fun toCanonical(kind: VitalKind, value: BigDecimal, unit: String?): Conv {
        val u = normUnit(unit)
        val v = when (kind) {
            VitalKind.WEIGHT -> when (u) { "", "kg" -> value; "lb", "lbs" -> value * LB; "g" -> value.divide(BigDecimal(1000)); else -> return Conv.Bad("unit $unit is not a weight unit") }
            VitalKind.HEIGHT -> when (u) { "", "cm" -> value; "in", "inch", "inches" -> value * IN; "m" -> value * BigDecimal(100); else -> return Conv.Bad("unit $unit is not a height unit") }
            VitalKind.TEMPERATURE -> when (u) { "", "c" -> value; "f" -> (value - BigDecimal(32)) * BigDecimal(5) .divide(BigDecimal(9), 6, RoundingMode.HALF_UP); else -> return Conv.Bad("unit $unit is not a temperature unit") }
            VitalKind.GLUCOSE -> when (u) { "", "mg/dl", "mgdl" -> value; "mmol/l", "mmol" -> value * GLU; else -> return Conv.Bad("unit $unit is not a glucose unit") }
            VitalKind.PULSE -> if (u in setOf("", "bpm", "/min")) value else return Conv.Bad("unit $unit is not a pulse unit")
            VitalKind.SPO2 -> if (u in setOf("", "%")) value else return Conv.Bad("unit $unit is not a saturation unit")
            VitalKind.BP_SYSTOLIC, VitalKind.BP_DIASTOLIC -> if (u in setOf("", "mmhg")) value else return Conv.Bad("unit $unit is not a blood pressure unit")
            VitalKind.RESP_RATE -> if (u in setOf("", "/min", "bpm")) value else return Conv.Bad("unit $unit is not a respiratory-rate unit")
        }
        return Conv.Ok(v.setScale(4, RoundingMode.HALF_UP))
    }

    /** Mathematical impossibility regardless of confirmation: percentages above 100, temperatures below absolute zero. */
    private fun mathematicallyImpossible(kind: VitalKind, canonical: BigDecimal): String? = when {
        kind == VitalKind.SPO2 && canonical > BigDecimal(100) -> "a percentage cannot be above 100"
        kind == VitalKind.TEMPERATURE && canonical < BigDecimal("-273.15") -> "below absolute zero"
        else -> null
    }

    sealed class Check {
        data class Valid(val canonical: BigDecimal) : Check()
        /** A real number that is outside the usual limits (or a swapped pair): store only after confirmation, as typed. */
        data class Unusual(val canonical: BigDecimal, val reason: String) : Check()
        data class Invalid(val reason: String) : Check()
    }

    fun validate(kind: VitalKind, text: String?, unit: String?): Check {
        val v = parse(text) ?: return Check.Invalid("not a plain positive number")
        if (v.signum() <= 0) return Check.Invalid("must be above zero")
        val c = when (val r = toCanonical(kind, v, unit)) { is Conv.Ok -> r.value; is Conv.Bad -> return Check.Invalid(r.reason) }
        mathematicallyImpossible(kind, c)?.let { return Check.Invalid(it) }
        val lim = LIMITS.getValue(kind)
        if (c < lim.min || c > lim.max) return Check.Unusual(c, "outside the usual ${lim.min.toPlainString()}..${lim.max.toPlainString()} ${CANONICAL[kind]}: please check the number and unit, then confirm to keep it as typed")
        return Check.Valid(c)
    }

    /** Blood pressure needs both numbers; a bottom number not below the top one is UNUSUAL (likely swapped) and needs confirmation, never silently reordered or dropped. */
    fun validateBp(systolic: String?, diastolic: String?, unit: String? = "mmHg"): Check {
        val s = validate(VitalKind.BP_SYSTOLIC, systolic, unit); val d = validate(VitalKind.BP_DIASTOLIC, diastolic, unit)
        if (s is Check.Invalid) return Check.Invalid("top number: " + s.reason)
        if (d is Check.Invalid) return Check.Invalid("bottom number: " + d.reason)
        val sc = canonicalOf(s)!!; val dc = canonicalOf(d)!!
        if (sc <= dc) return Check.Unusual(sc, "the top number is not above the bottom number: they may be swapped; confirm to keep as typed")
        if (s is Check.Unusual) return s
        if (d is Check.Unusual) return d
        return s
    }
    private fun canonicalOf(c: Check) = when (c) { is Check.Valid -> c.canonical; is Check.Unusual -> c.canonical; is Check.Invalid -> null }

    /** What is stored: always the original text and unit; [confirmedUnusual] only when the person confirmed an UNUSUAL reading. */
    data class Entry(val kind: VitalKind, val originalText: String, val originalUnit: String?, val canonical: BigDecimal, val confirmedUnusual: Boolean)
    sealed class Outcome { data class Stored(val entry: Entry) : Outcome(); data class NeedsConfirmation(val reason: String) : Outcome(); data class Rejected(val reason: String) : Outcome() }

    fun accept(kind: VitalKind, text: String?, unit: String?, confirmedUnusual: Boolean = false): Outcome = when (val c = validate(kind, text, unit)) {
        is Check.Invalid -> Outcome.Rejected(c.reason)
        is Check.Valid -> Outcome.Stored(Entry(kind, text!!.trim(), unit, c.canonical, false))
        is Check.Unusual -> if (confirmedUnusual) Outcome.Stored(Entry(kind, text!!.trim(), unit, c.canonical, true)) else Outcome.NeedsConfirmation(c.reason)
    }

    fun acceptBp(systolic: String?, diastolic: String?, unit: String? = "mmHg", confirmedUnusual: Boolean = false): Outcome = when (val c = validateBp(systolic, diastolic, unit)) {
        is Check.Invalid -> Outcome.Rejected(c.reason)
        is Check.Valid -> Outcome.Stored(Entry(VitalKind.BP_SYSTOLIC, "${systolic!!.trim()}/${diastolic!!.trim()}", unit, c.canonical, false))
        is Check.Unusual -> if (confirmedUnusual) Outcome.Stored(Entry(VitalKind.BP_SYSTOLIC, "${systolic!!.trim()}/${diastolic!!.trim()}", unit, c.canonical, true)) else Outcome.NeedsConfirmation(c.reason)
    }

    data class Reading(val value: BigDecimal, val unit: String?)
    data class Range(val min: BigDecimal?, val max: BigDecimal?, val mixedUnits: Boolean, val unit: String?, val unsupportedUnit: Boolean = false, val unusualCount: Int = 0)

    /**
     * Range of a window of readings (H3, H4). Every unit is checked: if any reading's unit is not a supported unit for [kind] (including a window where ALL readings
     * share one unsupported unit) there is no range and [Range.unsupportedUnit] is true. One supported unit: min/max in that unit. Several supported units: exact
     * conversion to the canonical unit, flagged mixed. Unusual readings are NOT dropped: they stay in the range and are counted in [Range.unusualCount].
     */
    fun range(kind: VitalKind, readings: List<Reading>): Range {
        if (readings.isEmpty()) return Range(null, null, false, null)
        val conv = readings.map { toCanonical(kind, it.value, it.unit) }
        if (conv.any { it is Conv.Bad }) return Range(null, null, readings.map { normUnit(it.unit) }.distinct().size > 1, null, unsupportedUnit = true)
        val units = readings.map { normUnit(it.unit).ifEmpty { CANONICAL.getValue(kind) } }.distinct()
        val lim = LIMITS.getValue(kind)
        val canon = conv.map { (it as Conv.Ok).value }
        val unusual = canon.count { it < lim.min || it > lim.max }
        if (units.size == 1) return Range(readings.minOf { it.value }, readings.maxOf { it.value }, false, readings.first().unit, false, unusual)
        return Range(canon.min(), canon.max(), true, CANONICAL[kind], false, unusual)
    }
}

/** Calories: unknown is not zero. A known 0 kcal entry (water, black coffee) is a real value. */
sealed class Kcal {
    object Unknown : Kcal()
    data class Known(val value: BigDecimal) : Kcal() { init { require(value.signum() >= 0) } }
    companion object {
        /** null, blank, non-numeric, negative, NaN or infinite -> Unknown (and counted as such); "0" -> Known(0). */
        fun of(raw: Any?): Kcal = when (raw) {
            is Number -> raw.toDouble().takeIf { it.isFinite() && it >= 0.0 }?.let { Known(BigDecimal.valueOf(it)) } ?: Unknown
            is String -> Vitals.parse(raw)?.let { Known(it) } ?: Unknown
            else -> Unknown
        }
    }
}

object Nutrition {
    data class Entry(val dayKey: Int, val kcal: Kcal)
    data class Day(val dayKey: Int, val knownTotal: BigDecimal, val known: Int, val knownZero: Int, val unknown: Int)
    data class Summary(val days: List<Day>, val weekAverage: BigDecimal?, val daysWithKnown: Int)

    fun day(dayKey: Int, entries: List<Entry>): Day {
        val mine = entries.filter { it.dayKey == dayKey }
        val known = mine.mapNotNull { (it.kcal as? Kcal.Known)?.value }
        return Day(dayKey, known.fold(BigDecimal.ZERO) { a, b -> a + b }, known.size, known.count { it.signum() == 0 }, mine.size - known.size)
    }

    /** Average of the daily totals over days that have at least one KNOWN entry (a day holding only unknown entries is not a 0-kcal day). Whole kcal, HALF_UP. */
    fun summarize(dayKeys: List<Int>, entries: List<Entry>): Summary {
        val days = dayKeys.map { day(it, entries) }
        val counted = days.filter { it.known > 0 }
        val avg = if (counted.isEmpty()) null else counted.fold(BigDecimal.ZERO) { a, d -> a + d.knownTotal }.divide(BigDecimal(counted.size), 0, RoundingMode.HALF_UP)
        return Summary(days, avg, counted.size)
    }
}
