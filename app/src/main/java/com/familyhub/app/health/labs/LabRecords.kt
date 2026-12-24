package com.familyhub.app.health.labs

import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * Reads and checks the lab result a person typed into a health record (pure Kotlin, no Android or database code).
 *
 * A lab result is a health record of the existing kind "Medical report" with these optional Android-only fields. It is not a new record
 * type on purpose: "health" is already private by default, kept from the AI assistant, covered by the Health permission in the security
 * rules, and included in backup and reset, on every installed version and in the browser.
 *  title "LDL cholesterol"   labValue "131"   labUnit "mg/dL"   labLow ""   labHigh "130"   labDateMillis (day of the test)
 *  dateMillis stays "date or next due", so a follow-up date uses the reminder that already exists.
 * Numbers are kept as the typed text and read exactly. A value that cannot be read is reported, never guessed.
 */
object LabRecords {
    const val CATEGORY = "Medical report"
    const val VALUE = "labValue"
    const val UNIT = "labUnit"
    const val LOW = "labLow"
    const val HIGH = "labHigh"
    const val DATE = "labDateMillis"
    val TEXT_FIELDS = listOf(VALUE, UNIT, LOW, HIGH)

    private val NUMBER = Regex("^\\d{1,9}(\\.\\d{1,6})?$")

    private fun text(doc: Map<String, Any?>, key: String) = (doc[key] as? String).orEmpty().trim()

    /** Digits of any keyboard, one decimal point. "1,200", "5,8", "<0.5" and "120/80" are refused: each could be read two ways or is not one number. */
    fun number(raw: String): BigDecimal? {
        val t = raw.trim().map { c -> if (c.code > 127) Character.digit(c, 10).let { if (it >= 0) '0' + it else c } else c }.joinToString("")
        return if (NUMBER.matches(t)) BigDecimal(t) else null
    }

    /** What to correct before saving, or null. A medical report with none of the lab fields stays a plain report. */
    fun problem(doc: Map<String, Any?>): String? {
        if (text(doc, "category") != CATEGORY) return null
        if (TEXT_FIELDS.all { text(doc, it).isEmpty() }) return null
        val value = text(doc, VALUE)
        if (value.isEmpty()) return "Enter the result, or clear the unit and range"
        if (number(value) == null) return "Result: enter one number such as 5.8, without commas or signs. Put anything else in the details."
        if (text(doc, UNIT).isEmpty()) return "Enter the unit printed on the report"
        val low = text(doc, LOW); val high = text(doc, HIGH)
        if (low.isNotEmpty() && number(low) == null) return "Range from: enter one number such as 4.0, or leave it empty"
        if (high.isNotEmpty() && number(high) == null) return "Range to: enter one number such as 5.6, or leave it empty"
        if (low.isNotEmpty() && high.isNotEmpty() && number(low)!! > number(high)!!) return "The range starts above its end. Check both numbers."
        if (doc[DATE] !is Number) return "Choose the date of the test"
        return null
    }

    /** The lab result in this record, or null when it has none or it is incomplete. */
    fun from(doc: Map<String, Any?>, zone: ZoneId): LabResult? {
        if (doc["type"] != "health" || doc["isDeleted"] == true || text(doc, "category") != CATEGORY) return null
        if (text(doc, VALUE).isEmpty() || problem(doc) != null) return null
        return LabResult(
            id = text(doc, "id"), test = text(doc, "title"), value = number(text(doc, VALUE))!!, unit = text(doc, UNIT),
            refLow = number(text(doc, LOW)), refHigh = number(text(doc, HIGH)),
            on = Instant.ofEpochMilli((doc[DATE] as Number).toLong()).atZone(zone).toLocalDate(),
            seq = (doc["updatedAt"] as? Number)?.toLong() ?: 0L
        ).takeIf { it.problem() == null }
    }

    /** The newest result of one test of one person, with what can be said about it. [previous] is the last one in the same unit. */
    data class Line(val person: String, val latest: LabResult, val previous: LabResult?, val flag: LabFlag, val trend: LabTrend?)

    /** One line for each person and test, newest first. Two people's results are never compared with each other. */
    fun lines(docs: Collection<Map<String, Any?>>, zone: ZoneId): List<Line> =
        docs.mapNotNull { d -> from(d, zone)?.let { text(d, "memberName") to it } }
            .groupBy({ LabResults.key(it.first) }, { it })
            .values.flatMap { rows ->
                val person = rows.first().first
                val results = rows.map { it.second }
                results.map { LabResults.key(it.test) }.distinct().mapNotNull { test ->
                    val series = LabResults.series(results, test)
                    val last = series.lastOrNull() ?: return@mapNotNull null
                    Line(person, last, LabResults.previous(series), LabResults.flag(last), LabResults.trend(series))
                }
            }
            .sortedWith(compareByDescending<Line> { it.latest.on }.thenBy { LabResults.key(it.latest.test) }.thenBy { it.person })

    /** "4 – 5.6", "up to 130", "from 40", or null when the report had no range. */
    fun range(r: LabResult): String? = when {
        r.refLow != null && r.refHigh != null -> "${r.refLow.toPlainString()} – ${r.refHigh.toPlainString()}"
        r.refHigh != null -> "up to ${r.refHigh.toPlainString()}"
        r.refLow != null -> "from ${r.refLow.toPlainString()}"
        else -> null
    }

    /** The change since the previous result as plain numbers. It never says whether a change is good or bad. */
    fun change(l: Line): String? {
        val p = l.previous ?: return null
        val before = "${p.value.toPlainString()} ${p.unit}"
        return when (l.trend) {
            LabTrend.RISING -> "Up from $before"
            LabTrend.FALLING -> "Down from $before"
            LabTrend.STEADY -> "Same as last time"
            null -> null
        }
    }
}
