package com.familyhub.app.health.schedule

import com.familyhub.app.health.inventory.Qty
import java.math.BigDecimal
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit

// Independent medicine schedule rows + immutable occurrence history + dated supply forecast (QA-developed package, isolated: java.time only, no Android/Firebase/
// network). Not wired into any screen/store; integration is owned by the release owner. It never infers or recommends a dose: it only expands what was entered.
//
// SOURCE CONTRACT (revision 2, after independent review of 74ddc009)
//  S1  A schedule ROW is a list of immutable VERSIONS. An edit appends a version with effectiveFrom; older versions are never mutated. The occurrences of a past
//      day are always expanded with the version in force ON that day. Winner among versions with the same effectiveFrom: a TOTAL order (createdAt, then every
//      field via [canonicalKey]), so concurrent edits with identical timestamps and different recurrence/course fields resolve identically on every phone.
//  S2  OCCURRENCE IDENTITY is "yyyyMMdd/rowId": one per row per local date. It does not depend on the time of day, on other rows, or on same-day edits, so a dose
//      already recorded keeps its identity when the time is edited the same day or another row is added at the same minute. [Occurrence.legacySlot]
//      ("yyyyMMdd_HHmm", the current document's key) is derived data for interoperability only; legacy markers are mapped explicitly by LegacyMigration.
//  S3  Recurrence is evaluated on LOCAL calendar dates, wall-clock times. Alarm instants: a time inside a spring-forward gap fires AT THE END OF THE GAP (the first
//      valid moment, never later than needed); an ambiguous autumn time uses the earlier offset (fires once).
//  S4  FORECAST walks real dated future occurrences (alternate days, weekdays, course end, later versions, stops) and subtracts each occurrence's own quantity from
//      stock. As-needed (PRN) rows are never forecast and are reported as such; rows in a different unit than the inventory are excluded and reported (units are
//      never converted); an ongoing course is forecast only up to a bounded horizon.
sealed class Recurrence {
    abstract fun key(): String
    object Daily : Recurrence() { override fun key() = "daily" }
    data class EveryNDays(val n: Int, val anchor: LocalDate) : Recurrence() { init { require(n in 1..366) }; override fun key() = "every:$n:$anchor" }
    data class Weekdays(val days: Set<DayOfWeek>) : Recurrence() { init { require(days.isNotEmpty()) }; override fun key() = "weekdays:" + days.sorted().joinToString(",") }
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
    val createdAt: Long = 0,
) {
    init { require(Regex("^[A-Za-z0-9_-]{1,40}$").matches(rowId)) { "row id" }; require(quantity.signum() > 0 && unit.isNotBlank()) { "quantity/unit" } }
    /** Every field, so two different versions can never compare equal in the tie-break. */
    fun canonicalKey(): String = listOf(effectiveFrom, createdAt, time.withSecond(0).withNano(0), Qty.text(quantity), unit.trim().lowercase(), meal, recurrence.key(), courseStart, courseEnd, stopped, asNeeded).joinToString("|")
}

enum class OccStatus { PENDING, TAKEN, SKIPPED, MISSED }

/** A scheduled occurrence with the quantity AS SCHEDULED on that day (snapshot by construction, because versions are immutable). */
data class Occurrence(val occurrenceId: String, val rowId: String, val date: LocalDate, val time: LocalTime, val quantity: BigDecimal, val unit: String, val meal: String) {
    val legacySlot: String get() = MedicineSchedule.legacySlot(date, time)
}

data class DatedForecast(
    /** First dated occurrence that stock cannot fully cover (null if none within the horizon / course). */
    val firstShort: Occurrence?, val shortBy: BigDecimal?,
    /** Whole local dates from [today] before the first short occurrence (all of today's pending doses and every later date covered). */
    val fullyCoveredDays: Int,
    /** Total scheduled quantity (in the inventory unit) over the examined period. */
    val neededInPeriod: BigDecimal,
    /** True if all remaining scheduled periods are bounded. A truncated forecast cannot confirm enough stock to finish. */
    val courseEnds: Boolean, val stockEnoughToFinish: Boolean?,
    val hasAsNeeded: Boolean, val excludedRowIds: List<String>, val horizonReached: Boolean,
)

