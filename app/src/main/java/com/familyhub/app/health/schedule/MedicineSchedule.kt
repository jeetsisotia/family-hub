package com.familyhub.app.health.schedule

import java.math.BigDecimal
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit

// Independent medicine schedule rows + immutable occurrence history (QA-developed package, isolated: java.time only, no Android/Firebase/network).
// Not wired into any screen/store yet; integration is owned by the release owner. It never infers or recommends a dose: it only expands what was entered.
//
// Design (fixes the H11 class - editing a schedule must not rewrite the past):
//  - a schedule ROW is a list of immutable VERSIONS; an edit appends a version with effectiveFrom = the day the edit applies from, never mutating older ones;
//  - the occurrences of a past day are always expanded with the version that was effective ON that day;
//  - recurrence is evaluated on LOCAL calendar dates (wall-clock times), so reminders keep their local time across DST and time-zone changes; the instant is only
//    derived for scheduling alarms (a time inside a spring-forward gap fires at the first valid moment after it; an ambiguous autumn time uses the earlier offset);
//  - slots use the existing "yyyyMMdd_HHmm" format, extended with the row id as suffix only when two rows share a minute ("..._rowId") so existing slot-keyed
//    stock markers and notification actions keep working for single-row medicines.
sealed class Recurrence {
    object Daily : Recurrence()
    data class EveryNDays(val n: Int, val anchor: LocalDate) : Recurrence() { init { require(n in 1..366) } }
    data class Weekdays(val days: Set<DayOfWeek>) : Recurrence() { init { require(days.isNotEmpty()) } }
}

data class RowVersion(
    val rowId: String,
    val effectiveFrom: LocalDate,
    val time: LocalTime,
    val quantity: BigDecimal,
    val unit: String,
    val meal: String = "",                     // free text instruction (before/after food); never interpreted
    val recurrence: Recurrence = Recurrence.Daily,
    val courseStart: LocalDate? = null,        // inclusive
    val courseEnd: LocalDate? = null,          // inclusive; null = ongoing
    val stopped: Boolean = false,              // a stop is a version too: older days are untouched
    val asNeeded: Boolean = false,             // PRN: never expands to scheduled occurrences
    val createdAt: Long = 0,                   // tie-break when two edits start the same day: the later edit wins, whatever the storage order
) { init { require(quantity.signum() > 0 && unit.isNotBlank()) } }

enum class OccStatus { PENDING, TAKEN, SKIPPED, MISSED }

/** A scheduled occurrence with the quantity AS SCHEDULED on that day (snapshot by construction, because versions are immutable). */
data class Occurrence(val slot: String, val rowId: String, val date: LocalDate, val time: LocalTime, val quantity: BigDecimal, val unit: String, val meal: String)

object MedicineSchedule {
    fun slot(date: LocalDate, time: LocalTime, rowId: String? = null): String =
        "%04d%02d%02d_%02d%02d".format(date.year, date.monthValue, date.dayOfMonth, time.hour, time.minute) + (rowId?.let { "_$it" } ?: "")

    /**
     * Rule for appending a version: it may not start before [today] and may not start before the row's latest existing version. Backdating would change
     * which rows share a minute on past days (slot suffix) and so detach already-recorded takes from their occurrences. Returns null if allowed, else the reason.
     */
    fun validateAppend(versions: List<RowVersion>, v: RowVersion, today: LocalDate): String? {
        if (v.effectiveFrom.isBefore(today)) return "a schedule change cannot start in the past"
        val last = versions.filter { it.rowId == v.rowId }.maxOfOrNull { it.effectiveFrom }
        if (last != null && v.effectiveFrom.isBefore(last)) return "a schedule change cannot start before the previous change of the same medicine row"
        return null
    }

    /** The version of [rowId] in force on [date] (latest effectiveFrom <= date), or null if the row did not exist yet. */
    fun versionOn(versions: List<RowVersion>, rowId: String, date: LocalDate): RowVersion? =
        versions.filter { it.rowId == rowId && !it.effectiveFrom.isAfter(date) }.maxWithOrNull(compareBy<RowVersion>({ it.effectiveFrom }, { it.createdAt }, { it.time }, { it.quantity.stripTrailingZeros().toPlainString() }, { it.stopped }, { it.meal }))

    private fun recursOn(v: RowVersion, date: LocalDate): Boolean {
        if (v.stopped || v.asNeeded) return false
        if (v.courseStart != null && date.isBefore(v.courseStart)) return false
        if (v.courseEnd != null && date.isAfter(v.courseEnd)) return false
        return when (val r = v.recurrence) {
            Recurrence.Daily -> true
            is Recurrence.Weekdays -> date.dayOfWeek in r.days
            is Recurrence.EveryNDays -> { val diff = ChronoUnit.DAYS.between(r.anchor, date); diff >= 0 && diff % r.n == 0L }
        }
    }

    /** All scheduled occurrences on one local date, each from the version effective on that date, ordered by time. */
    fun occurrencesOn(versions: List<RowVersion>, date: LocalDate): List<Occurrence> {
        val v = versions.map { it.rowId }.distinct().mapNotNull { versionOn(versions, it, date) }.filter { recursOn(it, date) }
        val clashes = v.groupBy { it.time.withSecond(0).withNano(0) }.filterValues { it.size > 1 }.keys
        return v.map { Occurrence(slot(date, it.time, if (it.time.withSecond(0).withNano(0) in clashes) it.rowId else null), it.rowId, date, it.time.withSecond(0).withNano(0), it.quantity, it.unit, it.meal) }
            .sortedWith(compareBy({ it.time }, { it.rowId }))
    }

    fun occurrencesBetween(versions: List<RowVersion>, from: LocalDate, to: LocalDate): List<Occurrence> =
        generateSequence(from) { it.plusDays(1) }.takeWhile { !it.isAfter(to) }.take(3700).flatMap { occurrencesOn(versions, it) }.toList()

    /** Alarm instant for an occurrence in [zone]: DST gap -> first valid moment after the gap; overlap -> the earlier offset (never fires twice, never skipped). */
    fun instant(o: Occurrence, zone: ZoneId): Instant = o.date.atTime(o.time).atZone(zone).toInstant()

    /** Status of one occurrence from the immutable records: taken/skipped sets keyed by slot. A past untouched occurrence is MISSED, a future one PENDING. */
    fun status(o: Occurrence, taken: Set<String>, skipped: Set<String>, now: Instant, zone: ZoneId): OccStatus = when {
        o.slot in taken -> OccStatus.TAKEN
        o.slot in skipped -> OccStatus.SKIPPED
        instant(o, zone).isBefore(now) && o.date.isBefore(now.atZone(zone).toLocalDate()) -> OccStatus.MISSED
        else -> OccStatus.PENDING
    }

    /** Adherence over past days only (today is still open): taken / (taken + skipped + missed). Skipped counts against, never silently ignored. null if no past doses. */
    fun adherence(versions: List<RowVersion>, from: LocalDate, to: LocalDate, taken: Set<String>, skipped: Set<String>, now: Instant, zone: ZoneId): Pair<Int, Int>? {
        val today = now.atZone(zone).toLocalDate()
        val occ = occurrencesBetween(versions, from, minOf(to, today.minusDays(1)))
        if (occ.isEmpty()) return null
        return occ.count { it.slot in taken } to occ.size
    }

    /** Per-day quantity needed for the forecast engine (same exact BigDecimal), taken from the version in force on [date]. */
    fun dosesOn(versions: List<RowVersion>, date: LocalDate): List<Pair<String, BigDecimal>> = occurrencesOn(versions, date).map { it.time.toString() to it.quantity }
}
