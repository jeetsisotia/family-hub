package com.familyhub.app.health.labs

import java.math.BigDecimal
import java.time.LocalDate
import java.time.temporal.ChronoUnit

// Lab result tracking arithmetic (QA-developed package, isolated: pure Kotlin, NO Android/Firebase/network/AI dependency; nothing here leaves the phone).
// It only compares a value the person entered with the reference range PRINTED ON THAT REPORT, and orders results over time. It never supplies its own
// "normal" ranges, never diagnoses and never recommends treatment, so the wording it returns is always "share this with your doctor".
// Read from saved records by LabRecords and shown in Health. Report upload and AI extraction are not part of this.
//
//  L1  A result is valid only with a non-blank test name, a finite non-negative value and a calendar date. Ranges must be low <= high when both exist.
//  L2  Flag compares to the report's own range only: below low = LOW, above high = HIGH, inside (edges included) = IN_RANGE, no range = NO_RANGE.
//  L3  Results of the same test are comparable only when the unit text is equal (case/space-insensitive). Different units are never converted or mixed.
//  L4  Trend is by date, not by entry order. Same-day results keep the latest entered (higher sequence). Needs two comparable results.
//  L5  A follow-up date is whatever the person or their doctor set; state is OVERDUE / DUE_SOON (within 7 days) / LATER, computed in the caller's local date.
data class LabResult(
    val id: String, val test: String, val value: BigDecimal, val unit: String,
    val refLow: BigDecimal?, val refHigh: BigDecimal?, val on: LocalDate, val seq: Long = 0
) {
    fun problem(): String? = when {
        id.isBlank() -> "id"
        test.isBlank() -> "test name"
        unit.isBlank() -> "unit"
        value.signum() < 0 -> "value"
        refLow != null && refLow.signum() < 0 -> "range"
        refHigh != null && refHigh.signum() < 0 -> "range"
        refLow != null && refHigh != null && refLow > refHigh -> "range"
        else -> null
    }
}

enum class LabFlag { LOW, IN_RANGE, HIGH, NO_RANGE }
enum class LabTrend { RISING, FALLING, STEADY }
enum class FollowUpState { OVERDUE, DUE_SOON, LATER }

object LabResults {
    const val SOON_DAYS = 7L

    fun key(test: String) = test.trim().lowercase().replace(Regex("\\s+"), " ")
    private fun sameUnit(a: String, b: String) = a.trim().lowercase() == b.trim().lowercase()

    fun flag(r: LabResult): LabFlag = when {
        r.problem() != null -> LabFlag.NO_RANGE
        r.refLow != null && r.value < r.refLow -> LabFlag.LOW
        r.refHigh != null && r.value > r.refHigh -> LabFlag.HIGH
        r.refLow == null && r.refHigh == null -> LabFlag.NO_RANGE
        else -> LabFlag.IN_RANGE
    }

    /** Neutral wording only: no diagnosis, no advice beyond asking a clinician. */
    fun message(f: LabFlag): String = when (f) {
        LabFlag.LOW -> "Below the range printed on your report. Share this result with your doctor."
        LabFlag.HIGH -> "Above the range printed on your report. Share this result with your doctor."
        LabFlag.IN_RANGE -> "Within the range printed on your report."
        LabFlag.NO_RANGE -> "No range was entered for this result, so it cannot be compared."
    }

    /** Valid results of one test, oldest first; one per day (the latest entered wins). */
    fun series(results: Collection<LabResult>, test: String): List<LabResult> =
        results.filter { it.problem() == null && key(it.test) == key(test) }
            .groupBy { it.on }.values.map { day -> day.maxWith(compareBy<LabResult>({ it.seq }, { it.id })) }
            .sortedBy { it.on }

    /** The result before the last one that has the same unit; null when there is none. */
    fun previous(series: List<LabResult>): LabResult? {
        val last = series.lastOrNull() ?: return null
        return series.dropLast(1).lastOrNull { sameUnit(it.unit, last.unit) }
    }

    /** Change from the previous comparable (same unit) result; null when there is none. Steady = identical value. */
    fun trend(series: List<LabResult>): LabTrend? {
        val last = series.lastOrNull() ?: return null
        val prev = previous(series) ?: return null
        return when { last.value > prev.value -> LabTrend.RISING; last.value < prev.value -> LabTrend.FALLING; else -> LabTrend.STEADY }
    }

    /** Results currently outside their own range, newest first, one per test (the latest result of each test). */
    fun needsAttention(results: Collection<LabResult>): List<LabResult> =
        results.filter { it.problem() == null }.map { key(it.test) }.distinct()
            .mapNotNull { series(results, it).lastOrNull() }
            .filter { flag(it).let { f -> f == LabFlag.LOW || f == LabFlag.HIGH } }
            .sortedByDescending { it.on }

    fun followUp(due: LocalDate, today: LocalDate): FollowUpState {
        val d = ChronoUnit.DAYS.between(today, due)
        return when { d < 0 -> FollowUpState.OVERDUE; d <= SOON_DAYS -> FollowUpState.DUE_SOON; else -> FollowUpState.LATER }
    }
}