object MedicineSchedule {
    fun occurrenceId(date: LocalDate, rowId: String) = "%04d%02d%02d/%s".format(date.year, date.monthValue, date.dayOfMonth, rowId)
    fun legacySlot(date: LocalDate, time: LocalTime) = "%04d%02d%02d_%02d%02d".format(date.year, date.monthValue, date.dayOfMonth, time.hour, time.minute)

    /**
     * Rule for appending a version: it may not start before [today] and may not start before the row's latest existing version. (With identity independent of
     * other rows a backdated version can no longer detach doses, but it would still rewrite what past days looked like, so it stays refused.)
     */
    fun validateAppend(versions: List<RowVersion>, v: RowVersion, today: LocalDate): String? {
        if (v.effectiveFrom.isBefore(today)) return "a schedule change cannot start in the past"
        val last = versions.filter { it.rowId == v.rowId }.maxOfOrNull { it.effectiveFrom }
        if (last != null && v.effectiveFrom.isBefore(last)) return "a schedule change cannot start before the previous change of the same medicine row"
        return null
    }

    private val ORDER = compareBy<RowVersion>({ it.effectiveFrom }, { it.createdAt }, { it.canonicalKey() })

    /** The version of [rowId] in force on [date] (latest effectiveFrom <= date, total tie-break), or null if the row did not exist yet. */
    fun versionOn(versions: List<RowVersion>, rowId: String, date: LocalDate): RowVersion? =
        versions.filter { it.rowId == rowId && !it.effectiveFrom.isAfter(date) }.maxWithOrNull(ORDER)

    private data class ForecastPeriod(val version: RowVersion, val end: LocalDate?)

    /** Determine the future interval of every version, including doses before a future edit, stop or PRN change. */
    private fun futurePeriods(versions: List<RowVersion>, today: LocalDate): List<ForecastPeriod> =
        versions.groupBy { it.rowId }.values.flatMap { row ->
            val ordered = row.groupBy { it.effectiveFrom }.values.map { it.maxWith(ORDER) }.sortedBy { it.effectiveFrom }
            ordered.mapIndexedNotNull { index, v ->
                val start = maxOf(today, v.effectiveFrom, v.courseStart ?: today)
                val end = listOfNotNull(v.courseEnd, ordered.getOrNull(index + 1)?.effectiveFrom?.minusDays(1)).minOrNull()
                if (v.stopped || (end != null && end.isBefore(start))) null else ForecastPeriod(v, end)
            }
        }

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

    /** All scheduled occurrences on one local date, each from the version effective on that date, ordered by time then row. */
    fun occurrencesOn(versions: List<RowVersion>, date: LocalDate): List<Occurrence> =
        versions.map { it.rowId }.distinct().mapNotNull { versionOn(versions, it, date) }.filter { recursOn(it, date) }
            .map { Occurrence(occurrenceId(date, it.rowId), it.rowId, date, it.time.withSecond(0).withNano(0), it.quantity, it.unit, it.meal) }
            .sortedWith(compareBy({ it.time }, { it.rowId }))

    fun occurrencesBetween(versions: List<RowVersion>, from: LocalDate, to: LocalDate): List<Occurrence> =
        generateSequence(from) { it.plusDays(1) }.takeWhile { !it.isAfter(to) }.take(3700).flatMap { occurrencesOn(versions, it) }.toList()

    /** Alarm instant (S3): gap -> end of the gap; overlap -> earlier offset. */
    fun instant(o: Occurrence, zone: ZoneId): Instant {
        val local = o.date.atTime(o.time)
        val tr = zone.rules.getTransition(local)
        return if (tr != null && tr.isGap) tr.instant else local.atZone(zone).withEarlierOffsetAtOverlap().toInstant()
    }

    /** Status from immutable records keyed by occurrence id. A past-day untouched occurrence is MISSED; today's or a future one stays PENDING. */
    fun status(o: Occurrence, taken: Set<String>, skipped: Set<String>, now: Instant, zone: ZoneId): OccStatus = when {
        o.occurrenceId in taken -> OccStatus.TAKEN
        o.occurrenceId in skipped -> OccStatus.SKIPPED
        o.date.isBefore(now.atZone(zone).toLocalDate()) -> OccStatus.MISSED
        else -> OccStatus.PENDING
    }

    /** Past days only (today is still open): (taken, scheduled). Skipped and missed count against. null if there were no past doses. */
    fun adherence(versions: List<RowVersion>, from: LocalDate, to: LocalDate, taken: Set<String>, now: Instant, zone: ZoneId): Pair<Int, Int>? {
        val today = now.atZone(zone).toLocalDate()
        val occ = occurrencesBetween(versions, from, minOf(to, today.minusDays(1)))
        if (occ.isEmpty()) return null
        return occ.count { it.occurrenceId in taken } to occ.size
    }

    /** S4. [resolved] = occurrence ids already taken or skipped (only today's can matter). Exact; units never converted. */
    fun forecast(versions: List<RowVersion>, stock: BigDecimal, unit: String, today: LocalDate, resolved: Set<String>, horizonDays: Int = 400): DatedForecast {
        require(stock.signum() >= 0 && horizonDays in 1..3650)
        val periods = futurePeriods(versions, today)
        val hasPrn = periods.any { it.version.asNeeded }
        val scheduled = periods.filter { !it.version.asNeeded }
        val courseEnds = scheduled.isNotEmpty() && scheduled.all { it.end != null }
        val lastDay = if (courseEnds) scheduled.maxOf { it.end!! } else null
        val courseDays = lastDay?.let { ChronoUnit.DAYS.between(today, it) + 1 }
        val wholeCourse = courseDays != null && courseDays <= 3650L
        val span = courseDays?.coerceIn(0L, 3650L)?.toInt() ?: horizonDays
        val excluded = LinkedHashSet<String>()
        var left = stock; var needed = BigDecimal.ZERO; var first: Occurrence? = null; var shortBy: BigDecimal? = null
        for (i in 0 until span) {
            val day = today.plusDays(i.toLong())
            for (o in occurrencesOn(versions, day)) {
                if (i == 0 && o.occurrenceId in resolved) continue
                if (!Qty.sameUnit(o.unit, unit)) { excluded.add(o.rowId); continue }
                needed += o.quantity
                if (first == null) { if (left >= o.quantity) left -= o.quantity else { first = o; shortBy = o.quantity - left; left = BigDecimal.ZERO } }
            }
        }
        val enoughToFinish = when {
            !courseEnds || excluded.isNotEmpty() -> null
            first != null -> false
            wholeCourse -> true
            else -> null // the unexamined remainder is unknown, never "enough to finish"
        }
        return DatedForecast(first, shortBy, if (first == null) span else ChronoUnit.DAYS.between(today, first.date).toInt(), needed, courseEnds,
            enoughToFinish, hasPrn, excluded.toList(), horizonReached = !wholeCourse && first == null)
    }
}

/**
 * The calendar day a person picked for a course start or last day (S5). The app and the browser store it as noon of that day where the
 * person was. Read in another time zone that moment can fall on the day before or after, which would move a weekly medicine to another
 * weekday and end a course a day early. So a stored noon is read as the day it was picked, wherever the phone is now.
 */
object CourseDay {
    fun of(millis: Long, zone: ZoneId): LocalDate {
        val instant = Instant.ofEpochMilli(millis)
        val here = instant.atZone(zone).toLocalDateTime()
        // Noon (or midnight) here: picked in this time zone, by far the usual case. A moment with seconds is no picked day.
        if (here.toLocalTime() == LocalTime.NOON || here.toLocalTime() == LocalTime.MIDNIGHT) return here.toLocalDate()
        if (millis % 60_000L != 0L) return here.toLocalDate()
        // Noon somewhere else. From UTC-10 to UTC+12 it is the same date in UTC; further east it is still the evening before: 23:00 for
        // New Zealand in summer (UTC+13), 23:15 or 22:15 for the Chatham Islands. UTC-11 and UTC+14 (a few Pacific islands) look the same
        // as UTC+13 and UTC-10 and are read as those.
        val utc = instant.atZone(ZoneId.of("UTC"))
        return if (utc.hour == 23 || (utc.hour == 22 && utc.minute != 0)) utc.toLocalDate().plusDays(1) else utc.toLocalDate()
    }
}
